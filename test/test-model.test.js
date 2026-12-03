import assert from 'node:assert/strict';
import { mkdir, mkdtemp } from 'node:fs/promises';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import listenGatewayServer from '../src/backend/http/listenGatewayServer.js';
import startGateway from '../src/backend/lifecycle/startGateway.js';
import stopGateway from '../src/backend/lifecycle/stopGateway.js';
import createLogOutput from '../src/backend/logging/createLogOutput.js';
import releaseLogOutput from '../src/backend/logging/releaseLogOutput.js';

test('本地测试模型的真实 HTTP 用量契约', { timeout: 10000 }, async (context) => {
  const trash = fileURLToPath(new URL('../.docs/trashcan/', import.meta.url));
  await mkdir(trash, { recursive: true });
  const dataDirectory = await mkdtemp(join(trash, 'test-model-'));
  const portProbe = createServer();
  await listenGatewayServer(portProbe, '127.0.0.1', 0);
  const port = portProbe.address().port;
  await new Promise((resolve) => portProbe.close(resolve));
  const logOutput = createLogOutput(
    new Writable({
      write(_chunk, _encoding, done) {
        done();
      },
    })
  );
  const gateway = await startGateway({
    environment: {
      PORT: String(port),
      GATEWAY_API_KEY: 'test-only',
      UPSTREAM_SERVICE_NAME: 'fixture',
    },
    dataDirectory,
    logOutput,
  });
  context.after(async () => {
    await stopGateway(gateway);
    releaseLogOutput(logOutput);
  });
  const base = `http://127.0.0.1:${port}`;
  const model = '[fixture]Gateway-Test';
  const headers = { authorization: 'Bearer test-only', 'content-type': 'application/json' };

  await context.test('OpenAI 按 include_usage 决定是否在结束标记前报告零用量', async () => {
    for (const streamOptions of [
      undefined,
      null,
      {},
      { include_usage: false },
      { include_usage: true },
    ]) {
      const response = await fetch(`${base}/v1/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ model, stream: true, stream_options: streamOptions }),
        signal: context.signal,
      });
      assert.equal(response.status, 200);
      assert.match(response.headers.get('content-type'), /^text\/event-stream/);
      const events = (await response.text())
        .trim()
        .split('\n\n')
        .map((frame) => {
          assert.match(frame, /^data: /);
          return frame.slice(6);
        });
      assert.equal(events.at(-1), '[DONE]');
      assert.equal(events.filter((event) => event === '[DONE]').length, 1);
      const chunks = events.slice(0, -1).map((event) => JSON.parse(event));
      const choices = chunks.flatMap((chunk) => chunk.choices);
      assert.equal(choices[0].delta.role, 'assistant');
      assert.equal(choices.map((choice) => choice.delta.content ?? '').join(''), 'OK');
      assert.equal(choices.at(-1).finish_reason, 'stop');
      assert.equal(choices.filter((choice) => choice.finish_reason !== null).length, 1);
      for (const chunk of chunks) {
        assert.equal(chunk.id, chunks[0].id);
        assert.equal(chunk.created, chunks[0].created);
        assert.equal(chunk.object, 'chat.completion.chunk');
        assert.equal(chunk.model, model);
      }
      if (streamOptions?.include_usage === true) {
        assert.deepEqual(chunks.at(-1).choices, []);
        assert.deepEqual(chunks.at(-1).usage, {
          prompt_tokens: 0,
          completion_tokens: 0,
          total_tokens: 0,
        });
        assert.equal(chunks.at(-2).choices[0].finish_reason, 'stop');
        assert.equal(chunks.filter((chunk) => chunk.choices.length === 0).length, 1);
        for (const chunk of chunks.slice(0, -1)) assert.equal(chunk.usage, null);
      } else {
        assert.ok(chunks.every((chunk) => !Object.hasOwn(chunk, 'usage')));
        assert.ok(chunks.every((chunk) => chunk.choices.length > 0));
      }
    }
  });

  await context.test('非流式响应始终保留零用量', async () => {
    for (const path of ['/v1/chat/completions', '/v1/messages']) {
      const response = await fetch(`${base}${path}`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ model, stream_options: { include_usage: true } }),
        signal: context.signal,
      });
      assert.equal(response.status, 200);
      const body = await response.json();
      assert.equal(body.model, model);
      assert.deepEqual(
        body.usage,
        path === '/v1/messages'
          ? { input_tokens: 0, output_tokens: 0 }
          : { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 }
      );
    }
  });

  await context.test('Anthropic 流式用量不受 OpenAI 选项影响', async () => {
    const response = await fetch(`${base}/v1/messages`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ model, stream: true, stream_options: { include_usage: true } }),
      signal: context.signal,
    });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /^text\/event-stream/);
    const events = (await response.text())
      .trim()
      .split('\n\n')
      .map((frame) => {
        const [event, data] = frame.split('\n');
        assert.match(data, /^data: /);
        const body = JSON.parse(data.slice(6));
        assert.equal(event, `event: ${body.type}`);
        return body;
      });
    assert.deepEqual(
      events.map((event) => event.type),
      [
        'message_start',
        'content_block_start',
        'content_block_delta',
        'content_block_stop',
        'message_delta',
        'message_stop',
      ]
    );
    assert.equal(events[0].message.model, model);
    assert.deepEqual(events[0].message.usage, { input_tokens: 0, output_tokens: 0 });
    assert.equal(events[2].delta.text, 'OK');
    assert.deepEqual(events[4].usage, { output_tokens: 0 });
    assert.equal(events[4].delta.stop_reason, 'end_turn');
  });
});
