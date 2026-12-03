export default function restoreDownstreamModel(body, protocol, modelDefinition) {
  if (!modelDefinition?.upstreamModel || !body || typeof body !== 'object' || Array.isArray(body))
    return body;
  const model = modelDefinition.id;
  if (typeof body.model === 'string') return { ...body, model };
  if (
    protocol === 'anthropic' &&
    body.type === 'message_start' &&
    typeof body.message?.model === 'string'
  ) {
    return { ...body, message: { ...body.message, model } };
  }
  return body;
}
