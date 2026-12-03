export default function describeExecutionResult(result) {
  if (result.outcome === 'succeeded') return '执行成功';
  if (result.outcome === 'failed') return `执行失败：${result.reason}`;
  return `收到未知响应：${result.upstreamResponse.code} ${result.upstreamResponse.status}`;
}
