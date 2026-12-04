import test from 'node:test';
import assert from 'node:assert/strict';

import {
  parseArguments, requestPattern, responseMatches, ResponseLossController,
  run, selectLocalTab,
} from './qa010a2_response_loss.js';

const KEY = '9fcb2a8e-6b87-4f54-a76f-c7d1eb5bd141';
const TAB = {
  type: 'page',
  url: 'http://localhost:5173/patient/chat',
  webSocketDebuggerUrl: 'ws://127.0.0.1:9223/devtools/page/qa010b-1',
};

function paused({ id = 'one', method = 'POST', url = 'http://127.0.0.1:8000/clinical-chat/conversations',
  status = 200, key = KEY, replayed = 'false', cache = 'no-store' } = {}) {
  return {
    requestId: id,
    request: {
      method, url, headers: { Authorization: 'Bearer synthetic-secret', 'Idempotency-Key': key },
      postData: 'synthetic clinical payload that must not be logged',
    },
    responseStatusCode: status,
    responseHeaders: [
      { name: 'Idempotency-Replayed', value: replayed },
      { name: 'Cache-Control', value: cache },
    ],
  };
}

test('disabled by default and requires explicit exact activation', async () => {
  let connected = false;
  await assert.rejects(run([], { fetchFn: () => { connected = true; } }), /Explicit --arm/);
  assert.equal(connected, false);
  assert.deepEqual(parseArguments(['--arm', '--surface', 'page', '--operation', 'conversation_create']),
    { surface: 'page', operation: 'conversation_create' });
  assert.throws(() => parseArguments(['--arm', '--surface', 'page', '--operation', 'unknown']));
  const sent = [];
  const controller = new ResponseLossController({ operation: 'conversation_create',
    send: async (name, args) => sent.push([name, args]) });
  assert.equal(controller.state, 'disarmed');
  assert.equal(await controller.handlePaused(paused()), 'continued');
  assert.deepEqual(sent, [['Fetch.continueRequest', { requestId: 'one' }]]);
  const aborted = new AbortController();
  aborted.abort();
  assert.equal(await run(['--arm', '--surface', 'page', '--operation', 'conversation_create'], {
    signal: aborted.signal, fetchFn: () => { connected = true; },
  }), 'aborted');
  assert.equal(connected, false);
});

test('local tab and DevTools socket restrictions reject deployed targets', () => {
  assert.equal(selectLocalTab([TAB], 'page'), TAB.webSocketDebuggerUrl);
  assert.throws(() => selectLocalTab([], 'page'));
  assert.throws(() => selectLocalTab([TAB, TAB], 'page'));
  assert.throws(() => selectLocalTab([{ ...TAB, url: 'https://deployed.example/patient/chat' }], 'page'));
  assert.throws(() => selectLocalTab([{ ...TAB, webSocketDebuggerUrl: 'ws://deployed.example:9223/devtools/page/x' }], 'page'));
  assert.throws(() => selectLocalTab([{ ...TAB, webSocketDebuggerUrl: 'ws://127.0.0.1:9224/devtools/page/x' }], 'page'));
  assert.throws(() => selectLocalTab([{ ...TAB, url: 'http://localhost:5173/patient/chat?key=secret' }], 'page'));
  assert.equal(selectLocalTab([{ ...TAB, url: 'http://localhost:5173/dashboard' }], 'drawer'), TAB.webSocketDebuggerUrl);
});

test('request matching is exact by method, origin, path, key and successful headers', () => {
  assert.deepEqual(requestPattern('conversation_create'), {
    urlPattern: 'http://127.0.0.1:8000/clinical-chat/conversations', requestStage: 'Response',
  });
  assert.equal(responseMatches(paused(), 'conversation_create'), true);
  assert.equal(responseMatches(paused({ url: 'http://127.0.0.1:8000/clinical-chat/conversations/41/messages' }), 'patient_message'), true);
  for (const mismatch of [
    { method: 'OPTIONS' }, { method: 'GET' }, { status: 409 },
    { url: 'https://deployed.example/clinical-chat/conversations' },
    { url: 'http://127.0.0.1:8000/token' },
    { url: 'http://127.0.0.1:8000/clinical-chat/operations/conversation_create/' + KEY },
    { url: 'http://127.0.0.1:8000/clinical-chat/conversations?x=1' },
    { key: null }, { key: KEY.toUpperCase() }, { replayed: 'true' }, { cache: 'public' },
  ]) {
    assert.equal(responseMatches(paused(mismatch), 'conversation_create'), false);
  }
});

test('one successful response is withheld, with no request modification or sensitive command data', async () => {
  const commands = [];
  const controller = new ResponseLossController({ operation: 'conversation_create',
    send: async (name, args) => commands.push([name, args]) });
  controller.arm();
  const original = paused();
  const before = structuredClone(original);
  assert.equal(await controller.handlePaused(original), 'faulted');
  assert.equal(controller.state, 'fired');
  assert.deepEqual(original, before);
  assert.deepEqual(commands[0], ['Fetch.failRequest', { requestId: 'one', errorReason: 'Failed' }]);
  assert.equal(JSON.stringify(commands).includes('synthetic-secret'), false);
  assert.equal(JSON.stringify(commands).includes('synthetic clinical payload'), false);
  assert.equal(await controller.handlePaused(paused({ id: 'two' })), 'continued');
  assert.equal(await controller.handlePaused(paused({ id: 'get', method: 'GET' })), 'continued');
  assert.equal(commands.filter(([method]) => method === 'Fetch.failRequest').length, 1);
  controller.reset();
  assert.equal(controller.state, 'disarmed');
  assert.equal(await controller.handlePaused(paused({ id: 'after-reset' })), 'continued');
});

test('nonmatching operations and reconciliation GET always continue', async () => {
  const commands = [];
  const controller = new ResponseLossController({ operation: 'patient_message',
    send: async (name, args) => commands.push([name, args]) });
  controller.arm();
  assert.equal(await controller.handlePaused(paused()), 'continued');
  assert.equal(await controller.handlePaused(paused({ method: 'GET',
    url: `http://127.0.0.1:8000/clinical-chat/operations/patient_message/${KEY}` })), 'continued');
  assert.equal(await controller.handlePaused(paused({ url: 'http://127.0.0.1:8000/clinical-chat/conversations/41/messages' })), 'faulted');
  assert.deepEqual(commands.map(([method]) => method), [
    'Fetch.continueRequest', 'Fetch.continueRequest', 'Fetch.failRequest',
  ]);
});

test('failed DevTools fault command resumes request and disarms', async () => {
  const commands = [];
  const controller = new ResponseLossController({ operation: 'conversation_create',
    send: async (name) => {
      commands.push(name);
      if (name === 'Fetch.failRequest') throw new Error('synthetic CDP failure');
    } });
  controller.arm();
  await assert.rejects(controller.handlePaused(paused()), /synthetic CDP failure/);
  assert.equal(controller.state, 'disarmed');
  assert.deepEqual(commands, ['Fetch.failRequest', 'Fetch.continueRequest']);
});

class FakeSocket {
  constructor() {
    this.listeners = new Map();
    this.commands = [];
    this.closed = false;
  }
  addEventListener(name, callback) { this.listeners.set(name, callback); }
  emit(message) { this.listeners.get('message')?.({ data: JSON.stringify(message) }); }
  send(payload) {
    const command = JSON.parse(payload);
    this.commands.push(command);
    queueMicrotask(() => this.emit({ id: command.id, result: {} }));
    if (command.method === 'Fetch.enable') {
      setTimeout(() => this.emit({ method: 'Fetch.requestPaused', params: paused() }), 0);
    }
  }
  close() { this.closed = true; this.listeners.get('close')?.(); }
}

test('mocked CDP lifecycle arms, fails once, disables and logs no clinical data', async () => {
  const socket = new FakeSocket();
  const logs = [];
  let fetched;
  const result = await run(['--arm', '--surface', 'page', '--operation', 'conversation_create'], {
    fetchFn: async (url) => {
      fetched = url;
      return { ok: true, json: async () => [TAB] };
    },
    openSocketFn: async () => socket,
    timeoutMs: 100,
    output: (line) => logs.push(line),
  });
  assert.equal(fetched, 'http://127.0.0.1:9223/json/list');
  assert.equal(result, 'faulted');
  assert.deepEqual(socket.commands.map((command) => command.method), [
    'Fetch.enable', 'Fetch.failRequest', 'Fetch.disable',
  ]);
  assert.equal(socket.closed, true);
  assert.equal(JSON.stringify(socket.commands).includes('Bearer'), false);
  assert.equal(JSON.stringify(logs).includes('synthetic clinical payload'), false);
  assert.equal(JSON.stringify(logs).includes(KEY), false);
});

test('closed DevTools connection disarms promptly', async () => {
  const socket = new FakeSocket();
  socket.send = function send(payload) {
    const command = JSON.parse(payload);
    this.commands.push(command);
    queueMicrotask(() => this.emit({ id: command.id, result: {} }));
    if (command.method === 'Fetch.enable') setTimeout(() => this.close(), 0);
  };
  await assert.rejects(run(['--arm', '--surface', 'page', '--operation', 'conversation_create'], {
    fetchFn: async () => ({ ok: true, json: async () => [TAB] }),
    openSocketFn: async () => socket, timeoutMs: 100,
    output: () => {},
  }), /DevTools connection closed/);
  assert.equal(socket.closed, true);
  assert.equal(socket.commands.some(({ method }) => method === 'Fetch.failRequest'), false);
});
