import assert from 'node:assert/strict';
import test from 'node:test';

import readConfiguration from '../src/backend/configuration/readConfiguration.js';
import createExecutionRequest from '../src/backend/execution/createExecutionRequest.js';
import readOutputTokenLimit from '../src/backend/protocols/readOutputTokenLimit.js';
import restoreDownstreamModel from '../src/backend/protocols/restoreDownstreamModel.js';
import validateChatRequest from '../src/backend/protocols/validateChatRequest.js';

test('输出上限的选择与校验遵循同一优先级', () => {
  assert.throws(() => readConfiguration({ DEFAULT_MAX_TOKENS: '0' }));
  for (const [protocol, parameters, expected] of [
    ['openai', {}, 16000],
    ['openai', { max_completion_tokens: null, max_tokens: null }, 16000],
    ['openai', { max_completion_tokens: null, max_tokens: 123 }, 123],
    ['openai', { max_completion_tokens: 99, max_tokens: 123 }, 99],
    ['openai', { max_completion_tokens: 99, max_tokens: -1 }, 99],
    ['anthropic', { max_tokens: null }, 16000],
    ['anthropic', { max_completion_tokens: -1, max_tokens: 123 }, 123],
  ]) {
    const body = Object.freeze({ model: 'fixture', stream: null, ...parameters });
    assert.doesNotThrow(() => validateChatRequest(body, protocol));
    assert.equal(readOutputTokenLimit(body, protocol, 16000), expected);
  }
  for (const invalid of [-1, 0, 1.5, '128', false, Number.MAX_SAFE_INTEGER + 1]) {
    for (const [protocol, field] of [
      ['openai', 'max_completion_tokens'],
      ['openai', 'max_tokens'],
      ['anthropic', 'max_tokens'],
    ]) {
      const body = { model: 'fixture', [field]: invalid };
      assert.throws(() => validateChatRequest(body, protocol), { statusCode: 400 });
      assert.throws(() => readOutputTokenLimit(body, protocol, 16000), { statusCode: 400 });
    }
  }
});

test('模型映射保持消息引用，按协议恢复响应名称且不修改原对象', () => {
  const model = Object.freeze({ id: 'downstream', upstreamModel: 'upstream' });
  const messages = Object.freeze([{ role: 'user', content: [{ type: 'text', text: '保持结构' }] }]);
  const body = Object.freeze({ model: model.id, messages, stream: null });
  const request = createExecutionRequest({
    parsedBody: body,
    modelDefinition: model,
    protocol: 'openai',
    httpRequest: { method: 'POST', url: '/v1/chat/completions', headers: {} },
  });
  assert.equal(request.body.messages, messages);
  assert.equal(body.model, model.id);
  assert.equal(request.body.model, model.upstreamModel);
  assert.equal(request.downstreamModel, model.id);
  const response = Object.freeze({ model: model.upstreamModel, choices: [] });
  assert.equal(restoreDownstreamModel(response, 'openai', model).model, model.id);
  assert.equal(response.model, model.upstreamModel);
  const messageStart = Object.freeze({
    type: 'message_start',
    message: Object.freeze({ model: model.upstreamModel }),
  });
  assert.equal(restoreDownstreamModel(messageStart, 'anthropic', model).message.model, model.id);
  assert.equal(restoreDownstreamModel(messageStart, 'openai', model), messageStart);
  assert.equal(messageStart.message.model, model.upstreamModel);
  assert.equal(restoreDownstreamModel(response, 'openai', { id: model.id }), response);
  assert.equal(restoreDownstreamModel('[DONE]', 'openai', model), '[DONE]');
});
