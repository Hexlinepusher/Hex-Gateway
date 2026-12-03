import requestJson from './requestJson.js';

export default function requestModelList(options) {
  return requestJson('/api/models', options);
}
