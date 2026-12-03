import createGatewayError from './createGatewayError.js';

export default function mapExecutionErrorForDownstream(error) {
  if (![401, 402, 403].includes(error?.statusCode)) return error;
  return createGatewayError(
    `上游请求失败（HTTP ${error.statusCode}）：${error.message ?? '上游未提供错误说明。'}`,
    { statusCode: 502, code: 'upstream_error', type: 'api_error' }
  );
}
