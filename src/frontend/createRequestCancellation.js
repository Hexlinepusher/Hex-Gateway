export default function createRequestCancellation(signal, timeoutMs) {
  const controller = new AbortController();
  let rejectCancellation;
  const cancelled = new Promise((_resolve, reject) => {
    rejectCancellation = reject;
  });
  cancelled.catch(() => undefined);
  const cancel = (timedOut) => {
    if (controller.signal.aborted) return;
    const error = Object.assign(new Error(timedOut ? '请求超时，请稍后重试。' : '请求已取消。'), {
      code: timedOut ? 'client_request_timeout' : 'client_request_cancelled',
      unknownOutcome: true,
    });
    controller.abort(error);
    rejectCancellation(error);
  };
  const abort = () => cancel(false);
  const timer = setTimeout(() => cancel(true), timeoutMs);
  signal?.addEventListener('abort', abort, { once: true });
  if (signal?.aborted) abort();
  return {
    signal: controller.signal,
    cancelled,
    dispose() {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    },
  };
}
