export default function createConsoleState(elements) {
  return {
    elements,
    refreshTimer: null,
    overviewOperation: null,
    requestController: null,
    modelsRequestController: null,
    modelsLoaded: false,
  };
}
