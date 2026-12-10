type RuntimeEnvironment = Record<string, unknown>;

let readWorkerEnvironment: () => RuntimeEnvironment | undefined = () => undefined;

/** Register a Worker-only environment reader without pulling Node APIs into browser bundles. */
export function registerWorkerEnvironmentReader(
  reader: () => RuntimeEnvironment | undefined,
): void {
  readWorkerEnvironment = reader;
}

/** Read the current request's Worker bindings, then process.env for local Node development. */
export function getRuntimeEnv(name: string): string | undefined {
  const bound = readWorkerEnvironment()?.[name];
  if (typeof bound === 'string' && bound.length > 0) return bound;
  if (typeof process !== 'undefined' && process.env) {
    const local = process.env[name];
    if (typeof local === 'string' && local.length > 0) return local;
  }
  return undefined;
}
