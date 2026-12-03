import isConsoleRequestCurrent from './isConsoleRequestCurrent.js';
import refreshModels from './refreshModels.js';
import refreshOverview from './refreshOverview.js';
import runOverviewOperation from './runOverviewOperation.js';

export default function startConsoleRefresh(state) {
  if (state.refreshTimer !== null) return;
  const controller = state.requestController;
  state.refreshTimer = setInterval(() => {
    if (!isConsoleRequestCurrent(state, controller)) return;
    void refreshModels(state);
    if (state.overviewOperation !== null) return;
    void runOverviewOperation(state, () => refreshOverview(state));
  }, 5000);
}
