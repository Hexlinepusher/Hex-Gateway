import isConsoleRequestCurrent from './isConsoleRequestCurrent.js';
import reconcileMetricReset from './reconcileMetricReset.js';
import renderOverview from './renderOverview.js';
import requestMetricReset from './requestMetricReset.js';
import runOverviewOperation from './runOverviewOperation.js';

export default async function resetOverviewMetric(state, button) {
  const controller = state.requestController;
  if (button.disabled || !isConsoleRequestCurrent(state, controller)) return;
  button.disabled = true;
  try {
    await runOverviewOperation(state, async () => {
      try {
        const overview = await requestMetricReset(button.dataset.metric, {
          signal: controller.signal,
        });
        if (!isConsoleRequestCurrent(state, controller)) return;
        renderOverview(state.elements, overview);
        state.elements.overviewStatus.textContent = '';
      } catch (error) {
        if (!isConsoleRequestCurrent(state, controller)) return;
        state.elements.overviewStatus.textContent = error.message;
        if (error.unknownOutcome) await reconcileMetricReset(state, controller);
      }
    });
  } finally {
    button.disabled = false;
  }
}
