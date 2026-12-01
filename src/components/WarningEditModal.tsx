import React, { useEffect, useMemo, useRef, useState } from 'react';
import { NavWarning, EcdisIntermediateLayer, EcdisPointFeature, GeometryIntent } from '../types';
import { EcdisFeatureEditor } from './EcdisFeatureEditor';
import { useModalBehavior } from '../hooks/useModalBehavior';
import { geometryEditBlockReason } from '../lib/geometryEditSafety';
import {
  saveWarningEdit,
  WarningEditPatch,
  WarningGeometryPatch,
  WarningEditResult,
} from '../services/warningEditApi';
import {
  CATEGORY_OPTIONS, STATUS_OPTIONS, TIER_OPTIONS, QUALITY_OPTIONS, NAVAREA_OPTIONS,
} from '../lib/adminContract';
import {
  X, Save, Clock, Tag, LifeBuoy, Globe, AlertTriangle, CheckCircle2, History, Loader2,
} from 'lucide-react';

type EditTab = 'classification' | 'time' | 'lifecycle' | 'geometry';

interface WarningEditModalProps {
  warning: NavWarning | null;
  onClose: () => void;
  onSaved: (result: WarningEditResult, warning: NavWarning) => void;
  returnFocusTarget?: HTMLElement | null;
}

/** datetime-local value from an ISO string (or '' when null). */
function isoToLocal(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function localToIso(local: string): string | null {
  if (!local) return null;
  const d = new Date(local);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

/** Builds an editable point layer from the warning's existing geometries. */
function layerFromWarning(w: NavWarning): EcdisIntermediateLayer | null {
  const geoms = (w as any).spatial?.geometries as any[] | undefined;
  const features: EcdisPointFeature[] = [];
  let idx = 0;
  for (const g of geoms || []) {
    let pts: number[][] = [];
    if (g?.type === 'Point' && Array.isArray(g.coordinates)) pts = [g.coordinates];
    else if (g?.type === 'LineString' && Array.isArray(g.coordinates)) pts = g.coordinates;
    else if (g?.type === 'Polygon' && Array.isArray(g?.coordinates?.[0])) pts = g.coordinates[0];
    else if (g?.type === 'MultiPoint' && Array.isArray(g.coordinates)) pts = g.coordinates;
    for (const p of pts) {
      if (!Array.isArray(p) || p.length < 2) continue;
      features.push({
        type: 'Feature',
        id: 'edit-' + idx + '-' + Math.random().toString(36).slice(2, 8),
        geometry: { type: 'Point', coordinates: [Number(p[0]), Number(p[1])] },
        properties: {
          sequence_index: idx,
          raw_text: '',
          inference: 'explicit',
          confidence: 'verified',
          modification_state: 'original',
          user_notes: '',
          errors: [],
          role_hint: null,
        },
      });
      idx++;
    }
  }
  const hasPoly = (geoms || []).some((g: any) => g?.type === 'Polygon');
  const hasLine = (geoms || []).some((g: any) => g?.type === 'LineString');
  const intent: GeometryIntent = hasPoly ? 'area' : hasLine ? 'route' : 'unknown';
  if (features.length === 0) return null;
  return { warningId: w.warning_id, navarea: w.navarea, editable: true, geometry_intent: intent, features, zone_label: geoms?.[0]?.zone_label || null, feature_type: geoms?.[0]?.feature_type };
}

/** Converts the edited point layer into geometry patches (one per shape). */
function layerToGeometryPatches(layer: EcdisIntermediateLayer): WarningGeometryPatch[] {
  const pts = layer.features
    .filter((f) => f.properties.modification_state !== 'deleted')
    .filter((f) => f.properties.errors.length === 0)
    .map((f) => f.geometry.coordinates as [number, number]);
  if (pts.length === 0) return [];
  const zone = layer.zone_label || 'PRIMARY_HAZARD';
  if (layer.geometry_intent === 'area' && pts.length >= 3) {
    const ring = pts.slice();
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) ring.push(first);
    return [{ zone_label: zone, feature_type: layer.feature_type || 'POLYGON', geojson: { type: 'Polygon', coordinates: [ring] } }];
  }
  if (layer.geometry_intent === 'route' && pts.length >= 2) {
    return [{ zone_label: zone, feature_type: layer.feature_type || 'LINE', geojson: { type: 'LineString', coordinates: pts } }];
  }
  // Unknown intent: each point is its own geometry row.
  return pts.map((p) => ({ zone_label: zone, feature_type: layer.feature_type || 'POINT', geojson: { type: 'Point', coordinates: p } }));
}

const inputCls =
  'w-full bg-gw-panel border border-gw-secondary rounded px-3 py-2 outline-none text-sm focus:border-gw-primary focus-visible:ring-2 focus-visible:ring-gw-primary/70 transition-colors';

export const WarningEditModal: React.FC<WarningEditModalProps> = ({ warning, onClose, onSaved, returnFocusTarget }) => {
  const [tab, setTab] = useState<EditTab>('classification');
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<WarningEditResult | null>(null);
  const [conflict, setConflict] = useState<{ updated_at: string } | null>(null);
  const [savedAt, setSavedAt] = useState<Date | null>(null);

  const [title, setTitle] = useState('');
  const [areaText, setAreaText] = useState('');
  const [categories, setCategories] = useState<string[]>([]);
  const [validFrom, setValidFrom] = useState('');
  const [validTo, setValidTo] = useState('');
  const [status, setStatus] = useState('active');
  const [tier, setTier] = useState('B');
  const [quality, setQuality] = useState('EXPLICIT');
  const [note, setNote] = useState('');
  const [moveTarget, setMoveTarget] = useState('');
  const [geometryLayer, setGeometryLayer] = useState<EcdisIntermediateLayer | null>(null);
  const [includeGeometry, setIncludeGeometry] = useState(false);
  const [unplottedReason, setUnplottedReason] = useState('');

  const geometryBlockReason = warning
    ? geometryEditBlockReason((warning.spatial?.geometries || []) as any[], {
        allowMultiple: false,
        allowBufferedPoints: false,
        allowCircle: false,
        metadataComplete: String((warning as any).triage_tier || '').toUpperCase() !== 'B',
      })
    : null;

  const dialogRef = useRef<HTMLDivElement>(null);
  useModalBehavior(dialogRef, !!warning, returnFocusTarget);

  useEffect(() => {
    if (!warning) return;
    const w = warning as any;
    setTitle(w.title || '');
    setAreaText(w.area_text || '');
    const cats = Array.isArray(w.categories) ? w.categories : [];
    setCategories(cats.map(String).map((c: string) => c.toLowerCase()));
    setValidFrom(isoToLocal(w.valid_from));
    setValidTo(isoToLocal(w.valid_to));
    setStatus(String(w.status || 'active').toLowerCase());
    setTier(String(w.triage_tier || 'B').toUpperCase());
    setQuality(String(w.data_quality || 'EXPLICIT').toUpperCase());
    setUnplottedReason(String(w.unplotted_reason || ''));
    setNote('');
    setMoveTarget('');
    setTab('classification');
    setResult(null);
    setConflict(null);
    setSavedAt(null);
    setGeometryLayer(geometryBlockReason ? null : layerFromWarning(warning));
    setIncludeGeometry(false);
  }, [warning, geometryBlockReason]);

  // Safe dismissal: Escape/X/Cancel must never discard a filled form or
  // tear the modal down while an audited write is in flight. requestClose
  // reads live state through a ref so the keydown listener never holds a
  // stale closure over the form fields.
  const requestCloseRef = useRef<() => void>(() => {});
  const requestClose = () => {
    if (saving) return;
    const dirty = Object.keys(buildPatch()).length > 0;
    if (dirty && !window.confirm('Discard unsaved changes to this warning?')) return;
    onClose();
  };
  requestCloseRef.current = requestClose;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') requestCloseRef.current();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const identity = useMemo(() => {
    const w = (warning || {}) as any;
    return {
      canonical: w.canonical_id || w.source_warning_id || w.warning_id || '—',
      navarea: w.navarea || '—',
      updatedAt: w.updated_at || null,
      uuid: w.db_uuid || null,
    };
  }, [warning]);

  if (!warning) return null;

  const toggleCategory = (id: string) => {
    setCategories((prev) => (prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]));
  };

  const buildPatch = (): WarningEditPatch => {
    const w = warning as any;
    const patch: WarningEditPatch = {};
    if ((title || '') !== (w.title || '')) patch.title = title;
    if ((areaText || '') !== (w.area_text || '')) patch.area_text = areaText;
    const currentCats = (Array.isArray(w.categories) ? w.categories : []).map((c: string) => String(c).toLowerCase()).sort();
    if (JSON.stringify([...categories].sort()) !== JSON.stringify(currentCats)) patch.categories = categories;
    if (localToIso(validFrom) !== (w.valid_from ? new Date(w.valid_from).toISOString() : null)) patch.valid_from = localToIso(validFrom);
    if (localToIso(validTo) !== (w.valid_to ? new Date(w.valid_to).toISOString() : null)) patch.valid_to = localToIso(validTo);
    if (String(status).toLowerCase() !== String(w.status || '').toLowerCase()) patch.status = status;
    if (String(tier).toUpperCase() !== String(w.triage_tier || '').toUpperCase()) {
      patch.triage_tier = tier;
      if (String(quality).toUpperCase() !== String(w.data_quality || '').toUpperCase()) patch.data_quality = quality;
    }
    if (String(quality).toUpperCase() !== String(w.data_quality || '').toUpperCase() && patch.triage_tier === undefined) {
      patch.data_quality = quality;
    }
    const currentUnplotted = ((w as any).unplotted_reason as string | null) || null;
    const nextUnplotted = unplottedReason.trim() ? unplottedReason.trim().slice(0, 500) : null;
    if (nextUnplotted !== currentUnplotted) patch.unplotted_reason = nextUnplotted;
    if (moveTarget) patch.move_to_navarea = moveTarget;
    if (includeGeometry && geometryLayer && !geometryBlockReason) patch.geometry = layerToGeometryPatches(geometryLayer);
    if (note.trim()) patch.note = note.trim();
    return patch;
  };

  const handleVerify = async () => {
    setSaving(true);
    setResult(null);
    setConflict(null);
    const res = await saveWarningEdit({
      warningId: identity.uuid || undefined,
      canonicalId: identity.canonical !== '—' ? identity.canonical : undefined,
      expectedUpdatedAt: identity.updatedAt,
      patch: { verify: true, ...(note.trim() ? { note: note.trim() } : {}) },
    });
    setSaving(false);
    if (res.ok) {
      setSavedAt(new Date());
      onSaved(res, warning);
      return;
    }
    setResult(res);
    if (res.status === 409 && res.conflict) setConflict(res.conflict);
  };

  const handleSave = async () => {
    const patch = buildPatch();
    const hasChanges = Object.keys(patch).length > 0;
    if (!hasChanges) {
      setResult({ ok: false, status: 0, error: 'No changes to save.' });
      return;
    }
    if (moveTarget) {
      const confirmed = window.confirm(
        `Move this warning to NAVAREA ${moveTarget.toUpperCase()}?\n\n` +
        `The original (${identity.canonical}) will be marked SUPERSEDED and a new copy ` +
        `will be created in NAVAREA ${moveTarget.toUpperCase()} with its geometries. ` +
        `The new warning starts at Tier B for review.`
      );
      if (!confirmed) return;
    }
    setSaving(true);
    setResult(null);
    setConflict(null);
    const res = await saveWarningEdit({
      warningId: identity.uuid || undefined,
      canonicalId: identity.canonical !== '—' ? identity.canonical : undefined,
      expectedUpdatedAt: identity.updatedAt,
      patch,
    });
    setSaving(false);
    if (res.ok) {
      setSavedAt(new Date());
      onSaved(res, warning);
      return;
    }
    setResult(res);
    if (res.status === 409 && res.conflict) setConflict(res.conflict);
  };

  const tabBtn = (id: EditTab, icon: React.ReactNode, label: string) => (
    <button
      type="button"
      onClick={() => setTab(id)}
      className={`flex items-center gap-1.5 px-3 py-2 rounded-t-lg text-xs font-medium tracking-wide transition-colors ${
 tab === id ? 'bg-gw-primary text-gw-bg' : 'bg-gw-panel text-gw-primary hover:bg-gw-bg'
 }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );

  return (
    <div ref={dialogRef} className="fixed inset-0 z-console-overlay-raised bg-black/10" role="dialog" aria-modal="true" aria-labelledby="wem-dialog-title" onClick={requestClose}>
      <div className="bg-gw-bg ml-auto w-full sm:w-[560px] h-full border-l border-gw-secondary overflow-hidden flex flex-col" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-gw-primary text-gw-bg">
          <div className="flex items-center gap-2">
            <Save className="w-4 h-4" />
            <span id="wem-dialog-title" className="font-medium text-sm tracking-wide">Edit warning</span>
            <span className="text-xs opacity-80 font-mono ml-2">{identity.canonical}</span>
          </div>
          <button type="button" onClick={requestClose} aria-label="Close edit modal" className="p-1.5 rounded hover:bg-black/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white" title="Close (Esc)">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Identity strip (read-only: raw_text + canonical id are evidence) */}
        <div className="px-4 py-2 bg-gw-panel border-b border-gw-secondary flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px]">
          <span><strong>NAVAREA:</strong> {identity.navarea} <em>(change via Lifecycle → Move)</em></span>
          <span><strong>Canonical ID:</strong> <span className="font-mono">{identity.canonical}</span></span>
          {identity.updatedAt && <span><strong>Version:</strong> {new Date(identity.updatedAt).toLocaleString()}</span>}
        </div>

        {/* Tabs */}
        <div className="flex gap-1.5 px-4 pt-3 overflow-x-auto no-scrollbar bg-gw-panel border-b border-gw-secondary">
          {tabBtn('classification', <Tag className="w-3.5 h-3.5" />, 'Type / Text')}
          {tabBtn('time', <Clock className="w-3.5 h-3.5" />, 'Time / Expiry')}
          {tabBtn('lifecycle', <LifeBuoy className="w-3.5 h-3.5" />, 'Status / Tier')}
          {tabBtn('geometry', <Globe className="w-3.5 h-3.5" />, 'Geometry')}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4">
          {tab === 'classification' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider mb-1" htmlFor="wem-title">Title</label>
                <input id="wem-title" className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={255} />
              </div>
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider mb-1" id="wem-categories-label">Categories (type)</label>
                <div role="group" aria-labelledby="wem-categories-label" className="flex flex-wrap gap-2">
                  {CATEGORY_OPTIONS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => toggleCategory(c.id)}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
 categories.includes(c.id)
 ? 'bg-gw-primary text-gw-bg border-gw-primary'
 : 'bg-gw-panel text-gw-primary border-gw-secondary hover:border-gw-primary'
 }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider mb-1" htmlFor="wem-area-text">Area text</label>
                <textarea id="wem-area-text" className={inputCls + ' min-h-[80px]'} value={areaText} onChange={(e) => setAreaText(e.target.value)} maxLength={2000} />
              </div>
              <div className="text-[11px] text-gw-accent border border-gw-secondary rounded p-2 bg-gw-panel/60">
                <strong>Raw bulletin text is read-only</strong> — it is the evidence anchor. Edits apply to derived fields only.
              </div>
            </div>
          )}

          {tab === 'time' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium uppercase tracking-wider mb-1" htmlFor="wem-valid-from">Effective from (valid_from)</label>
                  <input id="wem-valid-from" type="datetime-local" className={inputCls} value={validFrom} onChange={(e) => setValidFrom(e.target.value)} />
                </div>
                <div>
                  <label className="block text-xs font-medium uppercase tracking-wider mb-1" htmlFor="wem-valid-to">Expiry (valid_to)</label>
                  <input id="wem-valid-to" type="datetime-local" className={inputCls} value={validTo} onChange={(e) => setValidTo(e.target.value)} />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setValidTo('')}
                  className="px-3 py-1.5 bg-gw-panel border border-gw-secondary rounded text-xs font-medium hover:border-gw-primary transition-colors"
                >
                  No expiry (clear)
                </button>
                <span className="text-[11px] text-gw-accent">
                  Setting an expiry date <strong>never</strong> auto-changes the status — lifecycle changes are explicit operator actions.
                </span>
              </div>
            </div>
          )}

          {tab === 'lifecycle' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium uppercase tracking-wider mb-1" htmlFor="wem-status">Status</label>
                  <select id="wem-status" className={inputCls} value={status} onChange={(e) => setStatus(e.target.value)}>
                    {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium uppercase tracking-wider mb-1" htmlFor="wem-tier">Triage tier</label>
                  <select id="wem-tier" className={inputCls} value={tier} onChange={(e) => setTier(e.target.value)}>
                    {TIER_OPTIONS.map((t) => <option key={t} value={t}>Tier {t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium uppercase tracking-wider mb-1" htmlFor="wem-quality">Data quality</label>
                  <select id="wem-quality" className={inputCls} value={quality} onChange={(e) => setQuality(e.target.value)}>
                    {QUALITY_OPTIONS.map((q) => <option key={q} value={q}>{q}</option>)}
                  </select>
                </div>
              </div>
              <div className="text-[11px] text-gw-accent bg-amber-50 border border-amber-300 rounded p-2">
                Tier A invariants: geometry required, EXPLICIT quality, not superseded. The server enforces them and rejects the edit otherwise.
              </div>
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider mb-1" htmlFor="wem-unplotted-reason">Unplotted reason (Tier C annotation)</label>
                <textarea
                  id="wem-unplotted-reason" className={inputCls + ' min-h-[60px]'}
                  value={unplottedReason}
                  onChange={(e) => setUnplottedReason(e.target.value)}
                  maxLength={500}
                  placeholder="Why this warning cannot be plotted. Kept on the record for Tier C; must be cleared (with geometry supplied) for Tier A."
                />
              </div>
              <div className="border-t border-gw-secondary pt-3">
                <label className="block text-xs font-medium uppercase tracking-wider mb-1 flex items-center gap-1" htmlFor="wem-move-target">
                  <History className="w-3.5 h-3.5" /> Move to another NAVAREA (supersede + recreate)
                </label>
                <div className="flex items-center gap-2">
                  <select id="wem-move-target" className={inputCls + ' max-w-xs'} value={moveTarget} onChange={(e) => setMoveTarget(e.target.value)}>
                    <option value="">— keep in {identity.navarea} —</option>
                    {NAVAREA_OPTIONS.map((n) => <option key={n} value={n}>NAVAREA {n}</option>)}
                  </select>
                  <span className="text-[11px] text-gw-accent">Creates a new warning in the target region; original becomes superseded.</span>
                </div>
              </div>
            </div>
          )}

          {tab === 'geometry' && (
            <div className="space-y-3">
              {!geometryLayer && (
                <div className="text-xs text-gw-accent border border-gw-secondary rounded p-3 bg-gw-panel/60">
                  No existing geometry found on this warning. The editor below extracts an editable layer from the raw
                  bulletin text — edit the points, tick “include”, then Save.
                </div>
              )}
              {geometryBlockReason && (
                <div role="status" className="border border-amber-400 rounded bg-amber-50 text-amber-900 p-2 text-xs">
                  Geometry editing is disabled to prevent data loss: {geometryBlockReason}
                </div>
              )}
              <label className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider" htmlFor="wem-include-geometry">
                <input
                  type="checkbox"
                  id="wem-include-geometry" checked={includeGeometry}
                  disabled={!!geometryBlockReason}
                  onChange={(e) => setIncludeGeometry(e.target.checked)}
                  className="accent-gw-primary w-4 h-4"
                />
                Include geometry changes in this save
              </label>
              <div className="border border-gw-secondary rounded bg-gw-panel">
                <EcdisFeatureEditor
                  initialLayer={geometryLayer || undefined}
                  rawText={warning.raw_text || ''}
                  warningId={identity.canonical}
                  navarea={identity.navarea}
                  onLayerChange={setGeometryLayer}
                />
              </div>
            </div>
          )}
        </div>

        {/* Result banner */}
        {result && !result.ok && (
          <div className="px-4 py-2 bg-red-50 border-t border-red-300 text-xs text-red-800 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <div className="flex-1">
              <div>{result.error}</div>
              {conflict && (
                <div className="mt-1 flex items-center gap-2">
                  <span>Changed at {new Date(conflict.updated_at).toLocaleString()} by another operator.</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm('Reloading discards your unsaved edits in this modal. Write down or copy anything you need first.\n\nReload the latest version now?')) {
                        window.location.reload();
                      }
                    }}
                    className="px-2 py-1 bg-red-600 text-white rounded text-[11px] font-medium uppercase"
                  >
                    Reload latest
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
        {result && result.ok && (
          <div className="px-4 py-2 bg-emerald-50 border-t border-emerald-300 text-xs text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>
              Saved to Supabase {savedAt ? savedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
              · audit {result.audit || 'written'} · geometry {result.geometry || 'unchanged'}
            </span>
          </div>
        )}

        {/* Footer */}
        <div className="flex flex-wrap items-center gap-3 px-4 py-3 bg-gw-panel border-t border-gw-primary">
          <input
            className={inputCls + ' flex-1 min-w-[12rem]'}
            aria-label="Edit reason (stored on the audit row)" placeholder="Edit reason (stored on the audit row)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
          />
          <button
            type="button"
            onClick={handleVerify}
            disabled={saving}
            className="flex items-center gap-1.5 px-4 py-2 bg-[var(--accent)] hover:brightness-110 text-[var(--canvas)] font-medium text-xs tracking-wide rounded transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            title="Record an audited VERIFY action (writes a nav_warning_audits row)"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Verify</span>
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-1.5 px-4 py-2 bg-gw-primary hover:bg-gw-accent text-gw-bg font-medium text-xs tracking-wide rounded transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>{saving ? 'Saving…' : moveTarget ? 'Move + Save' : 'Save'}</span>
          </button>
          <button
            type="button"
            onClick={requestClose}
            className="px-4 py-2 bg-gw-panel border border-gw-secondary text-gw-primary font-medium text-xs tracking-wide rounded hover:bg-gw-bg transition-colors"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};
