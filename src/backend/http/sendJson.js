import createResponseError from '../errors/createResponseError.js';

export default function sendJson(response, statusCode, body) {
  if (response.destroyed || response.writableEnded) return;
  try {
    const content = JSON.stringify(body);
    response.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
    response.end(content);
  } catch (error) {
    throw createResponseError(error);
  }
}
