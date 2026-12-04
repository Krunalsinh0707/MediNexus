/**
 * QA-010A.2 only: one-shot Chrome DevTools response-stage failure.
 * Outside src/ and not imported by the Vite application. Do not run on real data.
 */

const FRONTEND_ORIGIN = 'http://localhost:5173';
const API_ORIGIN = 'http://127.0.0.1:8000';
const DEBUG_ORIGIN = 'http://127.0.0.1:9223';
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export const SURFACES = Object.freeze({
  page: '/patient/chat',
  drawer: '/dashboard',
});
export const OPERATIONS = Object.freeze({
  conversation_create: '/clinical-chat/conversations',
  patient_message: '/clinical-chat/conversations/*/messages',
});

export function parseArguments(argv) {
  if (argv.length !== 5 || argv[0] !== '--arm' || argv[1] !== '--surface' ||
      !Object.hasOwn(SURFACES, argv[2]) || argv[3] !== '--operation' ||
      !Object.hasOwn(OPERATIONS, argv[4])) {
    throw new Error('Explicit --arm --surface page|drawer --operation conversation_create|patient_message is required.');
  }
  return { surface: argv[2], operation: argv[4] };
}

export function selectLocalTab(targets, surface) {
  if (!Object.hasOwn(SURFACES, surface) || !Array.isArray(targets)) {
    throw new Error('Approved local surface required.');
  }
  const expected = `${FRONTEND_ORIGIN}${SURFACES[surface]}`;
  const matches = targets.filter((target) => target?.type === 'page' && target.url === expected);
  if (matches.length !== 1) {
    throw new Error('Exactly one approved local test tab is required.');
  }
  const socketUrl = new URL(matches[0].webSocketDebuggerUrl);
  if (socketUrl.protocol !== 'ws:' || !['127.0.0.1', 'localhost'].includes(socketUrl.hostname) ||
      socketUrl.port !== '9223' || !/^\/devtools\/page\/[A-Za-z0-9_-]+$/.test(socketUrl.pathname) ||
      socketUrl.search || socketUrl.hash) {
    throw new Error('DevTools socket is outside the approved loopback target.');
  }
  return socketUrl.href;
}

function header(headers, name) {
  if (!headers || typeof headers !== 'object') return null;
  const pair = Array.isArray(headers)
    ? headers.find((item) => item?.name?.toLowerCase() === name)
    : Object.entries(headers).find(([key]) => key.toLowerCase() === name);
  if (!pair) return null;
  return Array.isArray(headers) ? String(pair.value) : String(pair[1]);
}

export function responseMatches(event, operation) {
  if (!Object.hasOwn(OPERATIONS, operation) || !event || event.responseStatusCode !== 200 ||
      event.responseErrorReason || event.request?.method !== 'POST') return false;
  let url;
  try {
    url = new URL(event.request.url);
  } catch {
    return false;
  }
  if (url.origin !== API_ORIGIN || url.search || url.hash) return false;
  const pathMatches = operation === 'conversation_create'
    ? url.pathname === '/clinical-chat/conversations'
    : /^\/clinical-chat\/conversations\/[1-9]\d*\/messages$/.test(url.pathname);
  const key = header(event.request.headers, 'idempotency-key');
  return pathMatches && UUID_V4.test(key || '') &&
    header(event.responseHeaders, 'idempotency-replayed')?.toLowerCase() === 'false' &&
    header(event.responseHeaders, 'cache-control')?.toLowerCase() === 'no-store';
}

export function requestPattern(operation) {
  if (!Object.hasOwn(OPERATIONS, operation)) throw new Error('Unsupported operation.');
  return {
    urlPattern: `${API_ORIGIN}${OPERATIONS[operation]}`,
    requestStage: 'Response',
  };
}

export class ResponseLossController {
  constructor({ operation, send }) {
    if (!Object.hasOwn(OPERATIONS, operation) || typeof send !== 'function') {
      throw new Error('Approved operation and CDP sender required.');
    }
    this.operation = operation;
    this.send = send;
    this.state = 'disarmed';
  }

  arm() {
    if (this.state !== 'disarmed') throw new Error('Controller must be disarmed.');
    this.state = 'armed';
  }

  reset() {
    this.state = 'disarmed';
  }

  async handlePaused(event) {
    if (!event?.requestId) throw new Error('Paused request ID required.');
    if (this.state !== 'armed' || !responseMatches(event, this.operation)) {
      await this.send('Fetch.continueRequest', { requestId: event.requestId });
      return 'continued';
    }
    this.state = 'failing'; // claim one-shot before awaiting the protocol command
    try {
      await this.send('Fetch.failRequest', { requestId: event.requestId, errorReason: 'Failed' });
      this.state = 'fired';
      return 'faulted';
    } catch (error) {
      this.state = 'disarmed';
      try {
        await this.send('Fetch.continueRequest', { requestId: event.requestId });
      } catch {
        // The browser may already have released the request; keep the original error.
      }
      throw error;
    }
  }
}

class CdpSession {
  constructor(socket) {
    this.socket = socket;
    this.nextId = 1;
    this.pending = new Map();
    this.onPaused = null;
    this.onClosed = null;
    socket.addEventListener('message', (event) => {
      let message;
      try { message = JSON.parse(event.data); } catch { return; }
      if (message.id && this.pending.has(message.id)) {
        const pending = this.pending.get(message.id);
        this.pending.delete(message.id);
        clearTimeout(pending.timer);
        if (message.error) pending.reject(new Error('DevTools command failed.'));
        else pending.resolve(message.result);
      } else if (message.method === 'Fetch.requestPaused' && this.onPaused) {
        void this.onPaused(message.params);
      }
    });
    socket.addEventListener('close', () => {
      for (const pending of this.pending.values()) {
        clearTimeout(pending.timer);
        pending.reject(new Error('DevTools connection closed.'));
      }
      this.pending.clear();
      this.onClosed?.();
    });
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('DevTools command timed out.'));
      }, 5000);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.socket.send(JSON.stringify({ id, method, params }));
      } catch {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(new Error('DevTools command could not be sent.'));
      }
    });
  }
}

function openSocket(socketUrl) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(socketUrl);
    socket.addEventListener('open', () => resolve(socket), { once: true });
    socket.addEventListener('error', () => reject(new Error('Could not connect to local DevTools.')), { once: true });
  });
}

export async function run(argv, { fetchFn = fetch, openSocketFn = openSocket,
  timeoutMs = 120_000, output = console.log, signal } = {}) {
  const { surface, operation } = parseArguments(argv); // no network when unarmed
  if (signal?.aborted) return 'aborted';
  const response = await fetchFn(`${DEBUG_ORIGIN}/json/list`);
  if (!response.ok) throw new Error('Local DevTools target listing failed.');
  const socketUrl = selectLocalTab(await response.json(), surface);
  const socket = await openSocketFn(socketUrl);
  const session = new CdpSession(socket);
  const controller = new ResponseLossController({ operation, send: (method, params) => session.send(method, params) });
  let resolveOutcome;
  let rejectOutcome;
  const outcome = new Promise((resolve, reject) => {
    resolveOutcome = resolve;
    rejectOutcome = reject;
  });
  session.onPaused = async (event) => {
    try {
      if (await controller.handlePaused(event) === 'faulted') resolveOutcome('faulted');
    } catch {
      rejectOutcome(new Error('Response interception failed; inspect request state.'));
    }
  };
  session.onClosed = () => rejectOutcome(new Error('DevTools connection closed; interception disarmed.'));
  let timer;
  try {
    await session.send('Fetch.enable', { patterns: [requestPattern(operation)] });
    if (signal?.aborted) return 'aborted';
    controller.arm();
    output(`Armed one-shot ${operation} response loss on ${surface}.`);
    const timed = new Promise((resolve) => {
      timer = setTimeout(() => resolve('timed_out'), timeoutMs);
    });
    const aborted = new Promise((resolve) => {
      if (signal?.aborted) resolve('aborted');
      else signal?.addEventListener('abort', () => resolve('aborted'), { once: true });
    });
    const result = await Promise.race([outcome, timed, aborted]);
    if (result === 'faulted') output('One successful response was withheld; inspect the UI and independent fixture verifier.');
    else output('No response fault delivered; interception disarmed.');
    return result;
  } finally {
    controller.reset();
    clearTimeout(timer);
    try { await session.send('Fetch.disable'); } catch { /* close below */ }
    socket.close();
  }
}
