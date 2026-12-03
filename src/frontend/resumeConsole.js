import refreshModels from './refreshModels.js';
import refreshOverview from './refreshOverview.js';
import runOverviewOperation from './runOverviewOperation.js';
import startConsoleRefresh from './startConsoleRefresh.js';

export default function resumeConsole(state) {
  if (state.requestController && !state.requestController.signal.aborted) return;
  state.requestController = new AbortController();
  void refreshModels(state);
  void runOverviewOperation(state, () => refreshOverview(state));
  startConsoleRefresh(state);
}
