import isConsoleRequestCurrent from './isConsoleRequestCurrent.js';
import renderModelList from './renderModelList.js';
import requestModelList from './requestModelList.js';

export default async function refreshModels(state) {
  const controller = state.requestController;
  if (
    !isConsoleRequestCurrent(state, controller) ||
    state.modelsRequestController === controller ||
    state.modelsLoaded
  )
    return;
  state.modelsRequestController = controller;
  try {
    const { models } = await requestModelList({ signal: controller.signal });
    if (!isConsoleRequestCurrent(state, controller)) return;
    renderModelList(state.elements.modelList, models);
    state.elements.modelStatus.textContent = '';
    state.modelsLoaded = true;
  } catch (error) {
    if (!isConsoleRequestCurrent(state, controller)) return;
    state.elements.modelStatus.textContent = error.message;
  } finally {
    if (state.modelsRequestController === controller) state.modelsRequestController = null;
  }
}
