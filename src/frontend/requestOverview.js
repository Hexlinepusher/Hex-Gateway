import requestJson from './requestJson.js';

export default function requestOverview(options) {
  return requestJson('/api/overview', options);
}
