import createConsoleState from './createConsoleState.js';
import resetOverviewMetric from './resetOverviewMetric.js';
import resumeConsole from './resumeConsole.js';
import suspendConsole from './suspendConsole.js';

const consoleState = createConsoleState({
  serviceName: document.getElementById('service-name'),
  queueLength: document.getElementById('queue-length'),
  consumerCapacity: document.getElementById('consumer-capacity'),
  upstreamLatency: document.getElementById('upstream-latency'),
  executionDuration: document.getElementById('execution-duration'),
  successRate: document.getElementById('success-rate'),
  overviewStatus: document.getElementById('overview-status'),
  modelList: document.getElementById('model-list'),
  modelStatus: document.getElementById('model-status'),
  resetButtons: document.querySelectorAll('button[data-metric]'),
});

for (const button of consoleState.elements.resetButtons) {
  button.addEventListener('click', () => void resetOverviewMetric(consoleState, button));
}
window.addEventListener('pagehide', () => suspendConsole(consoleState));
window.addEventListener('pageshow', () => resumeConsole(consoleState));
resumeConsole(consoleState);
