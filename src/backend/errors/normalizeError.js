export default function normalizeError(error) {
  if (error instanceof Error) return error;
  let message;
  try {
    message = typeof error?.message === 'string' ? error.message : String(error);
  } catch {
    message = '无法读取错误原因。';
  }
  const failure = new Error(message, { cause: error });
  if (error !== null && typeof error === 'object') {
    for (const field of ['statusCode', 'code', 'type', 'retryAfter']) {
      if (Object.hasOwn(error, field)) failure[field] = error[field];
    }
  }
  return failure;
}
