import { parseDate } from '@/lib/utils';
import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { differenceInDays, format } from 'date-fns';
import { ArrowLeft, Edit2, ArrowRightLeft, Plus, MapPin, Droplets, Leaf, FileText, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import PastureEditSheet from '@/components/pastures/PastureEditSheet';
import MoveAnimalsSheet from '@/components/pastures/MoveAnimalsSheet';
import AddNoteSheet from '@/components/pastures/AddNoteSheet';
import PastureDrawMap from '@/components/pastures/PastureDrawMap';
import WaterSourcesSheet from '@/components/pastures/WaterSourcesSheet';

const TODAY = new Date();

function getDaysLabel(pasture) {
  const hasAnimals = (pasture.current_herd_count ?? 0) > 0;
  if (hasAnimals && pasture.last_grazed_date) {
    const days = differenceInDays(TODAY, parseDate(pasture.last_grazed_date));
    return { label: `${days} days with cows`, active: true };
  }
  const refDate = pasture.rest_start_date || pasture.last_grazed_date;
  if (refDate) {
    const days = differenceInDays(TODAY, parseDate(refDate));
    return { label: `${days} days empty`, active: false };
  }
  return { label: 'No history', active: false };
}

// Shown on the dark status card, so both styles are light-on-dark in every theme.
function StatusBadge({ status }) {
  const active = status === 'Active';
  return (
    <span className={`text-xs font-bold px-2.5 py-1 rounded-full text-white ${active ? 'bg-white/25' : 'bg-black/25'}`}>
      {active ? 'Active' : 'Inactive'}
    </span>
  );
}

function IconTile({ icon: IconComp }) {
  return (
    <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 bg-primary/10 text-primary">
      <IconComp className="w-4 h-4" />
    </div>
  );
}

function InfoRow({ icon, label, value }) {
  if (!value && value !== 0) return null;
  return (
    <div className="flex items-center gap-3 py-3 border-b border-border last:border-0">
      <IconTile icon={icon} />
      <span className="text-sm flex-1 text-muted-foreground">{label}</span>
      <span className="text-sm font-semibold text-foreground">{value}</span>
    </div>
  );
}

export default function PastureDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [showEdit, setShowEdit] = useState(false);
  const [showMove, setShowMove] = useState(false);
  const [showNote, setShowNote] = useState(false);
  const [showWater, setShowWater] = useState(false);

  const { data: pasture, isLoading } = useQuery({
    queryKey: ['pasture', id],
    queryFn: async () => {
      const list = await base44.entities.Pastures.filter({ id });
      return list[0] || null;
    },
    enabled: !!id,
  });

  const { data: movements = [] } = useQuery({
    queryKey: ['movements', id],
    queryFn: () => base44.entities.AnimalMovements.filter({ pasture_id: id }),
    enabled: !!id,
  });

  const updateMutation = useMutation({
    mutationFn: (data) => base44.entities.Pastures.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pasture', id] });
      queryClient.invalidateQueries({ queryKey: ['pastures'] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => base44.entities.Pastures.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pastures'] });
      toast.success('Pasture deleted');
      navigate('/pastures');
    },
  });

  if (isLoading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center bg-background">
        <div className="w-8 h-8 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  if (!pasture) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-4 bg-background">
        <p className="font-heading font-bold text-xl text-foreground">Pasture not found</p>
        <Button variant="outline" onClick={() => navigate('/pastures')}>Back to Pastures</Button>
      </div>
    );
  }

  const isActive = (pasture.current_herd_count ?? 0) > 0;
  const { label: daysLabel } = getDaysLabel(pasture);
  const sortedMovements = [...movements].sort((a, b) => parseDate(b.move_date) - parseDate(a.move_date));
  const waterSources = pasture.water_sources || [];
  const unpinned = waterSources.filter(ws => ws.lat == null || ws.lng == null).length;

  return (
    <div className="min-h-screen pb-28 bg-background">

      {/* ── Header ───────────────────────────────────────────────────── */}
      <div className="sticky top-[var(--app-header-h)] z-20 px-4 h-14 flex items-center justify-between bg-background border-b border-border">
        <button onClick={() => navigate('/pastures')} aria-label="Back to pastures" className="text-foreground/70 hover:text-foreground p-2 -ml-2">
          <ArrowLeft className="w-6 h-6" />
        </button>
        <p className="font-heading font-bold text-foreground text-lg truncate max-w-[60%] text-center">{pasture.pasture_name}</p>
        <button onClick={() => setShowEdit(true)} aria-label="Edit pasture" className="text-foreground/70 hover:text-foreground p-2 -mr-2">
          <Edit2 className="w-5 h-5" />
        </button>
      </div>

      <div className="px-4 pt-5 space-y-5 max-w-2xl mx-auto">

        {/* ── Current Status ─────────────────────────────────────── */}
        <div
          className="rounded-2xl p-5 text-white"
          style={{
            background: isActive
              ? 'linear-gradient(135deg, hsl(var(--primary-deep)), hsl(var(--primary)))'
              : 'linear-gradient(135deg, hsl(150 15% 20%), hsl(var(--primary-deep)))',
          }}
        >
          <div className="flex items-center justify-between mb-3">
            <StatusBadge status={pasture.status} />
            <span className="text-white/80 text-sm font-medium">{daysLabel}</span>
          </div>
          <div className="flex items-end gap-3">
            <span className="font-heading font-black text-6xl leading-none">{pasture.current_herd_count ?? 0}</span>
            <span className="font-heading font-bold text-xl mb-1 text-white/90">head</span>
          </div>
          {pasture.max_capacity && (
            <div className="mt-3">
              <div className="flex justify-between text-xs text-white/70 mb-1">
                <span>Capacity</span>
                <span>{pasture.current_herd_count ?? 0} / {pasture.max_capacity}</span>
              </div>
              <div className="h-2 rounded-full bg-white/20">
                <div
                  className="h-2 rounded-full bg-white transition-all"
                  style={{ width: `${Math.min(100, ((pasture.current_herd_count ?? 0) / pasture.max_capacity) * 100)}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* ── Pasture Information ────────────────────────────────── */}
        <div className="rounded-2xl p-4 bg-card border border-border">
          <h2 className="font-heading font-bold text-base text-foreground mb-1">Pasture Information</h2>
          <InfoRow icon={MapPin} label="Acreage" value={pasture.acreage ? `${pasture.acreage} acres` : null} />
          {/* Water Sources row — tappable */}
          <button
            onClick={() => setShowWater(true)}
            className="w-full flex items-center gap-3 py-3 border-b border-border last:border-0 text-left"
          >
            <IconTile icon={Droplets} />
            <span className="text-sm flex-1 font-semibold text-foreground">Water Sources</span>
            <div className="flex items-center gap-1">
              <span className="text-sm font-semibold text-foreground">{waterSources.length}</span>
              {unpinned > 0 && (
                <span className="text-xs font-bold px-1.5 py-0.5 rounded-full ml-1 bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-100">
                  {unpinned} unpinned
                </span>
              )}
              <ChevronRight className="w-4 h-4 ml-1 text-muted-foreground" />
            </div>
          </button>
          <InfoRow icon={MapPin} label="Max Capacity" value={pasture.max_capacity ? `${pasture.max_capacity} head` : null} />
          {pasture.last_grazed_date && (
            <InfoRow icon={Leaf} label="Last Grazed" value={format(parseDate(pasture.last_grazed_date), 'MMM d, yyyy')} />
          )}
        </div>

        {/* ── Notes ───────────────────────────────────────────── */}
        {pasture.notes && (
          <div className="rounded-2xl p-4 bg-card border border-border">
            <div className="flex items-center gap-2 mb-2">
              <FileText className="w-4 h-4 text-muted-foreground" />
              <h2 className="font-heading font-bold text-base text-foreground">Notes</h2>
            </div>
            <p className="text-sm whitespace-pre-wrap text-foreground">{pasture.notes}</p>
          </div>
        )}

        {/* ── Pasture Map ──────────────────────────────────────── */}
        <PastureDrawMap pasture={pasture} />

        {/* ── Pasture History ────────────────────────────────────── */}
        <div className="rounded-2xl p-4 bg-card border border-border">
          <h2 className="font-heading font-bold text-base text-foreground mb-3">Movement History</h2>
          {sortedMovements.length === 0 ? (
            <p className="text-sm text-center py-4 text-muted-foreground">No movement history yet</p>
          ) : (
            <div className="space-y-2">
              {sortedMovements.map((m, i) => (
                <div key={m.id || i} className="flex items-start gap-3 py-2 border-b border-border last:border-0">
                  <div className="w-2 h-2 rounded-full mt-1.5 shrink-0 bg-primary" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-foreground">#{m.animal_number} → {m.to_location}</p>
                    {m.move_reason && <p className="text-xs text-muted-foreground">{m.move_reason}</p>}
                  </div>
                  <span className="text-xs shrink-0 text-muted-foreground">
                    {m.move_date ? format(parseDate(m.move_date), 'MMM d, yy') : '—'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

      </div>

      {/* ── Action Buttons (just above the tab bar) ────────────────────── */}
      <div
        className="fixed left-0 right-0 bottom-[var(--tabbar-h)] z-30 px-4 pt-3 pb-3"
        style={{ background: 'linear-gradient(to top, hsl(var(--background)) 70%, transparent)' }}
      >
        <div className="flex gap-3 max-w-2xl mx-auto">
          <button
            onClick={() => setShowMove(true)}
            className="flex-1 h-14 rounded-2xl flex items-center justify-center gap-2 font-heading font-bold text-white shadow-lg active:scale-95 transition-transform"
            style={{ background: 'linear-gradient(135deg, hsl(var(--primary-deep)), hsl(var(--primary)))' }}
          >
            <ArrowRightLeft className="w-5 h-5" /> Move Animals
          </button>
          <button
            onClick={() => setShowNote(true)}
            aria-label="Add note"
            className="h-14 w-14 rounded-2xl flex items-center justify-center shadow-lg active:scale-95 transition-transform bg-card border border-border text-foreground"
          >
            <Plus className="w-6 h-6" />
          </button>
        </div>
      </div>

      {/* ── Sheets ───────────────────────────────────────────────── */}
      <PastureEditSheet
        open={showEdit}
        onOpenChange={setShowEdit}
        pasture={pasture}
        onSave={(data) => updateMutation.mutateAsync(data).then(() => { toast.success('Pasture updated'); setShowEdit(false); })}
        onDelete={() => deleteMutation.mutateAsync()}
      />
      <MoveAnimalsSheet
        open={showMove}
        onOpenChange={setShowMove}
        pasture={pasture}
        onDone={() => {
          queryClient.invalidateQueries({ queryKey: ['pasture', id] });
          queryClient.invalidateQueries({ queryKey: ['movements', id] });
          setShowMove(false);
        }}
      />
      <AddNoteSheet
        open={showNote}
        onOpenChange={setShowNote}
        pasture={pasture}
        onSave={(note) => {
          const existing = pasture.notes ? `${pasture.notes}\n` : '';
          return updateMutation.mutateAsync({ notes: `${existing}[${format(new Date(), 'MMM d, yyyy')}] ${note}` })
            .then(() => { toast.success('Note added'); setShowNote(false); });
        }}
      />
      <WaterSourcesSheet
        open={showWater}
        onOpenChange={setShowWater}
        pasture={pasture}
      />
    </div>
  );
}
