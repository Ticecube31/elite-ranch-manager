import { todayLocal } from '@/lib/utils';
import React, { useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Download, Wifi, WifiOff, Archive, RefreshCw } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { useOfflineStatus } from '@/lib/offline/useOfflineStatus';
import { getCounts, syncNow, retryFailed } from '@/lib/offline/store';

function toCSV(data) {
  if (!data.length) return '';
  const keys = Object.keys(data[0]);
  return [keys.join(','), ...data.map(row =>
    keys.map(k => `"${String(row[k] ?? '').replace(/"/g, '""')}"`).join(',')
  )].join('\n');
}

function downloadBlob(content, filename, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const count = (n, one, many) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** What the phone holds, whether it has signal, and anything still waiting to be sent. */
function OfflinePanel() {
  const status = useOfflineStatus();
  const [syncing, setSyncing] = useState(false);
  const counts = getCounts();
  const busy = syncing || status.syncing || status.downloading;

  const handleSync = async () => {
    setSyncing(true);
    try {
      await syncNow();
      toast.success('Up to date');
    } catch {
      toast.error('Sync did not finish; it will try again on its own');
    } finally {
      setSyncing(false);
    }
  };

  const rows = [
    ['On this phone', [
      count(counts.Animals || 0, 'animal', 'animals'),
      count(counts.AnimalEvents || 0, 'history entry', 'history entries'),
      count(counts.Pastures || 0, 'pasture', 'pastures'),
      count(counts.CalvingSeasons || 0, 'season', 'seasons'),
      count(counts.SortingSessions || 0, 'sorting session', 'sorting sessions'),
    ].join(' · ')],
    ['Last synced', status.lastSync ? `${formatDistanceToNow(new Date(status.lastSync))} ago` : 'Not yet'],
    ['Waiting to send', status.pending ? count(status.pending, 'change', 'changes') : 'Nothing'],
  ];

  return (
    <div className="bg-card border border-border rounded-2xl p-5 space-y-3">
      <div className="flex items-center gap-2 mb-1">
        {status.online ? <Wifi className="w-5 h-5 text-primary" /> : <WifiOff className="w-5 h-5 text-amber-600" />}
        <h3 className="font-heading font-bold text-base">Works Without Signal</h3>
        <span className={`ml-auto text-xs font-semibold px-2 py-1 rounded-full ${status.online ? 'bg-primary/10 text-primary' : 'bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-100'}`}>
          {status.online ? 'Online' : 'No signal'}
        </span>
      </div>
      <p className="text-sm text-muted-foreground leading-relaxed">
        The herd is kept on this phone. With no signal you can still look up animals, log calves, sort and
        record preg checks; changes are sent as soon as the signal returns. Photos, maps, address search,
        importing and the AI assistant need a connection.
      </p>
      {!status.hasCopy && (
        <p className="text-sm font-semibold text-foreground">
          {status.online ? 'Saving the herd to this phone…' : 'Open the app once with signal to save the herd to this phone.'}
        </p>
      )}
      <dl className="divide-y divide-border rounded-xl border border-border">
        {rows.map(([label, value]) => (
          <div key={label} className="flex flex-col gap-0.5 px-3 py-2.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
            <dt className="text-xs font-semibold text-muted-foreground shrink-0">{label}</dt>
            <dd className="text-sm text-foreground sm:text-right">{value}</dd>
          </div>
        ))}
      </dl>
      {status.failed.length > 0 && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-3 space-y-2">
          <p className="text-sm font-semibold text-destructive">
            {count(status.failed.length, 'change was', 'changes were')} not saved by the server.
          </p>
          <Button variant="outline" className="w-full h-11 font-semibold" onClick={() => retryFailed()}>
            Try Again
          </Button>
        </div>
      )}
      <Button
        variant="outline"
        className="w-full h-12 font-semibold"
        disabled={busy || !status.online}
        onClick={handleSync}
      >
        <RefreshCw className={`w-4 h-4 mr-2 ${busy ? 'animate-spin' : ''}`} />
        {busy ? 'Syncing…' : status.online ? 'Sync Now' : 'Sync when signal returns'}
      </Button>
    </div>
  );
}

export default function DataBackupSection({ settings, onSave }) {
  const [exporting, setExporting] = useState(false);
  const [archiveMonths, setArchiveMonths] = useState(String(settings?.archive_after_months ?? 12));

  const handleExportAll = async () => {
    setExporting(true);
    try {
      const [animals, events, seasons, sessions, pastures, movements, ranchSettings, auditLog] = await Promise.all([
        base44.entities.Animals.list(),
        base44.entities.AnimalEvents.list('-event_date'),
        base44.entities.CalvingSeasons.list(),
        base44.entities.SortingSessions.list(),
        base44.entities.Pastures.list(),
        base44.entities.AnimalMovements.list(),
        base44.entities.RanchSettings.list(),
        base44.entities.AuditLog.list('-created_date', 50).catch(() => []),
      ]);

      // Export animals as CSV (main data)
      downloadBlob(toCSV(animals), `animals-${todayLocal()}.csv`, 'text/csv');

      // Export full JSON backup, including each animal's history
      setTimeout(() => {
        downloadBlob(
          JSON.stringify({ animals, events, seasons, sessions, pastures, movements, ranchSettings, auditLog, exportDate: new Date().toISOString() }, null, 2),
          `ranch-backup-${todayLocal()}.json`,
          'application/json'
        );
      }, 400);

      toast.success('Animals CSV + full JSON backup downloaded!');
    } catch {
      toast.error('Export failed');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Offline */}
      <OfflinePanel />

      {/* Export */}
      <div className="bg-card border border-border rounded-2xl p-5 space-y-3">
        <div className="flex items-center gap-2 mb-1">
          <Download className="w-5 h-5 text-primary" />
          <h3 className="font-heading font-bold text-base">Export All Data</h3>
        </div>
        <p className="text-sm text-muted-foreground">Downloads your Animals table as CSV (for Excel) and a full JSON backup of all data, including each animal's history.</p>
        <Button onClick={handleExportAll} disabled={exporting} className="w-full h-14 text-base font-bold">
          <Download className="w-5 h-5 mr-2" />
          {exporting ? 'Preparing...' : 'Export Animals CSV + Full Backup'}
        </Button>
      </div>

      {/* Auto-Archive */}
      <div className="bg-card border border-border rounded-2xl p-5 space-y-3">
        <div className="flex items-center gap-2 mb-1">
          <Archive className="w-5 h-5 text-primary" />
          <h3 className="font-heading font-bold text-base">Auto-Archive Sold / Deceased Animals</h3>
        </div>
        <p className="text-sm text-muted-foreground">Automatically hide sold and deceased animals from active lists after this many months.</p>
        <Select value={archiveMonths} onValueChange={v => { setArchiveMonths(v); onSave({ archive_after_months: Number(v) }); }}>
          <SelectTrigger className="h-12 text-base"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="3">3 months</SelectItem>
            <SelectItem value="6">6 months</SelectItem>
            <SelectItem value="12">12 months (recommended)</SelectItem>
            <SelectItem value="24">24 months</SelectItem>
            <SelectItem value="0">Never archive</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
