/**
 * INT-001B.1B / INT-001B.1B.1 only: explicitly armed, one-shot Chrome DevTools
 * response-stage fault controller for direct patient appointment mutations.
 * Strictly outside frontend/src/ and never imported into production bundles.
 * Simulated response-stage interception is not genuine transport interruption.
 *
 * Deadline policy:
 * - Active lifecycle budget equals config.timeoutMs (1000..300000 ms, default 120000 ms)
 *   covering target discovery, WebSocket handshake, Fetch.enable, armed waiting, and fault
 *   execution cumulatively.
 * - Teardown runs inside a bounded cleanup grace of CLEANUP_GRACE_MS (2000 ms).
 * - Maximum total execution duration is config.timeoutMs + CLEANUP_GRACE_MS.
 */

export const APPROVED_FRONTEND_ORIGIN = 'http://localhost:5173';
export const APPROVED_BACKEND_ORIGIN = 'http://127.0.0.1:8000';
export const APPROVED_CDP_ENDPOINT = 'http://127.0.0.1:9223';
export const APPOINTMENT_SURFACE_PATH = '/appointments';
export const MIN_ARM_TIMEOUT_MS = 1000;
export const MAX_ARM_TIMEOUT_MS = 300_000;
export const DEFAULT_ARM_TIMEOUT_MS = 120_000;
export const DEFAULT_CDP_COMMAND_TIMEOUT_MS = 5000;
export const CLEANUP_GRACE_MS = 2000;
export const HANDLER_DRAIN_GRACE_MS = 250;

export const OPERATIONS = Object.freeze({
  cancel: 'cancel',
  reschedule: 'reschedule',
});

export const FAULT_MODES = Object.freeze({
  response_loss: 'response_loss',
  timeout: 'timeout',
  malformed_200: 'malformed_200',
  server_500: 'server_500',
  server_503: 'server_503',
});

const SAFE_ERROR_CLASSIFICATIONS = new Set([
  'ABORTED', 'CDP_COMMAND_FAILED', 'CDP_COMMAND_TIMED_OUT', 'CONNECTION_CLOSED',
  'HANDSHAKE_CLOSED', 'HANDSHAKE_ERROR', 'HANDSHAKE_TIMED_OUT', 'INVALID_TARGET',
  'OVERALL_DEADLINE_EXCEEDED', 'TARGET_DISCOVERY_FAILED',
  'TARGET_DISCOVERY_INVALID_JSON', 'TARGET_DISCOVERY_TIMED_OUT',
  'TARGET_LISTING_FAILED', 'UNSUPPORTED_ARGUMENT',
]);
const SAFE_DISARM_RESULTS = new Set([
  'not_armed', 'disarmed_and_disabled', 'cleanup_uncertain_release_failed',
  'cleanup_uncertain_disable_failed', 'cleanup_uncertain_socket_closed',
]);

export function redactedCliFailure(error) {
  const summary = error?.summary;
  return {
    simulated: true,
    matchResult: 'error',
    interceptionCount: 0,
    disarmResult: summary && typeof summary === 'object'
      ? (SAFE_DISARM_RESULTS.has(summary.disarmResult)
        ? summary.disarmResult : 'cleanup_uncertain_unknown')
      : 'not_armed',
    errorClassification: SAFE_ERROR_CLASSIFICATIONS.has(error?.code)
      ? error.code : 'INVALID_OR_FAILED_RUN',
  };
}

function isPositiveInteger(value) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

export function parseAppointmentId(raw) {
  if (typeof raw === 'number') {
    if (!isPositiveInteger(raw)) {
      throw new Error('Appointment ID must be a positive integer.');
    }
    return raw;
  }
  if (typeof raw !== 'string' || !/^[1-9]\d*$/.test(raw)) {
    throw new Error('Appointment ID must be a positive integer without wildcards or formatting.');
  }
  const parsed = Number(raw);
  if (!isPositiveInteger(parsed)) {
    throw new Error('Appointment ID must be a safe positive integer.');
  }
  return parsed;
}

export function validateEndpointOrigin(value, expectedOrigin, label) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${label} is required.`);
  }
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${label} is malformed.`);
  }
  if (
    parsed.origin !== expectedOrigin ||
    parsed.pathname !== '/' ||
    parsed.search ||
    parsed.hash ||
    parsed.username ||
    parsed.password
  ) {
    throw new Error(`${label} must equal the approved local origin (${expectedOrigin}).`);
  }
  return parsed.origin;
}

export function validateTimeoutMs(raw) {
  const num = typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : raw;
  if (
    typeof num !== 'number' ||
    !Number.isSafeInteger(num) ||
    num < MIN_ARM_TIMEOUT_MS ||
    num > MAX_ARM_TIMEOUT_MS
  ) {
    throw new Error(
      `Arming duration must be an integer between ${MIN_ARM_TIMEOUT_MS} and ${MAX_ARM_TIMEOUT_MS} ms.`
    );
  }
  return num;
}

const CANONICAL_UUID_V4_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function readCdpHeader(headers, targetName) {
  if (!headers || typeof headers !== 'object') return null;
  const lower = targetName.toLowerCase();
  if (Array.isArray(headers)) {
    const pair = headers.find((item) => item?.name?.toLowerCase() === lower);
    return pair ? String(pair.value) : null;
  }
  const entry = Object.entries(headers).find(([key]) => key.toLowerCase() === lower);
  return entry ? String(entry[1]) : null;
}

export function validateArmConfig(config) {
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    throw new Error('Explicit arming configuration is required.');
  }
  if (config.arm !== true || config.authorizeSyntheticTest !== true) {
    throw new Error('Explicit --arm and --authorize-synthetic-test authorization are required.');
  }
  if (!Object.hasOwn(OPERATIONS, config.operation)) {
    throw new Error('Supported operation (cancel or reschedule) is required.');
  }
  if (!Object.hasOwn(FAULT_MODES, config.faultMode)) {
    throw new Error(
      'Supported fault mode (response_loss, timeout, malformed_200, server_500, or server_503) is required.'
    );
  }

  return Object.freeze({
    arm: true,
    authorizeSyntheticTest: true,
    requireKeyed: Boolean(config.requireKeyed),
    operation: OPERATIONS[config.operation],
    appointmentId: parseAppointmentId(config.appointmentId),
    faultMode: FAULT_MODES[config.faultMode],
    frontendOrigin: validateEndpointOrigin(
      config.frontendOrigin,
      APPROVED_FRONTEND_ORIGIN,
      'Frontend origin'
    ),
    backendOrigin: validateEndpointOrigin(
      config.backendOrigin,
      APPROVED_BACKEND_ORIGIN,
      'Backend origin'
    ),
    cdpEndpoint: validateEndpointOrigin(
      config.cdpEndpoint,
      APPROVED_CDP_ENDPOINT,
      'CDP endpoint'
    ),
    timeoutMs: validateTimeoutMs(config.timeoutMs),
  });
}

export function parseArguments(argv) {
  if (!Array.isArray(argv) || argv.length === 0) {
    throw new Error('Explicit --arm and --authorize-synthetic-test authorization are required.');
  }

  const raw = {
    arm: false,
    authorizeSyntheticTest: false,
    requireKeyed: false,
    operation: null,
    appointmentId: null,
    faultMode: null,
    frontendOrigin: APPROVED_FRONTEND_ORIGIN,
    backendOrigin: APPROVED_BACKEND_ORIGIN,
    cdpEndpoint: APPROVED_CDP_ENDPOINT,
    timeoutMs: DEFAULT_ARM_TIMEOUT_MS,
  };
  const seen = new Set();

  const readValue = (index, flag) => {
    if (seen.has(flag)) {
      throw new Error(`Duplicate flag ${flag} is not allowed.`);
    }
    seen.add(flag);
    if (index + 1 >= argv.length || argv[index + 1].startsWith('--')) {
      throw new Error(`Missing value for ${flag}.`);
    }
    return argv[index + 1];
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--arm') {
      if (seen.has(token)) throw new Error('Duplicate flag --arm is not allowed.');
      seen.add(token);
      raw.arm = true;
    } else if (token === '--authorize-synthetic-test') {
      if (seen.has(token)) {
        throw new Error('Duplicate flag --authorize-synthetic-test is not allowed.');
      }
      seen.add(token);
      raw.authorizeSyntheticTest = true;
    } else if (token === '--require-keyed') {
      if (seen.has(token)) {
        throw new Error('Duplicate flag --require-keyed is not allowed.');
      }
      seen.add(token);
      raw.requireKeyed = true;
    } else if (token === '--operation') {
      raw.operation = readValue(i, token);
      i += 1;
    } else if (token === '--appointment-id') {
      raw.appointmentId = readValue(i, token);
      i += 1;
    } else if (token === '--fault') {
      raw.faultMode = readValue(i, token);
      i += 1;
    } else if (token === '--frontend-origin') {
      raw.frontendOrigin = readValue(i, token);
      i += 1;
    } else if (token === '--backend-origin') {
      raw.backendOrigin = readValue(i, token);
      i += 1;
    } else if (token === '--cdp-endpoint') {
      raw.cdpEndpoint = readValue(i, token);
      i += 1;
    } else if (token === '--timeout-ms') {
      raw.timeoutMs = readValue(i, token);
      i += 1;
    } else {
      const error = new Error('UNSUPPORTED_ARGUMENT');
      error.code = 'UNSUPPORTED_ARGUMENT';
      throw error;
    }
  }

  return validateArmConfig(raw);
}

export function selectLocalTab(targets, {
  frontendOrigin = APPROVED_FRONTEND_ORIGIN,
  cdpEndpoint = APPROVED_CDP_ENDPOINT,
} = {}) {
  const safeFrontend = validateEndpointOrigin(
    frontendOrigin,
    APPROVED_FRONTEND_ORIGIN,
    'Frontend origin'
  );
  const safeCdp = new URL(
    validateEndpointOrigin(cdpEndpoint, APPROVED_CDP_ENDPOINT, 'CDP endpoint')
  );

  if (!Array.isArray(targets)) {
    throw new Error('Approved local browser target list is required.');
  }

  const expectedUrl = `${safeFrontend}${APPOINTMENT_SURFACE_PATH}`;
  const matches = targets.filter(
    (target) => target?.type === 'page' && target?.url === expectedUrl
  );
  if (matches.length !== 1) {
    throw new Error('Exactly one approved local /appointments tab is required.');
  }

  let socketUrl;
  try {
    socketUrl = new URL(matches[0].webSocketDebuggerUrl);
  } catch {
    throw new Error('DevTools WebSocket URL is missing or malformed.');
  }

  if (
    socketUrl.protocol !== 'ws:' ||
    socketUrl.hostname !== safeCdp.hostname ||
    socketUrl.port !== safeCdp.port ||
    !/^\/devtools\/page\/[A-Za-z0-9_-]+$/.test(socketUrl.pathname) ||
    socketUrl.search ||
    socketUrl.hash ||
    socketUrl.username ||
    socketUrl.password
  ) {
    throw new Error('DevTools socket is outside the approved loopback target.');
  }
  return socketUrl.href;
}

export function expectedMutationPath(operation, appointmentId) {
  if (!Object.hasOwn(OPERATIONS, operation)) {
    throw new Error('Unsupported operation.');
  }
  const safeId = parseAppointmentId(appointmentId);
  return `/appointments/${safeId}/${operation}`;
}

export function requestPattern(config) {
  const safe = validateArmConfig(config);
  const path = expectedMutationPath(safe.operation, safe.appointmentId);
  return {
    urlPattern: `${safe.backendOrigin}${path}`,
    requestStage: 'Response',
  };
}

export function responseMatches(event, config) {
  if (!event || typeof event !== 'object') return false;
  if (!Number.isInteger(event.responseStatusCode) || event.responseStatusCode !== 200) {
    return false;
  }
  if (event.responseErrorReason) {
    return false;
  }
  if (event.request?.method !== 'POST') {
    return false;
  }

  let url;
  try {
    url = new URL(event.request.url);
  } catch {
    return false;
  }

  if (url.origin !== config.backendOrigin || url.search || url.hash) {
    return false;
  }

  const targetPath = expectedMutationPath(config.operation, config.appointmentId);
  if (url.pathname !== targetPath) {
    return false;
  }

  if (config.requireKeyed) {
    const key = readCdpHeader(event.request.headers, 'idempotency-key');
    const replayed = readCdpHeader(event.responseHeaders, 'idempotency-replayed');
    const cacheControl = readCdpHeader(event.responseHeaders, 'cache-control');
    if (
      !CANONICAL_UUID_V4_RE.test(key || '') ||
      replayed?.trim().toLowerCase() !== 'false' ||
      !cacheControl?.toLowerCase().includes('no-store')
    ) {
      return false;
    }
  }

  return true;
}

function encodeAsciiBase64(text) {
  return btoa(text);
}

export function buildFaultCommand(requestId, faultMode, frontendOrigin) {
  const corsHeaders = [
    { name: 'Content-Type', value: 'application/json' },
    { name: 'Cache-Control', value: 'no-store' },
    { name: 'Access-Control-Allow-Origin', value: frontendOrigin },
    { name: 'Access-Control-Allow-Credentials', value: 'true' },
    { name: 'Vary', value: 'Origin' },
  ];

  switch (faultMode) {
    case FAULT_MODES.response_loss:
      return ['Fetch.failRequest', { requestId, errorReason: 'Failed' }];
    case FAULT_MODES.timeout:
      return ['Fetch.failRequest', { requestId, errorReason: 'TimedOut' }];
    case FAULT_MODES.malformed_200:
      return [
        'Fetch.fulfillRequest',
        {
          requestId,
          responseCode: 200,
          responseHeaders: corsHeaders,
          body: encodeAsciiBase64('{}'),
        },
      ];
    case FAULT_MODES.server_500:
      return [
        'Fetch.fulfillRequest',
        {
          requestId,
          responseCode: 500,
          responseHeaders: corsHeaders,
          body: encodeAsciiBase64(
            '{"detail":"Simulated post-success server error."}'
          ),
        },
      ];
    case FAULT_MODES.server_503:
      return [
        'Fetch.fulfillRequest',
        {
          requestId,
          responseCode: 503,
          responseHeaders: corsHeaders,
          body: encodeAsciiBase64(
            '{"detail":"Simulated post-success upstream unavailable."}'
          ),
        },
      ];
    default:
      throw new Error('Unsupported fault mode.');
  }
}

function createCodedError(code, message) {
  const err = new Error(message || code);
  err.code = code;
  return err;
}

function safeCloseSocket(socket) {
  if (!socket || typeof socket.close !== 'function') return;
  try {
    socket.close();
  } catch {
    // Ignore close errors during teardown.
  }
}

function isSocketClosed(socket) {
  return Boolean(socket && (socket.readyState === 3 || socket.closed === true));
}

function attachLateDisposalListeners(socket) {
  if (!socket || typeof socket.addEventListener !== 'function' || isSocketClosed(socket)) {
    return;
  }

  let cleaned = false;
  const cleanupLate = () => {
    if (cleaned) return;
    cleaned = true;
    detachListener(socket, 'open', handleLateOpen);
    detachListener(socket, 'error', handleLateError);
    detachListener(socket, 'close', handleLateClose);
  };

  const disposeLater = () => {
    if (!isSocketClosed(socket)) {
      safeCloseSocket(socket);
    }
    if (isSocketClosed(socket)) {
      cleanupLate();
    }
  };

  const handleLateOpen = () => {
    disposeLater();
  };

  const handleLateError = () => {
    disposeLater();
  };

  const handleLateClose = () => {
    cleanupLate();
  };

  socket.addEventListener('open', handleLateOpen);
  socket.addEventListener('error', handleLateError);
  socket.addEventListener('close', handleLateClose);
}

function abandonConnectingSocket(socket) {
  if (!socket || isSocketClosed(socket)) return;
  safeCloseSocket(socket);
  if (!isSocketClosed(socket)) {
    attachLateDisposalListeners(socket);
  }
}

function detachListener(target, eventName, listener) {
  if (target && typeof target.removeEventListener === 'function' && listener) {
    target.removeEventListener(eventName, listener);
  }
}

function raceWithDeadlineAndAbort(
  promise,
  {
    deadlineAt,
    signal,
    timeoutCode,
    nowFn,
    setTimeoutFn,
    clearTimeoutFn,
    onTimeout,
    onAbort,
  }
) {
  const guarded = Promise.resolve(promise);
  guarded.catch(() => {});

  if (signal?.aborted) {
    onAbort?.();
    return Promise.reject(createCodedError('ABORTED', 'ABORTED'));
  }

  const remainingMs = deadlineAt - nowFn();
  if (remainingMs <= 0) {
    onTimeout?.();
    return Promise.reject(createCodedError(timeoutCode, timeoutCode));
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    let timerId = null;

    const cleanup = () => {
      if (timerId !== null) {
        clearTimeoutFn(timerId);
        timerId = null;
      }
      detachListener(signal, 'abort', handleAbort);
    };

    const finishReject = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const handleAbort = () => {
      onAbort?.();
      finishReject(createCodedError('ABORTED', 'ABORTED'));
    };

    timerId = setTimeoutFn(() => {
      timerId = null;
      onTimeout?.();
      finishReject(createCodedError(timeoutCode, timeoutCode));
    }, remainingMs);

    if (signal && typeof signal.addEventListener === 'function') {
      signal.addEventListener('abort', handleAbort, { once: true });
    }

    guarded.then(
      (value) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(value);
      },
      (error) => {
        finishReject(error);
      }
    );
  });
}

export class AppointmentResponseLossController {
  constructor({ config, send }) {
    this.config = validateArmConfig(config);
    if (typeof send !== 'function') {
      throw new Error('CDP sender function is required.');
    }
    this.send = send;
    this.state = 'disarmed';
    this.faultAttempted = false;
    this.interceptionCount = 0;
    this.pausedRequestIds = new Set();
  }

  arm() {
    if (this.faultAttempted) {
      throw new Error('One-shot controller cannot be re-armed after a fault attempt.');
    }
    if (this.state !== 'disarmed') {
      throw new Error('Controller must be disarmed before arming.');
    }
    this.state = 'armed';
  }

  reset() {
    this.state = 'disarmed';
  }

  async releasePausedRequests({
    deadlineAt,
    nowFn = Date.now,
    maxCommandTimeoutMs = DEFAULT_CDP_COMMAND_TIMEOUT_MS,
    ...sendOptions
  } = {}) {
    const pendingIds = Array.from(this.pausedRequestIds);
    let releasedAll = true;
    for (const requestId of pendingIds) {
      const perRequestOptions = { ...sendOptions };
      if (Number.isFinite(deadlineAt)) {
        const remainingMs = deadlineAt - nowFn();
        if (remainingMs <= 0) {
          releasedAll = false;
          break;
        }
        perRequestOptions.timeoutMs = Number.isFinite(maxCommandTimeoutMs)
          ? Math.min(maxCommandTimeoutMs, remainingMs)
          : remainingMs;
      }

      try {
        await this.send('Fetch.continueRequest', { requestId }, perRequestOptions);
        this.pausedRequestIds.delete(requestId);
      } catch (error) {
        releasedAll = false;
        if (error?.code === 'CONNECTION_CLOSED') {
          break;
        }
      }
    }
    return {
      releasedAll,
      remainingCount: this.pausedRequestIds.size,
    };
  }

  async handlePaused(event, sendOptions = {}) {
    const requestId = event?.requestId;
    if (typeof requestId !== 'string' || !requestId) {
      throw new Error('Paused request ID is required.');
    }

    this.pausedRequestIds.add(requestId);

    if (
      this.state !== 'armed' ||
      this.faultAttempted ||
      !responseMatches(event, this.config)
    ) {
      await this.send('Fetch.continueRequest', { requestId }, sendOptions);
      this.pausedRequestIds.delete(requestId);
      return { action: 'continued' };
    }

    // Claim one-shot ownership synchronously before any await to guard concurrent events.
    this.state = 'failing';
    this.faultAttempted = true;
    const [method, params] = buildFaultCommand(
      requestId,
      this.config.faultMode,
      this.config.frontendOrigin
    );

    try {
      await this.send(method, params, sendOptions);
      this.pausedRequestIds.delete(requestId);
      this.interceptionCount += 1;
      this.state = 'fired';
      return {
        action: 'faulted',
        faultMode: this.config.faultMode,
        operation: this.config.operation,
        appointmentId: this.config.appointmentId,
      };
    } catch (error) {
      this.state = 'disarmed';
      if (error?.code !== 'CDP_COMMAND_TIMED_OUT' && error?.code !== 'ABORTED') {
        try {
          await this.send('Fetch.continueRequest', { requestId }, sendOptions);
          this.pausedRequestIds.delete(requestId);
        } catch {
          // Leave requestId tracked so teardown knows continuation could not be confirmed.
        }
      }
      throw error;
    }
  }
}

class CdpSession {
  constructor(
    socket,
    {
      setTimeoutFn = globalThis.setTimeout,
      clearTimeoutFn = globalThis.clearTimeout,
      defaultCommandTimeoutMs = DEFAULT_CDP_COMMAND_TIMEOUT_MS,
    } = {}
  ) {
    this.socket = socket;
    this.setTimeoutFn = setTimeoutFn;
    this.clearTimeoutFn = clearTimeoutFn;
    this.defaultCommandTimeoutMs = defaultCommandTimeoutMs;
    this.nextId = 1;
    this.pending = new Map();
    this.onPaused = null;
    this.onClosed = null;
    this.closed = false;
    this.disposed = false;

    this.handleMessage = (event) => {
      if (this.disposed) return;
      let message;
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }

      if (message.id && this.pending.has(message.id)) {
        const pending = this.pending.get(message.id);
        this.pending.delete(message.id);
        pending.cleanup();
        if (message.error) {
          pending.reject(createCodedError('CDP_COMMAND_FAILED', 'DevTools command failed.'));
        } else {
          pending.resolve(message.result);
        }
      } else if (message.method === 'Fetch.requestPaused' && this.onPaused) {
        void this.onPaused(message.params);
      }
    };

    this.handleClose = () => {
      if (this.closed) return;
      this.closed = true;
      this.rejectAllPending(createCodedError('CONNECTION_CLOSED', 'CONNECTION_CLOSED'));
      if (!this.disposed) {
        this.onClosed?.();
      }
    };

    this.handleError = () => {
      if (this.closed) return;
      this.closed = true;
      this.rejectAllPending(createCodedError('CONNECTION_CLOSED', 'CONNECTION_CLOSED'));
      if (!this.disposed) {
        this.onClosed?.();
      }
    };

    socket.addEventListener('message', this.handleMessage);
    socket.addEventListener('close', this.handleClose);
    socket.addEventListener('error', this.handleError);
  }

  rejectAllPending(error) {
    for (const pending of this.pending.values()) {
      pending.cleanup();
      pending.reject(error);
    }
    this.pending.clear();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.rejectAllPending(createCodedError('CONNECTION_CLOSED', 'CONNECTION_CLOSED'));
    detachListener(this.socket, 'message', this.handleMessage);
    detachListener(this.socket, 'close', this.handleClose);
    detachListener(this.socket, 'error', this.handleError);
    this.onPaused = null;
    this.onClosed = null;
  }

  send(method, params = {}, { timeoutMs = this.defaultCommandTimeoutMs, signal } = {}) {
    if (this.disposed || this.closed) {
      return Promise.reject(createCodedError('CONNECTION_CLOSED', 'CONNECTION_CLOSED'));
    }
    if (signal?.aborted) {
      return Promise.reject(createCodedError('ABORTED', 'ABORTED'));
    }
    const boundedMs = Math.min(timeoutMs, this.defaultCommandTimeoutMs);
    if (!Number.isFinite(boundedMs) || boundedMs <= 0) {
      return Promise.reject(
        createCodedError('CDP_COMMAND_TIMED_OUT', 'CDP_COMMAND_TIMED_OUT')
      );
    }

    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      let timerId = null;

      const onAbort = () => {
        if (!this.pending.has(id)) return;
        this.pending.delete(id);
        cleanup();
        reject(createCodedError('ABORTED', 'ABORTED'));
      };

      const cleanup = () => {
        if (timerId !== null) {
          this.clearTimeoutFn(timerId);
          timerId = null;
        }
        detachListener(signal, 'abort', onAbort);
      };

      timerId = this.setTimeoutFn(() => {
        timerId = null;
        if (!this.pending.has(id)) return;
        this.pending.delete(id);
        cleanup();
        reject(createCodedError('CDP_COMMAND_TIMED_OUT', 'CDP_COMMAND_TIMED_OUT'));
      }, boundedMs);

      if (signal && typeof signal.addEventListener === 'function') {
        signal.addEventListener('abort', onAbort, { once: true });
      }

      this.pending.set(id, { resolve, reject, cleanup });
      try {
        this.socket.send(JSON.stringify({ id, method, params }));
      } catch {
        this.pending.delete(id);
        cleanup();
        reject(createCodedError('CDP_COMMAND_FAILED', 'DevTools command could not be sent.'));
      }
    });
  }
}

export function openBoundedSocket(
  socketUrl,
  {
    signal,
    timeoutMs,
    WebSocketImpl = WebSocket,
    setTimeoutFn = globalThis.setTimeout,
    clearTimeoutFn = globalThis.clearTimeout,
  } = {}
) {
  if (signal?.aborted) {
    return Promise.reject(createCodedError('ABORTED', 'ABORTED'));
  }
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    return Promise.reject(createCodedError('HANDSHAKE_TIMED_OUT', 'HANDSHAKE_TIMED_OUT'));
  }

  return new Promise((resolve, reject) => {
    let socket;
    try {
      socket = new WebSocketImpl(socketUrl);
    } catch {
      reject(createCodedError('HANDSHAKE_ERROR', 'Could not connect to local DevTools.'));
      return;
    }

    let settled = false;
    let timerId = null;

    const cleanup = () => {
      if (timerId !== null) {
        clearTimeoutFn(timerId);
        timerId = null;
      }
      detachListener(socket, 'open', handleOpen);
      detachListener(socket, 'error', handleError);
      detachListener(socket, 'close', handleClose);
      detachListener(signal, 'abort', handleAbort);
    };

    const handleOpen = () => {
      if (settled) {
        safeCloseSocket(socket);
        return;
      }
      settled = true;
      cleanup();
      resolve(socket);
    };

    const handleError = () => {
      if (settled) return;
      settled = true;
      cleanup();
      abandonConnectingSocket(socket);
      reject(createCodedError('HANDSHAKE_ERROR', 'Could not connect to local DevTools.'));
    };

    const handleClose = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(createCodedError('HANDSHAKE_CLOSED', 'DevTools socket closed before opening.'));
    };

    const handleAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      abandonConnectingSocket(socket);
      reject(createCodedError('ABORTED', 'ABORTED'));
    };

    const handleTimeout = () => {
      timerId = null;
      if (settled) return;
      settled = true;
      cleanup();
      abandonConnectingSocket(socket);
      reject(createCodedError('HANDSHAKE_TIMED_OUT', 'HANDSHAKE_TIMED_OUT'));
    };

    if (socket.readyState === 1) {
      settled = true;
      resolve(socket);
      return;
    }

    timerId = setTimeoutFn(handleTimeout, timeoutMs);
    socket.addEventListener('open', handleOpen, { once: true });
    socket.addEventListener('error', handleError, { once: true });
    socket.addEventListener('close', handleClose, { once: true });
    if (signal && typeof signal.addEventListener === 'function') {
      signal.addEventListener('abort', handleAbort, { once: true });
    }
  });
}

function formatSummary({
  config,
  matchResult,
  interceptionCount,
  disarmResult,
  errorClassification = null,
}) {
  return {
    simulated: true,
    note: 'Simulated response-stage interception only; not genuine transport failure or database ownership proof.',
    operation: config.operation,
    appointmentId: config.appointmentId,
    faultMode: config.faultMode,
    matchResult,
    interceptionCount,
    disarmResult,
    errorClassification,
  };
}

function classifyError(error, fallbackCode) {
  if (SAFE_ERROR_CLASSIFICATIONS.has(error?.code)) {
    return error.code;
  }
  if (error?.message === 'CONNECTION_CLOSED') return 'CONNECTION_CLOSED';
  if (error?.message === 'ABORTED') return 'ABORTED';
  return fallbackCode;
}

export async function run(
  argv,
  {
    fetchFn = fetch,
    openSocketFn,
    WebSocketImpl = WebSocket,
    output = console.log,
    signal,
    nowFn = Date.now,
    setTimeoutFn = globalThis.setTimeout,
    clearTimeoutFn = globalThis.clearTimeout,
    commandTimeoutMs = DEFAULT_CDP_COMMAND_TIMEOUT_MS,
    cleanupGraceMs = CLEANUP_GRACE_MS,
    handlerDrainGraceMs = HANDLER_DRAIN_GRACE_MS,
  } = {}
) {
  const config = parseArguments(argv);
  const startTime = nowFn();
  const activeDeadlineAt = startTime + config.timeoutMs;

  if (signal?.aborted) {
    const summary = formatSummary({
      config,
      matchResult: 'aborted',
      interceptionCount: 0,
      disarmResult: 'not_armed',
    });
    output(JSON.stringify(summary));
    return summary;
  }

  let socket = null;
  let session = null;
  let controller = null;
  let socketOpen = false;
  let fetchEnableSent = false;
  let armedTimerId = null;
  let abortArmedListener = null;

  let matchResult = 'error';
  let errorClassification = null;
  let disarmResult = 'not_armed';
  let caughtError = null;
  let phaseFailureCode = 'TARGET_DISCOVERY_FAILED';

  const inFlightHandlers = new Set();

  try {
    // Phase 1: Bounded target discovery (fetch + body parse)
    const fetchAbort = new AbortController();
    const relayAbort = () => fetchAbort.abort();
    if (signal && typeof signal.addEventListener === 'function') {
      signal.addEventListener('abort', relayAbort, { once: true });
    }

    let response;
    let targets;
    try {
      try {
        response = await raceWithDeadlineAndAbort(
          fetchFn(`${config.cdpEndpoint}/json/list`, { signal: fetchAbort.signal }),
          {
            deadlineAt: activeDeadlineAt,
            signal,
            timeoutCode: 'TARGET_DISCOVERY_TIMED_OUT',
            nowFn,
            setTimeoutFn,
            clearTimeoutFn,
            onTimeout: relayAbort,
            onAbort: relayAbort,
          }
        );
      } catch (err) {
        const code = classifyError(err, 'TARGET_DISCOVERY_FAILED');
        throw createCodedError(code, code);
      }

      if (!response?.ok) {
        throw createCodedError('TARGET_LISTING_FAILED', 'Local DevTools target listing failed.');
      }

      try {
        targets = await raceWithDeadlineAndAbort(response.json(), {
          deadlineAt: activeDeadlineAt,
          signal,
          timeoutCode: 'TARGET_DISCOVERY_TIMED_OUT',
          nowFn,
          setTimeoutFn,
          clearTimeoutFn,
          onTimeout: relayAbort,
          onAbort: relayAbort,
        });
      } catch (err) {
        const code = classifyError(err, 'TARGET_DISCOVERY_INVALID_JSON');
        throw createCodedError(code, code);
      }
    } finally {
      detachListener(signal, 'abort', relayAbort);
    }

    let socketUrl;
    try {
      socketUrl = selectLocalTab(targets, {
        frontendOrigin: config.frontendOrigin,
        cdpEndpoint: config.cdpEndpoint,
      });
    } catch {
      throw createCodedError('INVALID_TARGET', 'INVALID_TARGET');
    }

    // Phase 2: Bounded WebSocket handshake
    phaseFailureCode = 'HANDSHAKE_ERROR';
    const remainingForHandshake = activeDeadlineAt - nowFn();
    if (signal?.aborted) {
      throw createCodedError('ABORTED', 'ABORTED');
    }
    if (remainingForHandshake <= 0) {
      throw createCodedError('OVERALL_DEADLINE_EXCEEDED', 'OVERALL_DEADLINE_EXCEEDED');
    }

    if (typeof openSocketFn === 'function') {
      let handshakeCanceled = false;
      const socketPromise = Promise.resolve(
        openSocketFn(socketUrl, { signal, timeoutMs: remainingForHandshake })
      );
      socketPromise.then(
        (lateSocket) => {
          if (handshakeCanceled) {
            abandonConnectingSocket(lateSocket);
          }
        },
        () => {}
      );
      try {
        socket = await raceWithDeadlineAndAbort(socketPromise, {
          deadlineAt: activeDeadlineAt,
          signal,
          timeoutCode: 'HANDSHAKE_TIMED_OUT',
          nowFn,
          setTimeoutFn,
          clearTimeoutFn,
          onTimeout: () => {
            handshakeCanceled = true;
          },
          onAbort: () => {
            handshakeCanceled = true;
          },
        });
      } catch (err) {
        handshakeCanceled = true;
        const code = classifyError(err, 'HANDSHAKE_ERROR');
        throw createCodedError(code, code);
      }
    } else {
      socket = await openBoundedSocket(socketUrl, {
        signal,
        timeoutMs: remainingForHandshake,
        WebSocketImpl,
        setTimeoutFn,
        clearTimeoutFn,
      });
    }

    // Check cancellation/deadline immediately after handshake before arming session
    if (signal?.aborted) {
      safeCloseSocket(socket);
      socket = null;
      throw createCodedError('ABORTED', 'ABORTED');
    }
    if (activeDeadlineAt - nowFn() <= 0) {
      safeCloseSocket(socket);
      socket = null;
      throw createCodedError('OVERALL_DEADLINE_EXCEEDED', 'OVERALL_DEADLINE_EXCEEDED');
    }

    socketOpen = true;
    session = new CdpSession(socket, {
      setTimeoutFn,
      clearTimeoutFn,
      defaultCommandTimeoutMs: commandTimeoutMs,
    });
    controller = new AppointmentResponseLossController({
      config,
      send: (method, params, opts) => session.send(method, params, opts),
    });

    let resolveOutcome;
    let rejectOutcome;
    const outcome = new Promise((resolve, reject) => {
      resolveOutcome = resolve;
      rejectOutcome = reject;
    });
    outcome.catch(() => {});

    session.onPaused = (event) => {
      const task = (async () => {
        try {
          const remainingForFault = activeDeadlineAt - nowFn();
          const res = await controller.handlePaused(event, {
            timeoutMs: Math.min(commandTimeoutMs, Math.max(0, remainingForFault)),
            signal,
          });
          if (res.action === 'faulted') {
            resolveOutcome('matched');
          }
        } catch (err) {
          const code = classifyError(err, 'CDP_COMMAND_FAILED');
          rejectOutcome(createCodedError(code, code));
        }
      })();
      inFlightHandlers.add(task);
      void task.finally(() => inFlightHandlers.delete(task));
    };

    session.onClosed = () => {
      socketOpen = false;
      rejectOutcome(createCodedError('CONNECTION_CLOSED', 'CONNECTION_CLOSED'));
    };

    // Phase 3: Bounded Fetch.enable setup
    phaseFailureCode = 'CDP_COMMAND_FAILED';
    const remainingForEnable = activeDeadlineAt - nowFn();
    if (remainingForEnable <= 0) {
      throw createCodedError('OVERALL_DEADLINE_EXCEEDED', 'OVERALL_DEADLINE_EXCEEDED');
    }

    fetchEnableSent = true;
    await session.send(
      'Fetch.enable',
      { patterns: [requestPattern(config)] },
      { timeoutMs: Math.min(commandTimeoutMs, remainingForEnable), signal }
    );

    // Phase 4: Re-verify cancellation & deadline before arming
    if (signal?.aborted) {
      throw createCodedError('ABORTED', 'ABORTED');
    }
    const remainingForWait = activeDeadlineAt - nowFn();
    if (remainingForWait <= 0) {
      throw createCodedError('OVERALL_DEADLINE_EXCEEDED', 'OVERALL_DEADLINE_EXCEEDED');
    }

    controller.arm();
    output(
      JSON.stringify({
        status: 'armed',
        simulated: true,
        operation: config.operation,
        appointmentId: config.appointmentId,
        faultMode: config.faultMode,
        timeoutMs: config.timeoutMs,
      })
    );

    const timed = new Promise((resolve) => {
      armedTimerId = setTimeoutFn(() => {
        armedTimerId = null;
        if (controller.faultAttempted && controller.state === 'failing') {
          resolve('fault_deadline_exceeded');
        } else {
          resolve('timed_out');
        }
      }, remainingForWait);
    });

    const aborted = new Promise((resolve) => {
      if (signal?.aborted) {
        resolve('aborted');
        return;
      }
      abortArmedListener = () => resolve('aborted');
      if (signal && typeof signal.addEventListener === 'function') {
        signal.addEventListener('abort', abortArmedListener, { once: true });
      }
    });

    const raceOutcome = await Promise.race([outcome, timed, aborted]);
    if (raceOutcome === 'fault_deadline_exceeded') {
      throw createCodedError('CDP_COMMAND_TIMED_OUT', 'CDP_COMMAND_TIMED_OUT');
    }
    matchResult = raceOutcome;
  } catch (error) {
    const code = classifyError(error, phaseFailureCode);
    if (code === 'ABORTED') {
      matchResult = 'aborted';
      errorClassification = null;
    } else {
      caughtError = createCodedError(code, code);
      matchResult = 'error';
      errorClassification = code;
    }
  } finally {
    if (armedTimerId !== null) {
      clearTimeoutFn(armedTimerId);
      armedTimerId = null;
    }
    detachListener(signal, 'abort', abortArmedListener);
    abortArmedListener = null;

    controller?.reset();

    const cleanupDeadlineAt = nowFn() + cleanupGraceMs;

    if (inFlightHandlers.size > 0) {
      const drainMs = Math.min(handlerDrainGraceMs, Math.max(0, cleanupDeadlineAt - nowFn()));
      if (drainMs > 0) {
        let drainTimer = null;
        await Promise.race([
          Promise.allSettled(Array.from(inFlightHandlers)),
          new Promise((resolve) => {
            drainTimer = setTimeoutFn(resolve, drainMs);
          }),
        ]);
        if (drainTimer !== null) {
          clearTimeoutFn(drainTimer);
        }
      }
    }

    if (!fetchEnableSent) {
      disarmResult = 'not_armed';
    } else if (!socketOpen || !session || session.closed) {
      disarmResult = 'cleanup_uncertain_socket_closed';
    } else {
      let releaseResult = {
        releasedAll: controller ? controller.pausedRequestIds.size === 0 : true,
        remainingCount: controller ? controller.pausedRequestIds.size : 0,
      };
      if (controller && controller.pausedRequestIds.size > 0) {
        if (cleanupDeadlineAt - nowFn() > 0) {
          releaseResult = await controller.releasePausedRequests({
            deadlineAt: cleanupDeadlineAt,
            nowFn,
            maxCommandTimeoutMs: commandTimeoutMs,
          });
        } else {
          releaseResult = {
            releasedAll: false,
            remainingCount: controller.pausedRequestIds.size,
          };
        }
      }

      let disableOk = false;
      const disableBudget = Math.max(0, cleanupDeadlineAt - nowFn());
      if (socketOpen && !session.closed && disableBudget > 0) {
        try {
          await session.send(
            'Fetch.disable',
            {},
            { timeoutMs: Math.min(commandTimeoutMs, disableBudget) }
          );
          disableOk = true;
        } catch {
          disableOk = false;
        }
      }

      if (!releaseResult.releasedAll || (controller && controller.pausedRequestIds.size > 0)) {
        disarmResult = 'cleanup_uncertain_release_failed';
      } else if (!socketOpen || session.closed) {
        disarmResult = 'cleanup_uncertain_socket_closed';
      } else if (!disableOk) {
        disarmResult = 'cleanup_uncertain_disable_failed';
      } else {
        disarmResult = 'disarmed_and_disabled';
      }
    }

    session?.dispose();
    abandonConnectingSocket(socket);
  }

  const summary = formatSummary({
    config,
    matchResult,
    interceptionCount: controller ? controller.interceptionCount : 0,
    disarmResult,
    errorClassification,
  });
  output(JSON.stringify(summary));

  if (caughtError) {
    caughtError.summary = summary;
    throw caughtError;
  }

  return summary;
}
