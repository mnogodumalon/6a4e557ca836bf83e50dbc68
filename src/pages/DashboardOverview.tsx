import { useDashboardData } from '@/hooks/useDashboardData';
import type { Mangelerfassung } from '@/types/app';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService } from '@/services/livingAppsService';
import { formatDate } from '@/lib/formatters';
import { lookupKey } from '@/lib/formatters';
import { useState, useMemo } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { IconAlertCircle, IconTool, IconRefresh, IconCheck, IconPlus, IconAlertTriangle, IconBuildingWarehouse, IconHammer, IconCircleCheck } from '@tabler/icons-react';
import { DashboardGrid } from '@/components/DashboardGrid';
import { HeroBanner } from '@/components/HeroBanner';
import { WorkList } from '@/components/WorkList';
import { StatStrip, StatStripItem } from '@/components/StatCard';
import {
  KanbanWidget,
  KanbanSkeleton,
  KanbanError,
  type KanbanCard,
  type KanbanColumn,
  type KanbanTone,
} from '@/components/widgets/KanbanWidget';
import {
  RecordOverlay,
  RecordHeader,
  RecordSection,
  RecordField,
  RecordAttachments,
  useRecordOverlayStack,
} from '@/components/widgets/RecordView';
import { MangelerfassungDialog } from '@/components/dialogs/MangelerfassungDialog';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import { useClock, gruss, namen, undoToast } from '@/lib/polish';
import { format } from 'date-fns';
import { de } from 'date-fns/locale';

const APPGROUP_ID = '6a4e557ca836bf83e50dbc68';
const REPAIR_ENDPOINT = '/claude/build/repair';

const COLUMNS: KanbanColumn[] = (LOOKUP_OPTIONS['mangelerfassung']?.['status'] ?? []).map(o => ({
  key: o.key,
  label: o.label,
}));

function toneForStatus(status: string | undefined): KanbanTone {
  if (status === 'behoben') return 'success';
  if (status === 'beauftragt') return 'primary';
  return 'warning';
}

export default function DashboardOverview() {
  const {
    mangelerfassung,
    setMangelerfassung,
    loading, error, fetchAll,
  } = useDashboardData();

  const clock = useClock();
  const overlay = useRecordOverlayStack<{ id: string }>();

  const [statusFilter, setStatusFilter] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editRecord, setEditRecord] = useState<Mangelerfassung | null>(null);
  const [createDefaults, setCreateDefaults] = useState<{ status?: string }>({});

  const today = format(clock, 'yyyy-MM-dd');

  // Derived counts — all hooks before early returns
  const offen = useMemo(() => mangelerfassung.filter(m => lookupKey(m.fields.status) === 'offen'), [mangelerfassung]);
  const beauftragt = useMemo(() => mangelerfassung.filter(m => lookupKey(m.fields.status) === 'beauftragt'), [mangelerfassung]);
  const behoben = useMemo(() => mangelerfassung.filter(m => lookupKey(m.fields.status) === 'behoben'), [mangelerfassung]);

  // Überfällige: offen und schon seit 14+ Tagen
  const ueberfaellig = useMemo(() => {
    return offen.filter(m => {
      if (!m.fields.feststellungsdatum) return false;
      const d = new Date(m.fields.feststellungsdatum);
      const diff = (clock.getTime() - d.getTime()) / (1000 * 60 * 60 * 24);
      return diff > 14;
    });
  }, [offen, clock]);

  // Neueste Mängel für die Aside
  const neueste = useMemo(() =>
    [...mangelerfassung]
      .sort((a, b) => (b.createdat ?? '').localeCompare(a.createdat ?? ''))
      .slice(0, 5),
    [mangelerfassung]
  );

  const cards = useMemo<KanbanCard[]>(() => {
    const source = statusFilter
      ? mangelerfassung.filter(m => lookupKey(m.fields.status) === statusFilter)
      : mangelerfassung;
    return source.map(m => {
      const status = lookupKey(m.fields.status) ?? COLUMNS[0]?.key ?? 'offen';
      return {
        id: `mangel:${m.record_id}`,
        column: status,
        title: m.fields.titel ?? 'Ohne Titel',
        subtitle: [m.fields.gebaeude, m.fields.bereich].filter(Boolean).join(' · '),
        tone: toneForStatus(status),
      };
    });
  }, [mangelerfassung, statusFilter]);

  // Advance helper: status-change write (beauftragt oder behoben)
  const advanceStatus = async (m: Mangelerfassung, newStatus: string) => {
    const prevStatus = m.fields.status;
    setMangelerfassung(prev =>
      prev.map(x =>
        x.record_id === m.record_id
          ? { ...x, fields: { ...x.fields, status: { key: newStatus, label: newStatus } } }
          : x
      )
    );
    const extraFields: Partial<Mangelerfassung['fields']> = {};
    if (newStatus === 'beauftragt') extraFields.beauftragt_am = today;
    if (newStatus === 'behoben') extraFields.behoben_am = today;
    undoToast(`Status auf "${newStatus}" gesetzt`, async () => {
      setMangelerfassung(prev =>
        prev.map(x =>
          x.record_id === m.record_id
            ? { ...x, fields: { ...x.fields, status: prevStatus } }
            : x
        )
      );
      try {
        await LivingAppsService.updateMangelerfassungEntry(m.record_id, { status: typeof prevStatus === 'object' && prevStatus !== null ? (prevStatus as { key: string }).key : prevStatus });
      } catch { await fetchAll(); }
    });
    try {
      await LivingAppsService.updateMangelerfassungEntry(m.record_id, { status: newStatus, ...extraFields });
    } catch { await fetchAll(); }
  };

  const moveCard = async (cardId: string, newColumn: string): Promise<void | string> => {
    const rid = cardId.split(':')[1];
    if (!rid) return;
    const m = mangelerfassung.find(x => x.record_id === rid);
    if (!m) return;
    const prevStatus = m.fields.status;
    setMangelerfassung(prev =>
      prev.map(x =>
        x.record_id === rid
          ? { ...x, fields: { ...x.fields, status: { key: newColumn, label: newColumn } } }
          : x
      )
    );
    const extraFields: Partial<Mangelerfassung['fields']> = {};
    if (newColumn === 'beauftragt') extraFields.beauftragt_am = today;
    if (newColumn === 'behoben') extraFields.behoben_am = today;
    undoToast(`Mangel auf "${newColumn}" gesetzt`, async () => {
      setMangelerfassung(prev =>
        prev.map(x =>
          x.record_id === rid
            ? { ...x, fields: { ...x.fields, status: prevStatus } }
            : x
        )
      );
      try {
        await LivingAppsService.updateMangelerfassungEntry(rid, { status: typeof prevStatus === 'object' && prevStatus !== null ? (prevStatus as { key: string }).key : prevStatus });
      } catch { await fetchAll(); }
    });
    try {
      await LivingAppsService.updateMangelerfassungEntry(rid, { status: newColumn, ...extraFields });
    } catch { await fetchAll(); }
  };

  const current = overlay.top ? mangelerfassung.find(m => m.record_id === overlay.top!.id) : undefined;

  // Context greeting
  const contextLine = useMemo(() => {
    if (mangelerfassung.length === 0) return 'Noch keine Mängel erfasst.';
    if (ueberfaellig.length > 0) {
      const geb = namen(ueberfaellig.map(m => m.fields.gebaeude ?? '').filter(Boolean));
      return `${ueberfaellig.length} überfällige Mängel in ${geb} — sofort handeln.`;
    }
    if (offen.length > 0) {
      const geb = namen(offen.map(m => m.fields.gebaeude ?? '').filter(Boolean));
      return `${offen.length} offene Mängel in ${geb}.`;
    }
    return `Alle ${behoben.length} Mängel behoben — super!`;
  }, [mangelerfassung, ueberfaellig, offen, behoben]);

  if (loading) return <DashboardSkeleton />;
  if (error) return <DashboardError error={error} onRetry={fetchAll} />;

  const firstUeberfaellig = ueberfaellig[0];

  return (
    <>
      {/* Page header */}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{gruss(clock)}</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">{contextLine}</p>
        </div>
        <Button
          onClick={() => { setEditRecord(null); setCreateDefaults({}); setDialogOpen(true); }}
          className="shrink-0"
        >
          <IconPlus size={16} className="mr-1.5 shrink-0" />
          Mangel erfassen
        </Button>
      </div>

      <DashboardGrid
        variant="wide"
        hero={
          ueberfaellig.length > 0 && firstUeberfaellig ? (
            <HeroBanner
              tone="destructive"
              icon={<IconAlertTriangle size={18} />}
              action={{
                label: 'Beauftragen',
                onClick: () => firstUeberfaellig && advanceStatus(firstUeberfaellig, 'beauftragt'),
              }}
            >
              <b>{namen(ueberfaellig.map(m => m.fields.gebaeude ?? m.fields.titel ?? '').filter(Boolean))}</b>{' '}
              {ueberfaellig.length === 1 ? 'ist seit mehr als 14 Tagen offen' : `sind seit mehr als 14 Tagen offen`} — jetzt beauftragen.
            </HeroBanner>
          ) : null
        }
        kpis={
          <StatStrip>
            <StatStripItem
              title="Offen"
              value={offen.length}
              icon={<IconAlertCircle size={18} />}
              tone={offen.length > 0 ? 'warning' : 'default'}
              onClick={() => setStatusFilter(f => f === 'offen' ? null : 'offen')}
              active={statusFilter === 'offen'}
            />
            <StatStripItem
              title="Beauftragt"
              value={beauftragt.length}
              icon={<IconHammer size={18} />}
              tone={beauftragt.length > 0 ? 'primary' : 'default'}
              onClick={() => setStatusFilter(f => f === 'beauftragt' ? null : 'beauftragt')}
              active={statusFilter === 'beauftragt'}
            />
            <StatStripItem
              title="Behoben"
              value={behoben.length}
              icon={<IconCircleCheck size={18} />}
              tone="success"
            />
            <StatStripItem
              title="Gesamt"
              value={mangelerfassung.length}
              icon={<IconBuildingWarehouse size={18} />}
            />
          </StatStrip>
        }
        primary={
          <KanbanWidget
            cards={cards}
            columns={COLUMNS}
            defaultCollapsed={['behoben']}
            onCardClick={card => overlay.replace({ id: card.id.split(':')[1] ?? '' })}
            onCardMove={moveCard}
            onAddCard={column => {
              setEditRecord(null);
              setCreateDefaults({ status: column });
              setDialogOpen(true);
            }}
          />
        }
        aside={
          <>
            <WorkList
              title="Zuletzt erfasst"
              icon={<IconAlertCircle size={14} />}
              items={neueste.map(m => {
                const status = lookupKey(m.fields.status);
                const statusColors: Record<string, string> = {
                  offen: 'text-amber-600',
                  beauftragt: 'text-primary',
                  behoben: 'text-emerald-600',
                };
                const colorClass = statusColors[status ?? ''] ?? 'text-muted-foreground';
                return {
                  id: m.record_id,
                  title: m.fields.titel ?? 'Ohne Titel',
                  secondLine: (
                    <>
                      <span className={`font-medium ${colorClass}`}>{m.fields.status?.label ?? status}</span>
                      {m.fields.gebaeude && (
                        <span className="text-muted-foreground"> · {m.fields.gebaeude}</span>
                      )}
                      {m.fields.feststellungsdatum && (
                        <span className="text-muted-foreground"> · {formatDate(m.fields.feststellungsdatum)}</span>
                      )}
                    </>
                  ),
                  action: status === 'offen' ? {
                    label: 'Beauftragen',
                    onClick: () => advanceStatus(m, 'beauftragt'),
                  } : status === 'beauftragt' ? {
                    label: 'Behoben',
                    onClick: () => advanceStatus(m, 'behoben'),
                  } : undefined,
                };
              })}
              onItemClick={id => overlay.replace({ id })}
              empty={{
                text: 'Noch keine Mängel erfasst',
                action: {
                  label: 'Ersten Mangel erfassen',
                  onClick: () => { setEditRecord(null); setCreateDefaults({}); setDialogOpen(true); },
                },
              }}
            />
            <WorkList
              title="Überfällig (> 14 Tage offen)"
              icon={<IconAlertTriangle size={14} />}
              items={ueberfaellig.map(m => ({
                id: m.record_id,
                title: m.fields.titel ?? 'Ohne Titel',
                secondLine: (
                  <>
                    <span className="font-medium text-destructive">Überfällig</span>
                    {m.fields.gebaeude && (
                      <span className="text-muted-foreground"> · {m.fields.gebaeude}</span>
                    )}
                    {m.fields.feststellungsdatum && (
                      <span className="text-muted-foreground"> · seit {formatDate(m.fields.feststellungsdatum)}</span>
                    )}
                  </>
                ),
                action: {
                  label: 'Beauftragen',
                  onClick: () => advanceStatus(m, 'beauftragt'),
                },
              }))}
              onItemClick={id => overlay.replace({ id })}
              empty={{
                text: ueberfaellig.length === 0
                  ? 'Keine überfälligen Mängel — alle im Zeitplan'
                  : '',
              }}
            />
          </>
        }
      />

      {/* Record overlay */}
      <RecordOverlay
        open={overlay.open}
        onClose={overlay.close}
        ariaLabel="Mangel-Details"
        onEdit={current ? () => { setEditRecord(current); setDialogOpen(true); } : undefined}
        footer={
          current && lookupKey(current.fields.status) === 'offen' ? (
            <Button size="sm" onClick={() => { advanceStatus(current, 'beauftragt'); overlay.close(); }}>
              <IconHammer size={14} className="mr-1 shrink-0" />
              Beauftragen
            </Button>
          ) : current && lookupKey(current.fields.status) === 'beauftragt' ? (
            <Button size="sm" onClick={() => { advanceStatus(current, 'behoben'); overlay.close(); }}>
              <IconCircleCheck size={14} className="mr-1 shrink-0" />
              Als behoben markieren
            </Button>
          ) : null
        }
      >
        {current && (
          <>
            <RecordHeader
              title={current.fields.titel ?? 'Ohne Titel'}
              subtitle={current.fields.status?.label}
            />
            <RecordSection title="Ort & Zeitraum" cols={2}>
              <RecordField label="Gebäude / Objekt" value={current.fields.gebaeude} />
              <RecordField label="Bereich / Raum" value={current.fields.bereich} />
              <RecordField label="Feststellungsdatum" value={current.fields.feststellungsdatum} format="date" />
              <RecordField label="Hausmeister" value={[current.fields.hausmeister_vorname, current.fields.hausmeister_nachname].filter(Boolean).join(' ') || undefined} />
            </RecordSection>
            <RecordSection title="Details">
              <RecordField label="Beschreibung" value={current.fields.beschreibung} format="longtext" />
            </RecordSection>
            <RecordSection title="Bearbeitung" cols={2}>
              <RecordField label="Status" value={current.fields.status} format="pill" />
              <RecordField label="Beauftragt am" value={current.fields.beauftragt_am} format="date" />
              <RecordField label="Behoben am" value={current.fields.behoben_am} format="date" />
            </RecordSection>
            {current.fields.bemerkungen && (
              <RecordSection title="Bemerkungen">
                <RecordField label="Bemerkungen" value={current.fields.bemerkungen} format="longtext" />
              </RecordSection>
            )}
            <RecordAttachments appId={APP_IDS.MANGELERFASSUNG} recordId={current.record_id} />
          </>
        )}
      </RecordOverlay>

      {/* Create / Edit dialog */}
      <MangelerfassungDialog
        open={dialogOpen}
        onClose={() => { setDialogOpen(false); setEditRecord(null); setCreateDefaults({}); }}
        onSubmit={async (fields) => {
          if (editRecord) {
            await LivingAppsService.updateMangelerfassungEntry(editRecord.record_id, fields);
            undoToast('Mangel aktualisiert');
          } else {
            await LivingAppsService.createMangelerfassungEntry(fields);
            undoToast('Mangel erfasst');
          }
          fetchAll();
        }}
        defaultValues={editRecord ? editRecord.fields : createDefaults}
        recordId={editRecord?.record_id}
        enablePhotoScan={AI_PHOTO_SCAN['Mangelerfassung']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Mangelerfassung']}
      />
    </>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-9 w-36" />
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-16 rounded-xl" />)}
      </div>
      <Skeleton className="h-64 rounded-2xl" />
    </div>
  );
}

function DashboardError({ error, onRetry }: { error: Error; onRetry: () => void }) {
  const [repairing, setRepairing] = useState(false);
  const [repairStatus, setRepairStatus] = useState('');
  const [repairDone, setRepairDone] = useState(false);
  const [repairFailed, setRepairFailed] = useState(false);

  const handleRepair = async () => {
    setRepairing(true);
    setRepairStatus('Reparatur wird gestartet...');
    setRepairFailed(false);

    const errorContext = JSON.stringify({
      type: 'data_loading',
      message: error.message,
      stack: (error.stack ?? '').split('\n').slice(0, 10).join('\n'),
      url: window.location.href,
    });

    try {
      const resp = await fetch(REPAIR_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ appgroup_id: APPGROUP_ID, error_context: errorContext }),
      });

      if (!resp.ok || !resp.body) {
        setRepairing(false);
        setRepairFailed(true);
        return;
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const raw of lines) {
          const line = raw.trim();
          if (!line.startsWith('data: ')) continue;
          const content = line.slice(6);
          if (content.startsWith('[STATUS]')) {
            setRepairStatus(content.replace(/^\[STATUS]\s*/, ''));
          }
          if (content.startsWith('[DONE]')) {
            setRepairDone(true);
            setRepairing(false);
          }
          if (content.startsWith('[ERROR]') && !content.includes('Dashboard-Links')) {
            setRepairFailed(true);
          }
        }
      }
    } catch {
      setRepairing(false);
      setRepairFailed(true);
    }
  };

  if (repairDone) {
    return (
      <div className="flex flex-col items-center justify-center py-24 gap-4">
        <div className="w-12 h-12 rounded-2xl bg-green-500/10 flex items-center justify-center">
          <IconCheck size={22} className="text-green-500" />
        </div>
        <div className="text-center">
          <h3 className="font-semibold text-foreground mb-1">Dashboard repariert</h3>
          <p className="text-sm text-muted-foreground max-w-xs">Das Problem wurde behoben. Bitte laden Sie die Seite neu.</p>
        </div>
        <Button size="sm" onClick={() => window.location.reload()}>
          <IconRefresh size={14} className="mr-1" />Neu laden
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center py-24 gap-4">
      <div className="w-12 h-12 rounded-2xl bg-destructive/10 flex items-center justify-center">
        <IconAlertCircle size={22} className="text-destructive" />
      </div>
      <div className="text-center">
        <h3 className="font-semibold text-foreground mb-1">Fehler beim Laden</h3>
        <p className="text-sm text-muted-foreground max-w-xs">
          {repairing ? repairStatus : error.message}
        </p>
      </div>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" onClick={onRetry} disabled={repairing}>Erneut versuchen</Button>
        <Button size="sm" onClick={handleRepair} disabled={repairing}>
          {repairing
            ? <span className="inline-block w-3.5 h-3.5 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin mr-1" />
            : <IconTool size={14} className="mr-1" />}
          {repairing ? 'Reparatur läuft...' : 'Dashboard reparieren'}
        </Button>
      </div>
      {repairFailed && <p className="text-sm text-destructive">Automatische Reparatur fehlgeschlagen. Bitte kontaktieren Sie den Support.</p>}
    </div>
  );
}
