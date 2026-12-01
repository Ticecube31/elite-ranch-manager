import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { ArrowLeft, ChevronRight, HeartPulse } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { cn, parseDate } from '@/lib/utils';
import { fetchEvents, pregSummary } from '@/lib/herd';
import { StageAvatar, EmptyGlyph } from '@/components/shared/Icons';

const GROUPS = [
  { key: 'pregnant',  label: 'Bred',        tone: 'text-primary',   empty: 'No cows marked bred for this season yet.' },
  { key: 'open',      label: 'Open',        tone: 'text-amber-600', empty: 'No open cows recorded for this season.' },
  { key: 'unchecked', label: 'Not checked', tone: 'text-foreground', empty: 'Every cow and heifer has been checked.' },
];

/** Open versus bred for one calving season, from the preg-check rows in each cow's history. */
export default function PregResults() {
  const navigate = useNavigate();
  const [pickedSeasonId, setPickedSeasonId] = useState(null);
  const [group, setGroup] = useState('open');

  const { data: animals = [], isLoading } = useQuery({ queryKey: ['animals'], queryFn: () => base44.entities.Animals.list('-created_date') });
  const { data: seasons = [] } = useQuery({ queryKey: ['calving-seasons'], queryFn: () => base44.entities.CalvingSeasons.list('-year') });
  const { data: events = [] } = useQuery({ queryKey: ['animal-events'], queryFn: () => fetchEvents() });

  // Start on the season most recently checked
  const lastCheck = events.find((e) => e.event_type === 'Preg Check' && e.calving_season_id);
  const seasonId = pickedSeasonId ?? lastCheck?.calving_season_id ?? seasons[0]?.id ?? '';
  const summary = pregSummary(events, animals, seasonId);
  const rows = [...summary[group]].sort((a, b) =>
    String(a.animal.tag_number).localeCompare(String(b.animal.tag_number), undefined, { numeric: true })
  );
  const current = GROUPS.find((g) => g.key === group);

  return (
    <div className="min-h-full">
      <div className="sticky top-[var(--app-header-h)] z-10 border-b border-border bg-background/95 backdrop-blur">
        <div className="flex items-center gap-2 px-4 h-14 max-w-2xl mx-auto">
          <button onClick={() => navigate(-1)} aria-label="Back" className="p-2 -ml-2 text-muted-foreground hover:text-foreground">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="font-heading font-bold text-lg text-foreground flex-1">Preg results</h1>
          <select
            value={seasonId}
            onChange={(e) => setPickedSeasonId(e.target.value)}
            aria-label="Calving season"
            className="h-9 rounded-lg border border-border bg-card px-2 text-sm text-foreground"
          >
            {seasons.length === 0 && <option value="">No seasons</option>}
            {seasons.map((s) => (
              <option key={s.id} value={s.id}>{s.label || 'Calving Season ' + s.year}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="px-4 py-4 max-w-2xl mx-auto space-y-4">
        <div className="grid grid-cols-3 gap-2">
          {GROUPS.map((g) => (
            <button
              key={g.key}
              onClick={() => setGroup(g.key)}
              aria-pressed={group === g.key}
              className={cn(
                'rounded-2xl border p-3 text-center transition-colors',
                group === g.key ? 'border-primary bg-primary/5' : 'border-border bg-card'
              )}
            >
              <p className={cn('font-heading font-bold text-2xl tabular-nums', g.tone)}>{summary[g.key].length}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{g.label}</p>
            </button>
          ))}
        </div>

        {isLoading ? (
          <div className="space-y-2">
            {[0, 1, 2].map((i) => <div key={i} className="h-16 rounded-2xl bg-muted animate-pulse" />)}
          </div>
        ) : rows.length === 0 ? (
          <div className="rounded-2xl border border-border bg-card px-4 py-10 text-center">
            <EmptyGlyph name="herd" />
            <p className="text-sm text-muted-foreground">{current.empty}</p>
          </div>
        ) : (
          <ul className="rounded-2xl border border-border bg-card divide-y divide-border">
            {rows.map(({ animal, event }) => (
              <li key={animal.id}>
                <Link to={'/herd?animal=' + animal.id} className="flex items-center gap-3 px-4 py-3">
                  <StageAvatar animal={animal} />
                  <div className="flex-1 min-w-0">
                    <p className="font-heading font-semibold text-foreground">#{animal.tag_number}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      {animal.animal_type}
                      {event?.event_date ? ' · checked ' + format(parseDate(event.event_date), 'MMM d, yyyy') : ''}
                      {event?.notes ? ' · ' + event.notes : ''}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                </Link>
              </li>
            ))}
          </ul>
        )}

        <Link to="/preg-checking" className="h-12 rounded-2xl bg-primary text-primary-foreground flex items-center justify-center gap-2 text-sm font-semibold">
          <HeartPulse className="w-5 h-5" /> Start a preg check
        </Link>
      </div>
    </div>
  );
}
