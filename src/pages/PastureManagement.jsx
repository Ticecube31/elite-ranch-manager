import { parseDate } from '@/lib/utils';
import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { differenceInDays } from 'date-fns';
import { toast } from 'sonner';
import PastureCard from '@/components/pastures/PastureCard';
import PastureMap from '@/components/pastures/PastureMap';
import MoveCowsSheet from '@/components/pastures/MoveCowsSheet';
import PastureEditSheet from '@/components/pastures/PastureEditSheet';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const TABS = ['Map', 'Overview'];
const TODAY = new Date();
const NEW_PASTURE = { status: 'Active' };

function getDaysValue(pasture, isActive) {
  if (isActive) {
    // Days since the pasture was last grazed (i.e. animals moved in)
    if (pasture.last_grazed_date) {
      return differenceInDays(TODAY, parseDate(pasture.last_grazed_date));
    }
    return 0;
  } else {
    // Days since cows left (rest_start_date) or since last_grazed_date
    const refDate = pasture.rest_start_date || pasture.last_grazed_date;
    if (refDate) {
      return differenceInDays(TODAY, parseDate(refDate));
    }
    return 0;
  }
}

export default function PastureManagement() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState('Overview');
  const [showMoveCows, setShowMoveCows] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [sortOrder, setSortOrder] = useState('status');

  const { data: pastures = [] } = useQuery({
    queryKey: ['pastures'],
    queryFn: () => base44.entities.Pastures.list('pasture_name'),
    initialData: [],
  });

  const handleAddPasture = async (form) => {
    const name = form.pasture_name.trim();
    if (pastures.some(p => p.pasture_name?.trim().toLowerCase() === name.toLowerCase())) {
      toast.error(`Pasture "${name}" already exists`);
      return;
    }
    const data = { pasture_name: name, status: form.status || 'Active', current_herd_count: 0 };
    if (form.acreage !== '' && form.acreage != null) data.acreage = form.acreage;
    if (form.max_capacity !== '' && form.max_capacity != null) data.max_capacity = form.max_capacity;
    if (form.notes?.trim()) data.notes = form.notes.trim();
    try {
      await base44.entities.Pastures.create(data);
      queryClient.invalidateQueries({ queryKey: ['pastures'] });
      toast.success(`Pasture "${name}" added`);
      setShowAdd(false);
    } catch {
      toast.error('Pasture not saved');
    }
  };

  const enriched = pastures.map(p => {
    const isActive = (p.current_herd_count ?? 0) > 0;
    return { ...p, daysValue: getDaysValue(p, isActive), isActive };
  });

  const sorted = [...enriched].sort((a, b) => {
    switch (sortOrder) {
      case 'name_az': return a.pasture_name.localeCompare(b.pasture_name);
      case 'name_za': return b.pasture_name.localeCompare(a.pasture_name);
      case 'herd_high': return (b.current_herd_count ?? 0) - (a.current_herd_count ?? 0);
      case 'herd_low': return (a.current_herd_count ?? 0) - (b.current_herd_count ?? 0);
      case 'days_high': return b.daysValue - a.daysValue;
      case 'days_low': return a.daysValue - b.daysValue;
      case 'status':
      default:
        if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
        return b.daysValue - a.daysValue;
    }
  });

  return (
    <div className="min-h-screen flex flex-col bg-background">

      {/* ── Tabs ─────────────────────────────────────────────── */}
      <div className="px-4 pt-5 pb-3">
        <div className="flex gap-1 p-1 rounded-2xl bg-muted">
          {TABS.map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`flex-1 h-9 rounded-xl font-heading font-bold text-sm transition-all active:scale-95 ${
                activeTab === tab ? 'text-white shadow-md' : 'text-muted-foreground'
              }`}
              style={activeTab === tab ? { background: 'linear-gradient(135deg, hsl(var(--primary-deep)), hsl(var(--primary)))' } : undefined}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {/* ── Tab Content ────────────────────────────────────────── */}
      <div className="flex-1 px-4 pb-28">

        {activeTab === 'Overview' && (
          <div className="space-y-3 pt-2">
            <div className="flex items-center justify-between mb-2 gap-3">
              <h2 className="font-heading font-black text-foreground text-2xl tracking-wide uppercase">Pasture Overview</h2>
              <Select value={sortOrder} onValueChange={setSortOrder}>
                <SelectTrigger className="h-8 w-36 shrink-0 text-xs font-bold rounded-xl bg-card border border-border text-foreground">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="status">Active First</SelectItem>
                  <SelectItem value="name_az">Name A–Z</SelectItem>
                  <SelectItem value="name_za">Name Z–A</SelectItem>
                  <SelectItem value="herd_high">Herd Count ↓</SelectItem>
                  <SelectItem value="herd_low">Herd Count ↑</SelectItem>
                  <SelectItem value="days_high">Days ↓</SelectItem>
                  <SelectItem value="days_low">Days ↑</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {sorted.length === 0 && (
              <div className="text-center py-16">
                <p className="text-2xl mb-2">🌾</p>
                <p className="font-heading font-bold text-lg text-foreground">No pastures yet</p>
                <p className="text-sm mt-1 text-muted-foreground">Tap + to add your first pasture</p>
              </div>
            )}
            {sorted.map(p => (
              <PastureCard
                key={p.id}
                pasture={p}
                daysValue={p.daysValue}
                isActive={p.isActive}
              />
            ))}
          </div>
        )}

        {activeTab === 'Map' && (
          <div className="pt-2">
            <PastureMap pastures={pastures} />
          </div>
        )}
      </div>

      {/* ── Bottom Action Buttons (Overview only, just above the tab bar) ─── */}
      {activeTab === 'Overview' && (
        <div
          className="fixed left-0 right-0 bottom-[var(--tabbar-h)] z-30 px-4 pt-3 pb-3"
          style={{ background: 'linear-gradient(to top, hsl(var(--background)) 70%, transparent)' }}
        >
          <div className="flex gap-3 max-w-2xl mx-auto">
            <button
              className="flex-1 h-14 rounded-2xl flex items-center justify-center gap-2 shadow-lg active:scale-[0.98] transition-transform font-heading font-bold text-white text-base"
              style={{ background: 'linear-gradient(135deg, hsl(var(--primary)), hsl(var(--primary-deep)))' }}
              onClick={() => setShowMoveCows(true)}
            >
              ⇄ Move Cows
            </button>
            <button
              aria-label="Add pasture"
              className="w-14 h-14 rounded-2xl flex items-center justify-center shadow-lg active:scale-[0.98] transition-transform"
              style={{ background: 'linear-gradient(135deg, hsl(var(--primary-deep)), hsl(var(--primary)))' }}
              onClick={() => setShowAdd(true)}
            >
              <Plus className="w-7 h-7 text-white stroke-[2.5px]" />
            </button>
          </div>
        </div>
      )}

      <MoveCowsSheet open={showMoveCows} onOpenChange={setShowMoveCows} pastures={pastures} />
      <PastureEditSheet open={showAdd} onOpenChange={setShowAdd} pasture={NEW_PASTURE} onSave={handleAddPasture} />

    </div>
  );
}
