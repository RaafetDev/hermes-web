/**
 * Serializes asynchronous writes while preserving invocation order. Each queued value is
 * snapshotted immediately so later caller mutations cannot change an earlier write.
 */
export function createSerialWriteQueue<T>(
  write: (snapshot: T) => Promise<void>,
  snapshot: (value: T) => T
): (value: T) => Promise<void> {
  let tail: Promise<void> = Promise.resolve();

  return (value: T): Promise<void> => {
    const valueSnapshot = snapshot(value);
    const operation = tail.then(() => write(valueSnapshot));
    tail = operation.catch(() => undefined);
    return operation;
  };
}
