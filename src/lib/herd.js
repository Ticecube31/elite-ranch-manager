/**
 * Herd data layer: the one place animals are created, changed and looked up.
 *
 * Every tab goes through this module so that
 *  - an animal is one record for life, identified by its record id, never by tag text;
 *  - every change (tag, stage, status, pasture, sort, preg check) is written to the
 *    AnimalEvents table, which is the animal's history;
 *  - life stage moves forward on its own: a heifer calf that gets her own tag becomes
 *    a Heifer, her first calf makes her a 1st Calf Heifer, her second makes her a Cow.
 *    Editing the stage by hand always wins.
 */
import { base44 } from '@/api/base44Client';
import { queryClientInstance } from '@/lib/query-client';

export const CALF_STAGES = ['Calf - Heifer', 'Calf - Steer'];
export const BREEDING_FEMALE_STAGES = ['Heifer', '1st Calf Heifer', 'Cow'];

export const isCalf = (animal) => CALF_STAGES.includes(animal?.animal_type);

/** Logged as a calf on this ranch: still a calf, or grown but linked to its mother. Keeps a retagged heifer in her birth season's count. */
export const bornOnRanch = (animal) => isCalf(animal) || !!animal?.mother_id;

// ── The one tag rule ────────────────────────────────────────────────────────

const normalTag = (tag) => String(tag || '').trim().toLowerCase();
const isActive = (animal) => !animal.is_archived && !['Sold', 'Died'].includes(animal.status);
const describe = (animal) => animal.animal_type + ' #' + animal.tag_number;

function herdError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

/** The message to show for a failed save: the herd rule that refused it, or the fallback. */
export const saveErrorMessage = (error, fallback) => (error && error.code ? error.message : fallback);

/**
 * Returns why a tag cannot be used, or null when it can.
 *  - Only one active adult holds a tag at a time.
 *  - A calf carries its mother's tag until it is retagged, so a calf may share a tag
 *    only with its mother and with her other calves.
 * Sold and died animals do not hold their tag.
 */
export function tagConflict(animals, candidate) {
  const tag = normalTag(candidate.tag_number);
  if (!tag || !isActive(candidate)) return null;
  const shown = String(candidate.tag_number).trim();
  const candidateIsCalf = isCalf(candidate);
  // Adults first, so the message names the animal that holds the tag
  const holders = animals
    .filter((other) => other.id !== candidate.id && isActive(other) && normalTag(other.tag_number) === tag)
    .sort((a, b) => Number(isCalf(a)) - Number(isCalf(b)));
  for (const other of holders) {
    const otherIsCalf = isCalf(other);
    if (!candidateIsCalf && !otherIsCalf) {
      return 'Tag #' + shown + ' is already on ' + describe(other) + '. Only one adult can hold a tag.';
    }
    if (candidateIsCalf && !otherIsCalf && candidate.mother_id !== other.id) {
      return 'Tag #' + shown + ' belongs to ' + describe(other) + ", who is not this calf's mother. A calf can only share its mother's tag.";
    }
    if (!candidateIsCalf && otherIsCalf && other.mother_id !== candidate.id) {
      return 'Tag #' + shown + ' is carried by a calf of another cow.';
    }
    if (candidateIsCalf && otherIsCalf && (!candidate.mother_id || candidate.mother_id !== other.mother_id)) {
      return 'Tag #' + shown + ' is carried by a calf of another cow.';
    }
  }
  return null;
}

// The layer refuses a save that breaks the rule, whichever screen it came from.
async function assertTagAllowed(candidate) {
  const tag = String(candidate.tag_number || '').trim();
  if (!tag) return;
  const holders = await base44.entities.Animals.filter({ tag_number: tag });
  const message = tagConflict(holders, candidate);
  if (message) throw herdError('TAG_CONFLICT', message);
}

// ── Family, by record id only ───────────────────────────────────────────────

export const motherOf = (animals, animal) =>
  (animal?.mother_id && animals.find((a) => a.id === animal.mother_id)) || null;

export const calvesOf = (animals, animal) =>
  animal?.id ? animals.filter((a) => a.mother_id === animal.id) : [];

// ── History ─────────────────────────────────────────────────────────────────

let userPromise;
async function currentUserEmail() {
  userPromise = userPromise || base44.auth.me().catch(() => null);
  const user = await userPromise;
  return (user && user.email) || 'unknown';
}

function refresh(keys) {
  keys.forEach((key) => queryClientInstance.invalidateQueries({ queryKey: [key] }));
}

/**
 * Write history rows. Each needs animal_id, event_type and summary.
 * With strict, a failed write is thrown: use it when the event is the record itself
 * (a sort, a preg check). Without it the failure is logged, because the change the
 * event describes is already saved.
 */
export async function recordEvents(events, { strict = false } = {}) {
  if (!events.length) return;
  const recorded_by = await currentUserEmail();
  const now = new Date().toISOString();
  try {
    await Promise.all(events.map((event) =>
      base44.entities.AnimalEvents.create({ ...event, event_date: event.event_date || now, recorded_by })
    ));
  } catch (error) {
    if (strict) throw error;
    console.error('Herd history was not saved:', error);
  }
  refresh(['animal-events', 'tag-history']);
}

/** History rows for one animal, or for the whole herd when no id is given. Newest first. */
export const fetchEvents = (animalId) =>
  animalId
    ? base44.entities.AnimalEvents.filter({ animal_id: animalId }, '-event_date')
    : base44.entities.AnimalEvents.list('-event_date');

/** Tag changes, in the shape the tag-history screens read. */
export async function fetchTagHistory(animalId) {
  const events = await fetchEvents(animalId);
  return events
    .filter((e) => e.event_type === 'Retagged')
    .map((e) => ({
      id: e.id,
      animal_id: e.animal_id,
      old_tag_number: e.from_value || null,
      new_tag_number: e.to_value,
      change_date: e.event_date,
      changed_by: e.recorded_by,
      reason: e.notes || '',
    }));
}

// Row type for each event type; components/shared/Icons.jsx draws the icon for it
const TIMELINE = {
  'Born': 'birth',
  'Added': 'birth',
  'Retagged': 'tag',
  'Stage': 'stage',
  'Status': 'status',
  'Moved': 'move',
  'Sorted': 'sort',
  'Preg Check': 'preg',
  'Family': 'family',
  'Note': 'note',
};

/** The icon type for a history row. */
export const eventKind = (event) => TIMELINE[event.event_type] || 'note';

/** One animal's history as timeline rows ({ type, label, date }), newest first. */
export function timelineFor(events, animalId) {
  return events
    .filter((e) => e.animal_id === animalId)
    .map((e) => {
      return {
        type: eventKind(e),
        label: e.notes ? e.summary + ' (' + e.notes + ')' : e.summary,
        date: e.event_date,
      };
    })
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
}

// ── Creating and changing animals ───────────────────────────────────────────

const changed = (before, changes, field) =>
  changes[field] !== undefined && (changes[field] || '') !== (before[field] || '');

async function describeChanges(before, changes, { reason, stageReason } = {}) {
  const events = [];
  const base = { animal_id: before.id, notes: reason || undefined };
  if (changed(before, changes, 'tag_number')) {
    events.push({
      ...base,
      event_type: 'Retagged',
      summary: 'Tag changed from #' + (before.tag_number || '?') + ' to #' + changes.tag_number,
      from_value: before.tag_number || '',
      to_value: changes.tag_number,
    });
  }
  if (changed(before, changes, 'animal_type')) {
    events.push({
      ...base,
      event_type: 'Stage',
      summary: 'Stage changed from ' + (before.animal_type || 'unset') + ' to ' + changes.animal_type,
      from_value: before.animal_type || '',
      to_value: changes.animal_type,
      notes: stageReason || reason || undefined,
    });
  }
  if (changed(before, changes, 'status')) {
    events.push({
      ...base,
      event_type: 'Status',
      summary: 'Status changed from ' + (before.status || 'Alive') + ' to ' + changes.status,
      from_value: before.status || '',
      to_value: changes.status,
    });
  }
  if (changed(before, changes, 'pasture_id')) {
    const pastures = await base44.entities.Pastures.list().catch(() => []);
    const name = (pid) => (pastures.find((p) => p.id === pid) || {}).pasture_name || 'no pasture';
    events.push({
      ...base,
      event_type: 'Moved',
      summary: 'Moved from ' + name(before.pasture_id) + ' to ' + name(changes.pasture_id),
      from_value: before.pasture_id || '',
      to_value: changes.pasture_id || '',
      pasture_id: changes.pasture_id || undefined,
    });
  }
  if (changed(before, changes, 'mother_id')) {
    events.push({
      ...base,
      event_type: 'Family',
      summary: changes.mother_id ? 'Mother linked' : 'Mother link removed',
      from_value: before.mother_id || '',
      to_value: changes.mother_id || '',
      related_animal_id: changes.mother_id || undefined,
    });
  }
  return events;
}

/** Change an animal. Tag, stage, status, pasture and mother changes are written to its history. */
export async function updateAnimal(id, data, { reason } = {}) {
  const before = await base44.entities.Animals.get(id).catch(() => null);
  const changes = { ...data };
  let stageReason;

  // A heifer calf that gets her own number has been kept as a replacement.
  const stageUntouched = changes.animal_type === undefined || changes.animal_type === before?.animal_type;
  if (before && before.animal_type === 'Calf - Heifer' && changed(before, changes, 'tag_number') && stageUntouched) {
    const mother = before.mother_id
      ? await base44.entities.Animals.get(before.mother_id).catch(() => null)
      : null;
    if (!mother || mother.tag_number !== changes.tag_number) {
      changes.animal_type = 'Heifer';
      stageReason = 'Given her own tag';
    }
  }

  if (before && ['tag_number', 'animal_type', 'status', 'mother_id'].some((field) => changed(before, changes, field))) {
    await assertTagAllowed({ ...before, ...changes });
  }

  const updated = await base44.entities.Animals.update(id, changes);
  if (before) await recordEvents(await describeChanges(before, changes, { reason, stageReason }));

  // Her calves show her tag for reference; keep that copy current when she is retagged.
  if (before && changed(before, changes, 'tag_number')) {
    const calves = await base44.entities.Animals.filter({ mother_id: id });
    await Promise.all(calves.map((calf) =>
      base44.entities.Animals.update(calf.id, { mother_animal_number: changes.tag_number })
    ));
    if (calves.length) refresh(['animals']);
  }
  if (stageReason) refresh(['animals']);
  return updated;
}

// Her first calf makes a Heifer a 1st Calf Heifer; her second calving makes her a Cow.
async function promoteMotherAfterCalving(motherId) {
  const mother = await base44.entities.Animals.get(motherId).catch(() => null);
  if (!mother) return;
  let next = null;
  if (mother.animal_type === 'Heifer') {
    next = '1st Calf Heifer';
  } else if (mother.animal_type === '1st Calf Heifer') {
    const calves = await base44.entities.Animals.filter({ mother_id: motherId });
    // Twins share a birth year and count as one calving.
    const calvings = new Set(calves.map((c) => c.birth_year || String(c.date_of_birth || c.id).slice(0, 4)));
    if (calvings.size >= 2) next = 'Cow';
  }
  if (!next) return;
  await updateAnimal(motherId, { animal_type: next }, { reason: next === 'Cow' ? 'Second calf logged' : 'First calf logged' });
  refresh(['animals']);
}

/** Add an animal. A calf is recorded as born, and its mother's stage moves forward. */
export async function createAnimal(data) {
  await assertTagAllowed(data);
  const created = await base44.entities.Animals.create(data);
  const born = isCalf(data);
  await recordEvents([{
    animal_id: created.id,
    event_type: born ? 'Born' : 'Added',
    event_date: (born && data.date_of_birth) || undefined,
    summary: (born ? 'Born: ' : 'Added to the herd: ') + data.animal_type + ', tag #' + data.tag_number,
    to_value: data.tag_number,
    related_animal_id: data.mother_id || undefined,
    calving_season_id: data.calving_season_id || undefined,
    pasture_id: data.pasture_id || undefined,
  }]);
  if (born && data.mother_id) await promoteMotherAfterCalving(data.mother_id);
  return created;
}

// ── Work recorded against animals ───────────────────────────────────────────

/** Record a sort for each animal that went through the gate (twins sort together). */
export async function recordSort({ animals, mother, session, direction }) {
  const pen = direction === 'Left' ? session.left_pen_label : session.right_pen_label;
  const where = pen && pen !== direction ? direction + ' (' + pen + ')' : direction;
  await recordEvents(animals.map((animal) => ({
    animal_id: animal.id,
    event_type: 'Sorted',
    summary: 'Sorted ' + where + ' in "' + session.session_name + '"',
    result: direction,
    session_id: session.id,
    related_animal_id: mother && mother.id !== animal.id ? mother.id : undefined,
  })), { strict: true });
}

/** Record a preg check result against a cow or heifer. */
export async function recordPregCheck({ animal, result, date, seasonId, notes }) {
  await recordEvents([{
    animal_id: animal.id,
    event_type: 'Preg Check',
    event_date: date || undefined,
    summary: 'Preg check: ' + result,
    result,
    calving_season_id: seasonId || undefined,
    notes: notes || undefined,
  }], { strict: true });
}

// ── Deleting ────────────────────────────────────────────────────────────────

/**
 * Remove an animal entered by mistake, together with its history.
 * Refused when it has calves on record: mark it Sold or Died instead, which keeps the family link.
 */
export async function deleteAnimal(id) {
  const calves = await base44.entities.Animals.filter({ mother_id: id });
  if (calves.length) {
    throw herdError('HAS_CALVES', 'This animal has ' + calves.length + (calves.length === 1 ? ' calf' : ' calves') +
      ' on record. Mark it Sold or Died instead, so the family link is kept.');
  }
  const events = await fetchEvents(id);
  await Promise.all(events.map((event) => base44.entities.AnimalEvents.delete(event.id)));
  await base44.entities.Animals.delete(id);
  refresh(['animal-events', 'tag-history', 'animals']);
}

/** Delete a sorting session and the sort rows it wrote to each animal's history. */
export async function deleteSortingSession(id) {
  const events = await base44.entities.AnimalEvents.filter({ session_id: id });
  await Promise.all(events.map((event) => base44.entities.AnimalEvents.delete(event.id)));
  await base44.entities.SortingSessions.delete(id);
  refresh(['animal-events']);
}

/** Delete a calving season. Refused while animals born in it are still on record. */
export async function deleteCalvingSeason(id) {
  const members = await base44.entities.Animals.filter({ calving_season_id: id });
  if (members.length) {
    throw herdError('SEASON_IN_USE', members.length + (members.length === 1 ? ' animal was' : ' animals were') +
      ' born in this season. Remove or move them before deleting it.');
  }
  await base44.entities.CalvingSeasons.delete(id);
}

// ── Preg check standing ─────────────────────────────────────────────────────

/**
 * Where each active cow and heifer stands for one calving season, from her latest
 * preg-check row. Returns { pregnant, open, unchecked }, each a list of { animal, event }.
 */
export function pregSummary(events, animals, seasonId) {
  const latest = new Map();
  events
    .filter((e) => e.event_type === 'Preg Check' && (!seasonId || e.calving_season_id === seasonId))
    .forEach((e) => {
      const seen = latest.get(e.animal_id);
      if (!seen || String(e.event_date || '') > String(seen.event_date || '')) latest.set(e.animal_id, e);
    });
  const groups = { pregnant: [], open: [], unchecked: [] };
  animals
    .filter((a) => isActive(a) && a.sex === 'Female' && BREEDING_FEMALE_STAGES.includes(a.animal_type))
    .forEach((animal) => {
      const event = latest.get(animal.id);
      if (!event) groups.unchecked.push({ animal });
      else if (String(event.result).toUpperCase() === 'PREGNANT') groups.pregnant.push({ animal, event });
      else groups.open.push({ animal, event });
    });
  return groups;
}
