import { useSyncExternalStore } from 'react';
import { fileRetries, watchFileRetries } from '../weather/client';

/** Goes up when files that were missing from a new run are worth another try. What did arrive is still cached then. */
export function useFileRetry(): number {
  return useSyncExternalStore(watchFileRetries, fileRetries);
}
