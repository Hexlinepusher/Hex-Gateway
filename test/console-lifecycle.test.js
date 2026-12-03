import assert from 'node:assert/strict';
import test from 'node:test';

import createConsoleState from '../src/frontend/createConsoleState.js';
import refreshModels from '../src/frontend/refreshModels.js';
import requestJson from '../src/frontend/requestJson.js';
import resetOverviewMetric from '../src/frontend/resetOverviewMetric.js';
import resumeConsole from '../src/frontend/resumeConsole.js';
import suspendConsole from '../src/frontend/suspendConsole.js';

test('控制台读取、结果核对和页面恢复', async (context) => {
  const overview = {
    serviceName: 'fixture',
    queue: { length: 0, capacity: 32 },
    consumers: { idleAvailable: 0, available: 0 },
    metrics: {
      averageUpstreamLatencyMs: null,
      averageExecutionDurationMs: null,
      successRate: null,
    },
  };
  const createState = () => {
    const state = createConsoleState(
      Object.fromEntries(
        [
          'serviceName',
          'queueLength',
          'consumerCapacity',
          'upstreamLatency',
          'executionDuration',
          'successRate',
          'overviewStatus',
          'modelStatus',
          'modelList',
        ].map((name) => [name, { textContent: '', replaceChildren() {} }])
      )
    );
    state.modelsLoaded = true;
    return state;
  };

  await context.test('超时覆盖响应体读取，异常正文不进入用户错误', async (subcontext) => {
    let signal;
    subcontext.mock.method(globalThis, 'fetch', async (_url, options) => {
      signal = options.signal;
      return { ok: true, status: 200, json: () => new Promise(() => {}) };
    });
    await assert.rejects(requestJson('/api/overview', { timeoutMs: 10 }), {
      code: 'client_request_timeout',
      unknownOutcome: true,
    });
    assert.equal(signal.aborted, true);
    globalThis.fetch.mock.mockImplementation(async () => {
      throw new Error('不应回显的凭证内容');
    });
    await assert.rejects(requestJson('/api/overview'), {
      code: 'client_network_error',
      message: '无法连接控制台，请检查连接后重试。',
    });
  });

  await context.test('预先取消不发请求，明确的服务器拒绝不标记未知结果', async (subcontext) => {
    const mock = subcontext.mock.method(globalThis, 'fetch', async () => ({
      ok: false,
      status: 409,
      json: async () => ({ error: { code: 'conflict', message: '拒绝' } }),
    }));
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(requestJson('/api/overview', { signal: controller.signal }), {
      code: 'client_request_cancelled',
    });
    assert.equal(mock.mock.callCount(), 0);
    await assert.rejects(requestJson('/api/overview'), (error) => {
      assert.equal(error.definitiveResponse, true);
      assert.equal(error.unknownOutcome, undefined);
      assert.equal(error.code, 'conflict');
      return true;
    });
  });

  await context.test('重置响应丢失后仅查询，不重放写请求', async (subcontext) => {
    const methods = [];
    subcontext.mock.method(globalThis, 'fetch', async (_url, options) => {
      methods.push(options.method);
      if (options.method === 'POST') throw new TypeError('连接中断');
      return { ok: true, status: 200, json: async () => overview };
    });
    const state = createState();
    state.requestController = new AbortController();
    const button = { disabled: false, dataset: { metric: 'successRate' } };
    await resetOverviewMetric(state, button);
    assert.deepEqual(methods, ['POST', 'GET']);
    assert.equal(button.disabled, false);
    assert.equal(state.elements.overviewStatus.textContent, '重置结果未确认，已重新读取最新统计。');
  });

  await context.test(
    '模型首次失败后允许重试，成功后保持结果，暂停时不发请求',
    async (subcontext) => {
      let attempts = 0;
      const request = subcontext.mock.method(globalThis, 'fetch', async () => {
        attempts += 1;
        if (attempts === 1) throw new TypeError('连接中断');
        return { ok: true, status: 200, json: async () => ({ models: [] }) };
      });
      const state = createState();
      state.modelsLoaded = false;
      state.requestController = new AbortController();
      await refreshModels(state);
      assert.equal(state.modelsLoaded, false);
      assert.equal(state.modelsRequestController, null);
      await refreshModels(state);
      assert.equal(state.modelsLoaded, true);
      assert.equal(state.elements.modelStatus.textContent, '');
      await refreshModels(state);
      assert.equal(request.mock.callCount(), 2);
      suspendConsole(state);
      state.modelsLoaded = false;
      await refreshModels(state);
      assert.equal(request.mock.callCount(), 2);
    }
  );

  await context.test(
    '离开页面取消在途请求，恢复只建立一轮轮询，旧响应不覆盖',
    async (subcontext) => {
      const timers = new Set();
      subcontext.mock.method(globalThis, 'setInterval', () => {
        const timer = {};
        timers.add(timer);
        return timer;
      });
      subcontext.mock.method(globalThis, 'clearInterval', (timer) => timers.delete(timer));
      const responses = [];
      subcontext.mock.method(globalThis, 'fetch', async (_url, options) => {
        const deferred = Promise.withResolvers();
        responses.push({ ...deferred, signal: options.signal });
        return deferred.promise;
      });
      const state = createState();
      resumeConsole(state);
      await new Promise(setImmediate);
      assert.equal(responses.length, 1);
      suspendConsole(state);
      assert.equal(responses[0].signal.aborted, true);
      assert.equal(timers.size, 0);
      resumeConsole(state);
      resumeConsole(state);
      await new Promise(setImmediate);
      assert.equal(responses.length, 2);
      assert.equal(timers.size, 1);
      responses[1].resolve({ ok: true, status: 200, json: async () => overview });
      await state.overviewOperation;
      responses[0].resolve({
        ok: true,
        status: 200,
        json: async () => ({ ...overview, serviceName: '旧值' }),
      });
      await new Promise(setImmediate);
      assert.equal(state.elements.serviceName.textContent, 'fixture');
      suspendConsole(state);
      assert.equal(timers.size, 0);
    }
  );
});
