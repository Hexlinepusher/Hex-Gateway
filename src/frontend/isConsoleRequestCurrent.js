export default function isConsoleRequestCurrent(state, controller) {
  return Boolean(
    controller && controller === state.requestController && !controller.signal.aborted
  );
}
