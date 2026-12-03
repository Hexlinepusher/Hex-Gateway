export default async function readJsonResponse(response) {
  let result;
  try {
    result = await response.json();
  } catch {
    throw Object.assign(new Error(`服务返回了无法读取的响应（HTTP ${response.status}）。`), {
      code: 'client_invalid_response',
      statusCode: response.status,
      unknownOutcome: true,
    });
  }
  if (!response.ok) {
    throw Object.assign(
      new Error(result?.error?.message || `请求失败（HTTP ${response.status}）。`),
      { code: result?.error?.code, statusCode: response.status, definitiveResponse: true }
    );
  }
  return result;
}
