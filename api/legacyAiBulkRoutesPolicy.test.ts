import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const server = readFileSync(join(root, 'server.ts'), 'utf8');
const api = readFileSync(join(root, 'src/services/api.ts'), 'utf8');
const importer = readFileSync(join(root, 'src/components/CsvUploaderView.tsx'), 'utf8');

describe('legacy AI bulk route ownership', () => {
  it('removes the three Express-only AI bulk endpoints', () => {
    expect(server).not.toContain("app.post('/api/pipeline/parse-markdown'");
    expect(server).not.toContain("app.post('/api/pipeline/bulk-ingest-ai'");
    expect(server).not.toContain("app.post('/api/pipeline/bulk-audit-ai'");
  });

  it('removes the corresponding browser API wrappers', () => {
    expect(api).not.toContain('/api/pipeline/parse-markdown');
    expect(api).not.toContain('/api/pipeline/bulk-ingest-ai');
    expect(api).not.toContain('/api/pipeline/bulk-audit-ai');
    expect(api).not.toContain('parseMarkdownWithAI');
    expect(api).not.toContain('bulkIngestWithAI');
    expect(api).not.toContain('auditBatchWithAI');
    expect(api).not.toContain('RejectedTriageItem');
    expect(api).not.toContain('BulkIngestAiResponse');
  });

  it('removes AI-only importer controls and preserves deterministic Markdown parsing', () => {
    expect(importer).not.toContain('aiBulk');
    expect(importer).not.toContain('markdownEngine');
    expect(importer).not.toContain('Gemini');
    expect(importer).not.toContain('RejectedTriageItem');
    expect(importer).toContain('parseMarkdownToWarnings');
    expect(importer).toContain('SAMPLE_MARKDOWN_TABLE');
    expect(importer).toContain('SAMPLE_MARKDOWN_BULLETINS');
    expect(importer).toContain('const handleParseMarkdown');
    expect(importer).toContain("useState<ImportTabId>('markdown')");
  });

  it('retains the separate Gemini diagnostic and existing backend parser fallback', () => {
    expect(server).toContain("app.post('/api/admin/test-gemini'");
    expect(server).toContain('fallbackResult.needsGeminiParse');
    expect(server).toContain('parseWithFallback(rawPayloadText');
  });
});
