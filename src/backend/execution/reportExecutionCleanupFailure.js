import normalizeError from '../errors/normalizeError.js';
import sendExecutionResult from '../http/sendExecutionResult.js';

import createExecutionFailure from './createExecutionFailure.js';

export default function reportExecutionCleanupFailure(scheduler, execution, error) {
  const failure = normalizeError(error);
  const context = execution.queueEntry.requestContext;
  scheduler.log('execution.cleanup_failed', {
    uid: context.uid,
    consumerId: execution.consumer.id,
    attempt: execution.number,
    reason: failure.message,
  });
  context.terminationReason ??= '执行收尾失败';
  sendExecutionResult(context, createExecutionFailure(failure).response, scheduler.log);
}
