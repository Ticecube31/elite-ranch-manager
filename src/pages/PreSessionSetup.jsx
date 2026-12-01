import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { toast } from 'sonner';

const BLUE = 'hsl(var(--primary))';
const BLUE_DARK = 'hsl(var(--primary-deep))';
const BLUE_BG = 'hsl(var(--background))';
const BLUE_LIGHT = 'hsl(var(--primary-soft))';

function SexButton({ sex, selected, onTap }) {
  return (
    <button
      onClick={() => onTap(sex)}
      className={`w-full h-16 rounded-2xl font-heading font-bold text-base transition-all active:scale-[0.98] border-2 ${
        selected
          ? 'text-white border-0 shadow-lg'
          : 'border-blue-200 text-muted-foreground bg-card hover:bg-blue-50'
      }`}
      style={selected ? { background: `linear-gradient(135deg, ${BLUE}, ${BLUE_DARK})` } : {}}
    >
      {sex === 'Male' ? '♂ Male / Steer' : '♀ Female / Heifer'}
    </button>
  );
}

export default function PreSessionSetup() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  
  const today = format(new Date(), 'yyyy-MM-dd');
  const [sessionName, setSessionName] = useState(`Sorting Session - ${format(new Date(), 'MMM d')}`);
  const [sessionDate, setSessionDate] = useState(today);
  const [leftSex, setLeftSex] = useState(null);
  const [rightSex, setRightSex] = useState(null);
  const [leftLabel, setLeftLabel] = useState('Left');
  const [rightLabel, setRightLabel] = useState('Right');
  const [selectedSeasonId, setSelectedSeasonId] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const { data: seasons = [] } = useQuery({
    queryKey: ['calving-seasons'],
    queryFn: () => base44.entities.CalvingSeasons.list('-year'),
    initialData: [],
  });

  useEffect(() => {
    if (!seasons.length) return;
    const sessionYear = Number(sessionDate?.split('-')?.[0]);
    const matchedSeason = seasons.find((season) => season.year === sessionYear);
    setSelectedSeasonId((currentSeasonId) => currentSeasonId || matchedSeason?.id || '');
  }, [seasons, sessionDate]);

  // Display current sex assignment
  const leftSexDisplay = !leftSex ? 'not assigned' : leftSex === 'Male' ? '♂ Male / Steer' : '♀ Female / Heifer';
  const rightSexDisplay = !rightSex ? 'not assigned' : rightSex === 'Male' ? '♂ Male / Steer' : '♀ Female / Heifer';

  const createMutation = useMutation({
    mutationFn: (data) => base44.entities.SortingSessions.create(data),
    onSuccess: (newSession) => {
      queryClient.invalidateQueries({ queryKey: ['sorting-sessions'] });
      toast.success('Session created!');
      navigate(`/sorting/${newSession.id}`);
    },
    onError: () => {
      toast.error('Failed to create session');
      setSaving(false);
    },
  });

  // Picking a sex for one pen gives the other pen the opposite sex. Tapping the
  // highlighted choice again keeps it, so confirming a pen never clears both.
  const handleLeftSexChange = (sex) => {
    setLeftSex(sex);
    setRightSex(sex === 'Male' ? 'Female' : 'Male');
  };

  const handleRightSexChange = (sex) => {
    setRightSex(sex);
    setLeftSex(sex === 'Male' ? 'Female' : 'Male');
  };

  const isReady = leftSex !== null && rightSex !== null && leftSex !== rightSex;

  const handleStart = async () => {
    if (!isReady) return;
    setSaving(true);
    await createMutation.mutateAsync({
      session_name: sessionName,
      session_date: sessionDate,
      calving_season_id: selectedSeasonId || undefined,
      status: 'Active',
      left_pen_label: leftLabel,
      right_pen_label: rightLabel,
      sorted_animals: [],
      total_sorted: 0,
      left_count: 0,
      right_count: 0,
      notes: notes || '',
    });
  };

  return (
    <div className="min-h-screen flex flex-col" style={{ background: BLUE_BG }}>

      {/* ── Header ──────────────────────────────────────────── */}
      <div className="sticky top-[var(--app-header-h)] z-20 shrink-0 flex items-center justify-between px-4 h-14" style={{ background: BLUE_DARK }}>
        <button onClick={() => navigate('/sorting')} className="text-white/80 hover:text-white p-2 -ml-2">
          <ArrowLeft className="w-6 h-6" />
        </button>
        <h1 className="font-heading font-black text-white text-lg">New Sorting Session</h1>
        <div className="w-10" />
      </div>

      <div className="px-4 py-6 max-w-lg mx-auto w-full space-y-6 pb-[60px]">

        {/* ── Session Name & Date ────────────────────────── */}
        <div className="space-y-3">
          <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Session Name</label>
          <input
            type="text"
            value={sessionName}
            onChange={(e) => setSessionName(e.target.value)}
            placeholder="e.g., Spring Calf Sort 2026"
            className="w-full h-12 px-4 rounded-2xl border border-blue-200 bg-card text-base font-medium placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-400"
          />
        </div>

        {/* ── Session Date ────────────────────────────────── */}
        <div className="space-y-3">
          <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Date</label>
          <input
            type="date"
            value={sessionDate}
            onChange={(e) => setSessionDate(e.target.value)}
            className="w-full h-12 px-4 rounded-2xl border border-blue-200 bg-card text-base font-medium focus:outline-none focus:ring-2 focus:ring-blue-400"
          />
        </div>

        {/* ── Calving Season ─────────────────────────────── */}
        <div className="space-y-3">
          <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Calving Season</label>
          <select
            value={selectedSeasonId}
            onChange={(e) => setSelectedSeasonId(e.target.value)}
            className="w-full h-12 px-4 rounded-2xl border border-blue-200 bg-card text-base font-medium focus:outline-none focus:ring-2 focus:ring-blue-400"
          >
            <option value="">None selected</option>
            {seasons.map((season) => (
              <option key={season.id} value={season.id}>
                {season.label || `Calving Season ${season.year}`}
              </option>
            ))}
          </select>
        </div>

        {/* ── Assign Pens to Sexes (MAIN SECTION) ────────── */}
         <div className="space-y-4">
           <h2 className="font-heading font-black text-xl" style={{ color: 'hsl(var(--primary))' }}>Assign pens to sexes</h2>

           <div className="grid grid-cols-2 gap-4">
             {/* Left Pen */}
             <div className="space-y-3">
               <input
                 type="text"
                 value={leftLabel}
                 onChange={(e) => setLeftLabel(e.target.value)}
                 placeholder="Left"
                 maxLength="20"
                 className="w-full h-9 px-3 rounded-xl border border-blue-200 bg-card text-sm font-semibold text-center placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-400"
               />
               <SexButton sex="Male" selected={leftSex === 'Male'} onTap={handleLeftSexChange} />
               <SexButton sex="Female" selected={leftSex === 'Female'} onTap={handleLeftSexChange} />
             </div>

             {/* Right Pen */}
             <div className="space-y-3">
               <input
                 type="text"
                 value={rightLabel}
                 onChange={(e) => setRightLabel(e.target.value)}
                 placeholder="Right"
                 maxLength="20"
                 className="w-full h-9 px-3 rounded-xl border border-blue-200 bg-card text-sm font-semibold text-center placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-400"
               />
               <SexButton sex="Male" selected={rightSex === 'Male'} onTap={handleRightSexChange} />
               <SexButton sex="Female" selected={rightSex === 'Female'} onTap={handleRightSexChange} />
             </div>
           </div>

           {/* Live Preview */}
           <div className="mt-4 rounded-2xl p-4 border-2 border-blue-200" style={{ background: BLUE_LIGHT }}>
             <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Preview</p>
             <p className="font-heading font-bold text-base" style={{ color: 'hsl(var(--primary))' }}>
               {leftLabel} = {leftSexDisplay}
             </p>
             <p className="font-heading font-bold text-base mt-1" style={{ color: 'hsl(var(--primary))' }}>
               {rightLabel} = {rightSexDisplay}
             </p>
           </div>
        </div>

        {/* ── Session Notes ──────────────────────────────── */}
        <div className="space-y-3">
          <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Notes (optional)</label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g., Weather, crew, pen conditions..."
            className="w-full px-4 py-3 rounded-2xl border border-blue-200 bg-card text-base font-medium placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-400 resize-none h-20"
          />
        </div>

        {/* ── Bottom Action Bar (in scroll) ──────────────── */}
        <div className="px-0 py-3 bg-card border-t border-blue-100 mt-2">
          <div className="px-4">
            <button
              onClick={handleStart}
              disabled={!isReady || saving}
              className={`w-full h-14 rounded-2xl font-heading font-bold text-base text-white shadow-lg active:scale-[0.98] transition-all flex items-center justify-center gap-2 ${
                isReady ? 'opacity-100' : 'opacity-50 cursor-not-allowed'
              }`}
              style={{ background: isReady ? `linear-gradient(135deg, ${BLUE}, ${BLUE_DARK})` : '#BDBDBD' }}
            >
              {saving ? 'Creating Session...' : 'Start Sorting Session'}
              {!saving && <ChevronRight className="w-5 h-5" />}
            </button>
            {!isReady && (
              <p className="text-center text-xs text-muted-foreground mt-2">Assign both left and right pens to start</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
