import normalizeError from '../errors/normalizeError.js';

export default function recordShutdownFailure(failures, log, step, error) {
  const cause = normalizeError(error);
  const failure = new Error(`${step}：${cause.message}`, { cause });
  failures.push(failure);
  log('gateway.stop_failed', { reason: failure.message });
}
