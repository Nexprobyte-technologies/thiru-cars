import React, { useEffect, useMemo, useState } from 'react';
import { Download, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { apiRequest } from '../../lib/api.ts';
import { formatAmountLikeInput, formatBudgetLabel, formatDateOnly, formatRelativeTime, normalizeAmountInput } from '../../lib/format.ts';
import { Pagination, paginate } from '../ui/Pagination.tsx';
import { PREFERRED_FUEL_OPTIONS, TRANSMISSION_OPTIONS } from '../../lib/enquiryOptions.ts';
import { focusNextFieldOnEnter } from '../../lib/formNavigation.ts';
import type { Enquiry, EnquiryStatus, UserAccount } from '../../../shared/types.ts';

const CREATE_STATUS_LIST: EnquiryStatus[] = ['Just Enquiry', 'Enquiry', 'OLX enquiry', 'Hot'];
const FILTER_STATUS_LIST: EnquiryStatus[] = ['No Response', 'Just Enquiry', 'Enquiry', 'Hot'];
type EnquiryStatusFilter = 'All' | EnquiryStatus;
const TODAY_ISO = () => new Date().toISOString().slice(0, 10);

type BudgetBand = 'all' | '1-5' | '5-10' | '10-15' | '15plus';

const budgetToLakhs = (value?: string): number | null => {
  if (!value) return null;
  const raw = value.toLowerCase().replace(/,/g, '').trim();
  const m = raw.match(/(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n)) return null;
  if (raw.includes('cr')) return n * 100;
  if (raw.includes('lakh') || raw.includes('lac') || /\bl\b/.test(raw)) return n;
  // Plain numbers: treat >= 1000 as rupees, else assume lakhs
  if (n >= 1000) return n / 100000;
  return n;
};

const matchesBudgetBand = (budget: string | undefined, band: BudgetBand): boolean => {
  if (band === 'all') return true;
  const lakhs = budgetToLakhs(budget);
  if (lakhs === null) return false;
  if (band === '1-5') return lakhs >= 1 && lakhs <= 5;
  if (band === '5-10') return lakhs > 5 && lakhs <= 10;
  if (band === '10-15') return lakhs > 10 && lakhs <= 15;
  if (band === '15plus') return lakhs > 15;
  return true;
};

export function EnquiriesPanel({
  staffMembers,
  section = 'all',
}: {
  staffMembers: UserAccount[];
  section?: 'all' | 'office' | 'olx';
}) {
  const showOfficeSection = section === 'all' || section === 'office';
  const showOlxSection = section === 'all' || section === 'olx';
  const { enquiries, vehicles, token, user, pushToast, refreshProtected } = useApp();
  const isAdmin = user?.role === 'admin';
  const [officeNameSearch, setOfficeNameSearch] = useState('');
  const [officePhoneSearch, setOfficePhoneSearch] = useState('');
  const [officeLocationSearch, setOfficeLocationSearch] = useState('');
  const [officeVehicleSearch, setOfficeVehicleSearch] = useState('');
  const [officeBudgetBand, setOfficeBudgetBand] = useState<BudgetBand>('all');
  const [olxNameSearch, setOlxNameSearch] = useState('');
  const [olxPhoneSearch, setOlxPhoneSearch] = useState('');
  const [olxLocationSearch, setOlxLocationSearch] = useState('');
  const [olxVehicleSearch, setOlxVehicleSearch] = useState('');
  const [olxBudgetBand, setOlxBudgetBand] = useState<BudgetBand>('all');
  const [olxStatusFilter, setOlxStatusFilter] = useState<EnquiryStatusFilter>('All');
  const [officePage, setOfficePage] = useState(1);
  const [olxPage, setOlxPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEnquiry, setEditingEnquiry] = useState<Enquiry | null>(null);
  const [editCategory, setEditCategory] = useState<'office' | 'olx'>('office');
  const [editSaving, setEditSaving] = useState(false);

  const [newForm, setNewForm] = useState({
    customerName: '',
    phone: '',
    email: '',
    vehicleId: '',
    budget: '',
    location: '',
    date: TODAY_ISO(),
    olxId: '',
    preferredFuel: 'Any Fuel',
    transmission: 'Any Transmission',
    status: 'Just Enquiry' as EnquiryStatus,
    message: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [editForm, setEditForm] = useState({
    customerName: '',
    phone: '',
    vehicleLabel: '',
    budget: '',
    location: '',
    date: '',
    olxId: '',
    preferredFuel: 'Any Fuel',
    transmission: 'Any Transmission',
    message: '',
    notes: '',
    status: 'Just Enquiry' as EnquiryStatus,
  });

  // Section 1: Office added enquiries (no OLX ID)
  const officeEnquiries = useMemo(() => {
    const name = officeNameSearch.trim().toLowerCase();
    const phone = officePhoneSearch.replace(/[^0-9]/g, '');
    const location = officeLocationSearch.trim().toLowerCase();
    const vehicle = officeVehicleSearch.trim().toLowerCase();
    return enquiries.filter((e) => {
      if (e.olxId) return false;
      if (name && !e.customerName.toLowerCase().includes(name)) return false;
      if (phone && !e.phone.replace(/[^0-9]/g, '').includes(phone)) return false;
      if (location && !(e.location || '').toLowerCase().includes(location)) return false;
      if (vehicle && !(e.vehicleLabel || '').toLowerCase().includes(vehicle)) return false;
      if (!matchesBudgetBand(e.budget, officeBudgetBand)) return false;
      return true;
    });
  }, [enquiries, officeNameSearch, officePhoneSearch, officeLocationSearch, officeVehicleSearch, officeBudgetBand]);

  // Section 2: OLX added enquiries (has OLX ID)
  const olxEnquiries = useMemo(() => {
    const name = olxNameSearch.trim().toLowerCase();
    const phone = olxPhoneSearch.replace(/[^0-9]/g, '');
    const location = olxLocationSearch.trim().toLowerCase();
    const vehicle = olxVehicleSearch.trim().toLowerCase();
    return enquiries.filter((e) => {
      if (!e.olxId) return false;
      if (olxStatusFilter !== 'All' && e.status !== olxStatusFilter) return false;
      if (name && !e.customerName.toLowerCase().includes(name)) return false;
      if (phone && !e.phone.replace(/[^0-9]/g, '').includes(phone)) return false;
      if (location && !(e.location || '').toLowerCase().includes(location)) return false;
      if (vehicle && !(e.vehicleLabel || '').toLowerCase().includes(vehicle)) return false;
      if (!matchesBudgetBand(e.budget, olxBudgetBand)) return false;
      return true;
    });
  }, [enquiries, olxNameSearch, olxPhoneSearch, olxLocationSearch, olxVehicleSearch, olxBudgetBand, olxStatusFilter]);

  const visibleEnquiries = useMemo(
    () => [...officeEnquiries, ...olxEnquiries],
    [officeEnquiries, olxEnquiries]
  );

  useEffect(() => {
    setOfficePage(1);
  }, [officeNameSearch, officePhoneSearch, officeLocationSearch, officeVehicleSearch, officeBudgetBand]);

  useEffect(() => {
    setOlxPage(1);
  }, [olxNameSearch, olxPhoneSearch, olxLocationSearch, olxVehicleSearch, olxBudgetBand, olxStatusFilter]);

  useEffect(() => {
    const max = Math.max(1, Math.ceil(officeEnquiries.length / 10));
    if (officePage > max) setOfficePage(max);
  }, [officeEnquiries.length, officePage]);

  useEffect(() => {
    const max = Math.max(1, Math.ceil(olxEnquiries.length / 10));
    if (olxPage > max) setOlxPage(max);
  }, [olxEnquiries.length, olxPage]);

  const officePaged = useMemo(() => paginate(officeEnquiries, officePage, 10), [officeEnquiries, officePage]);
  const olxPaged = useMemo(() => paginate(olxEnquiries, olxPage, 10), [olxEnquiries, olxPage]);

  const handleUpdate = async (id: string, patch: { status?: EnquiryStatus; assignedStaffId?: string; notes?: string }) => {
    if (!token) return;
    try {
      await apiRequest(`/api/enquiries/${id}`, {
        method: 'PATCH',
        body: patch,
        token,
      });
    } catch (err: unknown) {
      pushToast({
        title: 'Update Error',
        message: err instanceof Error ? err.message : 'Unable to update enquiry',
        type: 'system',
      });
    }
  };

  const handleDelete = async (enq: Enquiry) => {
    if (!token || !isAdmin) return;
    if (!window.confirm(`Delete ${enq.customerName}'s enquiry? This cannot be undone.`)) return;
    try {
      await apiRequest(`/api/enquiries/${enq.id}`, { method: 'DELETE', token });
      await refreshProtected();
      pushToast({ title: 'Enquiry Deleted', message: `${enq.customerName}'s enquiry was removed.`, type: 'enquiry' });
    } catch (err: unknown) {
      pushToast({
        title: 'Delete Failed',
        message: err instanceof Error ? err.message : 'Unable to delete enquiry',
        type: 'system',
      });
    }
  };

  const handleCreateWalkIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setSubmitting(true);
    try {
      const selected = vehicles.find((v) => v.id === newForm.vehicleId);
      await apiRequest<{ enquiry: Enquiry }>('/api/enquiries', {
        method: 'POST',
        body: {
          vehicleId: selected?.id,
          vehicleLabel: selected ? `${selected.brand} ${selected.model} (${selected.year})` : 'General Showroom Enquiry',
          customerName: newForm.customerName,
          phone: newForm.phone,
          email: newForm.email,
          budget: newForm.budget,
          location: newForm.location,
          date: newForm.date,
          olxId: newForm.status === 'OLX enquiry' ? newForm.olxId : '',
          preferredFuel: newForm.preferredFuel === 'Any Fuel' ? '' : newForm.preferredFuel,
          transmission:
            newForm.transmission === 'Any Transmission' ? '' : newForm.transmission,
          status: newForm.status,
          message: newForm.message,
          source: 'staff',
        },
        token,
      });
      setModalOpen(false);
      setNewForm({
        customerName: '',
        phone: '',
        email: '',
        vehicleId: '',
        budget: '',
        location: '',
        date: TODAY_ISO(),
        olxId: '',
        preferredFuel: 'Any Fuel',
        transmission: 'Any Transmission',
        status: 'Just Enquiry',
        message: '',
      });
      pushToast({ title: 'Lead Logged', message: 'Walk-in / phone enquiry added.', type: 'enquiry' });
    } catch (err: unknown) {
      pushToast({
        title: 'Error',
        message: err instanceof Error ? err.message : 'Unable to add enquiry',
        type: 'system',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const openEdit = (enquiry: Enquiry) => {
    setEditingEnquiry(enquiry);
    setEditCategory(enquiry.olxId || enquiry.status === 'OLX enquiry' ? 'olx' : 'office');
    setEditForm({
      customerName: enquiry.customerName,
      phone: enquiry.phone,
      vehicleLabel: enquiry.vehicleLabel,
      budget: enquiry.budget || '',
      location: enquiry.location || '',
      date: enquiry.date || TODAY_ISO(),
      olxId: enquiry.olxId || '',
      preferredFuel: enquiry.preferredFuel || 'Any Fuel',
      transmission: enquiry.transmission || 'Any Transmission',
      message: enquiry.message,
      notes: enquiry.notes || '',
      status: enquiry.status,
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !editingEnquiry) return;
    const editIsOlx =
      editCategory === 'olx' ||
      editForm.status === 'OLX enquiry' ||
      Boolean(editForm.olxId.trim());
    if (editIsOlx && !editForm.olxId.trim()) {
      pushToast({ title: 'Missing OLX ID', message: 'Enter OLX ID for OLX enquiries.', type: 'system' });
      return;
    }
    setEditSaving(true);
    try {
      await apiRequest(`/api/enquiries/${editingEnquiry.id}`, {
        method: 'PATCH',
        body: {
          customerName: editForm.customerName,
          phone: editForm.phone,
          vehicleId: '',
          vehicleLabel: editForm.vehicleLabel.trim() || 'Custom Vehicle Request',
          budget: editForm.budget,
          location: editForm.location,
          date: editForm.date,
          olxId: editIsOlx ? editForm.olxId.trim() : '',
          preferredFuel: editForm.preferredFuel === 'Any Fuel' ? '' : editForm.preferredFuel,
          transmission:
            editForm.transmission === 'Any Transmission' ? '' : editForm.transmission,
          message: editForm.message,
          notes: editForm.notes,
          status: editForm.status,
        },
        token,
      });
      await refreshProtected();
      setEditingEnquiry(null);
      pushToast({ title: 'Enquiry Updated', message: `${editForm.customerName}'s enquiry was saved.`, type: 'enquiry' });
    } catch (err: unknown) {
      pushToast({
        title: 'Update Error',
        message: err instanceof Error ? err.message : 'Unable to update enquiry',
        type: 'system',
      });
    } finally {
      setEditSaving(false);
    }
  };

  const exportCsv = () => {
    const rows = [
      ['ID', 'Customer', 'Phone', 'Email', 'Vehicle', 'Budget', 'Location', 'Date', 'OLX ID', 'Preferred Fuel', 'Transmission', 'Status', 'Source', 'Assigned', 'Created'],
      ...visibleEnquiries.map((e) => [
        e.id,
        e.customerName,
        e.phone,
        e.email || '',
        e.vehicleLabel,
        e.budget || '',
        e.location || '',
        e.date || '',
        e.olxId || '',
        e.preferredFuel || '',
        e.transmission || '',
        e.status,
        e.source,
        e.assignedStaffName || 'Unassigned',
        e.createdAt,
      ]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `enquiries-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderSearchInputs = (
    name: string,
    onName: (value: string) => void,
    phone: string,
    onPhone: (value: string) => void,
    location: string,
    onLocation: (value: string) => void,
    vehicle: string,
    onVehicle: (value: string) => void,
    budgetBand: BudgetBand,
    onBudgetBand: (value: BudgetBand) => void
  ) => (
    <>
      {[
        { value: name, onChange: onName, placeholder: 'Customer name', type: 'text' },
        { value: phone, onChange: onPhone, placeholder: 'Phone number', type: 'tel' },
        { value: location, onChange: onLocation, placeholder: 'Location', type: 'text' },
        { value: vehicle, onChange: onVehicle, placeholder: 'Vehicle name', type: 'text' },
      ].map((field) => (
        <div key={field.placeholder} className="relative w-40">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2" style={{ color: 'var(--site-muted)' }} />
          <input
            type={field.type}
            value={field.value}
            onChange={(e) => field.onChange(e.target.value)}
            placeholder={field.placeholder}
            className="w-full rounded-xl border py-2 pl-8 pr-3 text-xs outline-none"
            style={{
              backgroundColor: 'var(--site-surface)',
              borderColor: 'var(--site-border)',
              color: 'var(--site-text)',
            }}
          />
        </div>
      ))}
      <select
        aria-label="Filter by budget"
        value={budgetBand}
        onChange={(e) => onBudgetBand(e.target.value as BudgetBand)}
        className="rounded-xl border px-3 py-2 text-xs font-semibold outline-none"
        style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-border)', color: 'var(--site-text)' }}
      >
        <option value="all">Budget (All)</option>
        <option value="1-5">1–5 Lakhs</option>
        <option value="5-10">5–10 Lakhs</option>
        <option value="10-15">10–15 Lakhs</option>
        <option value="15plus">15 Lakhs Above</option>
      </select>
    </>
  );

  const renderStatusFilter = (
    value: EnquiryStatusFilter,
    onChange: (next: EnquiryStatusFilter) => void
  ) => (
    <div
      className="flex flex-wrap items-center gap-1 rounded-xl border p-1"
      style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-border)' }}
    >
      <button
        type="button"
        onClick={() => onChange('All')}
        className="rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap"
        style={
          value === 'All'
            ? { backgroundColor: 'var(--site-accent)', color: 'var(--site-accent-contrast)' }
            : { color: 'var(--site-muted)' }
        }
      >
        All
      </button>
      <select
        aria-label="Filter by status"
        value={value === 'All' ? '' : value}
        onChange={(e) => onChange(e.target.value ? (e.target.value as EnquiryStatus) : 'All')}
        className="rounded-lg px-2.5 py-1.5 text-xs font-semibold outline-none"
        style={{
          backgroundColor: 'transparent',
          borderColor: 'transparent',
          color: value === 'All' ? 'var(--site-muted)' : 'var(--site-accent-bright)',
        }}
      >
        <option value="">Status</option>
        {FILTER_STATUS_LIST.map((status) => (
          <option key={status} value={status}>
            {status}
          </option>
        ))}
      </select>
    </div>
  );

  const renderEnquiryCard = (enq: Enquiry) => (
    <div
      key={enq.id}
      className="rounded-2xl border p-4 sm:p-5"
      style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-border)' }}
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-1.5">
          {/* Date is always the first field shown on the card */}
          <div className="flex flex-wrap items-center gap-2 text-[11px]" style={{ color: 'var(--site-muted)' }}>
            <span className="font-semibold" style={{ color: 'var(--site-accent-bright)' }}>
              Date: {formatDateOnly(enq.date)}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Status: <strong style={{ color: 'var(--site-text)' }}>{enq.status}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>{formatRelativeTime(enq.createdAt)}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-display text-base font-semibold">{enq.customerName}</span>
            <span aria-hidden="true" style={{ color: 'var(--site-muted)' }}>·</span>
            <span className="font-mono-tabular" style={{ color: 'var(--site-accent-bright)' }}>
              {enq.phone}
            </span>
            {enq.email && (
              <>
                <span aria-hidden="true" style={{ color: 'var(--site-muted)' }}>·</span>
                <span style={{ color: 'var(--site-muted)' }}>{enq.email}</span>
              </>
            )}
          </div>

          {/* OLX enquiries: OLX ID is shown beneath the customer name */}
          {enq.olxId && (
            <p className="text-[11px]" style={{ color: 'var(--site-muted)' }}>
              OLX ID:{' '}
              <span className="font-mono-tabular font-semibold" style={{ color: 'var(--site-accent-bright)' }}>
                {enq.olxId}
              </span>
            </p>
          )}

          <p className="text-xs font-medium" style={{ color: 'var(--site-accent-bright)' }}>
            {enq.vehicleLabel}
            {enq.budget && <span> · Budget {formatBudgetLabel(enq.budget)}</span>}
            <span> · Source: {enq.source}</span>
          </p>
          {(enq.location || enq.preferredFuel || enq.transmission) && (
            <div className="flex flex-wrap items-center gap-2 text-[11px]" style={{ color: 'var(--site-muted)' }}>
              {enq.location && <span>Location: {enq.location}</span>}
              {enq.preferredFuel && <span>Preferred Fuel: {enq.preferredFuel}</span>}
              {enq.transmission && <span>Transmission: {enq.transmission}</span>}
            </div>
          )}
          <p className="text-sm leading-relaxed" style={{ color: 'var(--site-text)' }}>
            {enq.message}
          </p>
          {enq.notes && (
            <p className="text-xs italic" style={{ color: 'var(--site-muted)' }}>
              Advisor note: {enq.notes}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            aria-label={`Assign staff for ${enq.customerName}`}
            value={enq.assignedStaffId || ''}
            onChange={(e) => void handleUpdate(enq.id, { assignedStaffId: e.target.value })}
            className="rounded-xl border px-3 py-2 text-xs outline-none"
            style={{
              backgroundColor: 'var(--site-bg)',
              borderColor: 'var(--site-border)',
              color: 'var(--site-text)',
            }}
          >
            <option value="">Unassigned</option>
            {staffMembers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.staffCode || s.role})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => openEdit(enq)}
            className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-semibold"
            style={{ borderColor: 'var(--site-border)', color: 'var(--site-text)' }}
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => void handleDelete(enq)}
              aria-label={`Delete enquiry for ${enq.customerName}`}
              className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-semibold"
              style={{ borderColor: 'var(--site-border)', color: '#f87171' }}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap"
            style={{
              backgroundColor: 'var(--site-surface)',
              borderColor: 'var(--site-border)',
              color: 'var(--site-text)',
            }}
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold whitespace-nowrap"
            style={{ backgroundColor: 'var(--site-accent)', color: 'var(--site-accent-contrast)' }}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Log Walk-in Lead</span>
          </button>
        </div>
      </div>

      {showOfficeSection && (
      <section id="office-add-enquiry" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold" style={{ color: 'var(--site-text)' }}>
            Office Add Enquiry ({officeEnquiries.length})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            {renderSearchInputs(
              officeNameSearch, setOfficeNameSearch,
              officePhoneSearch, setOfficePhoneSearch,
              officeLocationSearch, setOfficeLocationSearch,
              officeVehicleSearch, setOfficeVehicleSearch,
              officeBudgetBand, setOfficeBudgetBand
            )}
            <button
              type="button"
              onClick={() => {
                setOfficeNameSearch('');
                setOfficePhoneSearch('');
                setOfficeLocationSearch('');
                setOfficeVehicleSearch('');
                setOfficeBudgetBand('all');
              }}
              className="rounded-xl border px-3 py-2 text-xs font-semibold whitespace-nowrap"
              style={{
                backgroundColor: 'var(--site-surface)',
                borderColor: 'var(--site-border)',
                color: 'var(--site-muted)',
              }}
            >
              All
            </button>
          </div>
        </div>
        {officeEnquiries.length === 0 ? (
          <div
            className="rounded-2xl border p-10 text-center text-sm"
            style={{
              backgroundColor: 'var(--site-surface)',
              borderColor: 'var(--site-border)',
              color: 'var(--site-muted)',
            }}
          >
            No office enquiries match the active filter.
          </div>
        ) : (
          <div
            className="overflow-hidden rounded-2xl border"
            style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-border)' }}
          >
            <div className="space-y-3 p-4">
              {officePaged.map(renderEnquiryCard)}
            </div>
            <Pagination currentPage={officePage} totalItems={officeEnquiries.length} pageSize={10} onPageChange={setOfficePage} />
          </div>
        )}
      </section>
      )}

      {showOlxSection && (
      <section id="olx-add-enquiry" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold" style={{ color: 'var(--site-text)' }}>
            OLX Add Enquiry ({olxEnquiries.length})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            {renderSearchInputs(
              olxNameSearch, setOlxNameSearch,
              olxPhoneSearch, setOlxPhoneSearch,
              olxLocationSearch, setOlxLocationSearch,
              olxVehicleSearch, setOlxVehicleSearch,
              olxBudgetBand, setOlxBudgetBand
            )}
            {renderStatusFilter(olxStatusFilter, setOlxStatusFilter)}
          </div>
        </div>
        {olxEnquiries.length === 0 ? (
          <div
            className="rounded-2xl border p-10 text-center text-sm"
            style={{
              backgroundColor: 'var(--site-surface)',
              borderColor: 'var(--site-border)',
              color: 'var(--site-muted)',
            }}
          >
            No OLX enquiries match the active filter.
          </div>
        ) : (
          <div
            className="overflow-hidden rounded-2xl border"
            style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-border)' }}
          >
            <div className="space-y-3 p-4">
              {olxPaged.map(renderEnquiryCard)}
            </div>
            <Pagination currentPage={olxPage} totalItems={olxEnquiries.length} pageSize={10} onPageChange={setOlxPage} />
          </div>
        )}
      </section>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm" role="dialog" aria-modal="true">
          <div
            className="w-full max-w-md rounded-2xl border p-6 shadow-2xl"
            style={{
              backgroundColor: 'var(--site-surface)',
              borderColor: 'var(--site-border)',
              color: 'var(--site-text)',
            }}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">Log Showroom / Phone Lead</h3>
              <button type="button" onClick={() => setModalOpen(false)} aria-label="Close" style={{ color: 'var(--site-muted)' }}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCreateWalkIn} onKeyDown={focusNextFieldOnEnter} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Dealer / Customer Name</label>
                <input
                  required={newForm.status !== 'OLX enquiry'}
                  value={newForm.customerName}
                  onChange={(e) => setNewForm({ ...newForm, customerName: e.target.value })}
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                />
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Phone</label>
                <input
                  value={newForm.phone}
                  onChange={(e) => setNewForm({ ...newForm, phone: e.target.value })}
                  placeholder="Optional"
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                />
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Requirements Vehicle</label>
                <select
                  value={newForm.vehicleId}
                  onChange={(e) => setNewForm({ ...newForm, vehicleId: e.target.value })}
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                >
                  <option value="">General Showroom Consultation</option>
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.brand} {v.model} ({v.year}) · {v.reg}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Dealer / Customer Location</label>
                  <input
                    value={newForm.location}
                    onChange={(e) => setNewForm({ ...newForm, location: e.target.value })}
                    placeholder="e.g. Trichy"
                    className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                    style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                  />
                </div>
                <div>
                  <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Date</label>
                  <input
                    type="date"
                    value={newForm.date}
                    onChange={(e) => setNewForm({ ...newForm, date: e.target.value })}
                    className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                    style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                  />
                </div>
                <div>
                  <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Status</label>
                  <select
                    value={newForm.status}
                    onChange={(e) => {
                      const nextStatus = e.target.value as EnquiryStatus;
                      setNewForm({ ...newForm, status: nextStatus, olxId: nextStatus === 'OLX enquiry' ? newForm.olxId : '' });
                    }}
                    className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                    style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                  >
                    {CREATE_STATUS_LIST.map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </div>
                {newForm.status === 'OLX enquiry' && (
                  <div>
                    <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>OLX ID</label>
                    <input
                      required
                      value={newForm.olxId}
                      onChange={(e) => setNewForm({ ...newForm, olxId: e.target.value })}
                      placeholder="e.g. OLX-123456"
                      className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                      style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Preferred Fuel</label>
                  <select
                    value={newForm.preferredFuel}
                    onChange={(e) => setNewForm({ ...newForm, preferredFuel: e.target.value })}
                    className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                    style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                  >
                    {PREFERRED_FUEL_OPTIONS.map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Transmission</label>
                  <select
                    value={newForm.transmission}
                    onChange={(e) => setNewForm({ ...newForm, transmission: e.target.value })}
                    className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                    style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                  >
                    {TRANSMISSION_OPTIONS.map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Notes</label>
                <textarea
                  rows={3}
                  value={newForm.message}
                  onChange={(e) => setNewForm({ ...newForm, message: e.target.value })}
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none resize-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl px-4 py-2.5 text-xs font-semibold"
                style={{ backgroundColor: 'var(--site-accent)', color: 'var(--site-accent-contrast)' }}
              >
                {submitting ? 'Saving…' : 'Save Lead'}
              </button>
            </form>
          </div>
        </div>
      )}

      {editingEnquiry && (() => {
        const editIsOlx =
          editCategory === 'olx' ||
          editForm.status === 'OLX enquiry' ||
          Boolean(editForm.olxId.trim());
        const editStatusOptions = Array.from(
          new Set<EnquiryStatus>([...FILTER_STATUS_LIST, editForm.status])
        );
        return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm" role="dialog" aria-modal="true">
          <div
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border p-6 shadow-2xl"
            style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-border)', color: 'var(--site-text)' }}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">Edit Enquiry</h3>
              <button type="button" onClick={() => setEditingEnquiry(null)} aria-label="Close" style={{ color: 'var(--site-muted)' }}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} onKeyDown={focusNextFieldOnEnter} className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Date</label>
                <input type="date" value={editForm.date} onChange={(e) => setEditForm({ ...editForm, date: e.target.value })} className="w-full rounded-xl border px-3 py-2 text-xs outline-none" style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }} />
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Phone</label>
                <input value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} placeholder="Optional" className="w-full rounded-xl border px-3 py-2 text-xs outline-none" style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }} />
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>
                  {editIsOlx ? 'Customer Name' : 'Dealer / Customer Name'}
                </label>
                <input required={!editIsOlx} value={editForm.customerName} onChange={(e) => setEditForm({ ...editForm, customerName: e.target.value })} className="w-full rounded-xl border px-3 py-2 text-xs outline-none" style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }} />
              </div>
              {editIsOlx && (
                <div>
                  <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>OLX ID</label>
                  <input required value={editForm.olxId} onChange={(e) => setEditForm({ ...editForm, olxId: e.target.value })} className="w-full rounded-xl border px-3 py-2 text-xs outline-none" style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }} />
                </div>
              )}
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>
                  {editIsOlx ? 'Customer Location' : 'Dealer / Customer Location'}
                </label>
                <input value={editForm.location} onChange={(e) => setEditForm({ ...editForm, location: e.target.value })} className="w-full rounded-xl border px-3 py-2 text-xs outline-none" style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }} />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>
                  {editIsOlx ? 'Vehicle Interested' : 'Requirements Vehicle'}
                </label>
                <input value={editForm.vehicleLabel} onChange={(e) => setEditForm({ ...editForm, vehicleLabel: e.target.value })} placeholder="Type vehicle / model" className="w-full rounded-xl border px-3 py-2 text-xs outline-none" style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }} />
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Budget</label>
                <div className="relative">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={formatAmountLikeInput(editForm.budget)}
                    onChange={(e) => setEditForm({ ...editForm, budget: normalizeAmountInput(e.target.value) })}
                    placeholder="10,00,000"
                    className="w-full rounded-xl border px-3 py-2 pr-8 text-xs font-mono-tabular outline-none"
                    style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs" style={{ color: 'var(--site-muted)' }}>
                    /-
                  </span>
                </div>
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Status</label>
                <select
                  value={editForm.status}
                  onChange={(e) => setEditForm({ ...editForm, status: e.target.value as EnquiryStatus })}
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                >
                  {editStatusOptions.map((status) => (
                    <option key={status} value={status}>{status}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Preferred Fuel</label>
                <select
                  value={editForm.preferredFuel}
                  onChange={(e) => setEditForm({ ...editForm, preferredFuel: e.target.value })}
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                >
                  {PREFERRED_FUEL_OPTIONS.map((option) => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Transmission</label>
                <select
                  value={editForm.transmission}
                  onChange={(e) => setEditForm({ ...editForm, transmission: e.target.value })}
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                >
                  {TRANSMISSION_OPTIONS.map((option) => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Notes</label>
                <textarea rows={3} value={editForm.message} onChange={(e) => setEditForm({ ...editForm, message: e.target.value })} className="w-full resize-none rounded-xl border px-3 py-2 text-xs outline-none" style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }} />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setEditingEnquiry(null)} className="rounded-xl border px-4 py-2 text-xs font-semibold" style={{ borderColor: 'var(--site-border)' }}>Cancel</button>
                <button type="submit" disabled={editSaving} className="rounded-xl px-5 py-2 text-xs font-semibold" style={{ backgroundColor: 'var(--site-accent)', color: 'var(--site-accent-contrast)' }}>{editSaving ? 'Saving…' : 'Save Changes'}</button>
              </div>
            </form>
          </div>
        </div>
        );
      })()}
    </div>
  );
}
