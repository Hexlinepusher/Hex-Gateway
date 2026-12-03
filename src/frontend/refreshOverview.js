import isConsoleRequestCurrent from './isConsoleRequestCurrent.js';
import renderOverview from './renderOverview.js';
import requestOverview from './requestOverview.js';

export default async function refreshOverview(state) {
  const controller = state.requestController;
  if (!isConsoleRequestCurrent(state, controller)) return;
  try {
    const overview = await requestOverview({ signal: controller.signal });
    if (!isConsoleRequestCurrent(state, controller)) return;
    renderOverview(state.elements, overview);
    state.elements.overviewStatus.textContent = '';
  } catch (error) {
    if (!isConsoleRequestCurrent(state, controller)) return;
    state.elements.overviewStatus.textContent = error.message;
  }
}
