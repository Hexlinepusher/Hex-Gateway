export default function suspendConsole(state) {
  state.requestController?.abort();
  clearInterval(state.refreshTimer);
  state.refreshTimer = null;
}
