import normalizeError from '../errors/normalizeError.js';

export default function failResponse(context, log, error) {
  if (context.responseFailure || context.downstreamAbortController.signal.aborted) return;
  const failure = normalizeError(error);
  context.responseFailure = failure;
  context.terminationReason ??= '响应发送失败';
  log('request.response_failed', { uid: context.uid, reason: failure.message });
  context.httpResponse.destroy();
}
