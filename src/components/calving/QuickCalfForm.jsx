import { createAnimal, tagConflict, saveErrorMessage } from '@/lib/herd';
import { parseDate, todayLocal } from '@/lib/utils';
import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Save, X, Plus } from 'lucide-react';
import { toast } from 'sonner';
import NumericInput from '@/components/shared/NumericInput';

const GREEN = 'hsl(var(--primary))';
const GREEN_DARK = 'hsl(var(--primary-deep))';

export default function QuickCalfForm({ animals = [], seasons = [], pastures = [], defaultSeasonId, isTwinDefault = false, onSave, onCancel, onAnimalsRefresh }) {
  const validMothers = animals.filter(
    a => a.sex === 'Female' && ['Cow', '1st Calf Heifer', 'Heifer'].includes(a.animal_type)
  );

  const [sex, setSex] = useState('');
  const [motherId, setMotherId] = useState('');
  const [motherTagInput, setMotherTagInput] = useState('');
  const [tagNumber, setTagNumber] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState(todayLocal());
  const [pastureId, setPastureId] = useState('');
  const [notes, setNotes] = useState('');
  const [twin, setTwin] = useState(isTwinDefault);
  const [calvingSeasonId, setCalvingSeasonId] = useState(defaultSeasonId || '');
  const [pastureInput, setPastureInput] = useState('');
  const [showPastureSuggestions, setShowPastureSuggestions] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showAddCowModal, setShowAddCowModal] = useState(false);
  const [newCowForm, setNewCowForm] = useState({ tag_number: '', animal_type: 'Cow', birth_year: '' });
  const [creatingCow, setCreatingCow] = useState(false);
  const [creatingPasture, setCreatingPasture] = useState(false);

  const selectedMother = validMothers.find(m => m.id === motherId);
  const calfBirthYear = dateOfBirth ? parseDate(dateOfBirth).getFullYear() : undefined;
  const selectedSeason = seasons.find(s => s.id === calvingSeasonId);
  const selectedSeasonYear = selectedSeason?.year;
  const motherBirthYear = selectedMother?.birth_year || (selectedMother?.date_of_birth ? parseDate(selectedMother.date_of_birth).getFullYear() : undefined);
  const motherInSameSeasonYear = !!selectedMother && !!motherBirthYear && (motherBirthYear === calfBirthYear || motherBirthYear === selectedSeasonYear);

  const findMotherByTag = (tag) =>
    validMothers.find(m => m.tag_number?.toLowerCase() === tag.trim().toLowerCase());

  const suggestCalfTagFromMother = (motherTag) => {
    setTagNumber(prev => (prev?.trim() ? prev : motherTag));
  };

  // Auto-derive calving season from date
  useEffect(() => {
    if (dateOfBirth) {
      const year = parseDate(dateOfBirth).getFullYear();
      const matched = seasons.find(s => s.year === year);
      if (matched) setCalvingSeasonId(matched.id);
    }
  }, [dateOfBirth, seasons]);

  // The one tag rule: a calf may share only its mother's tag (lib/herd.js)
  const tagProblem = tagNumber.trim() && sex
    ? tagConflict(animals, { tag_number: tagNumber, animal_type: sex === 'Male' ? 'Calf - Steer' : 'Calf - Heifer', mother_id: motherId })
    : null;
  const isDuplicate = !!tagProblem;

  const handleAddCow = async () => {
    if (!newCowForm.tag_number.trim()) { toast.error('Tag number required'); return; }
    if (!newCowForm.animal_type) { toast.error('Animal type required'); return; }

    const cowTagProblem = tagConflict(animals, { tag_number: newCowForm.tag_number, animal_type: newCowForm.animal_type });
    if (cowTagProblem) { toast.error(cowTagProblem); return; }

    setCreatingCow(true);
    const birthYear = newCowForm.birth_year ? Number(newCowForm.birth_year) : undefined;

    
    try {
      const created = await createAnimal({
        tag_number: newCowForm.tag_number.trim(),
        sex: 'Female',
        animal_type: newCowForm.animal_type,
        birth_year: birthYear,
        status: 'Alive',
        is_archived: false,
      });
      
      toast.success(`${newCowForm.animal_type} #${newCowForm.tag_number} created!`);
      setShowAddCowModal(false);
      setNewCowForm({ tag_number: '', animal_type: 'Cow', birth_year: '' });
      
      // Refresh animals list
      onAnimalsRefresh?.();
      
      // Auto-select the new cow as mother
      setMotherTagInput(newCowForm.tag_number.trim());
      setMotherId(created.id);
      suggestCalfTagFromMother(newCowForm.tag_number.trim());
    } catch (err) {
      toast.error(saveErrorMessage(err, 'Failed to create cow'));
    }
    setCreatingCow(false);
  };

  const handleAddPasture = async () => {
    if (!pastureInput.trim()) { toast.error('Pasture name required'); return; }
    
    const exists = pastures.find(p => p.pasture_name === pastureInput.trim());
    if (exists) { toast.error(`Pasture "${pastureInput}" already exists`); return; }

    setCreatingPasture(true);
    try {
      const created = await base44.entities.Pastures.create({
        pasture_name: pastureInput.trim(),
        status: 'Active',
      });
      
      toast.success(`Pasture "${pastureInput}" created!`);
      setPastureId(created.id);
      setShowPastureSuggestions(false);
      onAnimalsRefresh?.();
    } catch (err) {
      toast.error('Failed to create pasture');
    }
    setCreatingPasture(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const submitter = e?.nativeEvent?.submitter;
    const isExplicitSave = submitter?.dataset?.action === 'save-calf';
    if (!isExplicitSave) return;

    const missingFields = [];
    if (!sex) missingFields.push('Sex');
    if (!motherId) missingFields.push('Mother Tag #');
    if (!tagNumber.trim()) missingFields.push('Calf Tag #');

    if (missingFields.length > 0) {
      toast.error(`Please fill out required field${missingFields.length > 1 ? 's' : ''}: ${missingFields.join(', ')}`);
      return;
    }

    if (motherInSameSeasonYear) {
      toast.error('Selected mother is from the same calving season year as this calf');
      return;
    }

    if (tagProblem) {
      toast.error(tagProblem);
      return;
    }

    const mother = selectedMother;
    const animal_type = sex === 'Male' ? 'Calf - Steer' : 'Calf - Heifer';
    const birthYear = dateOfBirth ? parseDate(dateOfBirth).getFullYear() : undefined;

    setSaving(true);
    await onSave({
      tag_number: tagNumber.trim(),
      sex,
      animal_type,
      mother_id: motherId,
      mother_animal_number: mother?.tag_number || '',
      date_of_birth: dateOfBirth,
      birth_year: birthYear,
      calving_season_id: calvingSeasonId,
      pasture_id: pastureId || undefined,
      born_pasture_id: pastureId || undefined,
      twin,
      notes,
      status: 'Alive',
      is_archived: false,
    });
    setSaving(false);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5 pb-4">

      {/* Sex */}
      <div>
        <Label className="text-sm font-semibold">Sex *</Label>
        <div className="grid grid-cols-2 gap-3 mt-1">
          {['Male', 'Female'].map(s => (
            <button
              key={s}
              type="button"
              onClick={() => setSex(s)}
              className={`h-16 rounded-2xl border-2 transition-all ${
                sex === s
                  ? s === 'Male'
                    ? 'border-blue-500 bg-blue-50 text-blue-700 font-black text-xl shadow-md'
                    : 'border-pink-500 bg-pink-50 text-pink-700 font-black text-xl shadow-md'
                  : 'border-border bg-card text-muted-foreground font-semibold'
              }`}
            >
              {s === 'Male' ? '(M) Steer' : '(F) Heifer'}
            </button>
          ))}
        </div>
      </div>

           {/* Mother */}
      <div>
        <Label className="text-sm font-semibold">Mother Tag # *</Label>
        <NumericInput
          value={motherTagInput}
          onChange={e => {
            const val = e.target.value;
            setMotherTagInput(val);
            const match = findMotherByTag(val);
            if (match) {
              setMotherId(match.id);
              suggestCalfTagFromMother(match.tag_number);
            } else {
              setMotherId('');
            }
          }}
          onBlur={() => {
            const val = motherTagInput.trim();
            if (!val) {
              setMotherId('');
              return;
            }
            const match = findMotherByTag(val);
            if (match) {
              setMotherId(match.id);
              suggestCalfTagFromMother(match.tag_number);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
            }
          }}
          placeholder="Mother's tag #"
          className={`h-14 text-base mt-1 ${
            motherTagInput && !motherId ? 'border-orange-400 bg-orange-50' : motherId ? 'border-primary bg-primary/5' : ''
          }`}
        />
        {motherTagInput && !motherId && (
          <div className="mt-2 space-y-2">
            <p className="text-xs text-orange-600 font-semibold">No cow found with tag #{motherTagInput}</p>
            <button
              type="button"
              onClick={() => {
                    setNewCowForm({ ...newCowForm, tag_number: motherTagInput });
                setShowAddCowModal(true);
              }}
              className="w-full h-10 rounded-xl border-2 border-orange-300 text-orange-600 font-semibold text-sm hover:bg-orange-50 transition-colors flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" /> Create Cow #{motherTagInput}
            </button>
          </div>
        )}
        {motherId && (
          <p className="text-xs text-primary mt-1 font-semibold">
            ✓ {selectedMother?.animal_type} found
            {motherBirthYear && (
              <span className="text-muted-foreground"> — born {motherBirthYear}</span>
            )}
          </p>
        )}
        {motherInSameSeasonYear && (
          <p className="text-xs text-red-600 mt-1 font-semibold">
            ✗ Mother birth year ({motherBirthYear}) cannot match this calf&apos;s calving season year ({selectedSeasonYear || calfBirthYear})
          </p>
        )}
      </div>

      {/* Tag Number */}
      <div>
        <Label className="text-sm font-semibold">Calf Tag # *</Label>
        <NumericInput
          value={tagNumber}
          onChange={e => setTagNumber(e.target.value)}
          placeholder="Enter calf tag #"
          className={`h-14 text-base mt-1 ${isDuplicate ? 'border-orange-400 bg-orange-50' : ''}`}
        />
        {isDuplicate && (
          <p className="text-xs text-orange-600 mt-1 font-semibold">
              {tagProblem}
          </p>
        )}
        {motherId && tagNumber && validMothers.find(m => m.id === motherId)?.tag_number === tagNumber && (
          <p className="text-xs text-primary mt-1 font-semibold">✓ Tag matches mother (correct per ranch rules)</p>
        )}
      </div>

      {/* Twin toggle */}
      <div className="flex items-center justify-between bg-primary/5 rounded-2xl px-4 py-3 border border-primary/10">
        <div>
          <p className="font-semibold text-sm text-foreground">Twin calf?</p>
          <p className="text-xs text-muted-foreground">Same mother, same birth date</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => setTwin(false)}
            className={`px-4 py-1.5 rounded-xl font-bold text-sm border-2 transition-all ${!twin ? 'border-border bg-muted text-foreground' : 'border-border bg-card text-muted-foreground'}`}>
            No
          </button>
          <button type="button" onClick={() => setTwin(true)}
            className={`px-4 py-1.5 rounded-xl font-bold text-sm border-2 transition-all ${twin ? 'border-primary bg-primary text-white' : 'border-border bg-card text-muted-foreground'}`}>
            Twin
          </button>
        </div>
      </div>

      {/* Date of Birth */}
      <div>
        <Label className="text-sm font-semibold">Date Tagged / Born</Label>
        <Input
          type="date"
          value={dateOfBirth}
          onChange={e => setDateOfBirth(e.target.value)}
          className="h-14 text-lg mt-1"
        />
      </div>

      {/* Pasture */}
      {pastures.length > 0 && (
        <div className="relative">
          <Label className="text-sm font-semibold">Pasture / Location</Label>
          <Input
            value={pastureInput}
            onChange={e => {
              setPastureInput(e.target.value);
              setPastureId('');
              setShowPastureSuggestions(true);
            }}
            onFocus={() => setShowPastureSuggestions(true)}
            onBlur={() => setTimeout(() => setShowPastureSuggestions(false), 150)}
            placeholder="Type or select pasture..."
            className="h-14 text-base mt-1"
          />
          {showPastureSuggestions && (
            <div className="absolute z-20 w-full bg-card border border-border rounded-xl shadow-lg mt-1 overflow-hidden">
              {pastures
                .filter(p => !pastureInput || p.pasture_name.toLowerCase().includes(pastureInput.toLowerCase()))
                .map(p => (
                  <button
                    key={p.id}
                    type="button"
                    onMouseDown={() => {
                      setPastureId(p.id);
                      setPastureInput(p.pasture_name);
                      setShowPastureSuggestions(false);
                    }}
                    className="w-full text-left px-4 py-3 text-base hover:bg-primary/5 active:bg-primary/10 border-b border-border last:border-0"
                  >
                    {p.pasture_name}
                  </button>
                ))}
            </div>
          )}
          {pastureInput && !pastureId && (
           <div className="mt-2 space-y-2">
             <p className="text-xs text-orange-600 font-semibold">No pasture found with name "{pastureInput}"</p>
             <button
               type="button"
               onClick={handleAddPasture}
               disabled={creatingPasture}
               className="w-full h-10 rounded-xl border-2 border-orange-300 text-orange-600 font-semibold text-sm hover:bg-orange-50 transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
             >
               <Plus className="w-4 h-4" /> Create Pasture "{pastureInput}"
             </button>
           </div>
          )}
        </div>
      )}

      {/* Notes */}
      <div>
        <Label className="text-sm font-semibold">Notes</Label>
        <Textarea
          value={notes}
          onChange={e => setNotes(e.target.value)}
          placeholder="Any observations..."
          className="text-base mt-1"
          rows={2}
        />
      </div>

      {/* Actions */}
      <div className="flex gap-3 pt-2">
        <Button type="button" variant="outline" onClick={onCancel} className="flex-1 h-14 text-base font-semibold">
          <X className="w-5 h-5 mr-2" /> Cancel
        </Button>
        <Button
          type="submit"
          data-action="save-calf"
          disabled={saving || motherInSameSeasonYear}
          className="flex-1 h-14 text-base font-semibold text-white"
          style={{ background: `linear-gradient(135deg, ${GREEN}, ${GREEN_DARK})`, border: 'none' }}
        >
          <Save className="w-5 h-5 mr-2" />
          {saving ? 'Saving...' : 'Save Calf'}
        </Button>
      </div>

      {/* Add Cow Modal */}
      {showAddCowModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-card rounded-3xl w-full max-w-lg shadow-2xl p-6 space-y-4 mx-4">
            <div className="flex items-center justify-between">
              <h3 className="font-heading font-bold text-xl" style={{ color: 'hsl(var(--primary))' }}>Add New Cow</h3>
              <button onClick={() => setShowAddCowModal(false)} className="p-1 hover:bg-muted rounded-lg">
                <X className="w-6 h-6 text-muted-foreground" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <Label className="text-sm font-semibold">Tag Number *</Label>
                <NumericInput
                  value={newCowForm.tag_number}
                  onChange={e => setNewCowForm(prev => ({ ...prev, tag_number: e.target.value }))}
                  placeholder="e.g. 142"
                  className="h-12 text-lg"
                />
              </div>

              <div>
                <Label className="text-sm font-semibold">Type *</Label>
                <div className="grid grid-cols-2 gap-3 mt-1">
                  {['Cow', '1st Calf Heifer', 'Heifer'].map(t => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setNewCowForm(prev => ({ ...prev, animal_type: t }))}
                      className={`h-12 rounded-xl border-2 font-bold text-sm transition-all ${
                        newCowForm.animal_type === t
                          ? 'border-primary bg-primary/5 text-primary'
                          : 'border-border text-muted-foreground'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <Label className="text-sm font-semibold">Birth Year (optional)</Label>
                <select
                  value={newCowForm.birth_year || 'unknown'}
                  onChange={(e) => setNewCowForm(prev => ({ ...prev, birth_year: e.target.value === 'unknown' ? '' : e.target.value }))}
                  className="h-12 mt-1 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="unknown">Unknown</option>
                  {Array.from({ length: new Date().getFullYear() - 1949 }, (_, i) => String(new Date().getFullYear() - i)).map((year) => (
                    <option key={year} value={year}>
                      {year}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex gap-3 pt-2">
              <Button type="button" variant="outline" onClick={() => setShowAddCowModal(false)} className="flex-1 h-12 text-base font-semibold">
                Cancel
              </Button>
              <Button
                type="button"
                onClick={handleAddCow}
                disabled={creatingCow}
                className="flex-1 h-12 text-base font-semibold text-white"
                style={{ background: `linear-gradient(135deg, ${GREEN}, ${GREEN_DARK})`, border: 'none' }}
              >
                {creatingCow ? 'Creating...' : 'Create Cow'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </form>
  );
}
