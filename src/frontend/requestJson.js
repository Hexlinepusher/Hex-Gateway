import createRequestCancellation from './createRequestCancellation.js';
import readJsonResponse from './readJsonResponse.js';

export default async function requestJson(
  url,
  { method = 'GET', body, signal, timeoutMs = 15_000 } = {}
) {
  const cancellation = createRequestCancellation(signal, timeoutMs);
  try {
    cancellation.signal.throwIfAborted();
    const response = await Promise.race([
      fetch(url, {
        method,
        cache: 'no-store',
        signal: cancellation.signal,
        ...(body === undefined
          ? {}
          : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
      }),
      cancellation.cancelled,
    ]);
    return await Promise.race([readJsonResponse(response), cancellation.cancelled]);
  } catch (error) {
    if (cancellation.signal.aborted) throw cancellation.signal.reason;
    if (error?.definitiveResponse || error?.code === 'client_invalid_response') throw error;
    throw Object.assign(new Error('无法连接控制台，请检查连接后重试。'), {
      code: 'client_network_error',
      unknownOutcome: true,
    });
  } finally {
    cancellation.dispose();
  }
}
