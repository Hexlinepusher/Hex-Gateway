import requestJson from './requestJson.js';

export default function requestMetricReset(metric, options) {
  return requestJson(`/api/statistics/${encodeURIComponent(metric)}/reset`, {
    ...options,
    method: 'POST',
    timeoutMs: 60_000,
  });
}
