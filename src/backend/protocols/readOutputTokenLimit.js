import createGatewayError from '../errors/createGatewayError.js';

export default function readOutputTokenLimit(body, protocol, defaultMaxTokens) {
  const limit =
    (protocol === 'anthropic' ? undefined : body.max_completion_tokens) ??
    body.max_tokens ??
    defaultMaxTokens;
  if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 1)) {
    throw createGatewayError('Invalid Request Body', {
      statusCode: 400,
      code: 'invalid_request_error',
      type: 'invalid_request_error',
    });
  }
  return limit;
}
