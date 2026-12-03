import isConsoleRequestCurrent from './isConsoleRequestCurrent.js';

export default async function runOverviewOperation(state, operation) {
  const previous = state.overviewOperation ?? Promise.resolve();
  const controller = state.requestController;
  const current = previous
    .catch(() => undefined)
    .then(() => {
      if (!isConsoleRequestCurrent(state, controller)) return;
      return operation();
    });
  state.overviewOperation = current;
  try {
    return await current;
  } finally {
    if (state.overviewOperation === current) state.overviewOperation = null;
  }
}
