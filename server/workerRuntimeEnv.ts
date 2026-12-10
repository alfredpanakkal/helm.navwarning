import { AsyncLocalStorage } from 'node:async_hooks';
import { registerWorkerEnvironmentReader } from './runtimeEnv.js';

const workerEnvironment = new AsyncLocalStorage<Record<string, unknown>>();

registerWorkerEnvironmentReader(() => workerEnvironment.getStore());

/** Run one Worker request with its own bindings, isolated from concurrent requests. */
export function runWithRuntimeEnvironment<T>(
  environment: Record<string, unknown>,
  callback: () => T,
): T {
  return workerEnvironment.run(environment, callback);
}
