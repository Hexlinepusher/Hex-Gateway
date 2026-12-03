export default async function handleServiceConsoleRequest(handler, context) {
  if (handler === undefined) return false;
  const handled = await handler({
    uid: context.uid,
    pathname: context.pathname,
    httpRequest: context.httpRequest,
    httpResponse: context.httpResponse,
    signal: context.downstreamAbortController.signal,
  });
  if (typeof handled !== 'boolean') {
    throw new TypeError('服务管理路由必须返回是否已处理请求的布尔值。');
  }
  return handled;
}
