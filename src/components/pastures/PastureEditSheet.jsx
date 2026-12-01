import React, { useState, useEffect } from 'react';
import { Trash2 } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

/** Edits a pasture; given a pasture with no id, adds a new one. */
export default function PastureEditSheet({ open, onOpenChange, pasture, onSave, onDelete }) {
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const isNew = !pasture?.id;

  useEffect(() => {
    if (pasture) setForm({
      pasture_name: pasture.pasture_name || '',
      acreage: pasture.acreage || '',
      max_capacity: pasture.max_capacity || '',
      status: pasture.status || 'Active',
      notes: pasture.notes || '',
    });
  }, [pasture, open]);

  const set = (key, val) => setForm(f => ({ ...f, [key]: val }));

  const handleSave = async () => {
    if (!form.pasture_name?.trim()) return;
    setSaving(true);
    try {
      await onSave(form);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm(`Delete "${form.pasture_name}"? This cannot be undone.`)) return;
    setDeleting(true);
    try {
      await onDelete();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="h-[85vh] rounded-t-3xl overflow-y-auto pb-10">
        <SheetHeader className="mb-5">
          <SheetTitle className="font-heading text-xl">{isNew ? 'New Pasture' : 'Edit Pasture'}</SheetTitle>
        </SheetHeader>
        <div className="space-y-4 px-1">
          <div>
            <Label className="text-sm font-semibold">Pasture Name *</Label>
            <Input value={form.pasture_name || ''} onChange={e => set('pasture_name', e.target.value)} className="h-12 mt-1" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-sm font-semibold">Acreage</Label>
              <Input type="number" inputMode="decimal" value={form.acreage || ''} onChange={e => set('acreage', parseFloat(e.target.value) || '')} className="h-12 mt-1" placeholder="acres" />
            </div>
            <div>
              <Label className="text-sm font-semibold">Max Capacity</Label>
              <Input type="number" inputMode="numeric" value={form.max_capacity || ''} onChange={e => set('max_capacity', parseInt(e.target.value) || '')} className="h-12 mt-1" placeholder="head" />
            </div>
          </div>
          <div>
            <Label className="text-sm font-semibold">Status</Label>
            <Select value={form.status} onValueChange={v => set('status', v)}>
              <SelectTrigger className="h-12 mt-1"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="Active">Active</SelectItem>
                <SelectItem value="Inactive">Inactive</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-sm font-semibold">Notes</Label>
            <Textarea value={form.notes || ''} onChange={e => set('notes', e.target.value)} className="mt-1" rows={4} placeholder="General notes about this pasture..." />
          </div>
          <div className="flex gap-3">
            <Button onClick={handleSave} disabled={saving || !form.pasture_name?.trim()} className="flex-1 h-14 text-base font-bold">
              {saving ? 'Saving...' : isNew ? 'Add Pasture' : 'Save Changes'}
            </Button>
            {onDelete && !isNew && (
              <Button
                onClick={handleDelete}
                disabled={deleting}
                variant="destructive"
                aria-label="Delete pasture"
                className="h-14 px-4 flex items-center gap-2"
              >
                <Trash2 className="w-4 h-4" />
              </Button>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
