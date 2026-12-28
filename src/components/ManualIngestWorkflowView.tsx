import React from 'react';
import { ClipboardList, ExternalLink, Info } from 'lucide-react';

const MANUAL_INGEST_WORKFLOW_URL =
  'https://github.com/alfredpanakkal/Helm.Warning.Backend/actions/workflows/manual-ingest.yml';

export const ManualIngestWorkflowView: React.FC = () => (
  <section className="mx-auto w-full max-w-4xl p-4 sm:p-6">
    <div className="rounded-xl border border-hairline bg-panel p-5 sm:p-7">
      <div className="flex items-start gap-3">
        <div className="rounded-lg border border-hairline bg-canvas p-2 text-accent">
          <ClipboardList className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-ink-primary">Manual warning ingest</h2>
          <p className="mt-1 text-sm leading-6 text-ink-secondary">
            Manual bulletin pastes are processed by the existing Helm.Warning backend workflow.
            This keeps parsing, validation and Supabase persistence in the same controlled
            ingestion pipeline used by the backend.
          </p>
        </div>
      </div>

      <a
        href={MANUAL_INGEST_WORKFLOW_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        Open backend manual-ingest workflow
        <ExternalLink className="h-4 w-4" aria-hidden="true" />
      </a>

      <div className="mt-6 flex items-start gap-2 rounded-lg border border-hairline bg-canvas p-3 text-sm text-ink-secondary">
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <p>
          Select <strong>Run workflow</strong> on GitHub. You can choose a NAVAREA and paste raw
          bulletin text into the <code>raw_text</code> input. The workflow also drains queued
          manual pastes on its scheduled run.
        </p>
      </div>
    </div>
  </section>
);
