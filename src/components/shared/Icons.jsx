import React from 'react';
import {
  Baby, Tag, TrendingUp, ClipboardCheck, MapPin, ArrowLeftRight, HeartPulse, GitBranch, StickyNote,
  ClipboardList, BarChart3, CalendarDays, Sparkles, Settings, History, Users,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const EVENT_ICONS = {
  birth: Baby, calf: Baby, tag: Tag, stage: TrendingUp, status: ClipboardCheck,
  move: MapPin, sort: ArrowLeftRight, preg: HeartPulse, family: GitBranch, note: StickyNote,
};

/** Icon for a row in an animal's history. The type comes from lib/herd.js. */
export function EventIcon({ type, className }) {
  const Icon = EVENT_ICONS[type] || StickyNote;
  return <Icon className={cn('w-5 h-5 shrink-0 text-primary', className)} aria-hidden="true" />;
}

const SECTION_ICONS = {
  info: ClipboardList, mother: Users, tag: Tag, lifecycle: TrendingUp, history: History, herd: Tag,
  chart: BarChart3, location: MapPin, calendar: CalendarDays, ai: Sparkles, tree: GitBranch, settings: Settings,
};

/** Small icon for section headings, stat tiles and buttons. */
export function SectionIcon({ name, className }) {
  const Icon = SECTION_ICONS[name] || Tag;
  return <Icon className={cn('inline-block w-5 h-5 shrink-0', className)} aria-hidden="true" />;
}

/** Icon in a soft circle, for empty states. */
export function EmptyGlyph({ name, className }) {
  return (
    <div className={cn('mx-auto mb-3 w-14 h-14 rounded-full bg-muted flex items-center justify-center text-muted-foreground', className)}>
      <SectionIcon name={name} className="w-6 h-6" />
    </div>
  );
}

const STAGE_CODES = {
  'Cow': 'CW', '1st Calf Heifer': '1H', 'Heifer': 'HF', 'Calf - Heifer': 'CH', 'Calf - Steer': 'CS', 'Bull': 'BL',
};

/** Two-letter code for a life stage, shown where a picture of the animal would go. */
export const stageCode = (stage) => STAGE_CODES[stage] || '?';

/** Round badge with the stage code, tinted by sex. */
export function StageAvatar({ animal, className }) {
  const male = animal?.sex === 'Male';
  return (
    <div
      className={cn(
        'w-10 h-10 rounded-full flex items-center justify-center text-xs font-bold shrink-0',
        male ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200' : 'bg-pink-100 text-pink-800 dark:bg-pink-950 dark:text-pink-200',
        className
      )}
    >
      {stageCode(animal?.animal_type)}
    </div>
  );
}
