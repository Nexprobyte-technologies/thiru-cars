import React, { useEffect, useMemo, useState } from 'react';
import { Copy, ImagePlus, Pencil, Plus, Search, SlidersHorizontal, Trash2, Users, X } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { apiRequest, uploadVehicleImages } from '../../lib/api.ts';
import {
  formatDateOnly,
  formatIndianAmountInput,
  formatInrAmount,
  formatInrLakhs,
  formatKm,
  normalizeAmountInput,
} from '../../lib/format.ts';
import { Pagination, paginate } from '../ui/Pagination.tsx';
import { VehicleThumbnail } from '../ui/VehicleThumbnail.tsx';
import {
  DEFAULT_VEHICLE_YEAR,
  INSURANCE_STATUS_OPTIONS,
  OWNER_OPTIONS,
  TYRE_CONDITION_OPTIONS,
} from '../../lib/vehicleOptions.ts';
import {
  getVehicleImages,
  getOlxCopyBoardType,
  hasEvBoardFields,
  hasTboardBoardFields,
  isDealerLeadBoardType,
  isOlxBoardType,
  isPremiumBoardType,
  MAX_VEHICLE_IMAGES,
  type Vehicle,
  type VehicleBoardType,
} from '../../../shared/types.ts';

const ADD_CAR_CATEGORIES: Array<{
  label: string;
  hint: string;
  options: Array<{ label: string; hint: string; boardType: VehicleBoardType }>;
}> = [
  {
    label: 'Customer Profile Stocks',
    hint: 'Regular showroom / customer stock',
    options: [
      { label: 'Standard', hint: 'Regular customer car listing', boardType: '' },
      { label: 'Premium', hint: 'Premium customer car listing', boardType: 'Premium' },
      { label: 'EV', hint: 'Electric vehicle listing', boardType: 'EV' },
      { label: 'Tboard', hint: 'Tboard vehicle listing', boardType: 'Tboard Vehicles' },
    ],
  },
  {
    label: 'OLX Stocks',
    hint: 'Stock sourced from OLX',
    options: [
      { label: 'Standard', hint: 'Regular OLX stock listing', boardType: 'OLX Stock' },
      { label: 'Premium', hint: 'Premium OLX stock listing', boardType: 'OLX Stock Premium' },
      { label: 'EV', hint: 'OLX stock with EV fields', boardType: 'OLX Stock EV' },
      { label: 'Tboard', hint: 'OLX stock with Tboard fields', boardType: 'OLX Stock Tboard' },
    ],
  },
  {
    label: 'Dealer Profile Leads',
    hint: 'Dealer profile lead listing',
    options: [
      { label: 'Standard', hint: 'Regular dealer lead listing', boardType: 'Dealer Profile Lead' },
      { label: 'Premium', hint: 'Premium dealer lead listing', boardType: 'Dealer Profile Lead Premium' },
      { label: 'EV', hint: 'Dealer lead listing with EV fields', boardType: 'Dealer Profile Lead EV' },
      { label: 'Tboard', hint: 'Dealer lead listing with Tboard fields', boardType: 'Dealer Profile Lead Tboard' },
    ],
  },
];

const getAddCarCategoryLabel = (boardType: VehicleBoardType): string => {
  for (const category of ADD_CAR_CATEGORIES) {
    const option = category.options.find((item) => item.boardType === boardType);
    if (option) return `${category.label} · ${option.label}`;
  }
  if (boardType === 'Non Tboard Vehicles') return 'Customer Profile Stocks · Non Tboard';
  return 'Customer Profile Stocks · Standard';
};
const TODAY_ISO = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};
const IMAGE_PRESETS = [
  { label: 'Flagship SUV Studio', url: '/src/assets/images/vehicle_suv_flagship_1795250937139.jpg' },
  { label: 'Silver Crossover Studio', url: '/src/assets/images/vehicle_crossover_silver_1795250937315.jpg' },
  { label: 'Crimson EV / Sport Studio', url: '/src/assets/images/vehicle_electric_crimson_1795250939150.jpg' },
];

interface InventoryPanelProps {
  initialAction?: 'create' | null;
  initialEditVehicle?: Vehicle | null;
  onClearInitial?: () => void;
  section?: 'all' | 'customer' | 'olx' | 'dealer-leads';
}

export function InventoryPanel({
  initialAction,
  initialEditVehicle,
  onClearInitial,
  section = 'all',
}: InventoryPanelProps = {}) {
  const showCustomerSection = section === 'all' || section === 'customer';
  const showOlxSection = section === 'all' || section === 'olx';
  const showDealerSection = section === 'all' || section === 'dealer-leads';
  const { vehicles, user, token, pushToast, refreshProtected } = useApp();
  const [query, setQuery] = useState('');
  const [dealerQuery, setDealerQuery] = useState('');
  const [primaryTab, setPrimaryTab] = useState<'all' | 'premium' | 'ev' | 'tboard' | 'budget'>('all');
  const [budgetBand, setBudgetBand] = useState<'all' | '1-5' | '5-10' | '10-15' | '15plus'>('all');
  const [dealerLeadType, setDealerLeadType] = useState<
    'all' | 'Dealer Profile Lead EV' | 'Dealer Profile Lead Premium' | 'Dealer Profile Lead Tboard'
  >('all');
  const [statusFilter, setStatusFilter] = useState<'All' | Vehicle['status']>('All');
  const [sortBy, setSortBy] = useState<'newest' | 'featured' | 'price-low' | 'price-high' | 'year' | 'km'>('newest');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [brandFilter, setBrandFilter] = useState('all');
  const [fuelFilter, setFuelFilter] = useState('all');
  const [transFilter, setTransFilter] = useState('all');
  const [ownerFilter, setOwnerFilter] = useState('all');
  const [colourFilter, setColourFilter] = useState('all');
  const [yearMin, setYearMin] = useState('all');
  const [yearMax, setYearMax] = useState('all');
  const [minPriceLakhs, setMinPriceLakhs] = useState(0);
  const [maxPriceLakhs, setMaxPriceLakhs] = useState(1000);
  const [kmMax, setKmMax] = useState(200000);
  const [page, setPage] = useState(1);
  const [olxPage, setOlxPage] = useState(1);
  const [dealerPage, setDealerPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [showCategoryChooser, setShowCategoryChooser] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<Vehicle | null>(null);
  const [saving, setSaving] = useState(false);
  const [copyingToOlx, setCopyingToOlx] = useState(false);
  const [bulkCopying, setBulkCopying] = useState(false);
  const [bulkCopyProgress, setBulkCopyProgress] = useState<{ done: number; total: number } | null>(null);
  const [selectedForOlxCopy, setSelectedForOlxCopy] = useState<string[]>([]);
  const [imageUploading, setImageUploading] = useState(false);

  const canAdd = user?.role === 'admin' || user?.permissions.canAddCar;
  const canEdit = user?.role === 'admin' || user?.permissions.canEditCar;
  const canEditPrice = user?.role === 'admin' || user?.permissions.canEditPrice;
  const canDelete = user?.role === 'admin' || user?.permissions.canDeleteCar;

  const [form, setForm] = useState({
    date: TODAY_ISO(),
    brand: '',
    model: '',
    year: DEFAULT_VEHICLE_YEAR,
    variant: '',
    reg: '',
    owner: '1',
    colour: 'White',
    fuel: 'Diesel',
    trans: 'AT',
    km: '',
    price: '',
    finalPrice: '',
    dealer: '',
    dealerNumber: '',
    dealerPlaces: '',
    notes: '',
    phone: '',
    fc: '',
    insurance: '',
    permit: '',
    tyres: '',
    mark: '',
    batteryCapacity: '',
    myOffer: '',
    boardType: '' as VehicleBoardType,
    status: 'Available' as Vehicle['status'],
    featured: false,
    images: [] as string[],
  });

  const brands = useMemo(() => Array.from(new Set(vehicles.map((v) => v.brand))).sort(), [vehicles]);
  const fuels = useMemo(() => Array.from(new Set(vehicles.map((v) => v.fuel))).sort(), [vehicles]);
  const colours = useMemo(() => Array.from(new Set(vehicles.map((v) => v.colour))).sort(), [vehicles]);
  const years = useMemo(() => {
    const yrs = vehicles
      .map((v) => Number(String(v.year).match(/\d{4}/)?.[0] || 0))
      .filter((y) => y > 2000);
    return Array.from(new Set(yrs)).sort((a, b) => a - b);
  }, [vehicles]);

  const searched = useMemo(() => {
    const q = query.trim().toLowerCase();
    const dq = dealerQuery.trim().toLowerCase();
    const list = vehicles.filter((v) => {
      if (statusFilter !== 'All' && v.status !== statusFilter) return false;

      if (brandFilter !== 'all' && v.brand !== brandFilter) return false;
      if (fuelFilter !== 'all' && v.fuel !== fuelFilter) return false;
      if (transFilter !== 'all' && v.trans !== transFilter) return false;
      if (ownerFilter !== 'all' && v.owner !== ownerFilter) return false;
      if (colourFilter !== 'all' && v.colour !== colourFilter) return false;

      const vYear = Number(String(v.year).match(/\d{4}/)?.[0] || 0);
      if (yearMin !== 'all' && vYear < Number(yearMin)) return false;
      if (yearMax !== 'all' && vYear > Number(yearMax)) return false;

      if (v.finalPrice < minPriceLakhs * 100_000) return false;
      if (v.finalPrice > maxPriceLakhs * 100_000) return false;

      const vKm = Number(String(v.km).replace(/[^0-9]/g, '') || 0);
      if (kmMax < 200000 && vKm > kmMax) return false;

      if (q) {
        const hay = `${v.brand} ${v.model} ${v.variant} ${v.reg} ${v.year} ${v.fuel} ${v.colour} ${v.dealer} ${v.dealerType || ''} ${v.dealerNumber || ''} ${v.dealerPlaces || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (dq && !(v.dealer || '').toLowerCase().includes(dq)) return false;
      return true;
    });

    const sorted = [...list];
    if (sortBy === 'newest') {
      sorted.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    } else if (sortBy === 'price-low') {
      sorted.sort((a, b) => a.finalPrice - b.finalPrice);
    } else if (sortBy === 'price-high') {
      sorted.sort((a, b) => b.finalPrice - a.finalPrice);
    } else if (sortBy === 'year') {
      sorted.sort(
        (a, b) =>
          Number(String(b.year).match(/\d{4}/)?.[0] || 0) - Number(String(a.year).match(/\d{4}/)?.[0] || 0)
      );
    } else if (sortBy === 'km') {
      sorted.sort(
        (a, b) =>
          Number(String(a.km).replace(/[^0-9]/g, '') || 999999) -
          Number(String(b.km).replace(/[^0-9]/g, '') || 999999)
      );
    } else {
      sorted.sort((a, b) => Number(b.featured) - Number(a.featured));
    }
    return sorted;
  }, [
    vehicles,
    statusFilter,
    brandFilter,
    fuelFilter,
    transFilter,
    ownerFilter,
    colourFilter,
    yearMin,
    yearMax,
    minPriceLakhs,
    maxPriceLakhs,
    kmMax,
    query,
    dealerQuery,
    sortBy,
  ]);

  const applyPrimaryTab = (list: Vehicle[]): Vehicle[] => {
    if (primaryTab === 'premium')
      return list.filter((v) => isPremiumBoardType(v.boardType));
    if (primaryTab === 'ev') return list.filter((v) => hasEvBoardFields(v.boardType));
    if (primaryTab === 'tboard') return list.filter((v) => hasTboardBoardFields(v.boardType));
    if (primaryTab === 'budget') {
      return list.filter((v) => {
        const lakhs = v.finalPrice / 100000;
        if (budgetBand === '1-5') return lakhs >= 1 && lakhs <= 5;
        if (budgetBand === '5-10') return lakhs > 5 && lakhs <= 10;
        if (budgetBand === '10-15') return lakhs > 10 && lakhs <= 15;
        if (budgetBand === '15plus') return lakhs > 15;
        return true;
      });
    }
    return list;
  };

  // Section 1: Regular cars only (excludes OLX stock and dealer profile leads)
  const regularVehicles = useMemo(
    () =>
      applyPrimaryTab(
        searched.filter(
          (v) => !isOlxBoardType(v.boardType) && !isDealerLeadBoardType(v.boardType)
        )
      ),
    [searched, primaryTab, budgetBand]
  );

  // Section 2: OLX stock cars
  const olxVehicles = useMemo(
    () => applyPrimaryTab(searched.filter((v) => isOlxBoardType(v.boardType))),
    [searched, primaryTab, budgetBand]
  );

  // Section 3: Dealer profile leads cars
  const dealerLeadVehicles = useMemo(() => {
    const list = applyPrimaryTab(searched.filter((v) => isDealerLeadBoardType(v.boardType)));
    return dealerLeadType === 'all' ? list : list.filter((v) => v.boardType === dealerLeadType);
  }, [searched, dealerLeadType, primaryTab, budgetBand]);

  useEffect(() => {
    setPage(1);
    setOlxPage(1);
    setDealerPage(1);
  }, [
    query,
    dealerQuery,
    statusFilter,
    primaryTab,
    budgetBand,
    dealerLeadType,
    sortBy,
    brandFilter,
    fuelFilter,
    transFilter,
    ownerFilter,
    colourFilter,
    yearMin,
    yearMax,
    minPriceLakhs,
    maxPriceLakhs,
    kmMax,
  ]);

  useEffect(() => {
    const max = Math.max(1, Math.ceil(regularVehicles.length / 10));
    if (page > max) setPage(max);
  }, [regularVehicles.length, page]);

  useEffect(() => {
    const max = Math.max(1, Math.ceil(olxVehicles.length / 10));
    if (olxPage > max) setOlxPage(max);
  }, [olxVehicles.length, olxPage]);

  useEffect(() => {
    const max = Math.max(1, Math.ceil(dealerLeadVehicles.length / 10));
    if (dealerPage > max) setDealerPage(max);
  }, [dealerLeadVehicles.length, dealerPage]);

  useEffect(() => {
    setSelectedForOlxCopy((prev) => {
      if (prev.length === 0) return prev;
      const liveIds = new Set(vehicles.map((v) => v.id));
      const next = prev.filter((id) => liveIds.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [vehicles]);

  const paged = useMemo(() => paginate(regularVehicles, page, 10), [regularVehicles, page]);
  const allPagedSelected =
    paged.length > 0 && paged.every((v) => selectedForOlxCopy.includes(v.id));
  const olxPaged = useMemo(() => paginate(olxVehicles, olxPage, 10), [olxVehicles, olxPage]);
  const dealerPaged = useMemo(
    () => paginate(dealerLeadVehicles, dealerPage, 10),
    [dealerLeadVehicles, dealerPage]
  );

  const activeCollectionCount =
    section === 'customer'
      ? regularVehicles.length
      : section === 'olx'
        ? olxVehicles.length
        : section === 'dealer-leads'
          ? dealerLeadVehicles.length
          : regularVehicles.length + olxVehicles.length + dealerLeadVehicles.length;

  const openCategoryChooser = () => {
    setEditingVehicle(null);
    setModalOpen(false);
    setShowCategoryChooser(true);
  };

  const openCreate = (boardType: VehicleBoardType = '') => {
    setEditingVehicle(null);
    setForm({
      date: TODAY_ISO(),
      brand: '',
      model: '',
      year: DEFAULT_VEHICLE_YEAR,
      variant: '',
      reg: 'TN-',
      owner: '1',
      colour: 'White',
      fuel: 'Petrol',
      trans: 'MT',
      km: '',
      price: '',
      finalPrice: '',
      dealer: user?.name || '',
      dealerNumber: '',
      dealerPlaces: '',
      notes: '',
      phone: '',
      fc: '',
      insurance: '',
      permit: '',
      tyres: '',
      mark: '',
      batteryCapacity: '',
      myOffer: '',
      boardType,
      status: 'Available',
      featured: false,
      images: [],
    });
    setShowCategoryChooser(false);
    setModalOpen(true);
  };

  const openEdit = (v: Vehicle) => {
    setEditingVehicle(v);
    setShowCategoryChooser(false);
    setForm({
      date: v.date || String(v.createdAt || '').slice(0, 10) || TODAY_ISO(),
      brand: v.brand,
      model: v.model,
      year: v.year,
      variant: v.variant,
      reg: v.reg,
      owner: v.owner,
      colour: v.colour,
      fuel: v.fuel,
      trans: v.trans,
      km: v.km,
      price: String(v.price),
      finalPrice: String(v.finalPrice),
      dealer: v.dealer,
      dealerNumber: v.dealerNumber || '',
      dealerPlaces: v.dealerPlaces || '',
      notes: v.notes || '',
      phone: v.phone,
      fc: v.fc || '',
      insurance: v.insurance || '',
      permit: v.permit || '',
      tyres: (v as any).tyres || '',
      mark: (v as any).mark || '',
      batteryCapacity: (v as any).batteryCapacity || '',
      myOffer: normalizeAmountInput((v as any).myOffer || ''),
      boardType: v.boardType || '',
      status: v.status,
      featured: v.featured,
      images: getVehicleImages(v),
    });
    setModalOpen(true);
  };

  React.useEffect(() => {
    if (initialAction === 'create' && canAdd) {
      openCategoryChooser();
      onClearInitial?.();
    } else if (initialEditVehicle && canEdit) {
      openEdit(initialEditVehicle);
      onClearInitial?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialAction, initialEditVehicle]);

  const buildVehiclePayload = (boardType: VehicleBoardType = form.boardType) => {
    const payload: Record<string, unknown> = {
      date: form.date,
      brand: form.brand,
      model: form.model,
      year: form.year,
      variant: form.variant,
      reg: form.reg,
      owner: form.owner,
      colour: form.colour,
      fuel: form.fuel,
      trans: form.trans,
      km: form.km,
      dealer: form.dealer,
      dealerNumber: form.dealerNumber,
      dealerPlaces: form.dealerPlaces,
      notes: form.notes,
      phone: form.phone,
      fc: form.fc,
      insurance: form.insurance,
      permit: form.permit,
      tyres: form.tyres,
      mark: form.mark,
      batteryCapacity: form.batteryCapacity,
      myOffer: form.myOffer,
      boardType,
      status: form.status,
      featured: form.featured,
      imageUrl: form.images[0] || IMAGE_PRESETS[0].url,
      imageUrl2: form.images[1] || '',
      imageUrls: form.images,
    };
    if (!editingVehicle || canEditPrice) {
      const priceValue = Number(form.price);
      const finalValue = Number(form.finalPrice || form.price);
      const originalFinal = editingVehicle ? Number(editingVehicle.finalPrice) : null;
      const originalPrice = editingVehicle ? Number(editingVehicle.price) : null;
      payload.price = priceValue;
      // If only the asking price was edited, keep the card price in sync with it.
      payload.finalPrice =
        editingVehicle && originalFinal !== null && finalValue === originalFinal && priceValue !== originalPrice
          ? priceValue
          : finalValue;
    }
    return payload;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setSaving(true);
    try {
      const payload = buildVehiclePayload();

      if (editingVehicle) {
        await apiRequest(`/api/vehicles/${editingVehicle.id}`, {
          method: 'PATCH',
          body: payload,
          token,
        });
        pushToast({ title: 'Vehicle Updated', message: `${form.year} ${form.brand} ${form.model} saved.`, type: 'inventory' });
      } else {
        await apiRequest('/api/vehicles', {
          method: 'POST',
          body: payload,
          token,
        });
        pushToast({ title: 'Vehicle Added', message: `${form.year} ${form.brand} ${form.model} published.`, type: 'inventory' });
      }
      await refreshProtected();
      setModalOpen(false);
    } catch (err: unknown) {
      pushToast({
        title: 'Inventory Error',
        message: err instanceof Error ? err.message : 'Unable to save vehicle',
        type: 'system',
      });
    } finally {
      setSaving(false);
    }
  };

  /** Duplicates the vehicle being edited into the matching OLX Stock section. */
  const handleCopyToOlx = async () => {
    if (!token || !editingVehicle) return;
    const olxBoardType = getOlxCopyBoardType(form.boardType);
    if (!olxBoardType) return;
    setCopyingToOlx(true);
    try {
      const payload = buildVehiclePayload(olxBoardType);
      // A new listing always needs a price, even when the editor is price-locked.
      payload.price = Number(form.price);
      payload.finalPrice = Number(form.finalPrice || form.price);
      payload.status = 'Available';
      payload.dealerType = editingVehicle.dealerType;
      await apiRequest('/api/vehicles', {
        method: 'POST',
        body: payload,
        token,
      });
      await refreshProtected();
      setModalOpen(false);
      pushToast({
        title: 'Copied to OLX',
        message: `${form.year} ${form.brand} ${form.model} was also added to OLX Stocks.`,
        type: 'inventory',
      });
    } catch (err: unknown) {
      pushToast({
        title: 'Copy Failed',
        message: err instanceof Error ? err.message : 'Unable to copy this vehicle to OLX Stocks',
        type: 'system',
      });
    } finally {
      setCopyingToOlx(false);
    }
  };

  const buildCopyPayloadFromVehicle = (v: Vehicle, boardType: VehicleBoardType) => {
    const images = getVehicleImages(v);
    return {
      date: v.date || String(v.createdAt || '').slice(0, 10) || TODAY_ISO(),
      brand: v.brand,
      model: v.model,
      year: v.year,
      variant: v.variant,
      reg: v.reg,
      owner: v.owner,
      colour: v.colour,
      fuel: v.fuel,
      trans: v.trans,
      km: v.km,
      price: v.price,
      finalPrice: v.finalPrice || v.price,
      dealerPrice: v.dealerPrice,
      dealer: v.dealer,
      dealerType: v.dealerType,
      dealerNumber: v.dealerNumber,
      dealerPlaces: v.dealerPlaces,
      notes: v.notes || '',
      phone: v.phone,
      fc: v.fc,
      insurance: v.insurance,
      permit: v.permit,
      tyres: v.tyres,
      mark: v.mark,
      batteryCapacity: v.batteryCapacity,
      myOffer: v.myOffer,
      boardType,
      status: 'Available',
      featured: v.featured,
      imageUrl: images[0] || IMAGE_PRESETS[0].url,
      imageUrl2: images[1] || '',
      imageUrls: images,
    } satisfies Record<string, unknown>;
  };

  /** Stable identity used to avoid creating the same OLX copy twice. */
  const vehicleCopyKey = (v: Vehicle, targetBoardType: VehicleBoardType) => {
    const reg = v.reg.trim().toUpperCase().replace(/\s+/g, '');
    const identity = reg
      ? `reg:${reg}`
      : `spec:${v.brand.trim().toLowerCase()}|${v.model.trim().toLowerCase()}|${v.year}|${v.colour.trim().toLowerCase()}`;
    return `${targetBoardType}|${identity}`;
  };

  /** Toggles one Customer Profile Stock car in the “copy to OLX” selection. */
  const toggleOlxCopySelection = (id: string) => {
    setSelectedForOlxCopy((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  /** Selects or clears every car on the current Customer Profile Stocks page. */
  const toggleSelectPageForOlxCopy = () => {
    setSelectedForOlxCopy((prev) => {
      const pageIds = paged.map((v) => v.id);
      const allSelected = pageIds.length > 0 && pageIds.every((id) => prev.includes(id));
      if (allSelected) return prev.filter((id) => !pageIds.includes(id));
      const next = new Set(prev);
      pageIds.forEach((id) => next.add(id));
      return [...next];
    });
  };

  /** Copies only the selected Customer Profile Stock cars into OLX Stocks. */
  const handleCopySelectedToOlx = async () => {
    if (!token || !canAdd || bulkCopying) return;
    const candidates = vehicles.filter(
      (v) => selectedForOlxCopy.includes(v.id) && getOlxCopyBoardType(v.boardType)
    );
    if (candidates.length === 0) {
      pushToast({
        title: 'Nothing Selected',
        message: 'Select one or more Customer Profile Stocks cars using the checkboxes first.',
        type: 'inventory',
      });
      return;
    }

    const existingKeys = new Set(
      vehicles
        .filter((v) => isOlxBoardType(v.boardType))
        .map((v) => vehicleCopyKey(v, v.boardType))
    );
    const pending: Vehicle[] = [];
    const pendingKeys = new Set<string>();
    for (const v of candidates) {
      const target = getOlxCopyBoardType(v.boardType);
      if (!target) continue;
      const key = vehicleCopyKey(v, target);
      if (existingKeys.has(key) || pendingKeys.has(key)) continue;
      pendingKeys.add(key);
      pending.push(v);
    }

    const skipped = candidates.length - pending.length;
    if (pending.length === 0) {
      pushToast({
        title: 'Already Copied',
        message: 'The selected cars already have matching OLX Stock copies.',
        type: 'inventory',
      });
      return;
    }

    const skipNote = skipped > 0 ? `\n\n${skipped} car${skipped === 1 ? '' : 's'} already copied will be skipped.` : '';
    if (
      !window.confirm(
        `Copy ${pending.length} selected car${pending.length === 1 ? '' : 's'} to OLX Stocks?${skipNote}`
      )
    ) {
      return;
    }

    setBulkCopying(true);
    setBulkCopyProgress({ done: 0, total: pending.length });
    let created = 0;
    let failed = 0;
    for (const v of pending) {
      const target = getOlxCopyBoardType(v.boardType);
      if (!target) continue;
      try {
        await apiRequest('/api/vehicles', {
          method: 'POST',
          body: buildCopyPayloadFromVehicle(v, target),
          token,
        });
        created += 1;
      } catch {
        failed += 1;
      }
      setBulkCopyProgress((prev) => (prev ? { ...prev, done: prev.done + 1 } : prev));
    }

    setSelectedForOlxCopy([]);
    await refreshProtected();
    setBulkCopyProgress(null);
    setBulkCopying(false);
    pushToast({
      title: failed > 0 ? 'Bulk Copy Finished' : 'Copied to OLX',
      message: `${created} car${created === 1 ? '' : 's'} copied to OLX Stocks${skipped > 0 ? `, ${skipped} skipped` : ''}${failed > 0 ? `, ${failed} failed` : ''}.`,
      type: failed > 0 ? 'system' : 'inventory',
    });
  };

  const handleFormKeyDown = (event: React.KeyboardEvent<HTMLFormElement>) => {
    if (event.key !== 'Enter') return;
    const target = event.target as HTMLElement;
    if (target.tagName === 'TEXTAREA') return;
    const fields = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>('input:not([type="hidden"]):not([disabled]), select:not([disabled])')
    ).filter((field) => field.offsetParent !== null);
    const next = fields[fields.indexOf(target) + 1];
    if (next) {
      event.preventDefault();
      next.focus();
    }
  };

  const handleImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    replaceIndex?: number
  ) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0 || !token) return;
    const slotsAvailable =
      replaceIndex !== undefined ? 1 : Math.max(0, MAX_VEHICLE_IMAGES - form.images.length);
    if (slotsAvailable === 0) {
      pushToast({
        title: 'Image Limit Reached',
        message: `You can add up to ${MAX_VEHICLE_IMAGES} images per car.`,
        type: 'inventory',
      });
      return;
    }
    const selected = files.slice(0, slotsAvailable);
    setImageUploading(true);
    try {
      const urls = await uploadVehicleImages(selected, token);
      setForm((prev) => {
        const next = [...prev.images];
        if (replaceIndex !== undefined && replaceIndex < next.length) {
          if (urls[0]) next[replaceIndex] = urls[0];
        } else {
          next.push(...urls);
        }
        return { ...prev, images: next.slice(0, MAX_VEHICLE_IMAGES) };
      });
      pushToast({
        title: urls.length > 1 ? 'Images Uploaded' : 'Image Uploaded',
        message: `${urls.length} ${urls.length === 1 ? 'image is' : 'images are'} ready.`,
        type: 'inventory',
      });
      if (files.length > selected.length) {
        pushToast({
          title: 'Some Images Skipped',
          message: `Only ${MAX_VEHICLE_IMAGES} images can be saved per car.`,
          type: 'inventory',
        });
      }
    } catch (err: unknown) {
      pushToast({
        title: 'Upload Failed',
        message: err instanceof Error ? err.message : 'Unable to upload image',
        type: 'system',
      });
    } finally {
      setImageUploading(false);
    }
  };

  const removeImage = (index: number) => {
    setForm((prev) => ({
      ...prev,
      images: prev.images.filter((_, imageIndex) => imageIndex !== index),
    }));
  };

  const applyImagePreset = (value: string) => {
    if (!value) return;
    setForm((prev) => {
      const next = [...prev.images];
      if (next.length === 0) next.push(value);
      else next[0] = value;
      return { ...prev, images: next.slice(0, MAX_VEHICLE_IMAGES) };
    });
  };

  const handleStatusChange = async (v: Vehicle, status: Vehicle['status']) => {
    if (!token || !canEdit) return;
    try {
      await apiRequest(`/api/vehicles/${v.id}`, {
        method: 'PATCH',
        body: { status },
        token,
      });
      await refreshProtected();
    } catch (err: unknown) {
      pushToast({
        title: 'Update Failed',
        message: err instanceof Error ? err.message : 'Unable to update status',
        type: 'system',
      });
    }
  };

  const handleDelete = async (v: Vehicle) => {
    if (!token || !canDelete) return;
    try {
      await apiRequest(`/api/vehicles/${v.id}`, { method: 'DELETE', token });
      await refreshProtected();
      pushToast({ title: 'Vehicle Removed', message: `${v.brand} ${v.model} deleted.`, type: 'inventory' });
    } catch (err: unknown) {
      pushToast({
        title: 'Delete Failed',
        message: err instanceof Error ? err.message : 'Unable to delete vehicle',
        type: 'system',
      });
    }
  };

  const resetFilters = () => {
    setQuery('');
    setDealerQuery('');
    setStatusFilter('All');
    setPrimaryTab('all');
    setBudgetBand('all');
    setDealerLeadType('all');
    setSortBy('newest');
    setBrandFilter('all');
    setFuelFilter('all');
    setTransFilter('all');
    setOwnerFilter('all');
    setColourFilter('all');
    setYearMin('all');
    setYearMax('all');
    setMinPriceLakhs(0);
    setMaxPriceLakhs(1000);
    setKmMax(200000);
    setPage(1);
    setOlxPage(1);
    setDealerPage(1);
  };

  const renderInventoryTable = (
    rows: Vehicle[],
    currentPage: number,
    totalItems: number,
    onPageChange: (page: number) => void
  ) => (
    <div
      className="overflow-x-auto rounded-2xl border"
      style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-border)' }}
    >
      <table className="w-full text-left text-xs">
        <thead>
          <tr className="border-b" style={{ borderColor: 'var(--site-border)', color: 'var(--site-muted)' }}>
            <th className="px-4 py-3 font-medium">Image</th>
            <th className="px-4 py-3 font-medium">Vehicle</th>
            <th className="px-4 py-3 font-medium">Registration</th>
            <th className="px-4 py-3 font-medium">Specs</th>
            <th className="px-4 py-3 text-right font-medium">Price</th>
            <th className="px-4 py-3 font-medium">Status</th>
            <th className="px-4 py-3 text-right font-medium">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y" style={{ borderColor: 'var(--site-border)' }}>
          {rows.map((v) => (
            <tr key={v.id} className="hover:bg-white/[0.02]">
              <td className="px-4 py-3">
                <VehicleThumbnail vehicle={v} />
                {getVehicleImages(v).length > 1 && (
                  <p className="mt-1 text-center text-[10px]" style={{ color: 'var(--site-muted)' }}>
                    {getVehicleImages(v).length} photos
                  </p>
                )}
              </td>
              <td className="px-4 py-3">
                <p className="font-semibold">
                  {v.brand} {v.model}
                </p>
                <p className="text-[11px] font-mono-tabular" style={{ color: 'var(--site-muted)' }}>
                  Year: {v.year} · Date: {formatDateOnly(v.date)}
                </p>
                <p className="text-[11px]" style={{ color: 'var(--site-muted)' }}>
                  {v.variant || 'Standard'} · Dealer/Customer Name: {v.dealer}
                </p>
                {(v.dealerNumber || v.dealerPlaces) && (
                  <p className="text-[11px]" style={{ color: 'var(--site-muted)' }}>
                    {v.dealerNumber ? `Dealer/Customer Number: ${v.dealerNumber}` : 'Dealer/Customer Number: —'}
                    {v.dealerPlaces ? ` · Dealer/Customer place: ${v.dealerPlaces}` : ''}
                  </p>
                )}
                {v.notes && (
                  <p className="text-[11px] whitespace-pre-line" style={{ color: 'var(--site-muted)' }}>
                    Notes: {v.notes}
                  </p>
                )}
                {v.dealerPrice > 0 && (
                  <p className="text-[11px]" style={{ color: 'var(--site-accent-bright)' }}>
                    Dealer Price: <span className="font-mono-tabular">{formatInrLakhs(v.dealerPrice)}</span>
                  </p>
                )}
                {isDealerLeadBoardType(v.boardType) && (
                  <p className="text-[11px]" style={{ color: 'var(--site-accent-bright)' }}>
                    My Offer: <span className="font-mono-tabular">{formatInrAmount(v.myOffer)}</span>
                  </p>
                )}
                {hasEvBoardFields(v.boardType) && v.batteryCapacity && (
                  <p className="text-[11px]" style={{ color: 'var(--site-muted)' }}>
                    Battery Capacity: {v.batteryCapacity}
                  </p>
                )}
                {hasTboardBoardFields(v.boardType) && (v.fc || v.permit) && (
                  <p className="text-[11px]" style={{ color: 'var(--site-muted)' }}>
                    FC: {v.fc || '—'} · Permit: {v.permit || '—'}
                  </p>
                )}
              </td>
              <td className="px-4 py-3 font-mono-tabular">{v.reg}</td>
              <td className="px-4 py-3" style={{ color: 'var(--site-muted)' }}>
                {v.fuel} · {v.trans} · <span className="font-mono-tabular">{formatKm(v.km)}</span>
              </td>
              <td className="px-4 py-3 text-right font-mono-tabular font-semibold">
                <p className="text-[11px]" style={{ color: '#f87171' }}>Asking: {formatInrLakhs(v.price)}</p>
                <p style={{ color: '#4ade80' }}>Final: {formatInrLakhs(v.finalPrice)}</p>
              </td>
              <td className="px-4 py-3">
                <select
                  disabled={!canEdit}
                  value={v.status}
                  onChange={(e) => void handleStatusChange(v, e.target.value as Vehicle['status'])}
                  className="rounded-lg border px-2.5 py-1 text-xs outline-none disabled:opacity-60"
                  style={{
                    backgroundColor: 'var(--site-bg)',
                    borderColor: 'var(--site-border)',
                    color: 'var(--site-text)',
                  }}
                >
                  <option value="Available">Available</option>
                  <option value="Reserved">Reserved</option>
                  <option value="Sold">Sold</option>
                </select>
              </td>
              <td className="px-4 py-3 text-right">
                <div className="inline-flex items-center gap-1.5">
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => openEdit(v)}
                      aria-label={`Edit ${v.brand} ${v.model}`}
                      className="rounded-lg border p-2 hover:opacity-80"
                      style={{ borderColor: 'var(--site-border)', color: 'var(--site-text)' }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => void handleDelete(v)}
                      aria-label={`Delete ${v.brand} ${v.model}`}
                      className="rounded-lg border p-2 hover:opacity-80"
                      style={{ borderColor: 'var(--site-border)', color: '#f87171' }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <Pagination currentPage={currentPage} totalItems={totalItems} pageSize={10} onPageChange={onPageChange} />
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="space-y-3">
        <div
          className="flex items-center gap-1 overflow-x-auto rounded-xl border p-1"
          style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-border)' }}
          role="tablist"
          aria-label="Vehicle collections"
        >
          {(
            [
              ['all', 'All Cars'],
              ['premium', 'Premium'],
              ['ev', 'Ev Vehicle'],
              ['tboard', 'Tboard Vehicle'],
              ['budget', 'Budget Vehicles'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={primaryTab === key}
              onClick={() => setPrimaryTab(key)}
              className="rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              style={
                primaryTab === key
                  ? { backgroundColor: 'var(--site-accent)', color: 'var(--site-accent-contrast)' }
                  : { color: 'var(--site-muted)' }
              }
            >
              {label}
            </button>
          ))}
        </div>

        {primaryTab === 'budget' && (
          <div className="flex flex-wrap items-center gap-2">
            {([
              ['all', 'All'],
              ['1-5', '1–5 Lakhs'],
              ['5-10', '5–10 Lakhs'],
              ['10-15', '10–15 Lakhs'],
              ['15plus', '15L Above'],
            ] as const).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setBudgetBand(k)}
                className="rounded-lg border px-3 py-1.5 text-xs font-semibold"
                style={budgetBand === k ? { backgroundColor: 'var(--site-accent)', borderColor: 'var(--site-accent)', color: 'var(--site-accent-contrast)' } : { borderColor: 'var(--site-border)', color: 'var(--site-text)' }}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-64">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
                style={{ color: 'var(--site-muted)' }}
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search brand, model, reg. no…"
                aria-label="Search inventory"
                className="w-full rounded-xl border py-2 pl-9 pr-3 text-xs outline-none"
                style={{
                  backgroundColor: 'var(--site-surface)',
                  borderColor: 'var(--site-border)',
                  color: 'var(--site-text)',
                }}
              />
            </div>
            <div className="relative w-64">
              <Users
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
                style={{ color: 'var(--site-muted)' }}
              />
              <input
                type="search"
                value={dealerQuery}
                onChange={(e) => setDealerQuery(e.target.value)}
                placeholder="Search dealer / customer name…"
                aria-label="Search dealer or customer name"
                className="w-full rounded-xl border py-2 pl-9 pr-3 text-xs outline-none"
                style={{
                  backgroundColor: 'var(--site-surface)',
                  borderColor: 'var(--site-border)',
                  color: 'var(--site-text)',
                }}
              />
            </div>
            <div
              className="flex items-center gap-1 rounded-xl border p-1"
              style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-border)' }}
            >
              {(['All', 'Available', 'Reserved', 'Sold'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatusFilter(s)}
                  className="rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors"
                  style={
                    statusFilter === s
                      ? { backgroundColor: 'var(--site-accent)', color: 'var(--site-accent-contrast)' }
                      : { color: 'var(--site-muted)' }
                  }
                >
                  {s}
                </button>
              ))}
            </div>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              aria-label="Sort vehicles"
              className="rounded-xl border px-3 py-2 text-xs font-medium outline-none"
              style={{
                backgroundColor: 'var(--site-surface)',
                borderColor: 'var(--site-border)',
                color: 'var(--site-text)',
              }}
            >
              <option value="newest">Sort: Newest First</option>
              <option value="featured">Sort: Featured</option>
              <option value="price-low">Price: Low – High</option>
              <option value="price-high">Price: High – Low</option>
              <option value="year">Year: Newest</option>
              <option value="km">KM: Lowest</option>
            </select>
            <button
              type="button"
              onClick={() => setFiltersOpen((prev) => !prev)}
              aria-expanded={filtersOpen}
              className="inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
              style={{
                backgroundColor: filtersOpen ? 'var(--site-accent)' : 'var(--site-surface)',
                borderColor: 'var(--site-border)',
                color: filtersOpen ? 'var(--site-accent-contrast)' : 'var(--site-text)',
              }}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>{filtersOpen ? 'Close Filters' : 'Refine Search'}</span>
            </button>
          </div>

          {canAdd && (
            <button
              type="button"
              onClick={openCategoryChooser}
              className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold whitespace-nowrap shrink-0"
              style={{ backgroundColor: 'var(--site-accent)', color: 'var(--site-accent-contrast)' }}
            >
              <Plus className="h-4 w-4" />
              <span>Add New Car</span>
            </button>
          )}
        </div>

        {filtersOpen && (
          <div
            className="grid grid-cols-1 gap-4 rounded-2xl border p-5 sm:grid-cols-2 lg:grid-cols-5"
            style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-border)' }}
          >
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>Brand</label>
              <select value={brandFilter} onChange={(e) => setBrandFilter(e.target.value)} className="w-full rounded-xl border px-3 py-2 text-xs outline-none" style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)', color: 'var(--site-text)' }}>
                <option value="all">All Brands</option>
                {brands.map((b) => (<option key={b} value={b}>{b}</option>))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>Fuel Type</label>
              <select value={fuelFilter} onChange={(e) => setFuelFilter(e.target.value)} className="w-full rounded-xl border px-3 py-2 text-xs outline-none" style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)', color: 'var(--site-text)' }}>
                <option value="all">All Fuels</option>
                {fuels.map((f) => (<option key={f} value={f}>{f}</option>))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>Transmission</label>
              <select value={transFilter} onChange={(e) => setTransFilter(e.target.value)} className="w-full rounded-xl border px-3 py-2 text-xs outline-none" style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)', color: 'var(--site-text)' }}>
                <option value="all">MT & AT</option>
                <option value="MT">Manual (MT)</option>
                <option value="AT">Automatic (AT)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>Ownership</label>
              <select value={ownerFilter} onChange={(e) => setOwnerFilter(e.target.value)} className="w-full rounded-xl border px-3 py-2 text-xs outline-none" style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)', color: 'var(--site-text)' }}>
                <option value="all">Any Owner</option>
                {OWNER_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>Colour</label>
              <select value={colourFilter} onChange={(e) => setColourFilter(e.target.value)} className="w-full rounded-xl border px-3 py-2 text-xs outline-none" style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)', color: 'var(--site-text)' }}>
                <option value="all">All Colours</option>
                {colours.map((c) => (<option key={c} value={c}>{c}</option>))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>From Year</label>
              <select value={yearMin} onChange={(e) => setYearMin(e.target.value)} className="w-full rounded-xl border px-3 py-2 text-xs outline-none" style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)', color: 'var(--site-text)' }}>
                <option value="all">Any Year</option>
                {years.map((y) => (<option key={y} value={String(y)}>{y}</option>))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>To Year</label>
              <select value={yearMax} onChange={(e) => setYearMax(e.target.value)} className="w-full rounded-xl border px-3 py-2 text-xs outline-none" style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)', color: 'var(--site-text)' }}>
                <option value="all">Any Year</option>
                {years.map((y) => (<option key={y} value={String(y)}>{y}</option>))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>
                Price Range: <span className="font-mono-tabular">₹{minPriceLakhs} L – ₹{maxPriceLakhs} L</span>
              </label>
              <div className="flex items-center gap-2 mt-2">
                <input type="range" min={0} max={1000} value={minPriceLakhs} aria-label="Minimum price in lakhs" onChange={(e) => setMinPriceLakhs(Math.min(Number(e.target.value), maxPriceLakhs))} className="w-full accent-amber-500" />
                <input type="range" min={1} max={1000} value={maxPriceLakhs} aria-label="Maximum price in lakhs" onChange={(e) => setMaxPriceLakhs(Math.max(Number(e.target.value), minPriceLakhs))} className="w-full accent-amber-500" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>
                Max KM: <span className="font-mono-tabular">{kmMax >= 200000 ? 'Any' : `${kmMax.toLocaleString('en-IN')} km`}</span>
              </label>
              <input type="range" min={5000} max={200000} step={5000} value={kmMax} aria-label="Maximum kilometres" onChange={(e) => setKmMax(Number(e.target.value))} className="w-full accent-amber-500 mt-2" />
            </div>
            <div className="flex items-end">
              <button type="button" onClick={resetFilters} className="w-full rounded-xl border px-4 py-2 text-xs font-semibold transition-colors hover:opacity-80" style={{ borderColor: 'var(--site-border)', backgroundColor: 'var(--site-bg)', color: 'var(--site-text)' }}>
                Clear All ({activeCollectionCount})
              </button>
            </div>
          </div>
        )}
      </div>

      {showCustomerSection && (
      <section id="inventory" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold" style={{ color: 'var(--site-text)' }}>
            All Cars ({regularVehicles.length})
          </h2>
          {canAdd && (
            <div className="flex flex-wrap items-center gap-2">
              {selectedForOlxCopy.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedForOlxCopy([])}
                  disabled={bulkCopying}
                  className="text-xs font-medium underline disabled:opacity-60"
                  style={{ color: 'var(--site-muted)' }}
                >
                  Clear ({selectedForOlxCopy.length})
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleCopySelectedToOlx()}
                disabled={bulkCopying || selectedForOlxCopy.length === 0}
                className="inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold disabled:opacity-60"
                style={{ borderColor: 'var(--site-accent)', color: 'var(--site-accent-bright)' }}
              >
                <Copy className="h-3.5 w-3.5" />
                <span>
                  {bulkCopying && bulkCopyProgress
                    ? `Copying ${bulkCopyProgress.done}/${bulkCopyProgress.total}…`
                    : `Copy Selected to OLX${selectedForOlxCopy.length > 0 ? ` (${selectedForOlxCopy.length})` : ''}`}
                </span>
              </button>
            </div>
          )}
        </div>
      <div
        className="overflow-x-auto rounded-2xl border"
        style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-border)' }}
      >
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b" style={{ borderColor: 'var(--site-border)', color: 'var(--site-muted)' }}>
              <th className="px-4 py-3 font-medium">
                <input
                  type="checkbox"
                  checked={allPagedSelected}
                  onChange={toggleSelectPageForOlxCopy}
                  disabled={!canAdd || paged.length === 0}
                  aria-label="Select all cars on this page for OLX copy"
                  className="h-3.5 w-3.5"
                  style={{ accentColor: 'var(--site-accent)' }}
                />
              </th>
              <th className="px-4 py-3 font-medium">Image</th>
              <th className="px-4 py-3 font-medium">Vehicle</th>
              <th className="px-4 py-3 font-medium">Registration</th>
              <th className="px-4 py-3 font-medium">Specs</th>
              <th className="px-4 py-3 text-right font-medium">Price</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y" style={{ borderColor: 'var(--site-border)' }}>
            {paged.map((v) => (
              <tr key={v.id} className="hover:bg-white/[0.02]">
                <td className="px-4 py-3">
                  <input
                    type="checkbox"
                    checked={selectedForOlxCopy.includes(v.id)}
                    onChange={() => toggleOlxCopySelection(v.id)}
                    disabled={!canAdd}
                    aria-label={`Select ${v.brand} ${v.model} for OLX copy`}
                    className="h-3.5 w-3.5"
                    style={{ accentColor: 'var(--site-accent)' }}
                  />
                </td>
                <td className="px-4 py-3">
                  <VehicleThumbnail vehicle={v} />
                  {getVehicleImages(v).length > 1 && (
                    <p className="mt-1 text-center text-[10px]" style={{ color: 'var(--site-muted)' }}>
                      {getVehicleImages(v).length} photos
                    </p>
                  )}
                </td>
                <td className="px-4 py-3">
                  <p className="font-semibold">
                    {v.brand} {v.model}
                  </p>
                  <p className="text-[11px] font-mono-tabular" style={{ color: 'var(--site-muted)' }}>
                    Year: {v.year} · Date: {formatDateOnly(v.date)}
                  </p>
                  <p className="text-[11px]" style={{ color: 'var(--site-muted)' }}>
                    {v.variant || 'Standard'} · Dealer/Customer Name: {v.dealer}
                  </p>
                  {(v.dealerNumber || v.dealerPlaces) && (
                    <p className="text-[11px]" style={{ color: 'var(--site-muted)' }}>
                      {v.dealerNumber ? `Dealer/Customer Number: ${v.dealerNumber}` : 'Dealer/Customer Number: —'}
                      {v.dealerPlaces ? ` · Dealer/Customer place: ${v.dealerPlaces}` : ''}
                    </p>
                  )}
                  {v.notes && (
                    <p className="text-[11px] whitespace-pre-line" style={{ color: 'var(--site-muted)' }}>
                      Notes: {v.notes}
                    </p>
                  )}
                  {v.dealerPrice > 0 && (
                    <p className="text-[11px]" style={{ color: 'var(--site-accent-bright)' }}>
                      Dealer Price: <span className="font-mono-tabular">{formatInrLakhs(v.dealerPrice)}</span>
                    </p>
                  )}
                  {isDealerLeadBoardType(v.boardType) && (
                    <p className="text-[11px]" style={{ color: 'var(--site-accent-bright)' }}>
                      My Offer: <span className="font-mono-tabular">{formatInrAmount(v.myOffer)}</span>
                    </p>
                  )}
                  {hasEvBoardFields(v.boardType) && v.batteryCapacity && (
                    <p className="text-[11px]" style={{ color: 'var(--site-muted)' }}>
                      Battery Capacity: {v.batteryCapacity}
                    </p>
                  )}
                  {hasTboardBoardFields(v.boardType) && (v.fc || v.permit) && (
                    <p className="text-[11px]" style={{ color: 'var(--site-muted)' }}>
                      FC: {v.fc || '—'} · Permit: {v.permit || '—'}
                    </p>
                  )}
                </td>
                <td className="px-4 py-3 font-mono-tabular">{v.reg}</td>
                <td className="px-4 py-3" style={{ color: 'var(--site-muted)' }}>
                  {v.fuel} · {v.trans} · <span className="font-mono-tabular">{formatKm(v.km)}</span>
                </td>
                <td className="px-4 py-3 text-right font-mono-tabular font-semibold">
                  <p className="text-[11px]" style={{ color: '#f87171' }}>Asking: {formatInrLakhs(v.price)}</p>
                  <p style={{ color: '#4ade80' }}>Final: {formatInrLakhs(v.finalPrice)}</p>
                </td>
                <td className="px-4 py-3">
                  <select
                    disabled={!canEdit}
                    value={v.status}
                    onChange={(e) => void handleStatusChange(v, e.target.value as Vehicle['status'])}
                    className="rounded-lg border px-2.5 py-1 text-xs outline-none disabled:opacity-60"
                    style={{
                      backgroundColor: 'var(--site-bg)',
                      borderColor: 'var(--site-border)',
                      color: 'var(--site-text)',
                    }}
                  >
                    <option value="Available">Available</option>
                    <option value="Reserved">Reserved</option>
                    <option value="Sold">Sold</option>
                  </select>
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex items-center gap-1.5">
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => openEdit(v)}
                        aria-label={`Edit ${v.brand} ${v.model}`}
                        className="rounded-lg border p-2 hover:opacity-80"
                        style={{ borderColor: 'var(--site-border)', color: 'var(--site-text)' }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => void handleDelete(v)}
                        aria-label={`Delete ${v.brand} ${v.model}`}
                        className="rounded-lg border p-2 hover:opacity-80"
                        style={{ borderColor: 'var(--site-border)', color: '#f87171' }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <Pagination currentPage={page} totalItems={regularVehicles.length} pageSize={10} onPageChange={setPage} />
      </div>
      </section>
      )}

      {showOlxSection && (
      <section id="olx-stocks" className="space-y-3">
        <h2 className="text-sm font-semibold" style={{ color: 'var(--site-text)' }}>
          OLX Stocks ({olxVehicles.length})
        </h2>
        {olxVehicles.length > 0 ? (
          renderInventoryTable(olxPaged, olxPage, olxVehicles.length, setOlxPage)
        ) : (
          <div
            className="rounded-2xl border px-4 py-6 text-center text-xs"
            style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-border)', color: 'var(--site-muted)' }}
          >
            No OLX stock vehicles match the current filters.
          </div>
        )}
      </section>
      )}

      {showDealerSection && (
      <section id="dealer-profile-leads" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold" style={{ color: 'var(--site-text)' }}>
            Dealer Profile Leads ({dealerLeadVehicles.length})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            {([
              ['all', 'All Dealer Leads'],
              ['Dealer Profile Lead EV', 'EV Leads'],
              ['Dealer Profile Lead Premium', 'Premium Leads'],
              ['Dealer Profile Lead Tboard', 'TBoard Leads'],
            ] as const).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setDealerLeadType(k)}
                className="rounded-lg border px-3 py-1.5 text-xs font-semibold"
                style={dealerLeadType === k ? { backgroundColor: 'var(--site-accent)', borderColor: 'var(--site-accent)', color: 'var(--site-accent-contrast)' } : { borderColor: 'var(--site-border)', color: 'var(--site-text)' }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {dealerLeadVehicles.length > 0 ? (
          renderInventoryTable(dealerPaged, dealerPage, dealerLeadVehicles.length, setDealerPage)
        ) : (
          <div
            className="rounded-2xl border px-4 py-6 text-center text-xs"
            style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-border)', color: 'var(--site-muted)' }}
          >
            No dealer profile leads match the current filters.
          </div>
        )}
      </section>
      )}

      {showCategoryChooser && canAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm" role="dialog" aria-modal="true">
          <div
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border p-4 shadow-2xl sm:p-6"
            style={{
              backgroundColor: 'var(--site-surface)',
              borderColor: 'var(--site-border)',
              color: 'var(--site-text)',
            }}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium" style={{ color: 'var(--site-accent-bright)' }}>Step 1 of 2</p>
                <h3 className="mt-1 font-display text-lg font-bold">Choose a car category</h3>
                <p className="mt-1 text-xs" style={{ color: 'var(--site-muted)' }}>
                  Pick a category, then choose Standard, Premium, EV or Tboard, and fill in the details.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCategoryChooser(false)}
                aria-label="Close category chooser"
                style={{ color: 'var(--site-muted)' }}
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {ADD_CAR_CATEGORIES.map((category) => (
                <div
                  key={category.label}
                  className="rounded-xl border p-4"
                  style={{ borderColor: 'var(--site-border)', backgroundColor: 'var(--site-bg)' }}
                >
                  <span className="block text-xs font-semibold" style={{ color: 'var(--site-text)' }}>
                    {category.label}
                  </span>
                  <span className="mt-2 block text-[11px]" style={{ color: 'var(--site-muted)' }}>
                    {category.hint}
                  </span>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {category.options.map((option) => (
                      <button
                        key={option.boardType || 'standard'}
                        type="button"
                        title={option.hint}
                        onClick={() => openCreate(option.boardType)}
                        className="rounded-lg border px-3 py-1.5 text-[11px] font-semibold transition-colors hover:opacity-80"
                        style={{
                          borderColor: 'var(--site-border)',
                          backgroundColor: 'var(--site-surface)',
                          color: 'var(--site-text)',
                        }}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Vehicle Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm" role="dialog" aria-modal="true">
          <div
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border p-4 shadow-2xl sm:p-6"
            style={{
              backgroundColor: 'var(--site-surface)',
              borderColor: 'var(--site-border)',
              color: 'var(--site-text)',
            }}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">
                {editingVehicle
                  ? `Edit ${editingVehicle.brand} ${editingVehicle.model}`
                  : `Add ${getAddCarCategoryLabel(form.boardType)}`}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} aria-label="Close modal" style={{ color: 'var(--site-muted)' }}>
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleSave}
              onKeyDown={handleFormKeyDown}
              className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3"
            >
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Date</label>
                <input
                  type="date"
                  required
                  value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                />
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Brand</label>
                <input
                  required
                  value={form.brand}
                  onChange={(e) => setForm({ ...form, brand: e.target.value })}
                  placeholder="Toyota"
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                />
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Model</label>
                <input
                  required
                  value={form.model}
                  onChange={(e) => setForm({ ...form, model: e.target.value })}
                  placeholder="Innova Crysta"
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                />
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Year</label>
                <input
                  type="text"
                  inputMode="text"
                  required
                  maxLength={20}
                  value={form.year}
                  onChange={(e) =>
                    setForm({ ...form, year: e.target.value.replace(/[^0-9/ ]/g, '').slice(0, 20) })
                  }
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                />
                <p className="mt-1 text-[10px]" style={{ color: 'var(--site-muted)' }}>
                  Type years manually, e.g. 2026/2025 or 2022 2014.
                </p>
              </div>

              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Variant</label>
                <input
                  value={form.variant}
                  onChange={(e) => setForm({ ...form, variant: e.target.value })}
                  placeholder="ZX"
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                />
              </div>
              {hasEvBoardFields(form.boardType) && (
                <div>
                  <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Battery Capacity (EV)</label>
                  <input
                    value={form.batteryCapacity}
                    onChange={(e) => setForm({ ...form, batteryCapacity: e.target.value })}
                    placeholder="e.g. 40 kWh"
                    className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                    style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                  />
                </div>
              )}
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Registration</label>
                <input
                  value={form.reg}
                  onChange={(e) => setForm({ ...form, reg: e.target.value })}
                  placeholder="TN-41-BQ-0007"
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                />
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Odometer (KM)</label>
                <input
                  value={form.km}
                  onChange={(e) => setForm({ ...form, km: e.target.value })}
                  placeholder="18000"
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                />
              </div>

              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Fuel</label>
                <select
                  value={form.fuel}
                  onChange={(e) => setForm({ ...form, fuel: e.target.value })}
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                >
                  <option value="Petrol">Petrol</option>
                  <option value="Diesel">Diesel</option>
                  <option value="EV">EV</option>
                  <option value="Hybrid">Hybrid</option>
                  <option value="PET / CNG">PET / CNG</option>
                </select>
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Transmission</label>
                <select
                  value={form.trans}
                  onChange={(e) => setForm({ ...form, trans: e.target.value })}
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                >
                  <option value="MT">Manual (MT)</option>
                  <option value="AT">Automatic (AT)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Colour</label>
                <input
                  value={form.colour}
                  onChange={(e) => setForm({ ...form, colour: e.target.value })}
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                />
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Owner</label>
                <select
                  value={form.owner}
                  onChange={(e) => setForm({ ...form, owner: e.target.value })}
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                >
                  {OWNER_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </div>
              {hasTboardBoardFields(form.boardType) && (
                <div>
                  <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>FC</label>
                  <input
                    value={form.fc}
                    onChange={(e) => setForm({ ...form, fc: e.target.value })}
                    placeholder="e.g. 04/2028"
                    className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                    style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                  />
                </div>
              )}
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Insurance</label>
                <select
                  value={form.insurance}
                  onChange={(e) => setForm({ ...form, insurance: e.target.value })}
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                >
                  <option value="">Select insurance status…</option>
                  {form.insurance && !INSURANCE_STATUS_OPTIONS.includes(form.insurance) && (
                    <option value={form.insurance}>{form.insurance}</option>
                  )}
                  {INSURANCE_STATUS_OPTIONS.map((option) => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
              </div>
              {hasTboardBoardFields(form.boardType) && (
                <div>
                  <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Permit</label>
                  <input
                    value={form.permit}
                    onChange={(e) => setForm({ ...form, permit: e.target.value })}
                    placeholder="e.g. TN · 05/2027"
                    className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                    style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                  />
                </div>
              )}
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Tyres</label>
                <select
                  value={form.tyres}
                  onChange={(e) => setForm({ ...form, tyres: e.target.value })}
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                >
                  <option value="">Select tyre condition…</option>
                  {form.tyres && !TYRE_CONDITION_OPTIONS.includes(form.tyres) && (
                    <option value={form.tyres}>{form.tyres}</option>
                  )}
                  {TYRE_CONDITION_OPTIONS.map((option) => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>
                  Asking Price (₹) {!canEditPrice && editingVehicle ? '(Locked)' : ''}
                </label>
                <div className="relative">
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    disabled={Boolean(editingVehicle) && !canEditPrice}
                    value={formatIndianAmountInput(form.price)}
                    onChange={(e) => {
                      const nextPrice = normalizeAmountInput(e.target.value);
                      setForm((prev) => {
                        const prevPrice = normalizeAmountInput(prev.price);
                        const prevFinal = normalizeAmountInput(prev.finalPrice);
                        const originalFinal = editingVehicle
                          ? normalizeAmountInput(editingVehicle.finalPrice)
                          : '';
                        // Keep the final price in step while it has not been set separately.
                        const finalFollowsPrice =
                          !prevFinal || prevFinal === prevPrice || Boolean(editingVehicle && prevFinal === originalFinal);
                        return {
                          ...prev,
                          price: nextPrice,
                          finalPrice: finalFollowsPrice ? nextPrice : prev.finalPrice,
                        };
                      });
                    }}
                    placeholder="33,50,000"
                    className="w-full rounded-xl border px-3 py-2 pr-8 text-xs font-mono-tabular outline-none disabled:opacity-50"
                    style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs" style={{ color: 'var(--site-muted)' }}>
                    /-
                  </span>
                </div>
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>
                  Final Price (₹) {!canEditPrice && editingVehicle ? '(Locked)' : ''}
                </label>
                <div className="relative">
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    disabled={Boolean(editingVehicle) && !canEditPrice}
                    value={formatIndianAmountInput(form.finalPrice)}
                    onChange={(e) => setForm({ ...form, finalPrice: normalizeAmountInput(e.target.value) })}
                    placeholder="33,00,000"
                    className="w-full rounded-xl border px-3 py-2 pr-8 text-xs font-mono-tabular outline-none disabled:opacity-50"
                    style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs" style={{ color: 'var(--site-muted)' }}>
                    /-
                  </span>
                </div>
              </div>
              {isDealerLeadBoardType(form.boardType) && (
                <div>
                  <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>My Offer</label>
                  <div className="relative">
                    <input
                      type="text"
                      inputMode="numeric"
                      value={formatIndianAmountInput(form.myOffer)}
                      onChange={(e) => setForm({ ...form, myOffer: normalizeAmountInput(e.target.value) })}
                      placeholder="5,00,000"
                      className="w-full rounded-xl border px-3 py-2 pr-8 text-xs font-mono-tabular outline-none"
                      style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs" style={{ color: 'var(--site-muted)' }}>
                      /-
                    </span>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Dealer/Customer Name</label>
                <input
                  value={form.dealer}
                  onChange={(e) => setForm({ ...form, dealer: e.target.value })}
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                />
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Dealer/Customer Number (Optional)</label>
                <input
                  value={form.dealerNumber}
                  onChange={(e) => setForm({ ...form, dealerNumber: e.target.value })}
                  placeholder="9385588888"
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                />
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Dealer/Customer place</label>
                <input
                  value={form.dealerPlaces}
                  onChange={(e) => setForm({ ...form, dealerPlaces: e.target.value })}
                  placeholder="e.g. Trichy, Thanjavur"
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                />
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Contact Phone (Optional)</label>
                <input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="9385588888"
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                />
              </div>
              {isOlxBoardType(form.boardType) && (
                <>
                  <div className="sm:col-span-3">
                    <p className="text-xs font-semibold" style={{ color: 'var(--site-accent-bright)' }}>
                      OLX Stock fields
                    </p>
                  </div>
                  <div>
                    <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Mark (OLX)</label>
                    <input
                      value={form.mark}
                      onChange={(e) => setForm({ ...form, mark: e.target.value })}
                      placeholder="e.g. Good condition"
                      className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                      style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                    />
                  </div>
                </>
              )}
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Category</label>
                <select
                  value={form.boardType}
                  onChange={(e) => setForm({ ...form, boardType: e.target.value as VehicleBoardType })}
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)', color: 'var(--site-text)' }}
                >
                  {form.boardType === 'Non Tboard Vehicles' && (
                    <option value="Non Tboard Vehicles">Customer Profile Stocks · Non Tboard</option>
                  )}
                  {ADD_CAR_CATEGORIES.map((category) => (
                    <optgroup key={category.label} label={category.label}>
                      {category.options.map((option) => (
                        <option key={option.boardType || 'standard'} value={option.boardType}>
                          {`${category.label} · ${option.label}`}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-3 space-y-3 rounded-xl border p-3" style={{ borderColor: 'var(--site-border)' }}>
                <div>
                  <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Notes</label>
                  <textarea
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    placeholder="Short internal note about this vehicle…"
                    rows={2}
                    className="w-full rounded-xl border px-3 py-2 text-xs outline-none resize-y"
                    style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                  />
                </div>

                <div className="space-y-2.5">
                  <div>
                    <span className="text-[11px] font-semibold">Car Images</span>
                    <span className="ml-2 text-[10px]" style={{ color: 'var(--site-muted)' }}>
                      {form.images.length}/{MAX_VEHICLE_IMAGES} photos · tap Add Photos to pick several at once · auto-compressed to 2 MB each
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {form.images.map((url, index) => (
                      <div
                        key={`${url}-${index}`}
                        className="relative aspect-[4/3] overflow-hidden rounded-lg border"
                        style={{ borderColor: 'var(--site-border)' }}
                      >
                        <img
                          src={url}
                          alt={`Car preview ${index + 1}`}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                        <span className="absolute left-1.5 top-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[9px] font-semibold text-white">
                          {index === 0 ? 'Main' : `Image ${index + 1}`}
                        </span>
                        <div className="absolute inset-x-1 bottom-1 flex gap-1">
                          <label className="flex-1 cursor-pointer rounded bg-black/70 px-1 py-1 text-center text-[9px] font-semibold text-white">
                            Replace
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              disabled={imageUploading}
                              onChange={(e) => void handleImageUpload(e, index)}
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => removeImage(index)}
                            className="flex-1 rounded bg-red-600/85 px-1 py-1 text-[9px] font-semibold text-white"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    ))}
                    {form.images.length < MAX_VEHICLE_IMAGES && (
                      <label
                        className="flex aspect-[4/3] cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed text-center"
                        style={{
                          borderColor: 'var(--site-border)',
                          color: 'var(--site-muted)',
                          opacity: imageUploading ? 0.6 : 1,
                        }}
                      >
                        <ImagePlus className="h-5 w-5" />
                        <span className="text-[10px] font-semibold" style={{ color: 'var(--site-text)' }}>
                          {imageUploading
                            ? 'Uploading…'
                            : form.images.length === 0
                              ? 'Add Photos'
                              : 'Add More Photos'}
                        </span>
                        <span className="text-[9px]">
                          {MAX_VEHICLE_IMAGES - form.images.length} photo
                          {MAX_VEHICLE_IMAGES - form.images.length === 1 ? '' : 's'} left
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          className="hidden"
                          disabled={imageUploading}
                          onChange={(e) => void handleImageUpload(e)}
                        />
                      </label>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px]" style={{ color: 'var(--site-muted)' }}>
                      Use a showroom photo:
                    </span>
                    <select
                      value={
                        IMAGE_PRESETS.some((preset) => preset.url === form.images[0])
                          ? form.images[0]
                          : ''
                      }
                      onChange={(e) => applyImagePreset(e.target.value)}
                      className="min-w-0 flex-1 rounded-lg border px-2 py-1.5 text-[11px] outline-none"
                      style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                    >
                      <option value="">Choose preset…</option>
                      {IMAGE_PRESETS.map((p) => (
                        <option key={p.url} value={p.url}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.featured}
                    onChange={(e) => setForm({ ...form, featured: e.target.checked })}
                  />
                  <span>Featured on Storefront</span>
                </label>
              </div>

              <div className="sm:col-span-3 flex justify-end gap-3 pt-2">
                {editingVehicle && canAdd && getOlxCopyBoardType(form.boardType) && (
                  <button
                    type="button"
                    onClick={handleCopyToOlx}
                    disabled={saving || copyingToOlx}
                    className="mr-auto inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold disabled:opacity-60"
                    style={{ borderColor: 'var(--site-accent)', color: 'var(--site-accent-bright)' }}
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>{copyingToOlx ? 'Copying…' : 'Copy to OLX'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border px-4 py-2 text-xs font-semibold"
                  style={{ borderColor: 'var(--site-border)' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl px-5 py-2 text-xs font-semibold"
                  style={{ backgroundColor: 'var(--site-accent)', color: 'var(--site-accent-contrast)' }}
                >
                  {saving ? 'Saving…' : editingVehicle ? 'Save Changes' : 'Publish Vehicle'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
