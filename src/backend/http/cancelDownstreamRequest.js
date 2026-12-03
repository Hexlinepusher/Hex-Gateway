import removeQueueEntry from '../concurrency/removeQueueEntry.js';
import createGatewayError from '../errors/createGatewayError.js';
import normalizeError from '../errors/normalizeError.js';

import recordRequestTermination from './recordRequestTermination.js';

export default function cancelDownstreamRequest(
  requestContext,
  requestQueue,
  log,
  connectionError
) {
  const { downstreamAbortController, httpResponse } = requestContext;
  if (downstreamAbortController.signal.aborted || httpResponse.writableFinished) return;
  const error =
    requestContext.responseFailure ??
    createGatewayError(
      connectionError === undefined
        ? '客户端已断开连接。'
        : `下游连接中断：${normalizeError(connectionError).message}`,
      {
        statusCode: 499,
        code: 'request_cancelled',
        type: 'request_cancelled',
      }
    );
  const queueEntry = requestQueue.entries.find((entry) => entry.requestContext === requestContext);
  if (queueEntry) removeQueueEntry(requestQueue, queueEntry);
  if (!requestContext.responseFailure) recordRequestTermination(requestContext, log, error.message);
  downstreamAbortController.abort(error);
  httpResponse.destroy();
}
