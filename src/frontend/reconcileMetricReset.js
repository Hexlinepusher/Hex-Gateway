import isConsoleRequestCurrent from './isConsoleRequestCurrent.js';
import renderOverview from './renderOverview.js';
import requestOverview from './requestOverview.js';

export default async function reconcileMetricReset(state, controller) {
  if (!isConsoleRequestCurrent(state, controller)) return;
  state.elements.overviewStatus.textContent = '重置结果未确认，正在重新读取统计。';
  try {
    const overview = await requestOverview({ signal: controller.signal });
    if (!isConsoleRequestCurrent(state, controller)) return;
    renderOverview(state.elements, overview);
    state.elements.overviewStatus.textContent = '重置结果未确认，已重新读取最新统计。';
  } catch {
    if (!isConsoleRequestCurrent(state, controller)) return;
    state.elements.overviewStatus.textContent = '重置结果未确认，连接恢复后将重新读取统计。';
  }
}
