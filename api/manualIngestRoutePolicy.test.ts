import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const server = readFileSync(join(root, 'server.ts'), 'utf8');
const app = readFileSync(join(root, 'src/App.tsx'), 'utf8');
const api = readFileSync(join(root, 'src/services/api.ts'), 'utf8');
const workflowView = readFileSync(join(root, 'src/components/ManualIngestWorkflowView.tsx'), 'utf8');

describe('manual ingest route ownership', () => {
  it('removes the duplicate Express manual parser endpoints', () => {
    expect(server).not.toContain("app.post('/api/pipeline/parse-manual'");
    expect(server).not.toContain("app.post('/api/ai/parse-jhod'");
    expect(server).not.toContain("app.post('/api/pipeline/parse-jhod-batch'");
  });

  it('removes the obsolete Express save-warnings route after migrating its caller', () => {
    expect(server).not.toContain("app.post('/api/supabase/save-warnings'");
    expect(api).not.toContain('/api/supabase/save-warnings');
  });

  it('replaces the duplicate parser component and client wrappers', () => {
    expect(app).not.toContain('ManualParserView');
    expect(app).toContain('ManualIngestWorkflowView');
    expect(api).not.toContain('parseManualWarning');
    expect(api).not.toContain('parseJhodBatch');
    expect(api).not.toContain('/api/ai/parse-jhod');
    expect(existsSync(join(root, 'src/components/ManualParserView.tsx'))).toBe(false);
  });

  it('links to the existing backend manual-ingest workflow', () => {
    expect(workflowView).toContain('https://github.com/alfredpanakkal/Helm.Warning.Backend/actions/workflows/manual-ingest.yml');
    expect(workflowView).toContain('raw_text');
  });
});
