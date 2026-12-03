import assert from 'node:assert/strict';
import { mkdir, mkdtemp } from 'node:fs/promises';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import listenGatewayServer from '../src/backend/http/listenGatewayServer.js';
import sendJson from '../src/backend/http/sendJson.js';
import startGateway from '../src/backend/lifecycle/startGateway.js';
import stopGateway from '../src/backend/lifecycle/stopGateway.js';
import createLogOutput from '../src/backend/logging/createLogOutput.js';
import releaseLogOutput from '../src/backend/logging/releaseLogOutput.js';
import createTextChunks from '../src/backend/protocols/createTextChunks.js';
import createTextResponse from '../src/backend/protocols/createTextResponse.js';

test('服务扩展、模型映射与取消收尾的真实 HTTP 契约', { timeout: 10000 }, async (context) => {
  const trash = fileURLToPath(new URL('../.docs/trashcan/', import.meta.url));
  await mkdir(trash, { recursive: true });
  const dataDirectory = await mkdtemp(join(trash, 'service-interface-'));
  const portProbe = createServer();
  await listenGatewayServer(portProbe, '127.0.0.1', 0);
  const port = portProbe.address().port;
  await new Promise((resolve) => portProbe.close(resolve));
  const started = Promise.withResolvers();
  const cancelled = Promise.withResolvers();
  const cleanup = Promise.withResolvers();
  let releaseCount = 0;
  const consumer = {
    id: 'fixture',
    available: true,
    onReleased: () => {
      releaseCount += 1;
    },
  };
  const logOutput = createLogOutput(
    new Writable({
      write(_chunk, _encoding, done) {
        done();
      },
    })
  );
  const observed = [];
  const consoleRequests = [];
  const gateway = await startGateway({
    environment: {
      PORT: String(port),
      GATEWAY_API_KEY: 'test-only',
      UPSTREAM_SERVICE_NAME: 'fixture',
    },
    dataDirectory,
    logOutput,
    createService: () => ({
      additionalModels: [{ id: '[fixture]Chat', upstreamModel: 'upstream-chat' }],
      consumers: [consumer],
      handleConsoleRequest: async (requestContext) => {
        consoleRequests.push(requestContext);
        if (requestContext.pathname === '/api/fixture-invalid') return 'handled';
        if (requestContext.pathname === '/api/fixture-failed') throw new Error('fixture failure');
        if (requestContext.pathname !== '/api/fixture') return false;
        await Promise.resolve();
        sendJson(requestContext.httpResponse, 200, { extension: true });
        return true;
      },
      execute: async ({ uid, request, downstreamSignal, deliverStreamEvent }) => {
        observed.push(request);
        if (request.body.messages[0].content === '等待取消') {
          downstreamSignal.addEventListener('abort', () => cancelled.resolve(), { once: true });
          started.resolve();
          await cleanup.promise;
        }
        const values = { uid, model: request.body.model, text: '测试回复', created: 0 };
        if (request.body.stream) {
          for (const chunk of createTextChunks(values, request.protocol))
            await deliverStreamEvent(chunk);
          return { outcome: 'succeeded', response: { streamed: true } };
        }
        return {
          outcome: 'succeeded',
          response: { body: createTextResponse(values, request.protocol) },
        };
      },
    }),
  });
  context.after(async () => {
    cleanup.resolve();
    await stopGateway(gateway);
    releaseLogOutput(logOutput);
  });
  assert.equal(gateway.httpServer.address().address, '0.0.0.0');
  const base = `http://127.0.0.1:${port}`;
  assert.deepEqual(await (await fetch(`${base}/api/fixture`)).json(), { extension: true });
  assert.deepEqual(Object.keys(consoleRequests[0]).sort(), [
    'httpRequest',
    'httpResponse',
    'pathname',
    'signal',
    'uid',
  ]);
  assert.ok(consoleRequests[0].signal instanceof AbortSignal);
  assert.equal((await fetch(`${base}/api/models`)).status, 200);
  assert.equal((await fetch(`${base}/api/overview`)).status, 200);
  assert.equal((await fetch(`${base}/api/models`, { method: 'POST' })).status, 405);
  assert.equal(consoleRequests.length, 1);
  assert.equal((await fetch(`${base}/api/missing`)).status, 404);
  assert.equal((await fetch(`${base}/api/fixture-invalid`)).status, 500);
  assert.equal((await fetch(`${base}/api/fixture-failed`)).status, 500);
  for (const [parameters, status] of [
    [{ max_completion_tokens: -1 }, 400],
    [{ max_completion_tokens: 128, max_tokens: 0 }, 200],
  ]) {
    const before = observed.length;
    const response = await fetch(`${base}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test-only' },
      body: JSON.stringify({
        model: '[fixture]Chat',
        messages: [{ role: 'user', content: '参数校验' }],
        ...parameters,
      }),
    });
    assert.equal(response.status, status);
    await response.json();
    assert.equal(observed.length, before + (status === 200 ? 1 : 0));
  }
  for (const [protocol, path] of [
    ['openai', '/v1/chat/completions'],
    ['anthropic', '/v1/messages'],
  ]) {
    for (const stream of [null, true]) {
      const messages = [{ role: 'user', content: '原始消息' }];
      const response = await fetch(base + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test-only' },
        body: JSON.stringify({ model: '[fixture]Chat', messages, stream, max_tokens: null }),
      });
      assert.equal(response.status, 200);
      if (stream) {
        const frames = (await response.text())
          .split('\n')
          .filter((line) => line.startsWith('data: {'))
          .map((line) => JSON.parse(line.slice(6)));
        const firstModel = protocol === 'openai' ? frames[0].model : frames[0].message.model;
        assert.equal(firstModel, '[fixture]Chat');
      } else {
        assert.equal((await response.json()).model, '[fixture]Chat');
      }
      assert.equal(observed.at(-1).body.model, 'upstream-chat');
      assert.deepEqual(observed.at(-1).body.messages, messages);
    }
  }
  const abortController = new AbortController();
  const response = fetch(`${base}/v1/chat/completions`, {
    method: 'POST',
    signal: abortController.signal,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test-only' },
    body: JSON.stringify({
      model: '[fixture]Chat',
      messages: [{ role: 'user', content: '等待取消' }],
    }),
  });
  const rejected = assert.rejects(response);
  await started.promise;
  const execution = consumer.currentExecution;
  const previousReleaseCount = releaseCount;
  abortController.abort();
  await cancelled.promise;
  await rejected;
  assert.equal(consumer.currentExecution, execution);
  assert.equal(releaseCount, previousReleaseCount);
  cleanup.resolve();
  await execution.completion;
  assert.equal(releaseCount, previousReleaseCount + 1);
  assert.equal(consumer.currentExecution, null);
});
