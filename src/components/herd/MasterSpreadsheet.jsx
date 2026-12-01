import { EmptyGlyph, SectionIcon } from '@/components/shared/Icons';
import { parseDate } from '@/lib/utils';
import React, { useState, useMemo, useRef, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft, Plus, Download, Upload, Search, X, ChevronUp, ChevronDown,
  Trash2, CheckSquare, Square, Camera, AlertTriangle, ExternalLink, Save, GripHorizontal
} from 'lucide-react';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';
import AnimalDetailView from '@/components/herd/AnimalDetailView';
import ImportWizard from '@/components/herd/ImportWizard';
import ChildrenCell from '@/components/herd/ChildrenCell';
import CalvingSeasonSpreadsheet from '@/components/herd/CalvingSeasonSpreadsheet';
import ColumnHeaderMenu from '@/components/herd/ColumnHeaderMenu';
import { Input } from '@/components/ui/input';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { createAnimal, updateAnimal, BREEDING_FEMALE_STAGES, tagConflict, saveErrorMessage, deleteAnimal } from '@/lib/herd';

const PURPLE = 'hsl(var(--primary))';
const PURPLE_DARK = 'hsl(var(--primary-deep))';
const PURPLE_BG = 'hsl(var(--background))';
const PURPLE_LIGHT = 'hsl(var(--primary-soft))';

const ANIMAL_TYPES = ['Cow', '1st Calf Heifer', 'Heifer', 'Calf - Heifer', 'Bull', 'Calf - Steer'];
const STATUSES = ['Alive', 'Sold', 'Died', 'Missing'];
const MIN_BIRTH_YEAR = 1900;

const SEX_FOR_TYPE = {
  'Cow': 'Female', '1st Calf Heifer': 'Female', 'Heifer': 'Female', 'Calf - Heifer': 'Female',
  'Bull': 'Male', 'Calf - Steer': 'Male',
};

// ── Inline cell editors ───────────────────────────────────────────────────────

function CellText({ value, onCommit, placeholder = '—' }) {
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState(value || '');
  if (editing) return (
    <textarea
      autoFocus
      value={val}
      onChange={e => setVal(e.target.value)}
      onBlur={() => { setEditing(false); onCommit(val); }}
      onKeyDown={e => { if (e.key === 'Escape') setEditing(false); }}
      className="w-full px-1 text-sm border border-primary rounded outline-none bg-card resize-none"
      style={{ minWidth: 60 }}
      rows={3}
    />
  );
  return (
    <button onClick={() => { setVal(value || ''); setEditing(true); }}
      className="w-full text-left text-sm whitespace-normal px-1 py-1 rounded hover:bg-primary/5 active:bg-primary/10 overflow-hidden">
      {value || <span className="text-muted-foreground/60">{placeholder}</span>}
    </button>
  );
}

function CellSelect({ value, options, onCommit }) {
  const [editing, setEditing] = useState(false);
  if (editing) return (
    <select
      autoFocus
      value={value || ''}
      onChange={e => { onCommit(e.target.value); setEditing(false); }}
      onBlur={() => setEditing(false)}
      className="w-full h-8 px-1 text-sm border border-primary rounded outline-none bg-card"
    >
      <option value="">—</option>
      {options.map(o => <option key={o} value={o}>{o}</option>)}
    </select>
  );
  return (
    <button onClick={() => setEditing(true)}
      className="w-full text-left text-sm whitespace-normal px-1 py-1 rounded hover:bg-primary/5 active:bg-primary/10 overflow-hidden">
      {value || <span className="text-muted-foreground/60">—</span>}
    </button>
  );
}

function CellDate({ value, onCommit }) {
  const [editing, setEditing] = useState(false);
  if (editing) return (
    <input
      autoFocus
      type="date"
      defaultValue={value || ''}
      onBlur={e => { setEditing(false); onCommit(e.target.value); }}
      onKeyDown={e => { if (e.key === 'Escape') setEditing(false); }}
      className="w-full h-8 px-1 text-sm border border-primary rounded outline-none bg-card"
    />
  );
  return (
    <button onClick={() => setEditing(true)}
      className="w-full text-left text-sm truncate px-1 py-1 rounded hover:bg-primary/5 active:bg-primary/10 min-h-[32px]">
      {value ? format(parseDate(value), 'MM/dd/yy') : <span className="text-muted-foreground/60">—</span>}
    </button>
  );
}

function CellPhoto({ value, onCommit }) {
  const inputRef = useRef();
  const [uploading, setUploading] = useState(false);
  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    const { file_url } = await base44.integrations.Core.UploadFile({ file });
    onCommit(file_url);
    setUploading(false);
  };
  return (
    <div className="flex items-center justify-center">
      <button onClick={() => inputRef.current?.click()} className="relative">
        {value ? (
          <img src={value} alt="" className="w-8 h-8 rounded object-cover border border-primary/20" />
        ) : (
          <div className="w-8 h-8 rounded flex items-center justify-center bg-primary/5 border border-primary/10">
            <Camera className="w-4 h-4" style={{ color: PURPLE }} />
          </div>
        )}
        {uploading && <div className="absolute inset-0 flex items-center justify-center bg-white/70 rounded"><div className="w-4 h-4 border-2 border-t-primary rounded-full animate-spin" /></div>}
      </button>
      <input ref={inputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleUpload} />
    </div>
  );
}

// ── Delete confirmation ───────────────────────────────────────────────────────

function DeleteConfirm({ tagNumber, onConfirm, onCancel }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 px-4 pb-6">
      <div className="bg-card rounded-2xl p-6 w-full max-w-sm shadow-2xl">
        <div className="flex items-center gap-3 mb-4">
          <AlertTriangle className="w-6 h-6 text-red-500" />
          <h3 className="font-heading font-bold text-lg">Delete #{tagNumber}?</h3>
        </div>
        <p className="text-sm text-muted-foreground mb-6">This will permanently remove this animal record. This cannot be undone.</p>
        <div className="flex gap-3">
          <button onClick={onCancel} className="flex-1 h-12 rounded-xl border-2 border-border font-semibold text-muted-foreground">Cancel</button>
          <button onClick={onConfirm} className="flex-1 h-12 rounded-xl bg-red-500 text-white font-bold">Delete</button>
        </div>
      </div>
    </div>
  );
}

// ── Bulk Action Bar ───────────────────────────────────────────────────────────

function BulkBar({ count, pastures, onChangeStatus, onChangeLocation, onExport, onClear }) {
  const [showStatus, setShowStatus] = useState(false);
  const [showLocation, setShowLocation] = useState(false);
  return (
    <div className="fixed bottom-16 left-0 right-0 z-40 px-4 pb-2">
      <div className="rounded-2xl shadow-2xl p-3 flex flex-col gap-2" style={{ background: PURPLE_DARK }}>
        <div className="flex items-center justify-between">
          <span className="text-white font-bold text-sm">{count} selected</span>
          <button onClick={onClear} className="text-white/70 text-sm">Clear</button>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button onClick={() => setShowStatus(v => !v)} className="flex-1 h-10 rounded-xl bg-white/20 text-white text-sm font-semibold min-w-[100px]">Change Status</button>
          <button onClick={() => setShowLocation(v => !v)} className="flex-1 h-10 rounded-xl bg-white/20 text-white text-sm font-semibold min-w-[100px]">Change Location</button>
          <button onClick={onExport} className="flex-1 h-10 rounded-xl bg-white/20 text-white text-sm font-semibold min-w-[80px]">Export</button>
        </div>
        {showStatus && (
          <div className="grid grid-cols-4 gap-1">
            {STATUSES.map(s => (
              <button key={s} onClick={() => { onChangeStatus(s); setShowStatus(false); }}
                className="h-9 rounded-lg bg-card text-xs font-bold" style={{ color: 'hsl(var(--primary))' }}>{s}</button>
            ))}
          </div>
        )}
        {showLocation && (
          <div className="grid grid-cols-2 gap-1 max-h-32 overflow-y-auto">
            {pastures.map(p => (
              <button key={p.id} onClick={() => { onChangeLocation(p.id, p.pasture_name); setShowLocation(false); }}
                className="h-9 rounded-lg bg-card text-xs font-bold text-left px-2" style={{ color: 'hsl(var(--primary))' }}>{p.pasture_name}</button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Add Row Modal ─────────────────────────────────────────────────────────────

function AddRowModal({ pastures, seasons, existingAnimals, onSave, onClose }) {
  const [form, setForm] = useState({
    tag_number: '',
    sex: '',
    animal_type: '',
    status: 'Alive',
    birth_year: '',
    date_of_birth: ''
  });
  const [motherSearch, setMotherSearch] = useState('');
  const [showMotherSuggestions, setShowMotherSuggestions] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const motherInputRef = useRef(null);
  const motherSuggestionsRef = useRef(null);

  const birthYearOptions = useMemo(() => {
    const currentYear = new Date().getFullYear();
    return Array.from(
      { length: currentYear - MIN_BIRTH_YEAR + 1 },
      (_, i) => String(currentYear - i),
    );
  }, []);
  const [saving, setSaving] = useState(false);
  const upd = (k, v) => setForm(prev => ({ ...prev, [k]: v }));

  // Find mother suggestions
  const motherSuggestions = useMemo(() => {
    if (!motherSearch.trim()) return [];
    return existingAnimals.filter(a => 
      (a.animal_type === 'Cow' || a.animal_type === '1st Calf Heifer') && 
      a.tag_number.toString().includes(motherSearch.trim())
    );
  }, [motherSearch, existingAnimals]);

  // Close mother suggestions on outside click
  useEffect(() => {
    function handleClickOutside(event) {
      if (motherSuggestionsRef.current && !motherSuggestionsRef.current.contains(event.target) && 
          motherInputRef.current && !motherInputRef.current.contains(event.target)) {
        setShowMotherSuggestions(false);
      }
    }
    if (showMotherSuggestions) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [showMotherSuggestions]);

  const handleSave = async () => {
    if (!form.tag_number.trim()) { toast.error('Tag number required'); return; }
    if (!form.sex) { toast.error('Sex required'); return; }
    if (!form.animal_type) { toast.error('Animal type required'); return; }
    const tagProblem = tagConflict(existingAnimals, { ...form, tag_number: form.tag_number.trim() });
    if (tagProblem) { toast.error(tagProblem); return; }
    setSaving(true);
    const parsedBirthYear = Number(form.birth_year);
    const birthYear = Number.isNaN(parsedBirthYear) || parsedBirthYear <= 0
      ? (form.date_of_birth ? parseDate(form.date_of_birth).getFullYear() : undefined)
      : parsedBirthYear;
    const season = seasons.find(s => s.year === birthYear);
    await onSave({ ...form, tag_number: form.tag_number.trim(), birth_year: birthYear, calving_season_id: season?.id || '', is_archived: false });
    setSaving(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4 py-4">
      <div className="bg-card rounded-2xl p-6 w-full max-w-lg shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h3 className="font-heading font-bold text-xl" style={{ color: 'hsl(var(--primary))' }}>Add New Animal</h3>
          <button onClick={onClose}><X className="w-6 h-6 text-muted-foreground" /></button>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-semibold text-muted-foreground">Tag # *</label>
            <Input value={form.tag_number} onChange={e => upd('tag_number', e.target.value)} className="h-12 text-lg mt-1" placeholder="e.g. 142" />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">Sex *</label>
            <div className="flex gap-2 mt-1">
              {['Male', 'Female'].map(s => (
                <button key={s} type="button" onClick={() => { upd('sex', s); upd('animal_type', ''); }}
                  className={`flex-1 h-12 rounded-xl border-2 font-bold text-sm transition-all ${form.sex === s ? (s === 'Male' ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-pink-500 bg-pink-50 text-pink-700') : 'border-border text-muted-foreground'}`}>
                  {s === 'Male' ? '♂' : '♀'}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div>
          <label className="text-xs font-semibold text-muted-foreground">Animal Type *</label>
          <div className="grid grid-cols-3 gap-2 mt-1">
            {(form.sex ? ANIMAL_TYPES.filter(t => SEX_FOR_TYPE[t] === form.sex) : ANIMAL_TYPES).map(t => (
              <button key={t} type="button" onClick={() => { upd('animal_type', t); if (SEX_FOR_TYPE[t]) upd('sex', SEX_FOR_TYPE[t]); }}
                className={`h-10 rounded-xl border-2 font-semibold text-xs transition-all ${form.animal_type === t ? 'border-primary bg-primary/5 text-primary' : 'border-border text-muted-foreground'}`}>
                {t}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="text-xs font-semibold text-muted-foreground">Birth Year</label>
          <select
            value={form.birth_year ?? ''}
            onChange={e => upd('birth_year', e.target.value)}
            className="w-full h-12 mt-1 rounded-xl border border-border px-3 text-base bg-card"
          >
            <option value="">Select birth year</option>
            {birthYearOptions.map(year => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
        </div>
        <Collapsible open={advancedOpen} onOpenChange={setAdvancedOpen}>
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className="w-full h-10 rounded-xl border border-border bg-muted text-sm font-semibold text-foreground flex items-center justify-center gap-2"
            >
              {advancedOpen ? 'Hide Advanced Fields' : 'Show Advanced Fields'}
              {advancedOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </CollapsibleTrigger>
          <CollapsibleContent className="pt-3 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-muted-foreground">Date Tagged</label>
                <Input type="date" value={form.date_of_birth} onChange={e => upd('date_of_birth', e.target.value)} className="h-12 mt-1" />
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground">Status</label>
                <select value={form.status} onChange={e => upd('status', e.target.value)}
                  className="w-full h-12 mt-1 rounded-xl border border-border px-3 text-sm">
                  {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </div>
            <div className="relative">
              <label className="text-xs font-semibold text-muted-foreground">Mother Tag # (optional)</label>
              <Input 
                ref={motherInputRef}
                value={motherSearch} 
                onChange={e => {
                  setMotherSearch(e.target.value);
                  setShowMotherSuggestions(true);
                }} 
                onFocus={() => setShowMotherSuggestions(true)}
                className="h-12 mt-1" 
                placeholder="Search by tag number..." 
              />
              {showMotherSuggestions && motherSuggestions.length > 0 && (
                <div ref={motherSuggestionsRef} className="absolute top-full left-0 right-0 mt-1 bg-card border border-border rounded-lg shadow-lg z-50 max-h-48 overflow-y-auto">
                  {motherSuggestions.map(mother => (
                    <button
                      key={mother.id}
                      type="button"
                      onClick={() => {
                        upd('mother_animal_number', mother.tag_number);
                        setMotherSearch('');
                        setShowMotherSuggestions(false);
                      }}
                      className="w-full text-left px-3 py-2 text-sm hover:bg-primary/5 border-b border-border last:border-0"
                    >
                      <span className="font-semibold">#{mother.tag_number}</span>
                      <span className="text-xs text-muted-foreground ml-2">({mother.birth_year || '—'})</span>
                    </button>
                  ))}
                </div>
              )}
              {form.mother_animal_number && (
                <p className="text-xs text-muted-foreground mt-1">
                  Selected: #{form.mother_animal_number}
                  {(() => {
                    const selected = existingAnimals.find(a => a.tag_number === form.mother_animal_number);
                    return selected ? ` (${selected.birth_year || '—'})` : '';
                  })()}
                </p>
              )}
            </div>
            {pastures.length > 0 && (
              <div>
                <label className="text-xs font-semibold text-muted-foreground">Location</label>
                <select value={form.pasture_id || ''} onChange={e => upd('pasture_id', e.target.value)}
                  className="w-full h-12 mt-1 rounded-xl border border-border px-3 text-sm">
                  <option value="">— No location —</option>
                  {pastures.map(p => <option key={p.id} value={p.id}>{p.pasture_name}</option>)}
                </select>
              </div>
            )}
          </CollapsibleContent>
        </Collapsible>
        <div className="flex gap-3 pt-1">
          <button onClick={onClose} className="flex-1 h-13 py-3 rounded-xl border-2 border-border font-semibold text-muted-foreground">Cancel</button>
          <button onClick={handleSave} disabled={saving}
            className="flex-1 h-13 py-3 rounded-xl text-white font-bold text-base"
            style={{ background: `linear-gradient(135deg, ${PURPLE}, ${PURPLE_DARK})` }}>
            {saving ? 'Saving...' : 'Add Animal'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────

export default function MasterSpreadsheet({ onBack }) {
  const [activeTab, setActiveTab] = useState('animals'); // 'animals' | 'seasons'
  const [search, setSearch] = useState('');
  const [filterChip, setFilterChip] = useState('All');
  const [sortCol, setSortCol] = useState('tag_number');
  const [sortDir, setSortDir] = useState('asc');
  const [selected, setSelected] = useState(new Set());
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showImportWizard, setShowImportWizard] = useState(false);
  const [detailAnimalId, setDetailAnimalId] = useState(null);
  const [colWidths, setColWidths] = useState({});
  const [visibleCols, setVisibleCols] = useState(new Set(['tag_number', 'sex', 'animal_type', 'mother_animal_number', 'date_of_birth', 'status', 'pasture_id', 'notes', 'children']));
  const [showColMenu, setShowColMenu] = useState(false);
  const [resizing, setResizing] = useState(null);
  const [sortedAnimals, setSortedAnimals] = useState([]);
  const [colOrder, setColOrder] = useState(['tag_number', 'sex', 'animal_type', 'mother_animal_number', 'date_of_birth', 'birth_year', 'status', 'pasture_id', 'born_pasture_id', 'twin', 'children', 'notes', 'photo_url', 'is_archived', 'created_date']);
  const [draggedCol, setDraggedCol] = useState(null);
  const [columnFilters, setColumnFilters] = useState({});
  const [editMode, setEditMode] = useState(false);
  const importRef = useRef();
  const colMenuRef = useRef();

  // Close all menus on outside click
  useEffect(() => {
    function handleClickOutside(e) {
      if (colMenuRef.current && !colMenuRef.current.contains(e.target)) {
        setShowColMenu(false);
      }
    }
    if (showColMenu) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [showColMenu]);

  // Load saved layout on mount
  useEffect(() => {
    const saved = localStorage.getItem('masterSpreadsheet_layout');
    if (saved) {
      try {
        const { colWidths: savedWidths, visibleCols: savedCols, filterChip: savedFilter, sortCol: savedSort, sortDir: savedSortDir } = JSON.parse(saved);
        setColWidths(savedWidths || {});
        setVisibleCols(new Set(savedCols || []));
        setFilterChip(savedFilter || 'All');
        setSortCol(savedSort || 'tag_number');
        setSortDir(savedSortDir || 'asc');
      } catch (e) {}
    }
  }, []);

  const queryClient = useQueryClient();

  const { data: animals = [], isLoading } = useQuery({
    queryKey: ['animals'],
    queryFn: () => base44.entities.Animals.list('-created_date'),
    initialData: [],
  });
  const { data: pastures = [] } = useQuery({
    queryKey: ['pastures'],
    queryFn: () => base44.entities.Pastures.list(),
    initialData: [],
  });
  const { data: seasons = [] } = useQuery({
    queryKey: ['calving-seasons'],
    queryFn: () => base44.entities.CalvingSeasons.list('-year'),
    initialData: [],
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }) => updateAnimal(id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['animals'] }),
  });
  const createMutation = useMutation({
    mutationFn: (data) => createAnimal(data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['animals'] }); toast.success('Animal added!'); },
    onError: (error) => {
      console.error('Create animal error:', error);
      if (error?.message?.includes('Permission')) {
        toast.error('You do not have permission to add animals');
      } else if (error?.message?.includes('already exists')) {
        toast.error('Tag number already exists');
      } else {
        toast.error('Failed to add animal: ' + (error?.message || 'Unknown error'));
      }
    },
  });
  const deleteMutation = useMutation({
    mutationFn: (id) => deleteAnimal(id),
    onSuccess: (data, id) => {
      queryClient.setQueryData(['animals'], (oldAnimals) => oldAnimals.filter(animal => animal.id !== id));
      queryClient.invalidateQueries({ queryKey: ['animals'] });
      toast.success('Animal deleted');
    },
  });

  const getPastureName = (pid) => pastures.find(p => p.id === pid)?.pasture_name || '';

  // The Mother # cell takes a tag number but stores the link by record id.
  const handleMotherTag = async (animal, tag) => {
    const value = (tag || '').trim();
    if (!value) {
      await handleCellUpdate(animal, 'mother_animal_number', '');
      await handleCellUpdate(animal, 'mother_id', '');
      return;
    }
    const mothers = animals.filter(a =>
      a.id !== animal.id && a.sex === 'Female' && BREEDING_FEMALE_STAGES.includes(a.animal_type) &&
      a.tag_number?.toLowerCase() === value.toLowerCase()
    );
    if (mothers.length !== 1) {
      toast.error(mothers.length ? 'More than one cow has tag #' + value : 'No cow or heifer has tag #' + value);
      return;
    }
    await handleCellUpdate(animal, 'mother_animal_number', mothers[0].tag_number);
    await handleCellUpdate(animal, 'mother_id', mothers[0].id);
  };

  const handleCellUpdate = async (animal, field, newValue) => {
    if (!animal?.id) {
      toast.error('Animal record not found');
      return;
    }
    if (newValue === animal[field]) return;
    const data = { [field]: newValue };
    // Derive sex from animal_type
    if (field === 'animal_type' && SEX_FOR_TYPE[newValue]) {
      data.sex = SEX_FOR_TYPE[newValue];
    }
    if (field === 'tag_number' || field === 'animal_type') {
      const tagProblem = tagConflict(animals, { ...animal, ...data });
      if (tagProblem) { toast.error(tagProblem); return; }
    }
    try {
      await updateMutation.mutateAsync({ id: animal.id, data });
    } catch (error) {
      if (error?.response?.status === 404 || error?.message?.includes('not found')) {
        toast.error('Animal not found — it may have been deleted');
      } else if (error?.message?.includes('Permission')) {
        toast.error('You do not have permission to update this animal');
      } else {
        toast.error(saveErrorMessage(error, 'Failed to update animal'));
      }
      queryClient.invalidateQueries({ queryKey: ['animals'] });
    }
  };

  const handleDelete = async () => {
    try {
      await deleteMutation.mutateAsync(deleteTarget.id);
      setDeleteTarget(null);
      setSelected(prev => { const n = new Set(prev); n.delete(deleteTarget.id); return n; });
    } catch (error) {
      if (error?.message?.includes('not found')) {
        toast.error('Animal not found — it may have already been deleted');
        setDeleteTarget(null);
      } else {
        toast.error(saveErrorMessage(error, 'Failed to delete animal'));
      }
      queryClient.invalidateQueries({ queryKey: ['animals'] });
    }
  };

  const handleBulkStatus = async (status) => {
    let updated = 0;
    for (const id of selected) {
      try {
        await updateMutation.mutateAsync({ id, data: { status, is_archived: ['Sold', 'Died'].includes(status) } });
        updated++;
      } catch (error) {
        if (error?.message?.includes('not found')) {
          // Skip deleted records silently
        } else {
          toast.error('Failed to update one or more animals');
          break;
        }
      }
    }
    if (updated > 0) toast.success(`${updated} animals updated to ${status}`);
    setSelected(new Set());
    queryClient.invalidateQueries({ queryKey: ['animals'] });
  };

  const handleBulkLocation = async (pastureId) => {
    let updated = 0;
    for (const id of selected) {
      try {
        await updateMutation.mutateAsync({ id, data: { pasture_id: pastureId } });
        updated++;
      } catch (error) {
        if (error?.message?.includes('not found')) {
          // Skip deleted records silently
        } else {
          toast.error('Failed to move one or more animals');
          break;
        }
      }
    }
    if (updated > 0) toast.success(`${updated} animals moved`);
    setSelected(new Set());
    queryClient.invalidateQueries({ queryKey: ['animals'] });
  };

  const toggleSelect = (id) => setSelected(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const toggleAll = () => setSelected(prev => prev.size === filtered.length ? new Set() : new Set(filtered.map(a => a.id)));

  const FILTER_CHIPS = ['All', 'Cows', '1st Calf Heifers', 'Calf - Heifer', 'Calf - Steer', 'Bulls', 'Alive', 'Sold', 'Died'];

  const chipMatch = (a) => {
    if (filterChip === 'All') return true;
    if (filterChip === 'Cows') return a.animal_type === 'Cow';
    if (filterChip === '1st Calf Heifers') return a.animal_type === '1st Calf Heifer';
    if (filterChip === 'Calf - Heifer') return a.animal_type === 'Calf - Heifer';
    if (filterChip === 'Calf - Steer') return a.animal_type === 'Calf - Steer';
    if (filterChip === 'Bulls') return a.animal_type === 'Bull';
    return a.status === filterChip;
  };

  const filtered = useMemo(() => {
    let list = animals.filter(a => {
      const q = search.toLowerCase();
      return !q || [a.tag_number, a.sex, a.animal_type, a.mother_animal_number, a.status, getPastureName(a.pasture_id), a.notes]
        .some(v => v?.toString().toLowerCase().includes(q));
    }).filter(chipMatch);

    list = [...list].sort((a, b) => {
      let va = a[sortCol] || '';
      let vb = b[sortCol] || '';
      if (sortCol === 'pasture_id') { va = getPastureName(a.pasture_id); vb = getPastureName(b.pasture_id); }
      const cmp = va.toString().localeCompare(vb.toString());
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [animals, search, filterChip, sortCol, sortDir]);

  // Save sorted animals for reordering
  useEffect(() => {
    setSortedAnimals([...filtered]);
  }, [filtered]);

  // Load saved column order on mount
  useEffect(() => {
    const saved = localStorage.getItem('masterSpreadsheet_layout');
    if (saved) {
      try {
        const { colOrder: savedOrder } = JSON.parse(saved);
        if (savedOrder) setColOrder(savedOrder);
      } catch (e) {}
    }
  }, []);

  const handleSort = (col, dir) => {
    setSortCol(col);
    setSortDir(dir);
  };

  const handleClearSort = (col) => {
    if (sortCol === col) {
      setSortCol('tag_number');
      setSortDir('asc');
    }
    setColumnFilters(prev => {
      const next = { ...prev };
      delete next[col];
      return next;
    });
  };

  const handleDragEnd = (result) => {
    const { source, destination } = result;
    if (!destination) return;
    if (source.index === destination.index) return;

    const reordered = [...sortedAnimals];
    const [moved] = reordered.splice(source.index, 1);
    reordered.splice(destination.index, 0, moved);
    setSortedAnimals(reordered);
  };

  const handleSaveLayout = () => {
    const layout = {
      colWidths,
      visibleCols: Array.from(visibleCols),
      colOrder,
      filterChip,
      sortCol,
      sortDir,
    };
    localStorage.setItem('masterSpreadsheet_layout', JSON.stringify(layout));
    toast.success('Layout saved as default');
  };

  const handleColDragStart = (e, colKey) => {
    setDraggedCol(colKey);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleColDragOver = (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };

  const handleColDrop = (e, targetColKey) => {
    e.preventDefault();
    if (!draggedCol || draggedCol === targetColKey) {
      setDraggedCol(null);
      return;
    }
    const fromIdx = colOrder.indexOf(draggedCol);
    const toIdx = colOrder.indexOf(targetColKey);
    if (fromIdx === -1 || toIdx === -1) {
      setDraggedCol(null);
      return;
    }
    const newOrder = [...colOrder];
    newOrder.splice(fromIdx, 1);
    newOrder.splice(toIdx, 0, draggedCol);
    setColOrder(newOrder);
    setDraggedCol(null);
  };

  // ── Detail view ───────────────────────────────────────────
  if (detailAnimalId) {
    return (
      <AnimalDetailView
        animalId={detailAnimalId}
        onBack={() => setDetailAnimalId(null)}
        onNavigateToAnimal={(id) => setDetailAnimalId(id)}
      />
    );
  }

  const SortIcon = ({ col }) => sortCol === col
    ? (sortDir === 'asc' ? <ChevronUp className="w-3 h-3 inline" /> : <ChevronDown className="w-3 h-3 inline" />)
    : <span className="w-3 h-3 inline-block" />;

  // ── Export CSV ────────────────────────────────────────────
  const exportCSV = (rows) => {
    const headers = ['Tag #', 'Sex', 'Type', 'Mother Tag #', 'Date Tagged', 'Status', 'Location', 'Notes', 'Created'];
    const data = rows.map(a => [
      a.tag_number, a.sex, a.animal_type, a.mother_animal_number || '',
      a.date_of_birth || '', a.status, getPastureName(a.pasture_id),
      (a.notes || '').replace(/,/g, ' '),
      a.created_date ? format(new Date(a.created_date), 'MM/dd/yyyy') : '',
    ]);
    const csv = [headers, ...data].map(r => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const el = document.createElement('a');
    el.href = url; el.download = 'animals-export.csv'; el.click();
    URL.revokeObjectURL(url);
  };



  const DEFAULT_WIDTHS = {
    tag_number: 100, sex: 70, animal_type: 140, mother_animal_number: 120,
    date_of_birth: 130, birth_year: 100, status: 100, pasture_id: 150, born_pasture_id: 150,
    twin: 70, children: 180, notes: 250, photo_url: 44, is_archived: 100, created_date: 110,
  };

  const COLS = [
    { key: 'tag_number', label: 'Tag #' },
    { key: 'sex', label: 'Sex' },
    { key: 'animal_type', label: 'Type' },
    { key: 'mother_animal_number', label: 'Mother #' },
    { key: 'date_of_birth', label: 'Date Tagged' },
    { key: 'birth_year', label: 'Birth Year' },
    { key: 'status', label: 'Status' },
    { key: 'pasture_id', label: 'Location' },
    { key: 'born_pasture_id', label: 'Born Pasture' },
    { key: 'twin', label: 'Twin' },
    { key: 'children', label: 'Children' },
    { key: 'notes', label: 'Notes' },
    { key: 'photo_url', label: 'Photo' },
    { key: 'is_archived', label: 'Archived' },
    { key: 'created_date', label: 'Created' },
  ];

  const getColWidth = (key) => colWidths[key] || DEFAULT_WIDTHS[key] || 80;

  const handleColResize = (key, newWidth) => {
    setColWidths(prev => ({ ...prev, [key]: Math.max(50, newWidth) }));
  };

  const toggleColVisibility = (key) => {
    setVisibleCols(prev => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  };

  const statusBadgeColor = (s) => {
    if (s === 'Alive') return 'bg-primary/10 text-primary';
    if (s === 'Sold') return 'bg-blue-100 text-blue-700';
    if (s === 'Died') return 'bg-red-100 text-red-700';
    return 'bg-yellow-100 text-yellow-700';
  };

  return (
    <div className="min-h-screen flex flex-col" style={{ background: PURPLE_BG }}>

      {/* ── Header ──────────────────────────────────────────── */}
      <div className="sticky top-[var(--app-header-h)] z-30 shrink-0" style={{ background: PURPLE_DARK }}>
        <div className="flex items-center justify-between px-4 h-14">
          <button onClick={onBack} className="text-white/80 hover:text-white p-2 -ml-2">
            <ArrowLeft className="w-6 h-6" />
          </button>
          <h1 className="font-heading font-black text-white text-xl">Master Spreadsheet</h1>
          <div className="flex gap-1">
            <button onClick={() => exportCSV(filtered)} title="Export CSV"
              className="h-9 w-9 rounded-xl flex items-center justify-center" style={{ background: 'rgba(255,255,255,0.15)' }}>
              <Download className="w-4 h-4 text-white" />
            </button>
            <button onClick={() => setShowImportWizard(true)} title="Import CSV/Excel"
              className="h-9 w-9 rounded-xl flex items-center justify-center" style={{ background: 'rgba(255,255,255,0.15)' }}>
              <Upload className="w-4 h-4 text-white" />
            </button>
          </div>
        </div>

        {/* Entity type selector */}
        <div className="px-4 pb-2 flex gap-2">
          <button
            onClick={() => setActiveTab('animals')}
            className="h-9 px-4 rounded-xl text-sm font-bold flex items-center transition-all"
            style={activeTab === 'animals'
              ? { background: 'rgba(255,255,255,0.25)', color: 'white' }
              : { background: 'rgba(0,0,0,0.1)', color: 'rgba(255,255,255,0.4)' }
            }
          >
            Animals
          </button>
          <button
            onClick={() => setActiveTab('seasons')}
            className="h-9 px-4 rounded-xl text-sm font-bold flex items-center transition-all"
            style={activeTab === 'seasons'
              ? { background: 'rgba(255,255,255,0.25)', color: 'white' }
              : { background: 'rgba(0,0,0,0.1)', color: 'rgba(255,255,255,0.4)' }
            }
          >
            Calving Seasons
          </button>
        </div>

        {/* Search */}
        <div className="px-4 pb-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search any field..."
              className="w-full h-11 pl-9 pr-9 rounded-xl text-sm bg-card border-0 outline-none"
            />
            {search && <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2"><X className="w-4 h-4 text-muted-foreground" /></button>}
          </div>
        </div>

        {/* Filter chips */}
        <div className="flex gap-2 px-4 pb-3 overflow-x-auto no-scrollbar">
          {FILTER_CHIPS.map(c => (
            <button key={c} onClick={() => setFilterChip(c)}
              className={`shrink-0 h-8 px-3 rounded-full text-xs font-bold transition-all ${filterChip === c ? 'text-white shadow' : 'bg-white/20 text-white/70'}`}
              style={filterChip === c ? { background: '#C2185B' } : {}}>
              {c}
            </button>
          ))}
        </div>
      </div>

      {activeTab === 'animals' && (
      <>

      {/* ── Count + Add ──────────────────────────────────────── */}
      <div className="flex items-center justify-between px-4 py-2 shrink-0">
        <p className="text-xs font-semibold text-muted-foreground">{filtered.length} animals{selected.size > 0 ? ` · ${selected.size} selected` : ''}</p>
        <div className="flex gap-2 items-center">
          <button
            onClick={handleSaveLayout}
            className="h-9 px-3 rounded-xl flex items-center justify-center gap-1.5 text-xs font-bold hover:bg-muted border border-border"
            title="Save layout as default"
          >
            <Save className="w-4 h-4" /> Save Layout
          </button>
          <div className="relative" ref={colMenuRef}>
            <button
              onClick={() => setShowColMenu(!showColMenu)}
              className="h-9 w-9 rounded-xl flex items-center justify-center text-sm font-bold hover:bg-muted border border-border"
              title="Show/hide columns"
            >
              <SectionIcon name="settings" className="w-4 h-4" />
            </button>
            {showColMenu && (
              <div className="absolute top-10 right-0 bg-card border border-border rounded-lg shadow-lg p-2 z-50 w-48">
                {COLS.map(col => (
                  <label key={col.key} className="flex items-center gap-2 px-2 py-1 cursor-pointer hover:bg-muted rounded text-xs">
                    <input
                      type="checkbox"
                      checked={visibleCols.has(col.key)}
                      onChange={() => toggleColVisibility(col.key)}
                      className="w-4 h-4 rounded"
                    />
                    {col.label}
                  </label>
                ))}
              </div>
            )}
          </div>
          <button
            onClick={() => setEditMode(!editMode)}
            className={`h-9 px-4 rounded-xl text-sm font-bold shadow-md flex items-center gap-1.5 ${editMode ? 'text-white' : 'bg-card text-foreground border border-border'}`}
            style={editMode ? { background: `linear-gradient(135deg, ${PURPLE}, ${PURPLE_DARK})` } : {}}
          >
            {editMode ? 'Done Editing' : 'Edit'}
          </button>
          <button onClick={() => setShowAddModal(true)}
            className="flex items-center gap-1.5 h-9 px-4 rounded-xl text-white text-sm font-bold shadow-md"
            style={{ background: `linear-gradient(135deg, ${PURPLE}, ${PURPLE_DARK})` }}>
            <Plus className="w-4 h-4" /> Add Row
          </button>
        </div>
      </div>

      {/* ── Table ───────────────────────────────────────────── */}
      <div className="flex-1 overflow-auto px-2 pb-32 flex flex-col">
        {isLoading ? (
          <div className="flex justify-center py-16">
            <div className="w-8 h-8 border-4 rounded-full animate-spin" style={{ borderColor: 'hsl(var(--primary) / 0.2)', borderTopColor: PURPLE }} />
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16 text-muted-foreground">
            <EmptyGlyph name="herd" />
            <p className="font-semibold text-muted-foreground">No animals found</p>
            <p className="text-sm mt-1">Try clearing filters or adding a new animal.</p>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto bg-card border border-border">
            {/* Headers (checkbox + columns + actions) */}
            <div className="flex items-center bg-muted sticky top-0 z-10" style={{ borderBottom: '2px solid #999' }}>
              <div style={{ width: 40, minWidth: 40, maxWidth: 40, borderRight: '1px solid #ccc' }} className="flex items-center justify-center px-2 py-3 shrink-0">
                <button onClick={toggleAll}>
                  {selected.size === filtered.length && filtered.length > 0
                    ? <CheckSquare className="w-5 h-5" style={{ color: PURPLE }} />
                    : <Square className="w-5 h-5 text-muted-foreground/60" />}
                </button>
              </div>

              {colOrder.map(colKey => {
                const col = COLS.find(c => c.key === colKey);
                if (!col || !visibleCols.has(col.key)) return null;
                const width = getColWidth(col.key);
                return (
                  <div
                    key={col.key}
                    style={{ width, minWidth: width, maxWidth: width, borderRight: '1px solid #ccc', opacity: draggedCol === col.key ? 0.5 : 1, background: draggedCol === col.key ? 'hsl(var(--primary-soft))' : 'rgb(249, 240, 245)' }}
                    className="relative shrink-0 group flex items-center select-none bg-muted hover:bg-muted transition-all"
                    draggable
                    onDragStart={(e) => handleColDragStart(e, col.key)}
                    onDragOver={handleColDragOver}
                    onDrop={(e) => handleColDrop(e, col.key)}
                  >
                    <div className="p-1 cursor-move text-muted-foreground group-hover:text-muted-foreground transition-colors" title="Drag to reorder">
                      <GripHorizontal className="w-4 h-4" />
                    </div>
                    <ColumnHeaderMenu
                      colKey={col.key}
                      label={col.label}
                      onSort={(dir) => handleSort(col.key, dir)}
                      onClear={() => handleClearSort(col.key)}
                      sortCol={sortCol}
                      sortDir={sortDir}
                      activeFilters={columnFilters}
                    />
                    <div
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setResizing(col.key);
                        const startX = e.clientX;
                        const startW = width;

                        const onMove = (e) => {
                          const delta = e.clientX - startX;
                          handleColResize(col.key, startW + delta);
                        };

                        const onUp = () => {
                          document.removeEventListener('mousemove', onMove);
                          document.removeEventListener('mouseup', onUp);
                          setResizing(null);
                        };

                        document.addEventListener('mousemove', onMove);
                        document.addEventListener('mouseup', onUp);
                      }}
                      className="absolute right-0 top-0 h-full w-1 bg-gray-400 hover:bg-primary cursor-col-resize opacity-0 group-hover:opacity-100 transition-opacity"
                    />
                  </div>
                );
              })}
              <div style={{ width: 40, minWidth: 40, maxWidth: 40, borderRight: '1px solid #ccc' }} className="shrink-0" />
              <div style={{ width: 32, minWidth: 32, maxWidth: 32, borderRight: '1px solid #ccc' }} className="shrink-0" />
              <div style={{ width: 40, minWidth: 40, maxWidth: 40 }} className="shrink-0" />
            </div>

            {/* Rows with DragDropContext for row reordering */}
            <DragDropContext onDragEnd={handleDragEnd}>
              <Droppable droppableId="animals-list">
                {(provided, snapshot) => (
                  <div ref={provided.innerRef} {...provided.droppableProps}>
                    {sortedAnimals.map((animal, idx) => (
                      <Draggable key={animal.id} draggableId={animal.id} index={idx}>
                        {(provided, snapshot) => (
                          <div
                            ref={provided.innerRef}
                            {...provided.draggableProps}
                            {...provided.dragHandleProps}
                            className={`flex transition-all ${snapshot.isDragging ? 'bg-blue-100 shadow-lg' : selected.has(animal.id) ? 'bg-primary/10' : 'bg-card'}`}
                            style={{ borderBottom: '1px solid #ccc', ...provided.draggableProps.style }}
                          >
                            {/* Checkbox */}
                            <div style={{ width: 40, minWidth: 40, maxWidth: 40, borderRight: '1px solid #ccc' }} className="flex items-center justify-center shrink-0 py-2">
                              <button onClick={() => toggleSelect(animal.id)}>
                                {selected.has(animal.id)
                                  ? <CheckSquare className="w-5 h-5" style={{ color: PURPLE }} />
                                  : <Square className="w-5 h-5 text-muted-foreground/40" />}
                              </button>
                            </div>

                            {/* Dynamic cells in column order */}
                            {colOrder.map(colKey => {
                              const col = COLS.find(c => c.key === colKey);
                              if (!col || !visibleCols.has(col.key)) return null;
                              const width = getColWidth(col.key);

                              return (
                                <div key={colKey} style={{ width, minWidth: width, maxWidth: width, borderRight: '1px solid #ccc' }} className="px-2 py-2 shrink-0 text-sm overflow-hidden flex items-center">
                                  {col.key === 'tag_number' && (
                                    <CellText value={animal.tag_number} onCommit={v => handleCellUpdate(animal, 'tag_number', v)} />
                                  )}
                                  {col.key === 'sex' && (
                                    <CellSelect value={animal.sex} options={['Male', 'Female']} onCommit={v => handleCellUpdate(animal, 'sex', v)} />
                                  )}
                                  {col.key === 'animal_type' && (
                                    <CellSelect value={animal.animal_type} options={ANIMAL_TYPES} onCommit={v => handleCellUpdate(animal, 'animal_type', v)} />
                                  )}
                                  {col.key === 'mother_animal_number' && (
                                    <CellText value={animal.mother_animal_number} onCommit={v => handleMotherTag(animal, v)} placeholder="—" />
                                  )}
                                  {col.key === 'date_of_birth' && (
                                    <CellDate value={animal.date_of_birth} onCommit={v => handleCellUpdate(animal, 'date_of_birth', v)} />
                                  )}
                                  {col.key === 'birth_year' && (
                                    <span className="text-sm">{animal.birth_year || '—'}</span>
                                  )}
                                  {col.key === 'status' && (
                                    <div className={`text-xs font-bold px-2 py-0.5 rounded-full inline-block ${statusBadgeColor(animal.status)}`}>
                                      <CellSelect value={animal.status} options={STATUSES} onCommit={v => handleCellUpdate(animal, 'status', v)} />
                                    </div>
                                  )}
                                  {col.key === 'pasture_id' && (
                                    <CellSelect
                                      value={getPastureName(animal.pasture_id)}
                                      options={pastures.map(p => p.pasture_name)}
                                      onCommit={v => {
                                        const p = pastures.find(p => p.pasture_name === v);
                                        handleCellUpdate(animal, 'pasture_id', p?.id || '');
                                      }}
                                    />
                                  )}
                                  {col.key === 'born_pasture_id' && (
                                    <span className="text-sm">{getPastureName(animal.born_pasture_id) || '—'}</span>
                                  )}
                                  {col.key === 'twin' && (
                                    <span className="text-sm">{animal.twin ? '✓' : '—'}</span>
                                  )}
                                  {col.key === 'children' && (
                                    <ChildrenCell 
                                      animalId={animal.id} 
                                      animals={animals}
                                      onAddChild={async (childId) => {
                                        const child = animals.find(a => a.id === childId);
                                        if (child && child.id) {
                                          try {
                                            await handleCellUpdate(child, 'mother_animal_number', animal.tag_number);
                                            await handleCellUpdate(child, 'mother_id', animal.id);
                                          } catch (e) {
                                            console.error('Error adding child:', e);
                                            toast.error('Failed to add child');
                                          }
                                        }
                                      }}
                                      onRemoveChild={async (childId) => {
                                        const child = animals.find(a => a.id === childId);
                                        if (child && child.id) {
                                          try {
                                            await handleCellUpdate(child, 'mother_animal_number', '');
                                            await handleCellUpdate(child, 'mother_id', '');
                                          } catch (e) {
                                            console.error('Error removing child:', e);
                                            toast.error('Failed to remove child');
                                          }
                                        }
                                      }}
                                    />
                                  )}
                                  {col.key === 'notes' && (
                                    <CellText value={animal.notes} onCommit={v => handleCellUpdate(animal, 'notes', v)} placeholder="—" />
                                  )}
                                  {col.key === 'photo_url' && (
                                    <div className="flex items-center justify-center">
                                      <CellPhoto value={animal.photo_url} onCommit={v => handleCellUpdate(animal, 'photo_url', v)} />
                                    </div>
                                  )}
                                  {col.key === 'is_archived' && (
                                    <span className="text-sm">{animal.is_archived ? '✓' : '—'}</span>
                                  )}
                                  {col.key === 'created_date' && (
                                    <span className="text-xs text-muted-foreground">{animal.created_date ? format(new Date(animal.created_date), 'MM/dd/yy') : '—'}</span>
                                  )}
                                </div>
                              );
                            })}

                            {/* View detail */}
                            <div style={{ width: 32, minWidth: 32, maxWidth: 32, borderRight: '1px solid #ccc' }} className="flex items-center justify-center shrink-0">
                              <button onClick={() => setDetailAnimalId(animal.id)} className="p-1.5 hover:bg-muted" title="View Details">
                                <ExternalLink className="w-4 h-4" style={{ color: PURPLE }} />
                              </button>
                            </div>
                            {/* Delete */}
                            <div style={{ width: 40, minWidth: 40, maxWidth: 40 }} className="flex items-center justify-center shrink-0">
                              <button onClick={() => setDeleteTarget(animal)} className="p-1.5 hover:bg-muted">
                                <Trash2 className="w-4 h-4 text-red-300 hover:text-red-500" />
                              </button>
                            </div>
                          </div>
                        )}
                      </Draggable>
                    ))}
                    {provided.placeholder}
                  </div>
                )}
              </Droppable>
            </DragDropContext>
          </div>
          )}
          </div>

          {/* ── Bulk Action Bar ──────────────────────────────────── */}
          {selected.size > 0 && (
          <BulkBar
          count={selected.size}
          pastures={pastures}
          onChangeStatus={handleBulkStatus}
          onChangeLocation={handleBulkLocation}
          onExport={() => exportCSV(animals.filter(a => selected.has(a.id)))}
          onClear={() => setSelected(new Set())}
          />
          )}

          {/* ── Modals ──────────────────────────────────────────── */}
          {deleteTarget && (
          <DeleteConfirm tagNumber={deleteTarget.tag_number} onConfirm={handleDelete} onCancel={() => setDeleteTarget(null)} />
          )}
          {showAddModal && (
          <AddRowModal
          pastures={pastures}
          seasons={seasons}
          existingAnimals={animals}
          onSave={async (data) => { await createMutation.mutateAsync(data); setShowAddModal(false); }}
          onClose={() => setShowAddModal(false)}
          />
          )}
          {showImportWizard && (
          <ImportWizard
          onClose={() => setShowImportWizard(false)}
          onSuccess={() => setShowImportWizard(false)}
          />
          )}
          </>
          )}

          {activeTab === 'seasons' && <CalvingSeasonSpreadsheet onBack={() => {}} />}
        </div>
      );
    }