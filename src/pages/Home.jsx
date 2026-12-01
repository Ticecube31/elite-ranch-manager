import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { formatDistanceToNow } from 'date-fns';
import { Plus, ArrowLeftRight, HeartPulse, ChevronRight, Tag, Baby, TreePine, Users, Settings, Sparkles } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { parseDate } from '@/lib/utils';
import { bornOnRanch, BREEDING_FEMALE_STAGES, fetchEvents, pregSummary, eventKind } from '@/lib/herd';
import { EventIcon } from '@/components/shared/Icons';

function StatTile({ icon: Icon, label, value, to, loading }) {
  return (
    <Link to={to} className="rounded-2xl border border-border bg-card p-4 flex flex-col gap-3 transition-transform active:scale-[0.98]">
      <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
        <Icon className="w-5 h-5" />
      </div>
      <div>
        {loading
          ? <div className="h-8 w-12 rounded-md bg-muted animate-pulse" />
          : <p className="font-heading font-bold text-3xl leading-none text-foreground tabular-nums">{value}</p>}
        <p className="text-xs text-muted-foreground mt-1.5">{label}</p>
      </div>
    </Link>
  );
}

function Card({ title, to, linkLabel, children }) {
  return (
    <section className="rounded-2xl border border-border bg-card">
      <div className="flex items-center justify-between px-4 pt-4 pb-2">
        <h2 className="font-heading font-semibold text-base text-foreground">{title}</h2>
        {to && (
          <Link to={to} className="text-sm font-medium text-primary flex items-center gap-0.5">
            {linkLabel} <ChevronRight className="w-4 h-4" />
          </Link>
        )}
      </div>
      <div className="px-4 pb-4">{children}</div>
    </section>
  );
}

export default function Home() {
  const [user, setUser] = useState(null);
  useEffect(() => { base44.auth.me().then(setUser).catch(() => {}); }, []);

  const { data: animals = [], isLoading } = useQuery({ queryKey: ['animals'], queryFn: () => base44.entities.Animals.list('-created_date') });
  const { data: seasons = [] } = useQuery({ queryKey: ['calving-seasons'], queryFn: () => base44.entities.CalvingSeasons.list('-year') });
  const { data: pastures = [] } = useQuery({ queryKey: ['pastures'], queryFn: () => base44.entities.Pastures.list() });
  const { data: sessions = [] } = useQuery({ queryKey: ['sorting-sessions'], queryFn: () => base44.entities.SortingSessions.list('-created_date') });
  const { data: events = [] } = useQuery({ queryKey: ['animal-events'], queryFn: () => fetchEvents() });

  const active = animals.filter((a) => !a.is_archived && (a.status ?? 'Alive') === 'Alive');
  const breeding = active.filter((a) => a.sex === 'Female' && BREEDING_FEMALE_STAGES.includes(a.animal_type));
  const season = seasons[0];
  const seasonCalves = season ? animals.filter((a) => bornOnRanch(a) && a.calving_season_id === season.id) : [];
  const pastureHead = pastures.reduce((sum, p) => sum + (Number(p.current_herd_count) || 0), 0);
  const busiestPastures = [...pastures]
    .sort((a, b) => (Number(b.current_herd_count) || 0) - (Number(a.current_herd_count) || 0))
    .slice(0, 5);

  // Preg standing for the season most recently checked, falling back to the latest season
  const lastCheck = events.find((e) => e.event_type === 'Preg Check' && e.calving_season_id);
  const pregSeason = seasons.find((s) => s.id === lastCheck?.calving_season_id) || season;
  const preg = pregSummary(events, animals, pregSeason?.id);
  const pregTotal = preg.pregnant.length + preg.open.length + preg.unchecked.length;
  const share = (n) => (pregTotal ? (n / pregTotal) * 100 : 0) + '%';

  const activeSession = sessions.find((s) => s.status === 'Active');
  const byId = new Map(animals.map((a) => [a.id, a]));
  const recent = events.slice(0, 6);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const firstName = user?.full_name?.split(' ')[0];

  return (
    <div className="px-4 py-5 max-w-2xl mx-auto space-y-4">

      <div>
        <h1 className="font-heading font-bold text-2xl text-foreground">{greeting}{firstName ? ', ' + firstName : ''}</h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          {season ? (season.label || 'Calving Season ' + season.year) : 'No calving season set up yet'}
        </p>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Link to="/calving" className="h-20 rounded-2xl bg-primary text-primary-foreground flex flex-col items-center justify-center gap-1.5 text-sm font-semibold transition-transform active:scale-[0.98]">
          <Plus className="w-5 h-5" /> Add calf
        </Link>
        <Link to="/sorting" className="h-20 rounded-2xl border border-border bg-card text-foreground flex flex-col items-center justify-center gap-1.5 text-sm font-semibold transition-transform active:scale-[0.98]">
          <ArrowLeftRight className="w-5 h-5 text-primary" /> Sort calves
        </Link>
        <Link to="/preg-checking" className="h-20 rounded-2xl border border-border bg-card text-foreground flex flex-col items-center justify-center gap-1.5 text-sm font-semibold transition-transform active:scale-[0.98]">
          <HeartPulse className="w-5 h-5 text-primary" /> Preg check
        </Link>
      </div>

      {activeSession && (
        <Link to={'/sorting/' + activeSession.id} className="flex items-center gap-3 rounded-2xl border border-primary/30 bg-primary/5 px-4 py-3">
          <ArrowLeftRight className="w-5 h-5 text-primary shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-foreground truncate">Sort in progress: {activeSession.session_name}</p>
            <p className="text-xs text-muted-foreground">{activeSession.total_sorted || 0} sorted so far</p>
          </div>
          <span className="text-sm font-medium text-primary">Resume</span>
        </Link>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatTile icon={Tag} label="Head on record" value={active.length} to="/herd" loading={isLoading} />
        <StatTile icon={Users} label="Cows and heifers" value={breeding.length} to="/herd" loading={isLoading} />
        <StatTile icon={Baby} label={season ? 'Calves, ' + season.year : 'Calves this season'} value={seasonCalves.length} to="/calving" loading={isLoading} />
        <StatTile icon={TreePine} label="Head in pastures" value={pastureHead} to="/pastures" loading={isLoading} />
      </div>

      <Card title="Preg check" to="/preg-checking/results" linkLabel="Results">
        {pregTotal === 0 ? (
          <p className="text-sm text-muted-foreground">No cows or heifers on record yet.</p>
        ) : (
          <>
            <p className="text-xs text-muted-foreground mb-3">
              {pregSeason ? (pregSeason.label || 'Calving Season ' + pregSeason.year) : 'All seasons'}
            </p>
            <div className="flex h-2.5 rounded-full overflow-hidden bg-muted">
              <div className="bg-primary" style={{ width: share(preg.pregnant.length) }} />
              <div className="bg-amber-500" style={{ width: share(preg.open.length) }} />
            </div>
            <div className="grid grid-cols-3 gap-2 mt-3 text-center">
              <div>
                <p className="font-heading font-bold text-xl text-primary tabular-nums">{preg.pregnant.length}</p>
                <p className="text-xs text-muted-foreground">Bred</p>
              </div>
              <div>
                <p className="font-heading font-bold text-xl text-amber-600 tabular-nums">{preg.open.length}</p>
                <p className="text-xs text-muted-foreground">Open</p>
              </div>
              <div>
                <p className="font-heading font-bold text-xl text-foreground tabular-nums">{preg.unchecked.length}</p>
                <p className="text-xs text-muted-foreground">Not checked</p>
              </div>
            </div>
          </>
        )}
      </Card>

      <Card title="Pastures" to="/pastures" linkLabel="All pastures">
        {busiestPastures.length === 0 ? (
          <p className="text-sm text-muted-foreground">No pastures yet.</p>
        ) : (
          <ul className="divide-y divide-border">
            {busiestPastures.map((p) => (
              <li key={p.id}>
                <Link to={'/pastures/' + p.id} className="flex items-center justify-between py-2.5">
                  <span className="text-sm text-foreground truncate">{p.pasture_name}</span>
                  <span className="text-sm font-semibold text-foreground tabular-nums">
                    {Number(p.current_herd_count) || 0} <span className="font-normal text-muted-foreground">head</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Recent activity" to="/herd" linkLabel="Herd">
        {recent.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing recorded yet. Add a calf to get started.</p>
        ) : (
          <ul className="divide-y divide-border">
            {recent.map((event) => {
              const animal = byId.get(event.animal_id);
              return (
                <li key={event.id}>
                  <Link to={'/herd?animal=' + event.animal_id} className="flex items-start gap-3 py-2.5">
                    <EventIcon type={eventKind(event)} className="mt-0.5" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-foreground truncate">{event.summary}</p>
                      <p className="text-xs text-muted-foreground">
                        {animal ? '#' + animal.tag_number + ' · ' : ''}
                        {event.event_date ? formatDistanceToNow(parseDate(event.event_date), { addSuffix: true }) : ''}
                      </p>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <div className="flex items-center justify-between pt-1">
        <Link to="/settings" className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground font-medium transition-colors">
          <Settings className="w-4 h-4" /> Settings
        </Link>
        <Link to="/ai-assistant" className="flex items-center gap-1.5 text-sm text-primary font-medium">
          <Sparkles className="w-4 h-4" /> Ask the assistant
        </Link>
      </div>

    </div>
  );
}
