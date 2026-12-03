import assert from 'node:assert/strict';
import test from 'node:test';

import createGatewayError from '../src/backend/errors/createGatewayError.js';
import createGatewayServer from '../src/backend/http/createGatewayServer.js';
import handleRequest from '../src/backend/http/handleRequest.js';
import listenGatewayServer from '../src/backend/http/listenGatewayServer.js';
import sendExecutionResult from '../src/backend/http/sendExecutionResult.js';
import serializeStreamChunk from '../src/backend/http/serializeStreamChunk.js';
import createTextChunks from '../src/backend/protocols/createTextChunks.js';
import createTextResponse from '../src/backend/protocols/createTextResponse.js';

test('下游执行错误与网关入口错误分别处理', { timeout: 15_000 }, async (context) => {
  const lifecycle = { isStopping: false, shutdownController: new AbortController() };
  const requestQueue = { entries: [], capacity: 4 };
  let executionError;
  let startStreamBeforeError = false;
  let executionCount = 0;
  const application = {
    lifecycle,
    requestQueue,
    configuration: { apiKey: 'downstream-fixture-key' },
    modelCatalog: [{ id: 'downstream-fixture-model' }],
    log: () => {},
    scheduler: {
      lifecycle,
      requestQueue,
      dispatch() {
        const entry = requestQueue.entries.shift();
        if (!entry) return;
        executionCount += 1;
        const requestContext = entry.requestContext;
        const { protocol, parsedBody, httpResponse } = requestContext;
        const reply = {
          uid: requestContext.uid,
          model: parsedBody.model,
          created: 0,
          text: '已有正文',
        };
        if (parsedBody.stream === true && (!executionError || startStreamBeforeError)) {
          httpResponse.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
          const chunks = createTextChunks(reply, protocol);
          const delivered = executionError
            ? chunks.slice(0, protocol === 'anthropic' ? 3 : 2)
            : chunks;
          for (const chunk of delivered) httpResponse.write(serializeStreamChunk(chunk));
        }
        sendExecutionResult(
          requestContext,
          executionError
            ? { error: executionError }
            : parsedBody.stream === true
              ? { streamed: true }
              : { body: createTextResponse(reply, protocol) },
          application.log
        );
      },
    },
  };
  const server = createGatewayServer((request, response) =>
    handleRequest(application, request, response)
  );
  await listenGatewayServer(server, '127.0.0.1', 0);
  context.after(async () => {
    const closed = new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    );
    server.closeAllConnections();
    await closed;
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const requestBody = {
    model: 'downstream-fixture-model',
    messages: [{ role: 'user', content: '你好' }],
  };
  for (const [protocol, path, credentials] of [
    ['openai', '/v1/chat/completions', { authorization: 'Bearer downstream-fixture-key' }],
    [
      'anthropic',
      '/v1/messages',
      { 'x-api-key': 'downstream-fixture-key', 'anthropic-version': '2023-06-01' },
    ],
  ]) {
    const headers = { 'content-type': 'application/json', ...credentials };
    await context.test(`${protocol}：执行错误映射且不改写原始错误`, async () => {
      for (const statusCode of [401, 402, 403, 400, 404, 405, 429, 500, 502, 503, 504]) {
        const source = Object.freeze(
          createGatewayError('原始错误说明', {
            statusCode,
            code: 'original_error_code',
            type: 'original_error_type',
          })
        );
        executionError = source;
        startStreamBeforeError = false;
        for (const stream of [false, true]) {
          const response = await fetch(baseUrl + path, {
            method: 'POST',
            headers,
            body: JSON.stringify({ ...requestBody, stream }),
            signal: context.signal,
          });
          const mapped = [401, 402, 403].includes(statusCode);
          assert.equal(response.status, mapped ? 502 : statusCode);
          assert.match(response.headers.get('content-type'), /^application\/json/);
          const body = await response.json();
          assert.equal(body.error.code, mapped ? 'upstream_error' : 'original_error_code');
          assert.equal(body.error.type, mapped ? 'api_error' : 'original_error_type');
          assert.equal(
            body.error.message,
            mapped ? `上游请求失败（HTTP ${statusCode}）：原始错误说明` : '原始错误说明'
          );
          if (protocol === 'anthropic') {
            assert.equal(body.type, 'error');
            assert.equal(body.request_id, response.headers.get('x-request-id'));
          }
          assert.equal(source.statusCode, statusCode);
          assert.equal(source.message, '原始错误说明');
          assert.equal(source.code, 'original_error_code');
          assert.equal(source.type, 'original_error_type');
        }
      }
    });
    await context.test(`${protocol}：限流保留有效 Retry-After`, async () => {
      startStreamBeforeError = false;
      for (const [retryAfter, expected] of [
        ['30', '30'],
        ['Wed, 02 Dec 2026 12:00:00 GMT', 'Wed, 02 Dec 2026 12:00:00 GMT'],
        [undefined, null],
        ['invalid\r\nheader', null],
      ]) {
        executionError = Object.assign(createGatewayError('限流', { statusCode: 429 }), {
          retryAfter,
        });
        const response = await fetch(baseUrl + path, {
          method: 'POST',
          headers,
          body: JSON.stringify(requestBody),
          signal: context.signal,
        });
        assert.equal(response.status, 429);
        assert.equal(response.headers.get('retry-after'), expected);
        await response.json();
      }
    });
    await context.test(`${protocol}：入口鉴权和请求校验保留原有状态`, async () => {
      for (const [requestHeaders, body, expectedStatus, expectedCode] of [
        [{ 'content-type': 'application/json' }, requestBody, 403, 'invalid_api_key'],
        [headers, { ...requestBody, stream: 'false' }, 400, 'invalid_request_error'],
        [headers, { ...requestBody, model: 'missing-model' }, 404, 'model_not_found'],
      ]) {
        const before = executionCount;
        const response = await fetch(baseUrl + path, {
          method: 'POST',
          headers: requestHeaders,
          body: JSON.stringify(body),
          signal: context.signal,
        });
        assert.equal(response.status, expectedStatus);
        assert.equal((await response.json()).error.code, expectedCode);
        assert.equal(executionCount, before);
      }
    });
    await context.test(`${protocol}：流已开始时保留正文并通过错误事件结束`, async () => {
      for (const statusCode of [401, 402, 403, 429, 504]) {
        startStreamBeforeError = true;
        executionError = createGatewayError('流内错误', { statusCode });
        const response = await fetch(baseUrl + path, {
          method: 'POST',
          headers,
          body: JSON.stringify({ ...requestBody, stream: true }),
          signal: context.signal,
        });
        assert.equal(response.status, 200);
        assert.match(response.headers.get('content-type'), /^text\/event-stream/);
        const stream = await response.text();
        assert.ok(stream.includes('已有正文'));
        assert.ok(!stream.includes('[DONE]'));
        assert.ok(!stream.includes('message_stop'));
        const frames = stream.trim().split('\n\n');
        const lastFrame = frames.at(-1);
        const error = JSON.parse(
          lastFrame
            .split('\n')
            .find((line) => line.startsWith('data: '))
            .slice(6)
        );
        assert.equal(error.error.type, 'api_error');
        assert.equal(
          error.error.message,
          [401, 402, 403].includes(statusCode)
            ? `上游请求失败（HTTP ${statusCode}）：流内错误`
            : '流内错误'
        );
        assert.equal(frames.filter((frame) => frame.includes('"error":')).length, 1);
        if (protocol === 'anthropic') assert.ok(lastFrame.startsWith('event: error\n'));
      }
    });
    await context.test(`${protocol}：正常 JSON 和流式响应不受影响`, async () => {
      executionError = undefined;
      startStreamBeforeError = false;
      for (const stream of [undefined, null, false, true]) {
        const response = await fetch(baseUrl + path, {
          method: 'POST',
          headers,
          body: JSON.stringify({ ...requestBody, stream }),
          signal: context.signal,
        });
        assert.equal(response.status, 200);
        if (stream === true) {
          assert.match(response.headers.get('content-type'), /^text\/event-stream/);
          assert.ok(
            (await response.text()).includes(protocol === 'anthropic' ? 'message_stop' : '[DONE]')
          );
        } else {
          assert.match(response.headers.get('content-type'), /^application\/json/);
          const body = await response.json();
          assert.equal(
            protocol === 'anthropic' ? body.content[0].text : body.choices[0].message.content,
            '已有正文'
          );
        }
      }
    });
  }
});
