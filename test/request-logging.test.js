import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { Writable } from 'node:stream';
import test from 'node:test';

import listenGatewayServer from '../src/backend/http/listenGatewayServer.js';
import sendJson from '../src/backend/http/sendJson.js';
import startGateway from '../src/backend/lifecycle/startGateway.js';
import stopGateway from '../src/backend/lifecycle/stopGateway.js';
import createLogOutput from '../src/backend/logging/createLogOutput.js';
import releaseLogOutput from '../src/backend/logging/releaseLogOutput.js';

test('请求错误与响应失败的真实 HTTP 日志', { timeout: 15000 }, async (context) => {
  const probe = createServer();
  await listenGatewayServer(probe, '127.0.0.1', 0);
  const port = probe.address().port;
  await new Promise((resolve) => probe.close(resolve));
  const lines = [];
  const output = new Writable({
    write(chunk, _encoding, done) {
      lines.push(chunk.toString());
      done();
    },
  });
  const logOutput = createLogOutput(output, output);
  let routeFailure;
  let cancellationGate;
  const consumer = { id: 'fixture', available: true };
  const gateway = await startGateway({
    environment: { PORT: String(port), GATEWAY_API_KEY: 'test-only' },
    logOutput,
    createService: () => ({
      consumers: [consumer],
      additionalModels: [{ id: 'fixture' }],
      handleConsoleRequest: async ({ pathname, httpResponse }) => {
        if (pathname === '/api/failure') throw routeFailure;
        if (pathname === '/api/invalid-result') return 'handled';
        if (pathname === '/api/invalid-json') {
          const body = {};
          body.self = body;
          sendJson(httpResponse, 200, body);
          return true;
        }
        if (pathname === '/api/error-response') {
          httpResponse.writeHead = () => {
            throw new Error('错误响应写出失败');
          };
          throw new Error('管理处理失败');
        }
        if (pathname === '/api/response-error') {
          httpResponse.writeHead(200);
          httpResponse.write('partial');
          await new Promise(setImmediate);
          httpResponse.emit('error', new Error('异步响应写出失败'));
          return true;
        }
        return false;
      },
      execute: async ({ request, downstreamSignal, deliverStreamEvent }) => {
        if (request.body.mode === 'cancel') {
          downstreamSignal.addEventListener('abort', () => cancellationGate.cancelled.resolve(), {
            once: true,
          });
          cancellationGate.started.resolve();
          await cancellationGate.release.promise;
          return {
            outcome: request.body.outcome,
            reason: '余额不足',
            upstreamResponse: { code: 520, status: 'Unknown' },
            response: { body: {} },
          };
        }
        if (request.body.wait) await new Promise(setImmediate);
        const body = {};
        body.self = body;
        if (request.body.stream) {
          await deliverStreamEvent({ data: body });
          return { outcome: 'succeeded', response: { streamed: true } };
        }
        return { outcome: 'succeeded', response: { body } };
      },
    }),
  });
  gateway.httpServer.prependListener('request', (request, response) => {
    if (request.url === '/') {
      response.writeHead = () => {
        throw new Error('页面响应写出失败');
      };
    }
  });
  context.after(async () => {
    cancellationGate?.release.resolve();
    await stopGateway(gateway);
    releaseLogOutput(logOutput);
  });
  const base = `http://127.0.0.1:${port}`;
  const headers = { authorization: 'Bearer test-only', 'content-type': 'application/json' };

  await context.test('入口拒绝只记录一次，管理路由的已知拒绝使用同一规则', async () => {
    routeFailure = { message: '管理操作被拒绝', statusCode: 409, code: 'conflict' };
    for (const [path, options, status] of [
      ['/missing', {}, 404],
      ['/v1/models', {}, 403],
      ['/v1/models', { method: 'POST', headers }, 405],
      ['/v1/chat/completions', { method: 'POST', headers, body: '{' }, 400],
      ['/v1/chat/completions', { method: 'POST', headers, body: '{"model":"missing"}' }, 404],
      ['/api/failure', {}, 409],
    ]) {
      const offset = lines.length;
      const response = await fetch(base + path, { ...options, signal: context.signal });
      assert.equal(response.status, status);
      await response.json();
      assert.equal(lines.length - offset, 1);
      assert.match(lines[offset], /\[WARN\] \[request.rejected\]/);
      assert.ok(lines[offset].includes(response.headers.get('x-request-id')));
    }
  });

  await context.test('意外异常及非 Error 拒绝值均返回响应并记录一次', async () => {
    for (const error of [
      new Error('管理处理失败'),
      null,
      undefined,
      '字符串异常',
      { message: '对象异常' },
    ]) {
      routeFailure = error;
      const offset = lines.length;
      const response = await fetch(`${base}/api/failure`, { signal: context.signal });
      assert.equal(response.status, 500);
      assert.equal(typeof (await response.json()).error.message, 'string');
      assert.equal(lines.length - offset, 1);
      assert.match(lines[offset], /\[ERROR\] \[request.failed\]/);
      assert.ok(lines[offset].includes(response.headers.get('x-request-id')));
    }
    const offset = lines.length;
    const response = await fetch(`${base}/api/invalid-result`, { signal: context.signal });
    assert.equal(response.status, 500);
    await response.json();
    assert.equal(lines.length - offset, 1);
    assert.match(lines[offset], /request.failed.*布尔值/);
  });

  await context.test('JSON 和流事件序列化失败不误报客户端取消', async () => {
    for (const body of [
      { model: 'fixture' },
      { model: 'fixture', wait: true },
      { model: 'fixture', stream: true },
    ]) {
      const offset = lines.length;
      await assert.rejects(async () => {
        const response = await fetch(`${base}/v1/chat/completions`, {
          method: 'POST',
          headers,
          body: JSON.stringify(body),
          signal: context.signal,
        });
        await response.text();
      });
      await new Promise(setImmediate);
      const events = lines.slice(offset);
      assert.equal(events.filter((line) => line.includes('[request.response_failed]')).length, 1);
      assert.ok(events.some((line) => line.includes('circular')));
      assert.ok(events.every((line) => !line.includes('[request.terminated]')));
      assert.ok(events.every((line) => !line.includes('[request.failed]')));
      assert.equal(
        events.filter((line) => /\[execution\.(completed|failed|safefinished)\]/.test(line)).length,
        1
      );
    }
  });

  await context.test('响应自身错误和错误响应发送失败分别保留真实原因', async () => {
    for (const [path, reason, processingFailures] of [
      ['/api/response-error', '异步响应写出失败', 0],
      ['/api/error-response', '错误响应写出失败', 1],
      ['/api/invalid-json', 'circular', 0],
      ['/', '页面响应写出失败', 0],
    ]) {
      const offset = lines.length;
      await assert.rejects(async () => {
        const response = await fetch(base + path, { signal: context.signal });
        await response.text();
      });
      await new Promise(setImmediate);
      const events = lines.slice(offset);
      assert.equal(events.filter((line) => line.includes('[request.response_failed]')).length, 1);
      assert.ok(events.some((line) => line.includes(reason)));
      assert.equal(
        events.filter((line) => line.includes('[request.failed]')).length,
        processingFailures
      );
      assert.ok(events.every((line) => !line.includes('[request.terminated]')));
    }
  });

  await context.test('真实下游取消保留一次终结和一次带实际结果的安全收尾', async () => {
    for (const [outcome, description] of [
      ['succeeded', '执行成功'],
      ['failed', '执行失败：余额不足'],
      ['unknown', '收到未知响应：520 Unknown'],
    ]) {
      cancellationGate = {
        started: Promise.withResolvers(),
        cancelled: Promise.withResolvers(),
        release: Promise.withResolvers(),
      };
      const controller = new AbortController();
      const offset = lines.length;
      const response = fetch(`${base}/v1/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ model: 'fixture', mode: 'cancel', outcome }),
        signal: AbortSignal.any([context.signal, controller.signal]),
      });
      const rejected = assert.rejects(response);
      await cancellationGate.started.promise;
      const execution = consumer.currentExecution;
      controller.abort();
      await rejected;
      await cancellationGate.cancelled.promise;
      cancellationGate.release.resolve();
      await execution.completion;
      const events = lines.slice(offset);
      assert.equal(events.filter((line) => line.includes('[request.terminated]')).length, 1);
      assert.equal(events.filter((line) => line.includes('[execution.safefinished]')).length, 1);
      assert.ok(events.some((line) => line.includes(description)));
      assert.ok(events.every((line) => !line.includes('[request.response_failed]')));
      assert.equal(consumer.currentExecution, null);
      assert.equal(gateway.requestQueue.entries.length, 0);
    }
    assert.equal(logOutput.firstError, null);
  });
});
