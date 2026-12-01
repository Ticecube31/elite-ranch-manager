import { parseDate } from '@/lib/utils';
import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { differenceInDays, format } from 'date-fns';
import { ArrowLeft, Edit2, ArrowRightLeft, Plus, MapPin, Droplets, Fence, Leaf, FileText, ChevronRight } from 'lucide-react';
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

function StatusBadge({ status }) {
  const map = {
    Active: { bg: 'rgba(25,118,210,0.8)', text: 'Active' },
    Inactive: { bg: 'rgba(255,255,255,0.12)', text: 'Inactive' },
  };
  const s = map[status] || map.Inactive;
  return (
    <span className="text-xs font-bold px-2.5 py-1 rounded-full text-white" style={{ background: s.bg }}>
      {s.text}
    </span>
  );
}

function InfoRow({ icon: IconComp, label, value }) {
  if (!value && value !== 0) return null;
  return (
    <div className="flex items-center gap-3 py-3 last:border-0" style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
      <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0" style={{ background: 'rgba(255,255,255,0.15)' }}>
        <IconComp className="w-4 h-4" style={{ color: 'rgba(255,255,255,0.8)' }} />
      </div>
      <span className="text-sm flex-1" style={{ color: 'rgba(255,255,255,0.8)' }}>{label}</span>
      <span className="text-sm font-semibold text-white">{value}</span>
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
      toast.success('Pasture deleted');
      navigate('/pastures');
    },
  });

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'hsl(var(--background))' }}>
        <div className="w-8 h-8 border-4 border-blue-300 border-t-blue-500 rounded-full animate-spin" />
      </div>
    );
  }

  if (!pasture) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4" style={{ background: 'hsl(var(--background))' }}>
        <p className="font-heading font-bold text-xl text-white">Pasture not found</p>
        <Button variant="outline" onClick={() => navigate('/pastures')}>Back to Pastures</Button>
      </div>
    );
  }

  const isActive = (pasture.current_herd_count ?? 0) > 0;
  const { label: daysLabel } = getDaysLabel(pasture);
  const sortedMovements = [...movements].sort((a, b) => parseDate(b.move_date) - parseDate(a.move_date));

  return (
    <div className="min-h-screen pb-32" style={{ background: 'hsl(var(--background))' }}>

      {/* ── Header ─────────────────────────────────────────────── */}
      <div
        className="sticky top-[var(--app-header-h)] z-20 px-4 h-14 flex items-center justify-between"
        style={{ background: 'hsl(var(--background))', borderBottom: '1px solid rgba(0,0,0,0.1)' }}
      >
        <button onClick={() => navigate('/pastures')} className="text-[hsl(var(--foreground))]/70 hover:text-[hsl(var(--foreground))] p-2 -ml-2">
          <ArrowLeft className="w-6 h-6" />
        </button>
        <p className="font-heading font-bold text-[hsl(var(--foreground))] text-lg truncate max-w-[60%] text-center">{pasture.pasture_name}</p>
        <button onClick={() => setShowEdit(true)} className="text-[hsl(var(--foreground))]/70 hover:text-[hsl(var(--foreground))] p-2 -mr-2">
          <Edit2 className="w-5 h-5" />
        </button>
      </div>

      <div className="px-4 pt-5 space-y-5 max-w-2xl mx-auto">

        {/* ── Current Status ─────────────────────────────────────── */}
        <div
          className="rounded-2xl p-5 text-white"
          style={{ background: isActive ? 'linear-gradient(135deg,hsl(var(--primary-deep)),hsl(var(--primary)))' : 'linear-gradient(135deg,hsl(var(--foreground)),hsl(var(--primary-deep)))', border: isActive ? '1px solid rgba(100,160,255,0.5)' : '1px solid rgba(255,255,255,0.2)' }}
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
                  className="h-2 rounded-full bg-card transition-all"
                  style={{ width: `${Math.min(100, ((pasture.current_herd_count ?? 0) / pasture.max_capacity) * 100)}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* ── Pasture Information ────────────────────────────────── */}
        <div className="rounded-2xl p-4" style={{ background: 'rgba(255,255,255,0.25)', border: '1px solid rgba(255,255,255,0.35)' }}>
          <h2 className="font-heading font-bold text-base text-white mb-1">Pasture Information</h2>
          <InfoRow icon={MapPin} label="Acreage" value={pasture.acreage ? `${pasture.acreage} acres` : null} />
          {/* Water Sources row — tappable */}
          <button
            onClick={() => setShowWater(true)}
            className="w-full flex items-center gap-3 py-3 last:border-0 text-left"
            style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}
          >
            <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0" style={{ background: 'rgba(255,255,255,0.15)' }}>
              <Droplets className="w-4 h-4" style={{ color: 'rgba(255,255,255,0.8)' }} />
            </div>
            <span className="text-sm flex-1 font-semibold" style={{ color: 'rgba(255,255,255,0.95)' }}>Water Sources</span>
            <div className="flex items-center gap-1">
              {(() => {
                const sources = pasture.water_sources || [];
                const unpinned = sources.filter(ws => ws.lat == null || ws.lng == null).length;
                return (
                  <>
                    <span className="text-sm font-semibold text-white">{sources.length}</span>
                    {unpinned > 0 && (
                      <span className="text-xs font-bold px-1.5 py-0.5 rounded-full ml-1" style={{ background: 'rgba(234,179,8,0.25)', color: '#fcd34d' }}>
                        {unpinned} unpinned
                      </span>
                    )}
                    <ChevronRight className="w-4 h-4 ml-1" style={{ color: 'rgba(255,255,255,0.4)' }} />
                  </>
                );
              })()}
            </div>
          </button>
          <InfoRow icon={MapPin} label="Max Capacity" value={pasture.max_capacity ? `${pasture.max_capacity} head` : null} />
          {pasture.last_grazed_date && (
            <InfoRow icon={Leaf} label="Last Grazed" value={format(parseDate(pasture.last_grazed_date), 'MMM d, yyyy')} />
          )}
        </div>

        {/* ── Notes ─────────────────────────────────────────────── */}
        {pasture.notes && (
          <div className="rounded-2xl p-4" style={{ background: 'rgba(255,255,255,0.25)', border: '1px solid rgba(255,255,255,0.35)' }}>
            <div className="flex items-center gap-2 mb-2">
              <FileText className="w-4 h-4" style={{ color: 'rgba(255,255,255,0.6)' }} />
              <h2 className="font-heading font-bold text-base text-white">Notes</h2>
            </div>
            <p className="text-sm whitespace-pre-wrap font-semibold" style={{ color: 'rgba(255,255,255,0.85)' }}>{pasture.notes}</p>
          </div>
        )}

        {/* ── Pasture Map ────────────────────────────────────────── */}
        <PastureDrawMap pasture={pasture} />

        {/* ── Pasture History ────────────────────────────────────── */}
        <div className="rounded-2xl p-4" style={{ background: 'rgba(255,255,255,0.25)', border: '1px solid rgba(255,255,255,0.35)' }}>
          <h2 className="font-heading font-bold text-base text-white mb-3">Movement History</h2>
          {sortedMovements.length === 0 ? (
            <p className="text-sm text-center py-4" style={{ color: 'rgba(255,255,255,0.4)' }}>No movement history yet</p>
          ) : (
            <div className="space-y-2">
              {sortedMovements.map((m, i) => (
                <div key={m.id || i} className="flex items-start gap-3 py-2 last:border-0" style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                  <div className="w-2 h-2 rounded-full mt-1.5 shrink-0" style={{ background: 'hsl(var(--primary))' }} />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-white">#{m.animal_number} → {m.to_location}</p>
                     {m.move_reason && <p className="text-xs font-semibold" style={{ color: 'rgba(255,255,255,0.65)' }}>{m.move_reason}</p>}
                  </div>
                  <span className="text-xs shrink-0" style={{ color: 'rgba(255,255,255,0.4)' }}>
                    {m.move_date ? format(parseDate(m.move_date), 'MMM d, yy') : '—'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

      </div>

      {/* ── Action Buttons ─────────────────────────────────────────── */}
      <div
        className="fixed bottom-0 left-0 right-0 px-4 pb-[calc(5rem+env(safe-area-inset-bottom,0px))] pt-3 flex gap-3"
        style={{ background: 'linear-gradient(to top, rgba(212,232,247,1) 70%, transparent)' }}
      >
        <button
          onClick={() => setShowMove(true)}
          className="flex-1 h-14 rounded-2xl flex items-center justify-center gap-2 font-heading font-bold text-white shadow-lg active:scale-95 transition-transform"
          style={{ background: 'linear-gradient(135deg, hsl(var(--primary-deep)), hsl(var(--primary)))', boxShadow: '0 4px 20px rgba(21,101,192,0.4)' }}
        >
          <ArrowRightLeft className="w-5 h-5" /> Move Animals
        </button>
        <button
          onClick={() => setShowNote(true)}
          className="h-14 w-14 rounded-2xl flex items-center justify-center shadow-lg active:scale-95 transition-transform"
          style={{ background: 'rgba(255,255,255,0.25)', border: '1px solid rgba(255,255,255,0.35)' }}
        >
          <Plus className="w-6 h-6 text-white" />
        </button>
      </div>

      {/* ── Sheets ─────────────────────────────────────────────────── */}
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