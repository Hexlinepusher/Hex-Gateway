export default function releaseConsumer(consumer, execution) {
  if (consumer.currentExecution !== execution) return false;
  consumer.currentExecution = null;
  return true;
}
