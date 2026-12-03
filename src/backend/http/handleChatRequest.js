import enqueueRequest from '../concurrency/enqueueRequest.js';
import createGatewayError from '../errors/createGatewayError.js';
import findModel from '../models/findModel.js';
import validateChatRequest from '../protocols/validateChatRequest.js';
import createTestRequestSnapshot from '../testModel/createTestRequestSnapshot.js';
import handleTestRequest from '../testModel/handleTestRequest.js';

import parseRequestBody from './parseRequestBody.js';
import readRequestBody from './readRequestBody.js';
import sendShutdownResponse from './sendShutdownResponse.js';

export default async function handleChatRequest(application, context) {
  const { httpRequest } = context;
  const downstreamSignal = context.downstreamAbortController.signal;
  const shutdownSignal = application.lifecycle.shutdownController.signal;
  const rawBody = await readRequestBody(httpRequest, downstreamSignal, shutdownSignal);
  if (application.lifecycle.isStopping || shutdownSignal.aborted) {
    sendShutdownResponse(context, application.log);
    return;
  }
  context.parsedBody = parseRequestBody(rawBody);
  validateChatRequest(context.parsedBody, context.protocol);
  context.modelDefinition = findModel(application.modelCatalog, context.parsedBody.model);
  if (!context.modelDefinition) {
    throw createGatewayError('Invalid Model ID', {
      statusCode: 404,
      code: 'model_not_found',
      type: 'not_found_error',
    });
  }
  if (context.parsedBody.model === `[${application.configuration.serviceName}]Gateway-Test`) {
    const snapshot = createTestRequestSnapshot(context, rawBody);
    await handleTestRequest(application, context, snapshot);
    return;
  }
  downstreamSignal.throwIfAborted();
  enqueueRequest(application.scheduler, context);
  application.log('request.queued', {
    uid: context.uid,
    protocol: context.protocol,
    model: context.parsedBody.model,
  });
  application.scheduler.dispatch();
}
