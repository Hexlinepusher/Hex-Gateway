import isExecutionActive from './isExecutionActive.js';
import recordExecutionCallbackFailure from './recordExecutionCallbackFailure.js';

export default function reportTimeoutCallbackError(upstreamCall, error) {
  const { execution } = upstreamCall;
  const failure = recordExecutionCallbackFailure(upstreamCall, 'onTimeout', error);
  if (!isExecutionActive(execution)) return;
  try {
    void Promise.resolve(upstreamCall.onError(failure)).catch((forwardingError) => {
      recordExecutionCallbackFailure(upstreamCall, 'onError', forwardingError);
    });
  } catch (forwardingError) {
    recordExecutionCallbackFailure(upstreamCall, 'onError', forwardingError);
  }
}
