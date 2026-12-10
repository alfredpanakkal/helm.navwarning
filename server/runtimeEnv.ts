import { AsyncLocalStorage } from 'node:async_hooks';

const workerEnvironment = new AsyncLocalStorage<Record<string, unknown>>();

/** Run one Worker request with its own bindings, isolated from concurrent requests. */
export function runWithRuntimeEnvironment<T>(
  environment: Record<string, unknown>,
  callback: () => T,
): T {
  return workerEnvironment.run(environment, callback);
}

/** Read the current request's Worker bindings, then process.env for local Node development. */
export function getRuntimeEnv(name: string): string | undefined {
  const bound = workerEnvironment.getStore()?.[name];
  if (typeof bound === 'string' && bound.length > 0) return bound;
  if (typeof process !== 'undefined' && process.env) {
    const local = process.env[name];
    if (typeof local === 'string' && local.length > 0) return local;
  }
  return undefined;
}
