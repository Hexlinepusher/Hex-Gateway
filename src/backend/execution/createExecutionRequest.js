export default function createExecutionRequest(context) {
  const { httpRequest, parsedBody, modelDefinition } = context;
  return {
    body: { ...parsedBody, model: modelDefinition?.upstreamModel ?? parsedBody.model },
    downstreamModel: parsedBody.model,
    protocol: context.protocol,
    method: httpRequest.method,
    url: httpRequest.url,
    headers: httpRequest.headers,
  };
}
