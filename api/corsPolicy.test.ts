import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

function listTypeScriptFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return listTypeScriptFiles(path);
    return entry.isFile() && entry.name.endsWith('.ts') ? [path] : [];
  });
}

describe('API CORS policy', () => {
  it('never combines wildcard origins with credentialed cross-origin access', () => {
    const apiRoot = join(process.cwd(), 'api');
    const violations = listTypeScriptFiles(apiRoot).filter((path) => {
      const source = readFileSync(path, 'utf8');
      const allowsCredentials = /setHeader\(\s*['"]Access-Control-Allow-Credentials['"]\s*,\s*['"]true['"]\s*\)/i.test(source);
      const allowsAnyOrigin = /setHeader\(\s*['"]Access-Control-Allow-Origin['"]\s*,\s*['"]\*['"]\s*\)/i.test(source);
      return allowsCredentials && allowsAnyOrigin;
    });

    expect(violations, 'credentialed wildcard CORS handlers').toEqual([]);
  });
});
