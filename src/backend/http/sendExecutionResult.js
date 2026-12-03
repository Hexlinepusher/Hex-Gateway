import mapExecutionErrorForDownstream from '../errors/mapExecutionErrorForDownstream.js';
import restoreDownstreamModel from '../protocols/restoreDownstreamModel.js';

import failResponse from './failResponse.js';
import sendError from './sendError.js';
import sendJson from './sendJson.js';

export default function sendExecutionResult(context, result, log) {
  const { httpResponse } = context;
  if (
    context.downstreamAbortController.signal.aborted ||
    httpResponse.destroyed ||
    httpResponse.writableEnded
  )
    return;
  try {
    if (result.error) {
      sendError(context, mapExecutionErrorForDownstream(result.error));
    } else if (result.streamed === true) {
      if (!httpResponse.headersSent) {
        httpResponse.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache',
        });
      }
      httpResponse.end();
    } else if (!httpResponse.headersSent) {
      sendJson(
        httpResponse,
        result.statusCode ?? 200,
        restoreDownstreamModel(result.body, context.protocol, context.modelDefinition)
      );
    } else {
      throw new Error('响应已开始，无法再发送非流式结果。');
    }
  } catch (error) {
    failResponse(context, log, error);
  }
}
