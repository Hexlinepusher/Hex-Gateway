import assert from 'node:assert/strict';
import test from 'node:test';

import releaseConsumer from '../src/backend/concurrency/releaseConsumer.js';
import finishExecution from '../src/backend/execution/finishExecution.js';

import createExecutionFixture from './helpers/createExecutionFixture.js';

test('释放只改变本轮占用，通知在统计和响应完成后调用一次', () => {
  const detached = createExecutionFixture(() => assert.fail('占用操作不调用服务'));
  assert.equal(releaseConsumer(detached.execution.consumer, {}), false);
  assert.equal(detached.execution.consumer.currentExecution, detached.execution);
  assert.equal(releaseConsumer(detached.execution.consumer, detached.execution), true);
  assert.equal(releaseConsumer(detached.execution.consumer, detached.execution), false);
  const fixture = createExecutionFixture(() => {
    assert.equal(fixture.execution.consumer.currentExecution, null);
    assert.equal(fixture.response.writableEnded, true);
    assert.equal(
      Object.values(fixture.scheduler.statistics.resultsByDate).reduce(
        (sum, day) => sum + day.total,
        0
      ),
      1
    );
    fixture.events.push('released');
  });
  const result = { outcome: 'succeeded', response: { body: { model: 'fixture' } } };
  finishExecution(fixture.scheduler, fixture.execution, result);
  finishExecution(fixture.scheduler, fixture.execution, result);
  assert.deepEqual(fixture.events, ['execution.completed', 'response', 'released', 'dispatch']);
});

test('释放通知失败仍完成响应和调度，并停用对应消费者', async () => {
  for (const onReleased of [
    () => {
      throw new Error('fixture release failure');
    },
    () => Promise.reject(new Error('fixture async release failure')),
  ]) {
    const fixture = createExecutionFixture(onReleased);
    assert.doesNotThrow(() =>
      finishExecution(fixture.scheduler, fixture.execution, {
        outcome: 'succeeded',
        response: { body: { model: 'fixture' } },
      })
    );
    assert.equal(fixture.execution.consumer.available, false);
    assert.equal(fixture.execution.consumer.currentExecution, null);
    assert.equal(fixture.scheduler.requestQueue.entries.length, 0);
    assert.equal(fixture.response.writableEnded, true);
    assert.equal(
      Object.values(fixture.scheduler.statistics.resultsByDate).reduce(
        (sum, day) => sum + day.total,
        0
      ),
      1
    );
    assert.deepEqual(fixture.events, [
      'execution.completed',
      'response',
      'consumer.unavailable',
      'dispatch',
    ]);
    await new Promise(setImmediate);
  }
});
