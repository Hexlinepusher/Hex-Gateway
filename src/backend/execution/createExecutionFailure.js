import createGatewayError from '../errors/createGatewayError.js';
import normalizeError from '../errors/normalizeError.js';

export default function createExecutionFailure(error) {
  return {
    outcome: 'failed',
    retryRequested: false,
    reason: normalizeError(error).message,
    response: {
      error: createGatewayError('Internal Execution Error', {
        statusCode: 500,
        code: 'internal_execution_error',
      }),
    },
  };
}
