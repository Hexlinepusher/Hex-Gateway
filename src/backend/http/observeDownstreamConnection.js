export default function observeDownstreamConnection(requestContext, onCancel, onResponseError) {
  const { httpRequest, httpResponse } = requestContext;
  const onClose = () => {
    if (!httpResponse.writableFinished) onCancel();
  };
  const onError = (error) => {
    onResponseError(error);
    onCancel(error);
  };
  httpRequest.once('aborted', onCancel);
  httpRequest.once('error', onCancel);
  httpResponse.once('close', onClose);
  httpResponse.once('error', onError);
  if (httpRequest.aborted || httpResponse.destroyed) onClose();
  return () => {
    httpRequest.off('aborted', onCancel);
    httpRequest.off('error', onCancel);
    httpResponse.off('close', onClose);
    httpResponse.off('error', onError);
  };
}
