let workerEnvironment: Record<string, unknown> | null = null;

/** Install the current Worker bindings for server modules shared with local Node development. */
export function setRuntimeEnvironment(environment: Record<string, unknown>): void {
  workerEnvironment = environment;
}

/** Read Cloudflare bindings first, then process.env for local Node development. */
export function getRuntimeEnv(name: string): string | undefined {
  const bound = workerEnvironment?.[name];
  if (typeof bound === 'string' && bound.length > 0) return bound;
  if (typeof process !== 'undefined' && process.env) {
    const local = process.env[name];
    if (typeof local === 'string' && local.length > 0) return local;
  }
  return undefined;
}
