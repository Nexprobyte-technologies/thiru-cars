import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ImagePlus, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { apiRequest, uploadVehicleImages } from '../../lib/api.ts';
import { formatDateOnly } from '../../lib/format.ts';
import { focusNextFieldOnEnter } from '../../lib/formNavigation.ts';
import { Pagination, paginate } from '../ui/Pagination.tsx';
import { MAX_SALES_FOLLOW_UP_IMAGES, type RcBookStatus, type SalesFollowUp } from '../../../shared/types.ts';

const todayIso = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

const createEmptyForm = () => ({
  date: todayIso(),
  brand: '',
  model: '',
  year: '',
  variant: '',
  registration: '',
  customerName: '',
  customerNumber: '',
  customerPlace: '',
  salerName: '',
  salerNumber: '',
  salerPlace: '',
  rcBookStatus: 'Bending' as RcBookStatus,
  notes: '',
  imageUrls: [] as string[],
});

export function SalesFollowUpsPanel() {
  const { salesFollowUps, token, user, pushToast, refreshProtected } = useApp();
  const isAdmin = user?.role === 'admin';
  const canAdd = isAdmin || Boolean(user?.permissions.canAddCar);
  const canEdit = isAdmin || Boolean(user?.permissions.canEditCar);
  const canDelete = isAdmin || Boolean(user?.permissions.canDeleteCar);

  const [customerSearch, setCustomerSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | RcBookStatus>('All');
  const [page, setPage] = useState(1);
  const [form, setForm] = useState(createEmptyForm);
  const [editing, setEditing] = useState<SalesFollowUp | null>(null);
  const [saving, setSaving] = useState(false);
  const [imageUploading, setImageUploading] = useState(false);
  const formRef = useRef<HTMLFormElement | null>(null);
  const imageScrollRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const scrollFollowUpImages = (id: string, direction: -1 | 1) => {
    const element = imageScrollRefs.current[id];
    if (!element) return;
    element.scrollBy({ left: direction * element.clientWidth, behavior: 'smooth' });
  };

  const rows = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    const qPhone = q.replace(/[^0-9]/g, '');
    return salesFollowUps.filter((item) => {
      if (statusFilter !== 'All' && item.rcBookStatus !== statusFilter) return false;
      if (!q) return true;
      const name = (item.customerName || '').toLowerCase();
      const place = (item.customerPlace || '').toLowerCase();
      const number = (item.customerNumber || '').toLowerCase();
      const salerName = (item.salerName || '').toLowerCase();
      const salerPlace = (item.salerPlace || '').toLowerCase();
      const salerNumber = (item.salerNumber || '').toLowerCase();
      const numberDigits = `${number} ${salerNumber}`.replace(/[^0-9]/g, '');
      return (
        name.includes(q) ||
        place.includes(q) ||
        number.includes(q) ||
        salerName.includes(q) ||
        salerPlace.includes(q) ||
        salerNumber.includes(q) ||
        (qPhone.length > 0 && numberDigits.includes(qPhone))
      );
    });
  }, [salesFollowUps, customerSearch, statusFilter]);

  useEffect(() => { setPage(1); }, [customerSearch, statusFilter]);
  useEffect(() => {
    const max = Math.max(1, Math.ceil(rows.length / 10));
    if (page > max) setPage(max);
  }, [rows.length, page]);

  const paged = useMemo(() => paginate(rows, page, 10), [rows, page]);

  const resetForm = () => { setForm(createEmptyForm()); setEditing(null); };
  const startEdit = (item: SalesFollowUp) => {
    setEditing(item);
    setForm({
      date: item.date || todayIso(),
      brand: item.brand,
      model: item.model,
      year: item.year,
      variant: item.variant,
      registration: item.registration,
      customerName: item.customerName,
      customerNumber: item.customerNumber,
      customerPlace: item.customerPlace,
      salerName: item.salerName || '',
      salerNumber: item.salerNumber || '',
      salerPlace: item.salerPlace || '',
      rcBookStatus: item.rcBookStatus,
      notes: item.notes || '',
      imageUrls: item.imageUrls || [],
    });
    requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      const first = formRef.current?.querySelector<HTMLInputElement>('input:not([type="hidden"])');
      first?.focus();
    });
  };

  const handleImageUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (files.length === 0 || !token) return;

    const slotsAvailable = Math.max(0, MAX_SALES_FOLLOW_UP_IMAGES - form.imageUrls.length);
    if (slotsAvailable === 0) {
      pushToast({ title: 'Image Limit Reached', message: `You can add up to ${MAX_SALES_FOLLOW_UP_IMAGES} images per follow-up.`, type: 'inventory' });
      return;
    }

    const selected = files.slice(0, slotsAvailable);
    setImageUploading(true);
    try {
      const urls = await uploadVehicleImages(selected, token);
      setForm((prev) => ({ ...prev, imageUrls: [...prev.imageUrls, ...urls].slice(0, MAX_SALES_FOLLOW_UP_IMAGES) }));
      pushToast({
        title: urls.length === 1 ? 'Image Uploaded' : 'Images Uploaded',
        message: `${urls.length} ${urls.length === 1 ? 'image is' : 'images are'} ready.`,
        type: 'inventory',
      });
      if (files.length > selected.length) {
        pushToast({ title: 'Some Images Skipped', message: `Only ${MAX_SALES_FOLLOW_UP_IMAGES} images can be saved per follow-up.`, type: 'inventory' });
      }
    } catch (err: unknown) {
      pushToast({ title: 'Upload Failed', message: err instanceof Error ? err.message : 'Unable to upload image', type: 'system' });
    } finally {
      setImageUploading(false);
    }
  };

  const removeImage = (index: number) => {
    setForm((prev) => ({ ...prev, imageUrls: prev.imageUrls.filter((_, imageIndex) => imageIndex !== index) }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setSaving(true);
    try {
      if (editing) {
        await apiRequest(`/api/sales-followups/${editing.id}`, { method: 'PATCH', body: form, token });
        pushToast({ title: 'After Sale Follow-up Updated', message: `${form.customerName} was saved.`, type: 'inventory' });
      } else {
        await apiRequest('/api/sales-followups', { method: 'POST', body: form, token });
        pushToast({ title: 'After Sale Follow-up Added', message: `${form.customerName} was added.`, type: 'inventory' });
      }
      resetForm();
      await refreshProtected();
    } catch (err: unknown) {
      pushToast({ title: 'Save Failed', message: err instanceof Error ? err.message : 'Unable to save after sale follow-up', type: 'system' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item: SalesFollowUp) => {
    if (!token) return;
    if (!window.confirm(`Delete follow-up for ${item.customerName}? This cannot be undone.`)) return;
    try {
      await apiRequest(`/api/sales-followups/${item.id}`, { method: 'DELETE', token });
      if (editing?.id === item.id) resetForm();
      await refreshProtected();
      pushToast({ title: 'After Sale Follow-up Deleted', message: `${item.customerName} was removed.`, type: 'inventory' });
    } catch (err: unknown) {
      pushToast({ title: 'Delete Failed', message: err instanceof Error ? err.message : 'Unable to delete after sale follow-up', type: 'system' });
    }
  };

  return (
    <div className="space-y-5">
      {editing && (
        <div className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-xs"
          style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-accent)', color: 'var(--site-text)' }}>
          <span>Editing follow-up for <span className="font-semibold">{editing.customerName || editing.salerName}</span></span>
          <button type="button" onClick={resetForm} className="font-semibold underline" style={{ color: 'var(--site-muted)' }}>Cancel edit</button>
        </div>
      )}
      <form ref={formRef} onSubmit={(e) => void handleSubmit(e)} onKeyDown={focusNextFieldOnEnter} className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-6">
        <div>
          <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Date</label>
          <input type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })}
            className="w-full rounded-xl border px-3 py-2 text-xs outline-none font-mono-tabular"
            style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }} />
        </div>
        <div>
          <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Brand</label>
          <input value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} placeholder="Brand"
            className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
            style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }} />
        </div>
        <div>
          <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Model</label>
          <input value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} placeholder="Model"
            className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
            style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }} />
        </div>
        <div>
          <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Year</label>
          <input value={form.year} onChange={(e) => setForm({ ...form, year: e.target.value })} placeholder="Year"
            className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
            style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }} />
        </div>
        <div>
          <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Variant</label>
          <input value={form.variant} onChange={(e) => setForm({ ...form, variant: e.target.value })} placeholder="Variant"
            className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
            style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }} />
        </div>
        <div>
          <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Registration</label>
          <input value={form.registration} onChange={(e) => setForm({ ...form, registration: e.target.value })} placeholder="TN-XX-XX-0000"
            className="w-full rounded-xl border px-3 py-2 text-xs outline-none font-mono-tabular"
            style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }} />
        </div>
        <div>
          <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Seller / Dealer Name</label>
          <input value={form.salerName} onChange={(e) => setForm({ ...form, salerName: e.target.value })} placeholder="Seller / Dealer Name"
            className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
            style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }} />
        </div>
        <div>
          <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Seller / Dealer Number</label>
          <input value={form.salerNumber} onChange={(e) => setForm({ ...form, salerNumber: e.target.value })} placeholder="Phone number"
            className="w-full rounded-xl border px-3 py-2 text-xs outline-none font-mono-tabular"
            style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }} />
        </div>
        <div>
          <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Seller / Dealer Place</label>
          <input value={form.salerPlace} onChange={(e) => setForm({ ...form, salerPlace: e.target.value })} placeholder="Place"
            className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
            style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }} />
        </div>
        <div>
          <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Buyer / Dealer Name</label>
          <input required value={form.customerName} onChange={(e) => setForm({ ...form, customerName: e.target.value })} placeholder="Buyer / Dealer Name"
            className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
            style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }} />
        </div>
        <div>
          <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Buyer / Dealer Number</label>
          <input required value={form.customerNumber} onChange={(e) => setForm({ ...form, customerNumber: e.target.value })} placeholder="Phone number"
            className="w-full rounded-xl border px-3 py-2 text-xs outline-none font-mono-tabular"
            style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }} />
        </div>
        <div>
          <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Buyer / Dealer Place</label>
          <input value={form.customerPlace} onChange={(e) => setForm({ ...form, customerPlace: e.target.value })} placeholder="Place"
            className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
            style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }} />
        </div>
        <div>
          <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>RC Book Status</label>
          <select value={form.rcBookStatus} onChange={(e) => setForm({ ...form, rcBookStatus: e.target.value as RcBookStatus })}
            className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
            style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}>
            <option value="Done">Done</option>
            <option value="Bending">Bending</option>
          </select>
        </div>
        <div className="sm:col-span-2 xl:col-span-1">
          <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Notes</label>
          <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Notes"
            className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
            style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }} />
        </div>
        <div className="sm:col-span-2 xl:col-span-2">
          <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Follow-up Images</label>
          <div className="grid grid-cols-2 gap-2">
            {form.imageUrls.map((url, index) => (
              <div key={`${url}-${index}`} className="relative aspect-[4/3] overflow-hidden rounded-xl border" style={{ borderColor: 'var(--site-border)' }}>
                <img src={url} alt={`Follow-up preview ${index + 1}`} referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                <button type="button" onClick={() => removeImage(index)} aria-label={`Remove image ${index + 1}`}
                  className="absolute right-1.5 top-1.5 rounded-full bg-black/70 p-1 text-white hover:bg-black/85">
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
            {form.imageUrls.length < MAX_SALES_FOLLOW_UP_IMAGES && (
              <label className="flex aspect-[4/3] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed text-center"
                style={{ borderColor: 'var(--site-border)', color: 'var(--site-muted)', opacity: imageUploading ? 0.6 : 1 }}>
                <ImagePlus className="h-5 w-5" />
                <span className="text-[10px] font-semibold" style={{ color: 'var(--site-text)' }}>{imageUploading ? 'Uploading…' : 'Add Images'}</span>
                <span className="text-[9px]">{MAX_SALES_FOLLOW_UP_IMAGES - form.imageUrls.length} left</span>
                <input type="file" accept="image/*" multiple className="hidden" disabled={imageUploading} onChange={(event) => void handleImageUpload(event)} />
              </label>
            )}
          </div>
          <p className="mt-1 text-[10px]" style={{ color: 'var(--site-muted)' }}>Up to {MAX_SALES_FOLLOW_UP_IMAGES} images · auto-compressed to 2 MB each</p>
        </div>
        <div className="flex items-end gap-2">
          <button type="submit" disabled={saving || (editing ? !canEdit : !canAdd)}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold disabled:opacity-50"
            style={{ backgroundColor: 'var(--site-accent)', color: 'var(--site-accent-contrast)' }}>
            <Plus className="h-3.5 w-3.5 shrink-0" />
            <span>{saving ? 'Saving…' : editing ? 'Update' : 'Add Follow-up'}</span>
          </button>
          {editing && (
            <button type="button" onClick={resetForm} className="rounded-xl border px-3 py-2 text-xs font-semibold"
              style={{ borderColor: 'var(--site-border)', color: 'var(--site-muted)' }}>Cancel</button>
          )}
        </div>
      </form>

      <div className="flex flex-wrap items-center gap-2">
        <label className="relative block min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2" style={{ color: 'var(--site-muted)' }} />
          <input value={customerSearch} onChange={(e) => setCustomerSearch(e.target.value)} placeholder="Search buyer / saler / dealer name / number / place…"
            className="w-full rounded-xl border py-2 pl-9 pr-3 text-xs outline-none"
            style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }} />
        </label>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'All' | RcBookStatus)}
          className="rounded-xl border px-3 py-2 text-xs font-semibold outline-none"
          style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)', color: 'var(--site-text)' }}>
          <option value="All">Status (All)</option>
          <option value="Done">Done</option>
          <option value="Bending">Bending</option>
        </select>
        <button type="button" onClick={() => { setCustomerSearch(''); setStatusFilter('All'); }}
          className="rounded-xl border px-3 py-2 text-xs font-semibold"
          style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-border)', color: 'var(--site-muted)' }}>
          All
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {rows.length === 0 ? (
          <div className="rounded-2xl border p-8 text-center text-sm md:col-span-2 xl:col-span-3"
            style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-border)', color: 'var(--site-muted)' }}>
            No after sale follow-ups found.
          </div>
        ) : (
          paged.map((item) => (
            <div key={item.id} className="rounded-2xl border p-4 space-y-3"
              style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-border)' }}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-mono-tabular" style={{ color: 'var(--site-muted)' }}>{formatDateOnly(item.date)}</p>
                  <p className="mt-1 font-semibold text-sm truncate">{[item.brand, item.model].filter(Boolean).join(' ') || 'Vehicle'}</p>
                  <p className="text-[11px]" style={{ color: 'var(--site-muted)' }}>{[item.year, item.variant].filter(Boolean).join(' · ') || '—'}</p>
                </div>
                <span className="inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold shrink-0"
                  style={{ borderColor: 'var(--site-border)', color: item.rcBookStatus === 'Done' ? '#4ade80' : '#fbbf24' }}>
                  {item.rcBookStatus}
                </span>
              </div>
              {item.imageUrls.length > 0 && (
                <div className="relative aspect-[16/11] w-full overflow-hidden rounded-xl border" style={{ borderColor: 'var(--site-border)', backgroundColor: 'var(--site-surface-alt)' }}>
                  <div
                    ref={(element) => { imageScrollRefs.current[item.id] = element; }}
                    className="car-image-scroll flex h-full w-full snap-x snap-mandatory overflow-x-auto"
                  >
                    {item.imageUrls.map((url, index) => (
                      <div key={`${url}-${index}`} className="h-full w-full shrink-0 snap-center">
                        <a href={url} target="_blank" rel="noreferrer" className="block h-full w-full">
                          <img src={url} alt={`${item.customerName} follow-up image ${index + 1}`} referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                        </a>
                      </div>
                    ))}
                  </div>
                  {item.imageUrls.length > 1 && (
                    <>
                      <button type="button" onClick={() => scrollFollowUpImages(item.id, -1)} aria-label={`Previous image of ${item.customerName}`}
                        className="absolute left-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm transition-colors hover:bg-black/85">
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <button type="button" onClick={() => scrollFollowUpImages(item.id, 1)} aria-label={`Next image of ${item.customerName}`}
                        className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm transition-colors hover:bg-black/85">
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </>
                  )}
                </div>
              )}
              <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
                <div><span style={{ color: 'var(--site-muted)' }}>Registration: </span><span className="font-mono-tabular">{item.registration || '—'}</span></div>
                <div><span style={{ color: 'var(--site-muted)' }}>Buyer / Dealer Place: </span><span>{item.customerPlace || '—'}</span></div>
                <div className="col-span-2"><span style={{ color: 'var(--site-muted)' }}>Buyer / Dealer Name: </span><span className="font-semibold">{item.customerName}</span></div>
                <div className="col-span-2"><span style={{ color: 'var(--site-muted)' }}>Buyer / Dealer Number: </span><span className="font-mono-tabular">{item.customerNumber}</span></div>
                <div className="col-span-2"><span style={{ color: 'var(--site-muted)' }}>Seller / Dealer Name: </span><span className="font-semibold">{item.salerName || '—'}</span></div>
                <div className="col-span-2"><span style={{ color: 'var(--site-muted)' }}>Seller / Dealer Number: </span><span className="font-mono-tabular">{item.salerNumber || '—'}</span></div>
                <div className="col-span-2"><span style={{ color: 'var(--site-muted)' }}>Seller / Dealer Place: </span><span>{item.salerPlace || '—'}</span></div>
              </div>
              {item.notes && <p className="text-[11px] whitespace-pre-line" style={{ color: 'var(--site-muted)' }}>Notes: {item.notes}</p>}
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => startEdit(item)} disabled={!canEdit} aria-label={`Edit ${item.customerName}`}
                  className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-[11px] font-semibold disabled:opacity-40"
                  style={{ borderColor: 'var(--site-border)', color: 'var(--site-text)' }}>
                  <Pencil className="h-3 w-3" />Edit
                </button>
                <button type="button" onClick={() => void handleDelete(item)} disabled={!canDelete} aria-label={`Delete ${item.customerName}`}
                  className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-[11px] font-semibold disabled:opacity-40"
                  style={{ borderColor: 'var(--site-border)', color: '#f87171' }}>
                  <Trash2 className="h-3 w-3" />Delete
                </button>
              </div>
            </div>
          ))
        )}
      </div>
      <div className="rounded-2xl border overflow-hidden" style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-border)' }}>
        <Pagination currentPage={page} totalItems={rows.length} pageSize={10} onPageChange={setPage} />
      </div>
    </div>
  );
}
