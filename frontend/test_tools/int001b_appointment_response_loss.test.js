import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  APPROVED_BACKEND_ORIGIN,
  APPROVED_CDP_ENDPOINT,
  APPROVED_FRONTEND_ORIGIN,
  AppointmentResponseLossController,
  FAULT_MODES,
  OPERATIONS,
  openBoundedSocket,
  parseArguments,
  requestPattern,
  redactedCliFailure,
  responseMatches,
  run,
  selectLocalTab,
} from './int001b_appointment_response_loss.js';

test('CLI errors redact unsupported and invalid synthetic arguments without contacting CDP', () => {
  const sentinel = 'SYNTHETIC_PRIVATE_SENTINEL_7f39';
  const cli = fileURLToPath(new URL('./int001b_appointment_response_loss_cli.js', import.meta.url));
  for (const args of [
    ['--arm', '--authorize-synthetic-test', `--${sentinel}`],
    baseArgs({ appointmentId: sentinel }),
    baseArgs({ cdpEndpoint: `http://${sentinel}:9223` }),
  ]) {
    const result = spawnSync(process.execPath, [cli, ...args], {
      encoding: 'utf8', timeout: 5000,
    });
    assert.equal(result.status, 1);
    assert.equal(result.error, undefined);
    assert.equal((result.stdout + result.stderr).includes(sentinel), false);
    assert.equal(result.stdout, '');
    const output = JSON.parse(result.stderr.trim());
    assert.equal(output.simulated, true);
    assert.equal(output.matchResult, 'error');
    assert.equal(output.interceptionCount, 0);
    assert.equal(output.disarmResult, 'not_armed');
  }
  assert.equal(
    JSON.parse(spawnSync(process.execPath, [cli, '--arm', '--authorize-synthetic-test',
      `--${sentinel}`], { encoding: 'utf8', timeout: 5000 }).stderr).errorClassification,
    'UNSUPPORTED_ARGUMENT'
  );
});

test('CLI failure serializer allowlists codes and cleanup status', () => {
  const sentinel = 'SYNTHETIC_PRIVATE_SENTINEL_7f39';
  const unknown = redactedCliFailure({
    code: sentinel, message: sentinel,
    summary: { disarmResult: sentinel, note: sentinel, operation: sentinel },
  });
  assert.equal(JSON.stringify(unknown).includes(sentinel), false);
  assert.deepEqual(unknown, {
    simulated: true, matchResult: 'error', interceptionCount: 0,
    disarmResult: 'cleanup_uncertain_unknown', errorClassification: 'INVALID_OR_FAILED_RUN',
  });
  for (const disarmResult of [
    'cleanup_uncertain_release_failed', 'cleanup_uncertain_disable_failed',
    'cleanup_uncertain_socket_closed', 'disarmed_and_disabled',
  ]) {
    const safe = redactedCliFailure({
      code: 'CDP_COMMAND_TIMED_OUT', message: sentinel,
      summary: { disarmResult, note: sentinel },
    });
    assert.equal(safe.errorClassification, 'CDP_COMMAND_TIMED_OUT');
    assert.equal(safe.disarmResult, disarmResult);
    assert.equal(JSON.stringify(safe).includes(sentinel), false);
  }
});

const SYNTHETIC_APP_ID = 1500000042;
const FOREIGN_APP_ID = 1500000099;
const TAB = {
  type: 'page',
  url: `${APPROVED_FRONTEND_ORIGIN}/appointments`,
  webSocketDebuggerUrl: 'ws://127.0.0.1:9223/devtools/page/int001b-1',
};

function baseArgs(overrides = {}) {
  const map = {
    operation: 'cancel',
    appointmentId: String(SYNTHETIC_APP_ID),
    fault: 'response_loss',
    frontendOrigin: APPROVED_FRONTEND_ORIGIN,
    backendOrigin: APPROVED_BACKEND_ORIGIN,
    cdpEndpoint: APPROVED_CDP_ENDPOINT,
    timeoutMs: '120000',
    ...overrides,
  };
  return [
    '--arm',
    '--authorize-synthetic-test',
    '--operation',
    map.operation,
    '--appointment-id',
    map.appointmentId,
    '--fault',
    map.fault,
    '--frontend-origin',
    map.frontendOrigin,
    '--backend-origin',
    map.backendOrigin,
    '--cdp-endpoint',
    map.cdpEndpoint,
    '--timeout-ms',
    map.timeoutMs,
  ];
}

function pausedEvent(options = {}) {
  const {
    id = 'req-1',
    method = 'POST',
    url = `${APPROVED_BACKEND_ORIGIN}/appointments/${SYNTHETIC_APP_ID}/cancel`,
    errorReason = undefined,
  } = options;
  const status = Object.hasOwn(options, 'status') ? options.status : 200;
  return {
    requestId: id,
    request: {
      method,
      url,
      headers: {
        Authorization: 'Bearer secret-bearer-must-never-appear',
        Cookie: 'session=secret-cookie-must-never-appear',
        'Content-Type': 'application/json',
      },
      postData: '{"appointment_date":"2099-12-02","time_slot":"11:00 AM","clinical_note":"sensitive"}',
    },
    ...(status !== undefined ? { responseStatusCode: status } : {}),
    ...(errorReason ? { responseErrorReason: errorReason } : {}),
    responseHeaders: [{ name: 'Content-Type', value: 'application/json' }],
  };
}

test('requires explicit arming, synthetic-test authorization, and rejects invalid arguments', async () => {
  let networkTouched = false;
  await assert.rejects(
    run([], { fetchFn: () => { networkTouched = true; } }),
    /Explicit --arm/
  );
  assert.equal(networkTouched, false);

  // Missing --authorize-synthetic-test
  await assert.rejects(
    run(['--arm', '--operation', 'cancel', '--appointment-id', '18', '--fault', 'response_loss']),
    /authorize-synthetic-test/
  );

  // Missing --arm
  assert.throws(
    () => parseArguments(['--authorize-synthetic-test', '--operation', 'cancel', '--appointment-id', '18', '--fault', 'response_loss']),
    /Explicit --arm/
  );

  // Invalid operation, appointment ID, fault mode, origins, CDP endpoint, timeout
  assert.throws(() => parseArguments(baseArgs({ operation: 'delete' })), /Supported operation/);
  assert.throws(() => parseArguments(baseArgs({ operation: 'conversation_create' })), /Supported operation/);
  for (const badId of ['0', '-5', '18.5', '*', '018', 'abc', '9007199254740993']) {
    assert.throws(() => parseArguments(baseArgs({ appointmentId: badId })), /positive integer/);
  }
  assert.throws(() => parseArguments(baseArgs({ fault: 'drop_db' })), /Supported fault mode/);
  assert.throws(() => parseArguments(baseArgs({ frontendOrigin: 'https://prod.example.com' })), /Frontend origin/);
  assert.throws(() => parseArguments(baseArgs({ backendOrigin: 'https://api.prod.example.com' })), /Backend origin/);
  assert.throws(() => parseArguments(baseArgs({ cdpEndpoint: 'http://192.168.1.50:9223' })), /CDP endpoint/);
  assert.throws(() => parseArguments(baseArgs({ timeoutMs: '99999999' })), /Arming duration/);
  assert.throws(() => parseArguments(baseArgs({ timeoutMs: '500' })), /Arming duration/);

  const valid = parseArguments(baseArgs({ operation: 'reschedule', fault: 'timeout' }));
  assert.equal(valid.operation, OPERATIONS.reschedule);
  assert.equal(valid.appointmentId, SYNTHETIC_APP_ID);
  assert.equal(valid.faultMode, FAULT_MODES.timeout);
});

test('selectLocalTab enforces exact local /appointments surface and loopback CDP socket', () => {
  assert.equal(selectLocalTab([TAB]), TAB.webSocketDebuggerUrl);
  assert.throws(() => selectLocalTab([]), /Exactly one/);
  assert.throws(() => selectLocalTab([TAB, TAB]), /Exactly one/);
  assert.throws(
    () => selectLocalTab([{ ...TAB, url: `${APPROVED_FRONTEND_ORIGIN}/patient/chat` }]),
    /Exactly one/
  );
  assert.throws(
    () => selectLocalTab([{ ...TAB, url: `${APPROVED_FRONTEND_ORIGIN}/appointments?x=1` }]),
    /Exactly one/
  );
  assert.throws(
    () => selectLocalTab([{ ...TAB, webSocketDebuggerUrl: 'ws://evil.example:9223/devtools/page/1' }]),
    /loopback target/
  );
  assert.throws(
    () => selectLocalTab([{ ...TAB, webSocketDebuggerUrl: 'ws://127.0.0.1:9224/devtools/page/1' }]),
    /loopback target/
  );
  assert.throws(
    () => selectLocalTab([{ ...TAB, webSocketDebuggerUrl: 'wss://127.0.0.1:9223/devtools/page/1' }]),
    /loopback target/
  );
});

test('exact request matching isolates cancel/reschedule routes without Idempotency-Key headers', () => {
  const cancelConfig = parseArguments(baseArgs({ operation: 'cancel' }));
  const rescheduleConfig = parseArguments(baseArgs({ operation: 'reschedule' }));

  assert.deepEqual(requestPattern(cancelConfig), {
    urlPattern: `${APPROVED_BACKEND_ORIGIN}/appointments/${SYNTHETIC_APP_ID}/cancel`,
    requestStage: 'Response',
  });
  assert.deepEqual(requestPattern(rescheduleConfig), {
    urlPattern: `${APPROVED_BACKEND_ORIGIN}/appointments/${SYNTHETIC_APP_ID}/reschedule`,
    requestStage: 'Response',
  });

  // Positive matches without Idempotency-Key or Idempotency-Replayed headers
  assert.equal(responseMatches(pausedEvent(), cancelConfig), true);
  assert.equal(
    responseMatches(
      pausedEvent({ url: `${APPROVED_BACKEND_ORIGIN}/appointments/${SYNTHETIC_APP_ID}/reschedule` }),
      rescheduleConfig
    ),
    true
  );

  // Non-matches: foreign ID, opposite operation, wrong HTTP method, wrong origin, query string, chat, non-200, request-stage
  const nonMatches = [
    pausedEvent({ url: `${APPROVED_BACKEND_ORIGIN}/appointments/${FOREIGN_APP_ID}/cancel` }),
    pausedEvent({ url: `${APPROVED_BACKEND_ORIGIN}/appointments/${SYNTHETIC_APP_ID}/reschedule` }),
    pausedEvent({ method: 'GET' }),
    pausedEvent({ method: 'OPTIONS' }),
    pausedEvent({ url: `http://localhost:8000/appointments/${SYNTHETIC_APP_ID}/cancel` }),
    pausedEvent({ url: `https://prod.example.com/appointments/${SYNTHETIC_APP_ID}/cancel` }),
    pausedEvent({ url: `${APPROVED_BACKEND_ORIGIN}/appointments/${SYNTHETIC_APP_ID}/cancel?retry=1` }),
    pausedEvent({ url: `${APPROVED_BACKEND_ORIGIN}/clinical-chat/conversations` }),
    pausedEvent({ url: `${APPROVED_BACKEND_ORIGIN}/appointments/my`, method: 'GET' }),
    pausedEvent({ url: `${APPROVED_BACKEND_ORIGIN}/token` }),
    pausedEvent({ status: 409 }),
    pausedEvent({ status: 500 }),
    pausedEvent({ status: undefined }), // Request-stage event has no responseStatusCode
    pausedEvent({ errorReason: 'Failed' }),
  ];

  for (const event of nonMatches) {
    assert.equal(responseMatches(event, cancelConfig), false);
  }
});

test('supports all fault modes without modifying original request or sending duplicates', async () => {
  const cases = [
    {
      fault: 'response_loss',
      expectedMethod: 'Fetch.failRequest',
      checkParams: (params) => assert.deepEqual(params, { requestId: 'req-1', errorReason: 'Failed' }),
    },
    {
      fault: 'timeout',
      expectedMethod: 'Fetch.failRequest',
      checkParams: (params) => assert.deepEqual(params, { requestId: 'req-1', errorReason: 'TimedOut' }),
    },
    {
      fault: 'malformed_200',
      expectedMethod: 'Fetch.fulfillRequest',
      checkParams: (params) => {
        assert.equal(params.responseCode, 200);
        assert.equal(atob(params.body), '{}');
        const acao = params.responseHeaders.find((h) => h.name === 'Access-Control-Allow-Origin');
        assert.equal(acao?.value, APPROVED_FRONTEND_ORIGIN);
      },
    },
    {
      fault: 'server_500',
      expectedMethod: 'Fetch.fulfillRequest',
      checkParams: (params) => {
        assert.equal(params.responseCode, 500);
        assert.match(atob(params.body), /Simulated/);
      },
    },
    {
      fault: 'server_503',
      expectedMethod: 'Fetch.fulfillRequest',
      checkParams: (params) => {
        assert.equal(params.responseCode, 503);
        const body = atob(params.body);
        assert.equal(body.includes('SCHEDULING_NOT_READY'), false);
      },
    },
  ];

  for (const item of cases) {
    const sent = [];
    const config = parseArguments(baseArgs({ fault: item.fault }));
    const controller = new AppointmentResponseLossController({
      config,
      send: async (method, params) => {
        sent.push([method, params]);
      },
    });

    // Disarmed by default
    assert.equal(controller.state, 'disarmed');
    assert.equal((await controller.handlePaused(pausedEvent())).action, 'continued');

    controller.arm();
    const original = pausedEvent();
    const snapshot = structuredClone(original);
    const result = await controller.handlePaused(original);

    assert.equal(result.action, 'faulted');
    assert.equal(controller.state, 'fired');
    assert.equal(controller.interceptionCount, 1);
    assert.deepEqual(original, snapshot);

    const faultCalls = sent.filter(([method]) => method !== 'Fetch.continueRequest');
    assert.equal(faultCalls.length, 1);
    assert.equal(faultCalls[0][0], item.expectedMethod);
    item.checkParams(faultCalls[0][1]);

    // Subsequent matching or unrelated requests continue safely
    assert.equal((await controller.handlePaused(pausedEvent({ id: 'req-2' }))).action, 'continued');
    assert.equal(
      (await controller.handlePaused(
        pausedEvent({ id: 'req-3', url: `${APPROVED_BACKEND_ORIGIN}/appointments/my`, method: 'GET' })
      )).action,
      'continued'
    );
    assert.equal(controller.interceptionCount, 1);
  }
});

test('concurrent matching CDP events are serialized so only one fault is delivered', async () => {
  const sent = [];
  let releaseFault;
  const config = parseArguments(baseArgs({ operation: 'reschedule', fault: 'response_loss' }));
  const controller = new AppointmentResponseLossController({
    config,
    send: (method, params) => {
      sent.push([method, params]);
      if (method === 'Fetch.failRequest') {
        return new Promise((resolve) => {
          releaseFault = resolve;
        });
      }
      return Promise.resolve();
    },
  });
  controller.arm();

  const ev1 = pausedEvent({
    id: 'concurrent-1',
    url: `${APPROVED_BACKEND_ORIGIN}/appointments/${SYNTHETIC_APP_ID}/reschedule`,
  });
  const ev2 = pausedEvent({
    id: 'concurrent-2',
    url: `${APPROVED_BACKEND_ORIGIN}/appointments/${SYNTHETIC_APP_ID}/reschedule`,
  });

  const p1 = controller.handlePaused(ev1);
  const p2 = controller.handlePaused(ev2);
  releaseFault();
  const [r1, r2] = await Promise.all([p1, p2]);

  assert.equal(r1.action, 'faulted');
  assert.equal(r2.action, 'continued');
  assert.equal(controller.interceptionCount, 1);
  assert.equal(sent.filter(([m]) => m === 'Fetch.failRequest').length, 1);
  assert.deepEqual(
    sent.filter(([m]) => m === 'Fetch.continueRequest'),
    [['Fetch.continueRequest', { requestId: 'concurrent-2' }]]
  );
});

test('CDP command failure resumes paused request, disarms, and does not report success', async () => {
  const sent = [];
  const config = parseArguments(baseArgs({ fault: 'response_loss' }));
  const controller = new AppointmentResponseLossController({
    config,
    send: async (method) => {
      sent.push(method);
      if (method === 'Fetch.failRequest') {
        throw new Error('synthetic CDP fault failure');
      }
    },
  });
  controller.arm();
  await assert.rejects(controller.handlePaused(pausedEvent()), /synthetic CDP fault failure/);
  assert.equal(controller.state, 'disarmed');
  assert.equal(controller.interceptionCount, 0);
  assert.deepEqual(sent, ['Fetch.failRequest', 'Fetch.continueRequest']);
});

class FakeCdpSocket {
  constructor({ onEnable, autoEmitPaused = true } = {}) {
    this.listeners = new Map();
    this.commands = [];
    this.closed = false;
    this.onEnable = onEnable;
    this.autoEmitPaused = autoEmitPaused;
  }

  addEventListener(name, callback) {
    this.listeners.set(name, callback);
  }

  emit(message) {
    this.listeners.get('message')?.({ data: JSON.stringify(message) });
  }

  send(rawPayload) {
    const command = JSON.parse(rawPayload);
    this.commands.push(command);
    if (this.onEnable && command.method === 'Fetch.enable') {
      this.onEnable(this, command);
      return;
    }
    queueMicrotask(() => this.emit({ id: command.id, result: {} }));
    if (command.method === 'Fetch.enable' && this.autoEmitPaused) {
      setTimeout(() => {
        this.emit({ method: 'Fetch.requestPaused', params: pausedEvent() });
      }, 0);
    }
  }

  close() {
    this.closed = true;
    this.listeners.get('close')?.();
  }
}

test('full run lifecycle arms, intercepts once, disables, closes owned socket, and logs redacted output only', async () => {
  const socket = new FakeCdpSocket();
  const logs = [];
  const summary = await run(baseArgs({ operation: 'cancel', fault: 'response_loss' }), {
    fetchFn: async (url) => {
      assert.equal(url, `${APPROVED_CDP_ENDPOINT}/json/list`);
      return { ok: true, json: async () => [TAB] };
    },
    openSocketFn: async () => socket,
    output: (line) => logs.push(line),
  });

  assert.equal(summary.simulated, true);
  assert.equal(summary.operation, 'cancel');
  assert.equal(summary.appointmentId, SYNTHETIC_APP_ID);
  assert.equal(summary.faultMode, 'response_loss');
  assert.equal(summary.matchResult, 'matched');
  assert.equal(summary.interceptionCount, 1);
  assert.equal(summary.disarmResult, 'disarmed_and_disabled');
  assert.equal(summary.errorClassification, null);
  assert.deepEqual(
    socket.commands.map((c) => c.method),
    ['Fetch.enable', 'Fetch.failRequest', 'Fetch.disable']
  );
  assert.equal(socket.closed, true);

  const combinedLogs = logs.join('\n');
  assert.equal(combinedLogs.includes('secret-bearer-must-never-appear'), false);
  assert.equal(combinedLogs.includes('secret-cookie-must-never-appear'), false);
  assert.equal(combinedLogs.includes('sensitive'), false);
});

test('arming expiration and operator abort disarm and disable cleanly with zero interceptions', async () => {
  const timeoutSocket = new FakeCdpSocket({ autoEmitPaused: false });
  const logs = [];
  const timedOut = await run(baseArgs({ timeoutMs: '1000' }).map((v, idx, arr) =>
    arr[idx - 1] === '--timeout-ms' ? '1000' : v
  ), {
    fetchFn: async () => ({ ok: true, json: async () => [TAB] }),
    openSocketFn: async () => timeoutSocket,
    output: (line) => logs.push(line),
  });
  assert.equal(timedOut.matchResult, 'timed_out');
  assert.equal(timedOut.interceptionCount, 0);
  assert.equal(timedOut.disarmResult, 'disarmed_and_disabled');
  assert.equal(timeoutSocket.closed, true);
  assert.deepEqual(
    timeoutSocket.commands.map((c) => c.method),
    ['Fetch.enable', 'Fetch.disable']
  );

  // Operator cancellation via AbortSignal
  const abortSocket = new FakeCdpSocket({ autoEmitPaused: false });
  const aborter = new AbortController();
  setTimeout(() => aborter.abort(), 15);
  const aborted = await run(baseArgs(), {
    fetchFn: async () => ({ ok: true, json: async () => [TAB] }),
    openSocketFn: async () => abortSocket,
    signal: aborter.signal,
    output: () => {},
  });
  assert.equal(aborted.matchResult, 'aborted');
  assert.equal(aborted.interceptionCount, 0);
  assert.equal(abortSocket.closed, true);
});

test('closed DevTools connection rejects explicitly and never reports success', async () => {
  const socket = new FakeCdpSocket({
    onEnable: (sock, cmd) => {
      queueMicrotask(() => sock.emit({ id: cmd.id, result: {} }));
      setTimeout(() => sock.close(), 0);
    },
  });

  await assert.rejects(
    run(baseArgs(), {
      fetchFn: async () => ({ ok: true, json: async () => [TAB] }),
      openSocketFn: async () => socket,
      output: () => {},
    }),
    /CONNECTION_CLOSED/
  );
  assert.equal(socket.closed, true);
});

test('appointment response-loss tooling is completely excluded from frontend/src', () => {
  const files = [
    '../src/App.jsx',
    '../src/pages/patient/Appointments.jsx',
    '../src/pages/patient/appointmentManagementStore.js',
    '../src/context/AppointmentManagementContext.jsx',
    '../src/services/hospitalService.js',
  ];
  for (const rel of files) {
    const content = readFileSync(new URL(rel, import.meta.url), 'utf8');
    assert.equal(/int001b_appointment_response_loss|AppointmentResponseLossController/i.test(content), false);
  }
});

function createFakeClock(initialMs = 10_000) {
  let now = initialMs;
  let nextId = 1;
  const timers = new Map();

  const flushMicrotasks = async () => {
    for (let i = 0; i < 50; i += 1) {
      await Promise.resolve();
    }
  };

  return {
    nowFn: () => now,
    setTimeoutFn: (fn, delay = 0) => {
      const id = nextId++;
      const ms = Math.max(0, Number(delay) || 0);
      timers.set(id, { id, runAt: now + ms, fn });
      return id;
    },
    clearTimeoutFn: (id) => {
      timers.delete(id);
    },
    pendingCount: () => timers.size,
    async advanceBy(ms) {
      const target = now + Math.max(0, ms);
      await flushMicrotasks();
      while (true) {
        let nextTimer = null;
        for (const entry of timers.values()) {
          if (entry.runAt <= target && (!nextTimer || entry.runAt < nextTimer.runAt || (entry.runAt === nextTimer.runAt && entry.id < nextTimer.id))) {
            nextTimer = entry;
          }
        }
        if (!nextTimer) break;
        timers.delete(nextTimer.id);
        now = nextTimer.runAt;
        nextTimer.fn();
        await flushMicrotasks();
      }
      now = target;
      await flushMicrotasks();
    },
  };
}

class FakeWebSocket {
  constructor(url, { readyState = 0, onSend, throwOnConstruct = false, onClose } = {}) {
    if (throwOnConstruct) {
      throw new Error('ECONNREFUSED');
    }
    this.url = url;
    this.readyState = readyState;
    this.closed = false;
    this.closeCalls = 0;
    this.listeners = new Map();
    this.commands = [];
    this.onSend = onSend;
    this.onClose = onClose;
  }

  addEventListener(name, callback, options = {}) {
    if (!this.listeners.has(name)) {
      this.listeners.set(name, []);
    }
    this.listeners.get(name).push({ callback, once: Boolean(options?.once) });
  }

  removeEventListener(name, callback) {
    const list = this.listeners.get(name);
    if (!list) return;
    const filtered = list.filter((entry) => entry.callback !== callback);
    if (filtered.length === 0) {
      this.listeners.delete(name);
    } else {
      this.listeners.set(name, filtered);
    }
  }

  listenerCount(name) {
    if (name) {
      return (this.listeners.get(name) || []).length;
    }
    let total = 0;
    for (const list of this.listeners.values()) {
      total += list.length;
    }
    return total;
  }

  _dispatch(name, event) {
    const list = this.listeners.get(name);
    if (!list || list.length === 0) return;
    const snapshot = [...list];
    for (const entry of snapshot) {
      if (entry.once) {
        this.removeEventListener(name, entry.callback);
      }
      entry.callback(event);
    }
  }

  emitOpen() {
    this.readyState = 1;
    this._dispatch('open', {});
  }

  emitError(err = new Error('ws error')) {
    this._dispatch('error', err);
  }

  emitCloseOnly() {
    this.closed = true;
    this.readyState = 3;
    this._dispatch('close', {});
  }

  emitMessage(payload) {
    this._dispatch('message', { data: JSON.stringify(payload) });
  }

  send(rawPayload) {
    const command = JSON.parse(rawPayload);
    this.commands.push(command);
    if (typeof this.onSend === 'function') {
      this.onSend(this, command);
      return;
    }
    queueMicrotask(() => this.emitMessage({ id: command.id, result: {} }));
  }

  close() {
    this.closeCalls += 1;
    if (typeof this.onClose === 'function') {
      const res = this.onClose(this);
      if (res === false) {
        return;
      }
    }
    if (this.closed) return;
    this.closed = true;
    this.readyState = 3;
    this._dispatch('close', {});
  }
}

function makeWebSocketClass(factory) {
  return class ConstructedFakeWebSocket {
    constructor(url) {
      return factory(url);
    }
  };
}

test('bounded target discovery handles success, stalled fetch, stalled json, abort, and invalid responses (cases 1-5)', async () => {
  // Case 1: Successful target discovery
  const clock1 = createFakeClock();
  const ws1 = new FakeWebSocket(TAB.webSocketDebuggerUrl, { readyState: 1 });
  const logs1 = [];
  const run1 = run(baseArgs({ timeoutMs: '2000' }), {
    fetchFn: async (url) => {
      assert.equal(url, `${APPROVED_CDP_ENDPOINT}/json/list`);
      return { ok: true, json: async () => [TAB] };
    },
    WebSocketImpl: makeWebSocketClass(() => ws1),
    output: (line) => logs1.push(line),
    nowFn: clock1.nowFn,
    setTimeoutFn: clock1.setTimeoutFn,
    clearTimeoutFn: clock1.clearTimeoutFn,
  });
  await clock1.advanceBy(2000);
  const res1 = await run1;
  assert.equal(res1.matchResult, 'timed_out');
  assert.equal(res1.disarmResult, 'disarmed_and_disabled');
  assert.equal(clock1.pendingCount(), 0);
  assert.equal(ws1.listenerCount(), 0);

  // Case 2: Stalled fetch aborts via deadline without socket connection
  const clock2 = createFakeClock();
  let fetchSignal2 = null;
  let socketCalled2 = false;
  const run2 = run(baseArgs({ timeoutMs: '1000' }), {
    fetchFn: (_url, opts) => {
      fetchSignal2 = opts.signal;
      return new Promise(() => {});
    },
    openSocketFn: async () => {
      socketCalled2 = true;
      return new FakeWebSocket(TAB.webSocketDebuggerUrl, { readyState: 1 });
    },
    output: () => {},
    nowFn: clock2.nowFn,
    setTimeoutFn: clock2.setTimeoutFn,
    clearTimeoutFn: clock2.clearTimeoutFn,
  });
  const expect2 = assert.rejects(run2, (err) => err.code === 'TARGET_DISCOVERY_TIMED_OUT');
  await clock2.advanceBy(1000);
  await expect2;
  assert.equal(fetchSignal2.aborted, true);
  assert.equal(socketCalled2, false);
  assert.equal(clock2.pendingCount(), 0);

  // Case 3: Stalled response.json() aborts via deadline
  const clock3 = createFakeClock();
  let fetchSignal3 = null;
  const run3 = run(baseArgs({ timeoutMs: '1000' }), {
    fetchFn: async (_url, opts) => {
      fetchSignal3 = opts.signal;
      return { ok: true, json: () => new Promise(() => {}) };
    },
    output: () => {},
    nowFn: clock3.nowFn,
    setTimeoutFn: clock3.setTimeoutFn,
    clearTimeoutFn: clock3.clearTimeoutFn,
  });
  const expect3 = assert.rejects(run3, (err) => err.code === 'TARGET_DISCOVERY_TIMED_OUT');
  await clock3.advanceBy(1000);
  await expect3;
  assert.equal(fetchSignal3.aborted, true);
  assert.equal(clock3.pendingCount(), 0);

  // Case 4: Operator abort during discovery resolves aborted cleanly
  const clock4 = createFakeClock();
  const aborter4 = new AbortController();
  let fetchSignal4 = null;
  const run4 = run(baseArgs({ timeoutMs: '5000' }), {
    fetchFn: (_url, opts) => {
      fetchSignal4 = opts.signal;
      return new Promise(() => {});
    },
    signal: aborter4.signal,
    output: () => {},
    nowFn: clock4.nowFn,
    setTimeoutFn: clock4.setTimeoutFn,
    clearTimeoutFn: clock4.clearTimeoutFn,
  });
  await clock4.advanceBy(50);
  aborter4.abort();
  const res4 = await run4;
  assert.equal(res4.matchResult, 'aborted');
  assert.equal(res4.disarmResult, 'not_armed');
  assert.equal(fetchSignal4.aborted, true);
  assert.equal(clock4.pendingCount(), 0);

  // Case 5: Invalid HTTP status, malformed JSON, and missing target tab
  for (const [fetchFn, expectedCode] of [
    [async () => ({ ok: false, status: 500 }), 'TARGET_LISTING_FAILED'],
    [async () => ({ ok: true, json: async () => { throw new SyntaxError('bad json'); } }), 'TARGET_DISCOVERY_INVALID_JSON'],
    [async () => ({ ok: true, json: async () => [{ type: 'page', url: 'https://other.example/' }] }), 'INVALID_TARGET'],
  ]) {
    const clock5 = createFakeClock();
    await assert.rejects(
      run(baseArgs(), {
        fetchFn,
        output: () => {},
        nowFn: clock5.nowFn,
        setTimeoutFn: clock5.setTimeoutFn,
        clearTimeoutFn: clock5.clearTimeoutFn,
      }),
      (err) => err.code === expectedCode
    );
    assert.equal(clock5.pendingCount(), 0);
  }
});

test('bounded WebSocket handshake covers success, stall, error, early close, abort, and late open (cases 6-11)', async () => {
  // Case 6: Successful openBoundedSocket
  const clock6 = createFakeClock();
  const ws6 = new FakeWebSocket(TAB.webSocketDebuggerUrl);
  const openPromise6 = openBoundedSocket(TAB.webSocketDebuggerUrl, {
    timeoutMs: 1000,
    WebSocketImpl: makeWebSocketClass(() => ws6),
    setTimeoutFn: clock6.setTimeoutFn,
    clearTimeoutFn: clock6.clearTimeoutFn,
  });
  ws6.emitOpen();
  const resolved6 = await openPromise6;
  assert.equal(resolved6, ws6);
  assert.equal(ws6.closed, false);
  assert.equal(ws6.listenerCount(), 0);
  assert.equal(clock6.pendingCount(), 0);

  // Case 7: Stalled handshake times out, closes socket, removes listeners
  const clock7 = createFakeClock();
  const ws7 = new FakeWebSocket(TAB.webSocketDebuggerUrl);
  const openPromise7 = openBoundedSocket(TAB.webSocketDebuggerUrl, {
    timeoutMs: 800,
    WebSocketImpl: makeWebSocketClass(() => ws7),
    setTimeoutFn: clock7.setTimeoutFn,
    clearTimeoutFn: clock7.clearTimeoutFn,
  });
  const expect7 = assert.rejects(openPromise7, (err) => err.code === 'HANDSHAKE_TIMED_OUT');
  await clock7.advanceBy(800);
  await expect7;
  assert.equal(ws7.closed, true);
  assert.equal(ws7.listenerCount(), 0);
  assert.equal(clock7.pendingCount(), 0);

  // Case 8: WebSocket error before open
  const clock8 = createFakeClock();
  const ws8 = new FakeWebSocket(TAB.webSocketDebuggerUrl);
  const openPromise8 = openBoundedSocket(TAB.webSocketDebuggerUrl, {
    timeoutMs: 800,
    WebSocketImpl: makeWebSocketClass(() => ws8),
    setTimeoutFn: clock8.setTimeoutFn,
    clearTimeoutFn: clock8.clearTimeoutFn,
  });
  ws8.emitError();
  await assert.rejects(openPromise8, (err) => err.code === 'HANDSHAKE_ERROR');
  assert.equal(ws8.closed, true);
  assert.equal(ws8.listenerCount(), 0);
  assert.equal(clock8.pendingCount(), 0);

  // Case 9: WebSocket close before open
  const clock9 = createFakeClock();
  const ws9 = new FakeWebSocket(TAB.webSocketDebuggerUrl);
  const openPromise9 = openBoundedSocket(TAB.webSocketDebuggerUrl, {
    timeoutMs: 800,
    WebSocketImpl: makeWebSocketClass(() => ws9),
    setTimeoutFn: clock9.setTimeoutFn,
    clearTimeoutFn: clock9.clearTimeoutFn,
  });
  ws9.close();
  await assert.rejects(openPromise9, (err) => err.code === 'HANDSHAKE_CLOSED');
  assert.equal(ws9.listenerCount(), 0);
  assert.equal(clock9.pendingCount(), 0);

  // Case 10: Abort during handshake closes owned socket cleanly
  const clock10 = createFakeClock();
  const aborter10 = new AbortController();
  const ws10 = new FakeWebSocket(TAB.webSocketDebuggerUrl);
  const run10 = run(baseArgs({ timeoutMs: '5000' }), {
    fetchFn: async () => ({ ok: true, json: async () => [TAB] }),
    WebSocketImpl: makeWebSocketClass(() => ws10),
    signal: aborter10.signal,
    output: () => {},
    nowFn: clock10.nowFn,
    setTimeoutFn: clock10.setTimeoutFn,
    clearTimeoutFn: clock10.clearTimeoutFn,
  });
  await clock10.advanceBy(10);
  aborter10.abort();
  const res10 = await run10;
  assert.equal(res10.matchResult, 'aborted');
  assert.equal(res10.disarmResult, 'not_armed');
  assert.equal(ws10.closed, true);
  assert.equal(ws10.commands.length, 0);
  assert.equal(ws10.listenerCount(), 0);
  assert.equal(clock10.pendingCount(), 0);

  // Case 11a: Late WS open after openBoundedSocket timeout does not arm or throw
  const clock11a = createFakeClock();
  const ws11a = new FakeWebSocket(TAB.webSocketDebuggerUrl);
  const p11a = openBoundedSocket(TAB.webSocketDebuggerUrl, {
    timeoutMs: 500,
    WebSocketImpl: makeWebSocketClass(() => ws11a),
    setTimeoutFn: clock11a.setTimeoutFn,
    clearTimeoutFn: clock11a.clearTimeoutFn,
  });
  const expect11a = assert.rejects(p11a, (err) => err.code === 'HANDSHAKE_TIMED_OUT');
  await clock11a.advanceBy(500);
  await expect11a;
  ws11a.emitOpen();
  assert.equal(ws11a.closed, true);
  assert.equal(ws11a.listenerCount(), 0);

  // Case 11b: Late openSocketFn resolution after run timeout/abort closes late socket without arming
  const clock11b = createFakeClock();
  const lateSocket = new FakeWebSocket(TAB.webSocketDebuggerUrl, { readyState: 1 });
  let resolveLateOpen;
  const run11b = run(baseArgs({ timeoutMs: '1000' }), {
    fetchFn: async () => ({ ok: true, json: async () => [TAB] }),
    openSocketFn: () => new Promise((resolve) => {
      resolveLateOpen = resolve;
    }),
    output: () => {},
    nowFn: clock11b.nowFn,
    setTimeoutFn: clock11b.setTimeoutFn,
    clearTimeoutFn: clock11b.clearTimeoutFn,
  });
  const expect11b = assert.rejects(run11b, (err) => err.code === 'HANDSHAKE_TIMED_OUT');
  await clock11b.advanceBy(1000);
  await expect11b;
  resolveLateOpen(lateSocket);
  await clock11b.advanceBy(0);
  assert.equal(lateSocket.closed, true);
  assert.equal(lateSocket.commands.length, 0);
  assert.equal(clock11b.pendingCount(), 0);
});

test('bounded CDP Fetch.enable and abort during setup (cases 12-13)', async () => {
  // Case 12: Stalled Fetch.enable is bounded by commandTimeoutMs and closes owned socket cleanly
  const clock12 = createFakeClock();
  const ws12 = new FakeWebSocket(TAB.webSocketDebuggerUrl, {
    readyState: 1,
    onSend: (sock, cmd) => {
      if (cmd.method === 'Fetch.enable') {
        return; // intentionally stall Fetch.enable
      }
      queueMicrotask(() => sock.emitMessage({ id: cmd.id, result: {} }));
    },
  });
  const logs12 = [];
  const run12 = run(baseArgs({ timeoutMs: '10000' }), {
    fetchFn: async () => ({ ok: true, json: async () => [TAB] }),
    WebSocketImpl: makeWebSocketClass(() => ws12),
    output: (line) => logs12.push(line),
    nowFn: clock12.nowFn,
    setTimeoutFn: clock12.setTimeoutFn,
    clearTimeoutFn: clock12.clearTimeoutFn,
    commandTimeoutMs: 500,
    cleanupGraceMs: 400,
  });
  const expect12 = assert.rejects(run12, (err) => err.code === 'CDP_COMMAND_TIMED_OUT');
  await clock12.advanceBy(500);
  await expect12;
  assert.equal(ws12.closed, true);
  assert.equal(ws12.listenerCount(), 0);
  assert.equal(clock12.pendingCount(), 0);
  const parsed12 = JSON.parse(logs12[0]);
  assert.equal(parsed12.matchResult, 'error');
  assert.equal(parsed12.disarmResult, 'disarmed_and_disabled');
  assert.deepEqual(ws12.commands.map((c) => c.method), ['Fetch.enable', 'Fetch.disable']);

  // Case 13: Abort during Fetch.enable resolves aborted and never enters armed loop
  const clock13 = createFakeClock();
  const aborter13 = new AbortController();
  const ws13 = new FakeWebSocket(TAB.webSocketDebuggerUrl, {
    readyState: 1,
    onSend: (sock, cmd) => {
      if (cmd.method === 'Fetch.enable') return; // await abort
      queueMicrotask(() => sock.emitMessage({ id: cmd.id, result: {} }));
    },
  });
  const run13 = run(baseArgs({ timeoutMs: '5000' }), {
    fetchFn: async () => ({ ok: true, json: async () => [TAB] }),
    WebSocketImpl: makeWebSocketClass(() => ws13),
    signal: aborter13.signal,
    output: () => {},
    nowFn: clock13.nowFn,
    setTimeoutFn: clock13.setTimeoutFn,
    clearTimeoutFn: clock13.clearTimeoutFn,
  });
  await clock13.advanceBy(20);
  aborter13.abort();
  const res13 = await run13;
  assert.equal(res13.matchResult, 'aborted');
  assert.equal(res13.disarmResult, 'disarmed_and_disabled');
  assert.equal(ws13.closed, true);
  assert.equal(ws13.listenerCount(), 0);
  assert.equal(clock13.pendingCount(), 0);
});

test('shared cumulative deadline across setup and armed window (cases 14-15)', async () => {
  // Case 14: Cumulative setup phases consume shared timeoutMs before arming
  const clock14 = createFakeClock();
  const ws14 = new FakeWebSocket(TAB.webSocketDebuggerUrl);
  const run14 = run(baseArgs({ timeoutMs: '1000' }), {
    fetchFn: () => new Promise((resolve) => {
      clock14.setTimeoutFn(() => resolve({ ok: true, json: async () => [TAB] }), 600);
    }),
    WebSocketImpl: makeWebSocketClass(() => ws14),
    output: () => {},
    nowFn: clock14.nowFn,
    setTimeoutFn: clock14.setTimeoutFn,
    clearTimeoutFn: clock14.clearTimeoutFn,
  });
  const expect14 = assert.rejects(run14, (err) => err.code === 'HANDSHAKE_TIMED_OUT');
  // At 999ms total (399ms into handshake), still waiting; at 1000ms total, expires cleanly!
  await clock14.advanceBy(999);
  assert.equal(ws14.closed, false);
  await clock14.advanceBy(1);
  await expect14;
  assert.equal(ws14.closed, true);
  assert.equal(ws14.listenerCount(), 0);
  assert.equal(clock14.pendingCount(), 0);

  // Case 15: Cumulative deadline expires while armed using remaining active time (not fresh 1000ms)
  const clock15 = createFakeClock();
  const ws15 = new FakeWebSocket(TAB.webSocketDebuggerUrl, { readyState: 1 });
  const run15 = run(baseArgs({ timeoutMs: '1000' }), {
    fetchFn: () => new Promise((resolve) => {
      clock15.setTimeoutFn(() => resolve({ ok: true, json: async () => [TAB] }), 400);
    }),
    WebSocketImpl: makeWebSocketClass(() => ws15),
    output: () => {},
    nowFn: clock15.nowFn,
    setTimeoutFn: clock15.setTimeoutFn,
    clearTimeoutFn: clock15.clearTimeoutFn,
  });
  // Armed at t+400ms -> remaining deadline is 600ms (expires at t+1000ms total)
  await clock15.advanceBy(950);
  assert.equal(ws15.closed, false);
  await clock15.advanceBy(50);
  const res15 = await run15;
  assert.equal(res15.matchResult, 'timed_out');
  assert.equal(res15.disarmResult, 'disarmed_and_disabled');
  assert.equal(clock15.nowFn(), 11_000);
  assert.equal(ws15.closed, true);
  assert.equal(ws15.listenerCount(), 0);
  assert.equal(clock15.pendingCount(), 0);
});

test('bounded fault command timeouts and redacted error summaries (cases 16, 22-23)', async () => {
  // Case 16 & 22 & 23: Stalled fault command never reports matched or disarmed_and_disabled, and redacts secrets
  const clock16 = createFakeClock();
  const ws16 = new FakeWebSocket(TAB.webSocketDebuggerUrl, {
    readyState: 1,
    onSend: (sock, cmd) => {
      if (cmd.method === 'Fetch.enable') {
        queueMicrotask(() => {
          sock.emitMessage({ id: cmd.id, result: {} });
          clock16.setTimeoutFn(() => {
            sock.emitMessage({ method: 'Fetch.requestPaused', params: pausedEvent() });
          }, 10);
        });
        return;
      }
      if (cmd.method === 'Fetch.failRequest') {
        return; // intentionally stall fault delivery
      }
      queueMicrotask(() => sock.emitMessage({ id: cmd.id, result: {} }));
    },
  });
  const logs16 = [];
  const run16 = run(baseArgs({ timeoutMs: '1200' }), {
    fetchFn: async () => ({ ok: true, json: async () => [TAB] }),
    WebSocketImpl: makeWebSocketClass(() => ws16),
    output: (line) => logs16.push(line),
    nowFn: clock16.nowFn,
    setTimeoutFn: clock16.setTimeoutFn,
    clearTimeoutFn: clock16.clearTimeoutFn,
    commandTimeoutMs: 300,
    cleanupGraceMs: 400,
    handlerDrainGraceMs: 100,
  });
  const expect16 = assert.rejects(run16, (err) => err.code === 'CDP_COMMAND_TIMED_OUT');
  await clock16.advanceBy(1000);
  await expect16;
  const parsed16 = JSON.parse(logs16[logs16.length - 1]);
  assert.equal(parsed16.matchResult, 'error');
  assert.notEqual(parsed16.matchResult, 'matched');
  assert.equal(parsed16.interceptionCount, 0);
  assert.equal(parsed16.errorClassification, 'CDP_COMMAND_TIMED_OUT');
  assert.equal(ws16.closed, true);
  assert.equal(ws16.listenerCount(), 0);
  assert.equal(clock16.pendingCount(), 0);
  const combinedLogs16 = logs16.join('\n');
  assert.equal(combinedLogs16.includes('secret-bearer-must-never-appear'), false);
  assert.equal(combinedLogs16.includes('secret-cookie-must-never-appear'), false);
  assert.equal(combinedLogs16.includes('sensitive'), false);

  // Case 16b: Overall deadline expiring while fault command is in flight rejects and never reports matched
  const clock16b = createFakeClock();
  const ws16b = new FakeWebSocket(TAB.webSocketDebuggerUrl, {
    readyState: 1,
    onSend: (sock, cmd) => {
      if (cmd.method === 'Fetch.enable') {
        queueMicrotask(() => {
          sock.emitMessage({ id: cmd.id, result: {} });
          clock16b.setTimeoutFn(() => {
            sock.emitMessage({ method: 'Fetch.requestPaused', params: pausedEvent() });
          }, 10);
        });
        return;
      }
      if (cmd.method === 'Fetch.failRequest') {
        return; // stall past overall active deadline
      }
      queueMicrotask(() => sock.emitMessage({ id: cmd.id, result: {} }));
    },
  });
  const logs16b = [];
  const run16b = run(baseArgs({ timeoutMs: '1000' }), {
    fetchFn: async () => ({ ok: true, json: async () => [TAB] }),
    WebSocketImpl: makeWebSocketClass(() => ws16b),
    output: (line) => logs16b.push(line),
    nowFn: clock16b.nowFn,
    setTimeoutFn: clock16b.setTimeoutFn,
    clearTimeoutFn: clock16b.clearTimeoutFn,
    commandTimeoutMs: 5000,
    cleanupGraceMs: 300,
    handlerDrainGraceMs: 100,
  });
  const expect16b = assert.rejects(run16b, (err) => err.code === 'CDP_COMMAND_TIMED_OUT');
  await clock16b.advanceBy(1300);
  await expect16b;
  const parsed16b = JSON.parse(logs16b[logs16b.length - 1]);
  assert.equal(parsed16b.matchResult, 'error');
  assert.equal(parsed16b.interceptionCount, 0);
  assert.equal(ws16b.closed, true);
  assert.equal(ws16b.listenerCount(), 0);
  assert.equal(clock16b.pendingCount(), 0);
});

test('bounded cleanup uncertainty on stalled release, stalled disable, and closed socket (cases 17-21)', async () => {
  // Case 17a: Stalled Fetch.continueRequest reports cleanup_uncertain_release_failed within cleanupGraceMs
  const clock17a = createFakeClock();
  const ws17a = new FakeWebSocket(TAB.webSocketDebuggerUrl, {
    readyState: 1,
    onSend: (sock, cmd) => {
      if (cmd.method === 'Fetch.enable') {
        queueMicrotask(() => {
          sock.emitMessage({ id: cmd.id, result: {} });
          clock17a.setTimeoutFn(() => {
            sock.emitMessage({
              method: 'Fetch.requestPaused',
              params: pausedEvent({ id: 'req-unrelated', method: 'GET', url: `${APPROVED_BACKEND_ORIGIN}/appointments` }),
            });
          }, 10);
        });
        return;
      }
      if (cmd.method === 'Fetch.continueRequest') {
        return; // stall release
      }
      queueMicrotask(() => sock.emitMessage({ id: cmd.id, result: {} }));
    },
  });
  const logs17a = [];
  const run17a = run(baseArgs({ timeoutMs: '2000' }), {
    fetchFn: async () => ({ ok: true, json: async () => [TAB] }),
    WebSocketImpl: makeWebSocketClass(() => ws17a),
    output: (line) => logs17a.push(line),
    nowFn: clock17a.nowFn,
    setTimeoutFn: clock17a.setTimeoutFn,
    clearTimeoutFn: clock17a.clearTimeoutFn,
    commandTimeoutMs: 500,
    cleanupGraceMs: 400,
    handlerDrainGraceMs: 100,
  });
  const expect17a = assert.rejects(run17a, (err) => err.code === 'CDP_COMMAND_TIMED_OUT');
  await clock17a.advanceBy(1500);
  await expect17a;
  const res17a = JSON.parse(logs17a[logs17a.length - 1]);
  assert.equal(res17a.matchResult, 'error');
  assert.equal(res17a.disarmResult, 'cleanup_uncertain_release_failed');
  assert.equal(clock17a.nowFn() <= 10_000 + 2000 + 400, true);
  assert.equal(ws17a.closed, true);
  assert.equal(clock17a.pendingCount(), 0);

  // Case 17b: Stalled Fetch.disable reports cleanup_uncertain_disable_failed within cleanupGraceMs
  const clock17b = createFakeClock();
  const ws17b = new FakeWebSocket(TAB.webSocketDebuggerUrl, {
    readyState: 1,
    onSend: (sock, cmd) => {
      if (cmd.method === 'Fetch.disable') {
        return; // stall disable
      }
      queueMicrotask(() => sock.emitMessage({ id: cmd.id, result: {} }));
    },
  });
  let finishedAt17b = null;
  const run17b = run(baseArgs({ timeoutMs: '1000' }), {
    fetchFn: async () => ({ ok: true, json: async () => [TAB] }),
    WebSocketImpl: makeWebSocketClass(() => ws17b),
    output: () => {},
    nowFn: clock17b.nowFn,
    setTimeoutFn: clock17b.setTimeoutFn,
    clearTimeoutFn: clock17b.clearTimeoutFn,
    commandTimeoutMs: 5000,
    cleanupGraceMs: 350,
  }).then((res) => {
    finishedAt17b = clock17b.nowFn();
    return res;
  });
  await clock17b.advanceBy(1400);
  const res17b = await run17b;
  assert.equal(res17b.matchResult, 'timed_out');
  assert.equal(res17b.disarmResult, 'cleanup_uncertain_disable_failed');
  assert.equal(finishedAt17b, 10_000 + 1000 + 350);
  assert.equal(ws17b.closed, true);
  assert.equal(clock17b.pendingCount(), 0);

  // Case 18: Connection loss while request is paused bounds cleanup and sets cleanup_uncertain_socket_closed
  const clock18 = createFakeClock();
  const ws18 = new FakeWebSocket(TAB.webSocketDebuggerUrl, {
    readyState: 1,
    onSend: (sock, cmd) => {
      if (cmd.method === 'Fetch.enable') {
        queueMicrotask(() => {
          sock.emitMessage({ id: cmd.id, result: {} });
          clock18.setTimeoutFn(() => {
            sock.emitMessage({ method: 'Fetch.requestPaused', params: pausedEvent() });
          }, 10);
        });
        return;
      }
      if (cmd.method === 'Fetch.failRequest') {
        queueMicrotask(() => sock.close());
      }
    },
  });
  const logs18 = [];
  const run18 = run(baseArgs({ timeoutMs: '2000' }), {
    fetchFn: async () => ({ ok: true, json: async () => [TAB] }),
    WebSocketImpl: makeWebSocketClass(() => ws18),
    output: (line) => logs18.push(line),
    nowFn: clock18.nowFn,
    setTimeoutFn: clock18.setTimeoutFn,
    clearTimeoutFn: clock18.clearTimeoutFn,
    cleanupGraceMs: 300,
    handlerDrainGraceMs: 100,
  });
  const expect18 = assert.rejects(run18, (err) => err.code === 'CONNECTION_CLOSED');
  await clock18.advanceBy(200);
  await expect18;
  const parsed18 = JSON.parse(logs18[logs18.length - 1]);
  assert.equal(parsed18.disarmResult, 'cleanup_uncertain_socket_closed');
  assert.equal(ws18.listenerCount(), 0);
  assert.equal(clock18.pendingCount(), 0);

  // Case 19: Pre-aborted signal never arms or fetches
  const clock19 = createFakeClock();
  const aborter19 = new AbortController();
  aborter19.abort();
  let fetchCalled19 = false;
  const res19 = await run(baseArgs(), {
    fetchFn: async () => {
      fetchCalled19 = true;
      return { ok: true, json: async () => [TAB] };
    },
    signal: aborter19.signal,
    output: () => {},
    nowFn: clock19.nowFn,
    setTimeoutFn: clock19.setTimeoutFn,
    clearTimeoutFn: clock19.clearTimeoutFn,
  });
  assert.equal(fetchCalled19, false);
  assert.equal(res19.matchResult, 'aborted');
  assert.equal(res19.disarmResult, 'not_armed');
  assert.equal(clock19.pendingCount(), 0);

  // Case 20 & 21: No duplicate fault execution even across controller reset/re-arm attempt
  const sentMethods20 = [];
  const controller20 = new AppointmentResponseLossController({
    config: parseArguments(baseArgs()),
    send: async (method) => {
      sentMethods20.push(method);
      if (sentMethods20.length === 1) {
        throw new Error('transient fault error');
      }
    },
  });
  controller20.arm();
  await assert.rejects(controller20.handlePaused(pausedEvent()), /transient fault error/);
  assert.equal(controller20.faultAttempted, true);
  assert.throws(() => controller20.arm(), /cannot be re-armed/);
  controller20.reset();
  assert.throws(() => controller20.arm(), /cannot be re-armed/);
  const second20 = await controller20.handlePaused(pausedEvent({ id: 'req-2' }));
  assert.equal(second20.action, 'continued');
  assert.deepEqual(sentMethods20, ['Fetch.failRequest', 'Fetch.continueRequest', 'Fetch.continueRequest']);
});

test('absolute shared cleanup deadline across handler drain, 3+ paused requests, and Fetch.disable (cases 1-10)', async () => {
  // Cases 1-4, 6-8, 10: 250ms handler drain + 4+ stalled requests within exact default 2000ms cleanup grace
  const clockA = createFakeClock();
  const cleanupContinueTimestamps = [];
  const logsA = [];
  const wsA = new FakeWebSocket(TAB.webSocketDebuggerUrl, {
    readyState: 1,
    onSend: (sock, cmd) => {
      if (cmd.method === 'Fetch.enable') {
        queueMicrotask(() => {
          sock.emitMessage({ id: cmd.id, result: {} });
          clockA.setTimeoutFn(() => {
            sock.emitMessage({
              method: 'Fetch.requestPaused',
              params: pausedEvent({ id: 'req-u1', method: 'GET', url: `${APPROVED_BACKEND_ORIGIN}/appointments` }),
            });
            sock.emitMessage({
              method: 'Fetch.requestPaused',
              params: pausedEvent({ id: 'req-u2', method: 'GET', url: `${APPROVED_BACKEND_ORIGIN}/appointments` }),
            });
            sock.emitMessage({
              method: 'Fetch.requestPaused',
              params: pausedEvent({ id: 'req-u3', method: 'GET', url: `${APPROVED_BACKEND_ORIGIN}/appointments` }),
            });
            sock.emitMessage({
              method: 'Fetch.requestPaused',
              params: pausedEvent({ id: 'req-u4', method: 'GET', url: `${APPROVED_BACKEND_ORIGIN}/appointments` }),
            });
            sock.emitMessage({
              method: 'Fetch.requestPaused',
              params: pausedEvent({ id: 'req-match' }),
            });
          }, 900);
        });
        return;
      }
      if (cmd.method === 'Fetch.failRequest') {
        // Respond with CDP error at t=11_450 so handlePaused starts a fallback continueRequest still in-flight at 11_500
        clockA.setTimeoutFn(() => sock.emitMessage({ id: cmd.id, error: { message: 'cdp error' } }), 550);
        return;
      }
      if (cmd.method === 'Fetch.continueRequest') {
        if (clockA.nowFn() >= 11_500) {
          cleanupContinueTimestamps.push({ requestId: cmd.params.requestId, sentAt: clockA.nowFn() });
        }
        return; // stall all continuations so drain + sequential releases consume cleanup grace
      }
      if (cmd.method === 'Fetch.disable') {
        return;
      }
      queueMicrotask(() => sock.emitMessage({ id: cmd.id, result: {} }));
    },
  });

  let finishedAtA = null;
  const runA = run(baseArgs({ timeoutMs: '1500' }), {
    fetchFn: async () => ({ ok: true, json: async () => [TAB] }),
    WebSocketImpl: makeWebSocketClass(() => wsA),
    output: (line) => logsA.push(line),
    nowFn: clockA.nowFn,
    setTimeoutFn: clockA.setTimeoutFn,
    clearTimeoutFn: clockA.clearTimeoutFn,
    commandTimeoutMs: 800,
  }).then((res) => {
    finishedAtA = clockA.nowFn();
    return res;
  });

  await clockA.advanceBy(4000);
  const resA = await runA;

  // Cleanup started at 11_500; in-flight req-match handler drained for 250ms (11_750), leaving 1750ms across 5 paused requests.
  // req-u1 took 800ms (11_750->12_550), req-u2 took 800ms (12_550->13_350), req-u3 took remaining 150ms (13_350->13_500).
  // req-u4, req-match, and Fetch.disable were never started once remaining cleanup budget reached 0.
  assert.equal(finishedAtA, 13_500);
  assert.equal(finishedAtA - 11_500, 2000);
  assert.deepEqual(cleanupContinueTimestamps, [
    { requestId: 'req-u1', sentAt: 11_750 },
    { requestId: 'req-u2', sentAt: 12_550 },
    { requestId: 'req-u3', sentAt: 13_350 },
  ]);
  assert.equal(wsA.commands.some((c) => c.method === 'Fetch.disable'), false);
  const parsedA = JSON.parse(logsA[logsA.length - 1]);
  assert.equal(resA.matchResult, 'timed_out');
  assert.equal(parsedA.disarmResult, 'cleanup_uncertain_release_failed');
  assert.equal(wsA.closed, true);
  assert.equal(wsA.listenerCount(), 0);
  assert.equal(clockA.pendingCount(), 0);

  // Case 5: Multiple continuations succeed slowly; Fetch.disable receives only actual remaining budget
  const clockB = createFakeClock();
  let disableSentAtB = null;
  let finishedAtB = null;
  const wsB = new FakeWebSocket(TAB.webSocketDebuggerUrl, {
    readyState: 1,
    onSend: (sock, cmd) => {
      if (cmd.method === 'Fetch.enable') {
        queueMicrotask(() => {
          sock.emitMessage({ id: cmd.id, result: {} });
          clockB.setTimeoutFn(() => {
            sock.emitMessage({
              method: 'Fetch.requestPaused',
              params: pausedEvent({ id: 'req-s1', method: 'GET', url: `${APPROVED_BACKEND_ORIGIN}/appointments` }),
            });
            sock.emitMessage({
              method: 'Fetch.requestPaused',
              params: pausedEvent({ id: 'req-s2', method: 'GET', url: `${APPROVED_BACKEND_ORIGIN}/appointments` }),
            });
            sock.emitMessage({
              method: 'Fetch.requestPaused',
              params: pausedEvent({ id: 'req-s3', method: 'GET', url: `${APPROVED_BACKEND_ORIGIN}/appointments` }),
            });
          }, 900);
        });
        return;
      }
      if (cmd.method === 'Fetch.continueRequest') {
        if (clockB.nowFn() >= 11_000) {
          clockB.setTimeoutFn(() => sock.emitMessage({ id: cmd.id, result: {} }), 550);
        }
        return;
      }
      if (cmd.method === 'Fetch.disable') {
        disableSentAtB = clockB.nowFn();
        return; // stall Fetch.disable so its remaining 350ms budget expires cleanly
      }
      queueMicrotask(() => sock.emitMessage({ id: cmd.id, result: {} }));
    },
  });

  const runB = run(baseArgs({ timeoutMs: '1000' }), {
    fetchFn: async () => ({ ok: true, json: async () => [TAB] }),
    WebSocketImpl: makeWebSocketClass(() => wsB),
    output: () => {},
    nowFn: clockB.nowFn,
    setTimeoutFn: clockB.setTimeoutFn,
    clearTimeoutFn: clockB.clearTimeoutFn,
    commandTimeoutMs: 5000,
  }).then((res) => {
    finishedAtB = clockB.nowFn();
    return res;
  });

  await clockB.advanceBy(4000);
  const resB = await runB;
  assert.equal(disableSentAtB, 12_650);
  assert.equal(finishedAtB, 13_000);
  assert.equal(finishedAtB - disableSentAtB, 350);
  assert.equal(resB.matchResult, 'timed_out');
  assert.equal(resB.disarmResult, 'cleanup_uncertain_disable_failed');
  assert.equal(wsB.closed, true);
  assert.equal(wsB.listenerCount(), 0);
  assert.equal(clockB.pendingCount(), 0);

  // Case 9: Successful cleanup with 3 paused requests reports disarmed_and_disabled within budget
  const clockC = createFakeClock();
  const aborterC = new AbortController();
  let finishedAtC = null;
  const wsC = new FakeWebSocket(TAB.webSocketDebuggerUrl, {
    readyState: 1,
    onSend: (sock, cmd) => {
      if (cmd.method === 'Fetch.enable') {
        queueMicrotask(() => {
          sock.emitMessage({ id: cmd.id, result: {} });
          clockC.setTimeoutFn(() => {
            sock.emitMessage({
              method: 'Fetch.requestPaused',
              params: pausedEvent({ id: 'req-ok1', method: 'GET', url: `${APPROVED_BACKEND_ORIGIN}/appointments` }),
            });
            sock.emitMessage({
              method: 'Fetch.requestPaused',
              params: pausedEvent({ id: 'req-ok2', method: 'GET', url: `${APPROVED_BACKEND_ORIGIN}/appointments` }),
            });
            sock.emitMessage({
              method: 'Fetch.requestPaused',
              params: pausedEvent({ id: 'req-ok3', method: 'GET', url: `${APPROVED_BACKEND_ORIGIN}/appointments` }),
            });
          }, 100);
        });
        return;
      }
      if (cmd.method === 'Fetch.continueRequest') {
        if (aborterC.signal.aborted) {
          clockC.setTimeoutFn(() => sock.emitMessage({ id: cmd.id, result: {} }), 100);
        }
        return;
      }
      queueMicrotask(() => sock.emitMessage({ id: cmd.id, result: {} }));
    },
  });

  const runC = run(baseArgs({ timeoutMs: '5000' }), {
    fetchFn: async () => ({ ok: true, json: async () => [TAB] }),
    WebSocketImpl: makeWebSocketClass(() => wsC),
    signal: aborterC.signal,
    output: () => {},
    nowFn: clockC.nowFn,
    setTimeoutFn: clockC.setTimeoutFn,
    clearTimeoutFn: clockC.clearTimeoutFn,
  }).then((res) => {
    finishedAtC = clockC.nowFn();
    return res;
  });

  await clockC.advanceBy(150);
  aborterC.abort();
  await clockC.advanceBy(1000);
  const resC = await runC;
  assert.equal(resC.matchResult, 'aborted');
  assert.equal(resC.disarmResult, 'disarmed_and_disabled');
  assert.equal(finishedAtC <= 10_150 + 2000, true);
  assert.equal(wsC.closed, true);
  assert.equal(wsC.listenerCount(), 0);
  assert.equal(clockC.pendingCount(), 0);
});

test('late WebSocket disposal on timeout, abort, throwing close, delayed close/error, and no late arming (cases 11-20)', async () => {
  let unhandledCount = 0;
  const onUnhandled = () => {
    unhandledCount += 1;
  };
  /* global process */
  process.on('unhandledRejection', onUnhandled);

  try {
    // Case 11: Handshake timeout with successful initial close
    const clock11 = createFakeClock();
    const ws11 = new FakeWebSocket(TAB.webSocketDebuggerUrl);
    const p11 = openBoundedSocket(TAB.webSocketDebuggerUrl, {
      timeoutMs: 600,
      WebSocketImpl: makeWebSocketClass(() => ws11),
      setTimeoutFn: clock11.setTimeoutFn,
      clearTimeoutFn: clock11.clearTimeoutFn,
    });
    const expect11 = assert.rejects(p11, (err) => err.code === 'HANDSHAKE_TIMED_OUT');
    await clock11.advanceBy(600);
    await expect11;
    assert.equal(ws11.closed, true);
    assert.equal(ws11.closeCalls, 1);
    assert.equal(ws11.listenerCount(), 0);
    assert.equal(clock11.pendingCount(), 0);

    // Cases 12-13, 18, 20: Handshake timeout where initial close() throws; late open closes owned socket
    const clock12 = createFakeClock();
    const ws12 = new FakeWebSocket(TAB.webSocketDebuggerUrl, {
      onClose: (sock) => {
        if (sock.readyState === 0) {
          throw new Error('Cannot close while CONNECTING');
        }
      },
    });
    const p12 = openBoundedSocket(TAB.webSocketDebuggerUrl, {
      timeoutMs: 500,
      WebSocketImpl: makeWebSocketClass(() => ws12),
      setTimeoutFn: clock12.setTimeoutFn,
      clearTimeoutFn: clock12.clearTimeoutFn,
    });
    const expect12 = assert.rejects(p12, (err) => err.code === 'HANDSHAKE_TIMED_OUT');
    await clock12.advanceBy(500);
    await expect12;
    assert.equal(ws12.closeCalls, 1);
    assert.equal(ws12.closed, false);
    assert.equal(clock12.pendingCount(), 0);
    // Minimal late-disposal listeners remain until late terminal event
    assert.equal(ws12.listenerCount('open'), 1);
    assert.equal(ws12.listenerCount('close'), 1);

    ws12.emitOpen();
    assert.equal(ws12.closeCalls, 2);
    assert.equal(ws12.closed, true);
    assert.equal(ws12.readyState, 3);
    assert.equal(ws12.listenerCount(), 0);

    // Cases 14-15, 17, 20: Operator abort during run where initial close() throws; late open never arms
    const clock14 = createFakeClock();
    const aborter14 = new AbortController();
    const ws14 = new FakeWebSocket(TAB.webSocketDebuggerUrl, {
      onClose: (sock) => {
        if (sock.readyState === 0) {
          throw new Error('Cannot close while CONNECTING');
        }
      },
    });
    let completedAt14 = null;
    const run14 = run(baseArgs({ timeoutMs: '5000' }), {
      fetchFn: async () => ({ ok: true, json: async () => [TAB] }),
      WebSocketImpl: makeWebSocketClass(() => ws14),
      signal: aborter14.signal,
      output: () => {},
      nowFn: clock14.nowFn,
      setTimeoutFn: clock14.setTimeoutFn,
      clearTimeoutFn: clock14.clearTimeoutFn,
    }).then((res) => {
      completedAt14 = clock14.nowFn();
      return res;
    });
    await clock14.advanceBy(25);
    aborter14.abort();
    const res14 = await run14;
    assert.equal(completedAt14, 10_025);
    assert.equal(res14.matchResult, 'aborted');
    assert.equal(res14.disarmResult, 'not_armed');
    assert.equal(ws14.commands.length, 0);
    assert.equal(ws14.closeCalls, 1);
    assert.equal(ws14.closed, false);
    assert.equal(clock14.pendingCount(), 0);

    ws14.emitOpen();
    assert.equal(ws14.closeCalls, 2);
    assert.equal(ws14.closed, true);
    assert.equal(ws14.commands.length, 0);
    assert.equal(ws14.listenerCount(), 0);

    // Case 16 & 18: Delayed non-throwing close / late error and late close clean up all listeners
    const clock16 = createFakeClock();
    const ws16 = new FakeWebSocket(TAB.webSocketDebuggerUrl, {
      onClose: (sock) => (sock.readyState === 0 ? false : undefined),
    });
    const p16 = openBoundedSocket(TAB.webSocketDebuggerUrl, {
      timeoutMs: 400,
      WebSocketImpl: makeWebSocketClass(() => ws16),
      setTimeoutFn: clock16.setTimeoutFn,
      clearTimeoutFn: clock16.clearTimeoutFn,
    });
    const expect16 = assert.rejects(p16, (err) => err.code === 'HANDSHAKE_TIMED_OUT');
    await clock16.advanceBy(400);
    await expect16;
    assert.equal(ws16.listenerCount('close'), 1);
    ws16.emitError(new Error('late error after timeout'));
    assert.equal(ws16.closeCalls, 2);
    ws16.emitCloseOnly();
    assert.equal(ws16.listenerCount(), 0);

    await clock16.advanceBy(0);
    assert.equal(unhandledCount, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('INT-001B controller supports opt-in --require-keyed matching for BE-008 without breaking default unkeyed mode', () => {
  const unkeyedCfg = parseArguments(baseArgs());
  assert.equal(unkeyedCfg.requireKeyed, false);
  assert.equal(responseMatches(pausedEvent(), unkeyedCfg), true);

  const keyedCfg = parseArguments([...baseArgs(), '--require-keyed']);
  assert.equal(keyedCfg.requireKeyed, true);
  assert.equal(responseMatches(pausedEvent(), keyedCfg), false);

  const validKeyedEvent = pausedEvent();
  validKeyedEvent.request.headers['Idempotency-Key'] = '9fcb2a8e-6b87-4f54-a76f-c7d1eb5bd141';
  validKeyedEvent.responseHeaders = [
    { name: 'Content-Type', value: 'application/json' },
    { name: 'Idempotency-Replayed', value: 'false' },
    { name: 'Cache-Control', value: 'no-store' },
  ];
  assert.equal(responseMatches(validKeyedEvent, keyedCfg), true);

  const replayedEvent = {
    ...validKeyedEvent,
    responseHeaders: [
      { name: 'Content-Type', value: 'application/json' },
      { name: 'Idempotency-Replayed', value: 'true' },
      { name: 'Cache-Control', value: 'no-store' },
    ],
  };
  assert.equal(responseMatches(replayedEvent, keyedCfg), false);
});
