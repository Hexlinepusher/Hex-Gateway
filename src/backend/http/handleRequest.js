import normalizeError from '../errors/normalizeError.js';
import detectProtocol from '../protocols/detectProtocol.js';

import cancelDownstreamRequest from './cancelDownstreamRequest.js';
import createRequestContext from './createRequestContext.js';
import failResponse from './failResponse.js';
import observeDownstreamConnection from './observeDownstreamConnection.js';
import routeRequest from './routeRequest.js';
import sendError from './sendError.js';
import sendShutdownResponse from './sendShutdownResponse.js';
import waitForOperation from './waitForOperation.js';
import waitForResponseFinish from './waitForResponseFinish.js';

export default async function handleRequest(application, httpRequest, httpResponse) {
  const context = createRequestContext(httpRequest, httpResponse);
  const downstreamSignal = context.downstreamAbortController.signal;
  httpResponse.setHeader('x-request-id', context.uid);
  const stopObserving = observeDownstreamConnection(
    context,
    (error) => cancelDownstreamRequest(context, application.requestQueue, application.log, error),
    (error) => failResponse(context, application.log, error)
  );
  try {
    context.pathname = new URL(httpRequest.url, 'http://gateway.local').pathname;
    context.protocol = detectProtocol(context.pathname, httpRequest.headers);
    await waitForOperation(routeRequest(application, context), downstreamSignal);
  } catch (error) {
    if (!downstreamSignal.aborted && !context.responseFailure) {
      try {
        const failure = normalizeError(error);
        if (failure.code === 'response_send_failed') {
          failResponse(context, application.log, failure);
        } else if (
          application.lifecycle.isStopping ||
          application.lifecycle.shutdownController.signal.aborted
        ) {
          sendShutdownResponse(context, application.log);
        } else {
          const rejected =
            Number.isInteger(failure.statusCode) &&
            failure.statusCode >= 400 &&
            failure.statusCode < 500;
          application.log(rejected ? 'request.rejected' : 'request.failed', {
            uid: context.uid,
            reason: failure.message,
          });
          sendError(context, failure);
        }
      } catch (responseError) {
        failResponse(context, application.log, responseError);
      }
    }
  } finally {
    try {
      await waitForResponseFinish(httpResponse);
    } catch (error) {
      failResponse(context, application.log, error);
    }
    stopObserving();
    if (!httpRequest.readableEnded && !httpRequest.destroyed) httpRequest.resume();
  }
}
