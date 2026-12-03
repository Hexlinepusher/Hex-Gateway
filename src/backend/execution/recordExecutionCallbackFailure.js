import normalizeError from '../errors/normalizeError.js';

import isExecutionActive from './isExecutionActive.js';

export default function recordExecutionCallbackFailure(upstreamCall, callback, error) {
  const { execution, log } = upstreamCall;
  const failure = normalizeError(error);
  if (isExecutionActive(execution)) execution.callbackError ??= failure;
  log('execution.callback_failed', {
    uid: execution.queueEntry.requestContext.uid,
    consumerId: execution.consumer.id,
    attempt: execution.number,
    callback,
    reason: failure.message,
  });
  return failure;
}
