import normalizeError from '../errors/normalizeError.js';

export default function notifyConsumerReleased(consumer, log) {
  try {
    const result = consumer.onReleased?.();
    if (result && typeof result.then === 'function') {
      void Promise.resolve(result).catch(() => undefined);
      throw new TypeError('消费者释放通知必须同步完成。');
    }
  } catch (error) {
    consumer.available = false;
    log('consumer.unavailable', {
      consumerId: consumer.id,
      reason: `释放通知失败：${normalizeError(error).message}`,
    });
  }
}
