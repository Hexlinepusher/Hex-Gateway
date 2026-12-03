import createStatistics from '../../src/backend/statistics/createStatistics.js';

export default function createExecutionFixture(onReleased) {
  const events = [];
  const response = {
    destroyed: false,
    writableEnded: false,
    headersSent: false,
    writeHead() {
      this.headersSent = true;
    },
    end() {
      this.writableEnded = true;
      events.push('response');
    },
    destroy() {
      this.destroyed = true;
    },
  };
  const context = {
    uid: 'fixture',
    terminationReason: null,
    downstreamAbortController: new AbortController(),
    httpResponse: response,
    parsedBody: { model: 'fixture' },
    protocol: 'openai',
  };
  const queueEntry = { requestContext: context, executionCount: 1, lockedExecution: null };
  const consumer = { id: 'fixture', available: true, onReleased };
  const execution = {
    queueEntry,
    consumer,
    number: 1,
    startedAt: Date.now(),
    firstUpstreamDataAt: null,
    endedAt: null,
    activeUpstreamCalls: new Set(),
  };
  queueEntry.lockedExecution = execution;
  consumer.currentExecution = execution;
  const scheduler = {
    requestQueue: { entries: [queueEntry] },
    statistics: createStatistics(new Date()),
    configuration: { retryTimes: 0 },
    lifecycle: { isStopping: false, shutdownController: new AbortController() },
    log: (event) => events.push(event),
    dispatch: () => events.push('dispatch'),
  };
  return { execution, scheduler, response, events };
}
