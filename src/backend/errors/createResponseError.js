import normalizeError from './normalizeError.js';

export default function createResponseError(error) {
  const cause = normalizeError(error);
  return Object.assign(new Error(cause.message, { cause }), { code: 'response_send_failed' });
}
