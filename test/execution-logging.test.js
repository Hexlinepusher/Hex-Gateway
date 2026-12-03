import assert from 'node:assert/strict';
import test from 'node:test';

import dispatchRequests from '../src/backend/concurrency/dispatchRequests.js';
import normalizeError from '../src/backend/errors/normalizeError.js';
import executeRequest from '../src/backend/execution/executeRequest.js';
import reportUpstreamTimeout from '../src/backend/execution/reportUpstreamTimeout.js';
import writeExecutionResultLog from '../src/backend/execution/writeExecutionResultLog.js';
import formatLogLine from '../src/backend/logging/formatLogLine.js';
import getLogEventDefinition from '../src/backend/logging/getLogEventDefinition.js';

import createExecutionFixture from './helpers/createExecutionFixture.js';

test('执行结果、回调和收尾异常的日志契约', async (context) => {
  await context.test('安全收尾只记录一次实际结果，未知响应说明请求去向', () => {
    const fixture = createExecutionFixture();
    const entries = [];
    const log = (event, parameters) => {
      const placeholders = [
        ...getLogEventDefinition(event).messageTemplate.matchAll(/\$\{([^}]+)\}/g),
      ].map((match) => match[1]);
      assert.deepEqual(Object.keys(parameters).sort(), [...new Set(placeholders)].sort());
      entries.push({ event, line: formatLogLine(event, parameters) });
    };
    const unknown = { outcome: 'unknown', upstreamResponse: { code: 520, status: 'Unknown' } };
    for (const [disposition, action] of [
      ['retry', '请求已解锁，继续等待'],
      ['respond', '请求已终结'],
      ['shutdown', '请求已解锁，等待网关关闭处理'],
    ]) {
      writeExecutionResultLog(log, fixture.execution, unknown, disposition);
      assert.equal(entries.at(-1).event, 'execution.unknownresult');
      assert.ok(entries.at(-1).line.endsWith(`收到未知响应：520 Unknown；${action}\n`));
    }
    fixture.execution.queueEntry.requestContext.downstreamAbortController.abort();
    for (const [result, description] of [
      [{ outcome: 'succeeded' }, '执行成功'],
      [{ outcome: 'failed', reason: '余额不足' }, '执行失败：余额不足'],
      [unknown, '收到未知响应：520 Unknown'],
    ]) {
      const count = entries.length;
      writeExecutionResultLog(log, fixture.execution, result, 'discard');
      assert.equal(entries.length, count + 1);
      assert.equal(entries.at(-1).event, 'execution.safefinished');
      assert.ok(
        entries.at(-1).line.endsWith(`消费者fixture已完成被取消的请求fixture：${description}\n`)
      );
    }
  });

  await context.test('同步和异步回调异常保留名称与原始原因，不覆盖有效执行结果', async () => {
    for (const asynchronous of [false, true]) {
      const fixture = createExecutionFixture();
      const entries = [];
      fixture.scheduler.log = (event, parameters) =>
        entries.push({
          event,
          parameters,
          line: formatLogLine(event, parameters),
        });
      fixture.execution.queueEntry.requestContext.httpRequest = {
        method: 'POST',
        url: '/v1/messages',
        headers: {},
      };
      fixture.scheduler.configuration.idleTimeoutMs = 5000;
      fixture.scheduler.configuration.totalTimeoutMs = 5000;
      fixture.scheduler.execute = async ({ startUpstreamCallTracking }) => {
        const call = startUpstreamCallTracking({
          onTimeout() {
            if (asynchronous) return Promise.reject('超时处理失败');
            throw new Error('超时处理失败');
          },
          onError() {
            if (asynchronous) return Promise.reject(null);
            throw null;
          },
        });
        reportUpstreamTimeout(call, 'idle', call.idleTimer);
        await new Promise(setImmediate);
        return { outcome: 'succeeded', response: { body: {} } };
      };
      await executeRequest(fixture.scheduler, fixture.execution);
      assert.deepEqual(
        entries.map((entry) => entry.event),
        ['execution.callback_failed', 'execution.callback_failed', 'execution.completed']
      );
      assert.deepEqual(
        entries.slice(0, 2).map((entry) => [entry.parameters.callback, entry.parameters.reason]),
        [
          ['onTimeout', '超时处理失败'],
          ['onError', 'null'],
        ]
      );
      assert.ok(entries.slice(0, 2).every((entry) => entry.line.includes('[ERROR]')));
      assert.equal(fixture.execution.callbackError.message, '超时处理失败');
      assert.equal(fixture.execution.activeUpstreamCalls.size, 0);
      assert.equal(fixture.execution.consumer.currentExecution, null);
      assert.equal(fixture.response.writableEnded, true);
    }
  });

  await context.test('迟到的回调拒绝只记录所属轮次，不调用已经失效的错误转发', async () => {
    const fixture = createExecutionFixture();
    const entries = [];
    const timeout = Promise.withResolvers();
    let forwardingCount = 0;
    fixture.scheduler.log = (event, parameters) => entries.push({ event, parameters });
    fixture.execution.queueEntry.requestContext.httpRequest = {
      method: 'POST',
      url: '/v1/messages',
      headers: {},
    };
    fixture.scheduler.configuration.idleTimeoutMs = 5000;
    fixture.scheduler.configuration.totalTimeoutMs = 5000;
    fixture.scheduler.execute = async ({ startUpstreamCallTracking }) => {
      const call = startUpstreamCallTracking({
        onTimeout: () => timeout.promise,
        onError: () => {
          forwardingCount += 1;
        },
      });
      reportUpstreamTimeout(call, 'idle', call.idleTimer);
      return { outcome: 'succeeded', response: { body: {} } };
    };
    await executeRequest(fixture.scheduler, fixture.execution);
    const nextExecution = {};
    fixture.execution.consumer.currentExecution = nextExecution;
    timeout.reject(new Error('迟到的回调异常'));
    await new Promise(setImmediate);
    assert.deepEqual(
      entries.map((entry) => entry.event),
      ['execution.completed', 'execution.callback_failed']
    );
    assert.equal(entries[1].parameters.attempt, 1);
    assert.equal(entries[1].parameters.reason, '迟到的回调异常');
    assert.equal(forwardingCount, 0);
    assert.equal(fixture.execution.callbackError, undefined);
    assert.equal(fixture.execution.consumer.currentExecution, nextExecution);
  });

  await context.test('收尾异常即时记录并结束未交付的响应，不重复结算已有结果', async () => {
    for (const afterResponse of [false, true]) {
      const fixture = createExecutionFixture();
      const { scheduler, execution: previous, response } = fixture;
      const consumer = previous.consumer;
      const statistics = scheduler.statistics;
      const entries = [];
      consumer.currentExecution = null;
      previous.queueEntry.lockedExecution = null;
      previous.queueEntry.requestContext.httpRequest = {
        method: 'POST',
        url: '/v1/messages',
        headers: {},
      };
      response.writeHead = function (statusCode) {
        this.statusCode = statusCode;
        this.headersSent = true;
      };
      scheduler.log = (event, parameters) =>
        entries.push({ event, line: formatLogLine(event, parameters) });
      scheduler.consumers = [consumer];
      scheduler.isDispatching = false;
      scheduler.execute = async () => ({ outcome: 'succeeded', response: { body: {} } });
      if (afterResponse) {
        scheduler.dispatch = () => {
          throw new Error('后续调度失败');
        };
      } else {
        scheduler.statistics = new Proxy(statistics, {
          get(target, field) {
            if (field === 'resultsByDate') throw new Error('统计记录失败');
            return target[field];
          },
        });
      }
      dispatchRequests(scheduler);
      const execution = consumer.currentExecution;
      await assert.rejects(execution.completion, afterResponse ? /后续调度失败/ : /统计记录失败/);
      assert.equal(entries.filter((entry) => entry.event === 'execution.cleanup_failed').length, 1);
      assert.ok(entries.at(-1).line.includes('[ERROR] [execution.cleanup_failed]'));
      assert.equal(
        entries.filter((entry) => entry.event === 'execution.completed').length,
        afterResponse ? 1 : 0
      );
      assert.equal(
        Object.values(statistics.resultsByDate).reduce((sum, day) => sum + day.total, 0),
        afterResponse ? 1 : 0
      );
      assert.equal(response.writableEnded, true);
      assert.equal(response.statusCode, afterResponse ? 200 : 500);
      assert.equal(fixture.events.filter((event) => event === 'response').length, 1);
    }
  });

  await context.test('错误规范化保留原始对象和协议字段，并接受非 Error 值', () => {
    const original = new Error('原始异常');
    assert.equal(normalizeError(original), original);
    const structured = Object.freeze({
      message: '暂时不可用',
      statusCode: 429,
      code: 'limited',
      type: 'rate_limit_error',
      retryAfter: '5',
    });
    const failure = normalizeError(structured);
    assert.equal(failure.cause, structured);
    for (const [field, value] of Object.entries(structured)) assert.equal(failure[field], value);
    for (const value of [null, undefined, '异常', 0]) {
      assert.equal(normalizeError(value).message, String(value));
    }
    assert.equal(normalizeError(Object.create(null)).message, '无法读取错误原因。');
  });
});
