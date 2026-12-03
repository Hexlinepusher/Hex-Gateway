import isExecutionActive from '../execution/isExecutionActive.js';
import restoreDownstreamModel from '../protocols/restoreDownstreamModel.js';

import failResponse from './failResponse.js';
import writeStreamChunk from './writeStreamChunk.js';

export default async function deliverStreamEvent(execution, lifecycle, chunk, log) {
  if (!isExecutionActive(execution) || lifecycle.isStopping) return;
  const context = execution.queueEntry.requestContext;
  const downstreamSignal = context.downstreamAbortController.signal;
  const shutdownSignal = lifecycle.shutdownController.signal;
  if (downstreamSignal.aborted || shutdownSignal.aborted) return;
  try {
    await writeStreamChunk(
      context.httpResponse,
      {
        ...chunk,
        data: restoreDownstreamModel(chunk.data, context.protocol, context.modelDefinition),
      },
      AbortSignal.any([downstreamSignal, shutdownSignal])
    );
  } catch (error) {
    if (!downstreamSignal.aborted && !shutdownSignal.aborted) {
      failResponse(context, log, error);
      throw error;
    }
  }
}
