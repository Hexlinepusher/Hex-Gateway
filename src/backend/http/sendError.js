import normalizeError from '../errors/normalizeError.js';
import createErrorResponse from '../protocols/createErrorResponse.js';

import sendJson from './sendJson.js';
import serializeStreamChunk from './serializeStreamChunk.js';

export default function sendError(context, error) {
  const { httpResponse: response, protocol, uid } = context;
  if (
    context.downstreamAbortController.signal.aborted ||
    response.destroyed ||
    response.writableEnded
  )
    return;
  const failure = normalizeError(error);
  const body = createErrorResponse(failure, protocol, uid);
  if (response.headersSent) {
    response.end(
      serializeStreamChunk({
        ...(protocol === 'anthropic' ? { event: 'error' } : {}),
        data: body,
      })
    );
    return;
  }
  const statusCode =
    Number.isInteger(failure.statusCode) && failure.statusCode >= 400 && failure.statusCode <= 599
      ? failure.statusCode
      : 500;
  if (
    statusCode === 429 &&
    typeof failure.retryAfter === 'string' &&
    /^(?:\d+|[A-Za-z]{3}, \d{2} [A-Za-z]{3} \d{4} \d{2}:\d{2}:\d{2} GMT)$/.test(failure.retryAfter)
  ) {
    response.setHeader('Retry-After', failure.retryAfter);
  }
  sendJson(response, statusCode, body);
}
