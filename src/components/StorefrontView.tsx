import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Car,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  Copy,
  Download,
  Heart,
  ImagePlus,
  Mail,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { apiRequest, uploadVehicleImages } from '../lib/api.ts';
import {
  formatAmountLikeInput,
  formatBudgetLabel,
  formatDateOnly,
  formatIndianAmountInput,
  formatInrAmount,
  formatInrFull,
  formatInrLakhs,
  formatKm,
  formatRelativeTime,
  normalizeAmountInput,
  safeExternalHref,
} from '../lib/format.ts';
import { DealerDirectoryPanel } from './DealerDirectoryPanel.tsx';
import { SalesFollowUpsPanel } from './dashboard/SalesFollowUpsPanel.tsx';
import { Pagination, paginate } from './ui/Pagination.tsx';
import { PREFERRED_FUEL_OPTIONS, TRANSMISSION_OPTIONS } from '../lib/enquiryOptions.ts';
import {
  DEFAULT_VEHICLE_YEAR,
  formatOwnerLabel,
  INSURANCE_STATUS_OPTIONS,
  OWNER_OPTIONS,
  TYRE_CONDITION_OPTIONS,
} from '../lib/vehicleOptions.ts';
import { focusNextFieldOnEnter } from '../lib/formNavigation.ts';
import {
  getVehicleImages,
  getOlxCopyBoardType,
  hasEvBoardFields,
  hasTboardBoardFields,
  isDealerLeadBoardType,
  isOlxBoardType,
  isPremiumBoardType,
  MAX_VEHICLE_IMAGES,
  type Enquiry,
  type EnquiryStatus,
  type Vehicle,
  type VehicleBoardType,
} from '../../shared/types.ts';

const CAR_IMAGE_PRESETS = [
  { label: 'Flagship SUV Studio', url: '/src/assets/images/vehicle_suv_flagship_1795250937139.jpg' },
  { label: 'Silver Crossover Studio', url: '/src/assets/images/vehicle_crossover_silver_1795250937315.jpg' },
  { label: 'Crimson EV / Sport Studio', url: '/src/assets/images/vehicle_electric_crimson_1795250939150.jpg' },
];

const NEW_ENQUIRY_STATUS_LIST: EnquiryStatus[] = ['No Response', 'Hot', 'Enquiry', 'Just Enquiry'];
const ENQUIRY_FILTER_STATUS_LIST: EnquiryStatus[] = ['No Response', 'Just Enquiry', 'Enquiry', 'Hot'];
type EnquiryStatusFilter = 'All' | EnquiryStatus;
const DEFAULT_CARD_CALL_NUMBER = '9884588880';
const DEFAULT_CARD_WHATSAPP_NUMBER = '919884588880';
const TODAY_ISO = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};
const INITIAL_VISIBLE_CARDS = 8;

type CollectionView = 'all' | 'budget' | 'premium' | 'ev' | 'tboard';
type BudgetBand = 'all' | '1-5' | '5-10' | '10-15' | '15plus';
type WorkspaceTab =
  | 'all-cars'
  | 'add-car'
  | 'add-enquiry'
  | 'all-enquiries'
  | 'olx-stocks'
  | 'dealer-profile-leads'
  | 'office-enquiries'
  | 'olx-enquiries'
  | 'purchasing-dealers'
  | 'dealer-catalogs'
  | 'trichy-dealers'
  | 'sales-followups';

const COLLECTION_VIEWS: Array<{ key: CollectionView; label: string }> = [
  { key: 'all', label: 'All Views' },
  { key: 'budget', label: 'Budget' },
  { key: 'premium', label: 'Premium' },
  { key: 'ev', label: 'EV' },
  { key: 'tboard', label: 'Tboard' },
];

const BUDGET_BANDS: Array<{ key: BudgetBand; label: string }> = [
  { key: 'all', label: 'All' },
  { key: '1-5', label: '1–5 Lakhs' },
  { key: '5-10', label: '5–10 Lakhs' },
  { key: '10-15', label: '10–15 Lakhs' },
  { key: '15plus', label: '15L Above' },
];

const matchesBudgetBand = (vehicle: Vehicle, band: BudgetBand): boolean => {
  const lakhs = vehicle.finalPrice / 100000;
  if (band === '1-5') return lakhs >= 1 && lakhs <= 5;
  if (band === '5-10') return lakhs > 5 && lakhs <= 10;
  if (band === '10-15') return lakhs > 10 && lakhs <= 15;
  if (band === '15plus') return lakhs > 15;
  return true;
};

const budgetTextToLakhs = (value?: string): number | null => {
  if (!value) return null;
  const raw = value.toLowerCase().replace(/,/g, '').trim();
  const m = raw.match(/(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n)) return null;
  if (raw.includes('cr')) return n * 100;
  if (raw.includes('lakh') || raw.includes('lac') || /\bl\b/.test(raw)) return n;
  if (n >= 1000) return n / 100000;
  return n;
};

const matchesEnquiryBudgetBand = (budget: string | undefined, band: BudgetBand): boolean => {
  if (band === 'all') return true;
  const lakhs = budgetTextToLakhs(budget);
  if (lakhs === null) return false;
  if (band === '1-5') return lakhs >= 1 && lakhs <= 5;
  if (band === '5-10') return lakhs > 5 && lakhs <= 10;
  if (band === '10-15') return lakhs > 10 && lakhs <= 15;
  if (band === '15plus') return lakhs > 15;
  return true;
};

const isEvVehicle = (vehicle: Vehicle): boolean =>
  hasEvBoardFields(vehicle.boardType) || /\bev\b|electric/i.test(vehicle.fuel);

const isTboardVehicle = (vehicle: Vehicle): boolean => hasTboardBoardFields(vehicle.boardType);

const matchesCollectionView = (vehicle: Vehicle, view: CollectionView, band: BudgetBand): boolean => {
  if (view === 'premium') return isPremiumBoardType(vehicle.boardType);
  if (view === 'budget') return matchesBudgetBand(vehicle, band);
  if (view === 'ev') return isEvVehicle(vehicle);
  if (view === 'tboard') return isTboardVehicle(vehicle);
  return true;
};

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

interface StorefrontViewProps {
  externalEnquiryTrigger?: number;
}

export function StorefrontView({ externalEnquiryTrigger }: StorefrontViewProps) {
  const {
    siteContent,
    vehicles,
    enquiries,
    shortlist,
    toggleShortlist,
    trackAnalytics,
    pushToast,
    user,
    token,
    prependEnquiry,
    refreshProtected,
  } = useApp();

  const isAdmin = user?.role === 'admin';
  const isOperator = user?.role === 'admin' || user?.role === 'staff';
  const canAddCar = isAdmin || Boolean(user?.permissions.canAddCar);
  const canEditCar = isAdmin || Boolean(user?.permissions.canEditCar);
  const canEditPrice = isAdmin || Boolean(user?.permissions.canEditPrice);
  const canDeleteCar = isAdmin || Boolean(user?.permissions.canDeleteCar);

  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('all-cars');
  const [showAddChooser, setShowAddChooser] = useState(false);

  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [primaryTab, setPrimaryTab] = useState<CollectionView>('all');
  const [budgetBand, setBudgetBand] = useState<BudgetBand>('all');
  const [olxView, setOlxView] = useState<CollectionView>('all');
  const [olxBudgetBand, setOlxBudgetBand] = useState<BudgetBand>('all');
  const [dealerView, setDealerView] = useState<CollectionView>('all');
  const [dealerBudgetBand, setDealerBudgetBand] = useState<BudgetBand>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [dealerQuery, setDealerQuery] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'featured' | 'price-low' | 'price-high' | 'year' | 'km'>('newest');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [visibleCardCount, setVisibleCardCount] = useState<number>(INITIAL_VISIBLE_CARDS);
  const [olxVisibleCount, setOlxVisibleCount] = useState<number>(INITIAL_VISIBLE_CARDS);
  const [dealerVisibleCount, setDealerVisibleCount] = useState<number>(INITIAL_VISIBLE_CARDS);

  // Full multi-facet filters matching reference site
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

  const [selectedVehicle, setSelectedVehicle] = useState<Vehicle | null>(null);
  const [selectedVehicleImageIndex, setSelectedVehicleImageIndex] = useState(0);
  const [enquiryModalOpen, setEnquiryModalOpen] = useState(false);
  const [enquiryVehicle, setEnquiryVehicle] = useState<Vehicle | null>(null);

  // Send car card photos to customer WhatsApp
  const [customerWhatsappOpen, setCustomerWhatsappOpen] = useState(false);
  const [customerWhatsappBusy, setCustomerWhatsappBusy] = useState(false);
  const [customerWhatsappNumbers, setCustomerWhatsappNumbers] = useState('');

  // Inline Frontend "Add Enquiry" Section State
  const [inlineCustomer, setInlineCustomer] = useState('');
  const [inlinePhone, setInlinePhone] = useState('');
  const [inlineVehicle, setInlineVehicle] = useState('');
  const [inlineBudget, setInlineBudget] = useState('');
  const [inlineLocation, setInlineLocation] = useState('');
  const [inlineDate, setInlineDate] = useState(TODAY_ISO());
  const [inlineOlxId, setInlineOlxId] = useState('');
  const [inlineEnquiryCategory, setInlineEnquiryCategory] = useState<'office' | 'olx'>('office');
  const [inlineStatus, setInlineStatus] = useState<EnquiryStatus>('Just Enquiry');
  const [inlinePreferredFuel, setInlinePreferredFuel] = useState('Any Fuel');
  const [inlineTransmission, setInlineTransmission] = useState('Any Transmission');
  const [inlineMessage, setInlineMessage] = useState('');
  const [inlineSubmitting, setInlineSubmitting] = useState(false);
  const [inlineSuccess, setInlineSuccess] = useState(false);
  const [inlineFormKey, setInlineFormKey] = useState(0);

  // Modal Enquiry Form State
  const [enqName, setEnqName] = useState('');
  const [enqPhone, setEnqPhone] = useState('');
  const [enqEmail, setEnqEmail] = useState('');
  const [enqBudget, setEnqBudget] = useState('');
  const [enqLocation, setEnqLocation] = useState('');
  const [enqDate, setEnqDate] = useState(TODAY_ISO());
  const [enqOlxId, setEnqOlxId] = useState('');
  const [enqStatus, setEnqStatus] = useState<EnquiryStatus>('Just Enquiry');
  const [enqPreferredFuel, setEnqPreferredFuel] = useState('Any Fuel');
  const [enqTransmission, setEnqTransmission] = useState('Any Transmission');
  const [enqMessage, setEnqMessage] = useState('');
  const [enqSubmitting, setEnqSubmitting] = useState(false);
  const [enqSuccess, setEnqSuccess] = useState(false);

  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const carImageScrollRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Frontend Add / Edit Car State
  const [editingVehicle, setEditingVehicle] = useState<Vehicle | null>(null);
  const [carSaving, setCarSaving] = useState(false);
  const [copyingToOlx, setCopyingToOlx] = useState(false);
  const [imageUploading, setImageUploading] = useState(false);
  const [carSuccess, setCarSuccess] = useState<string | null>(null);
  const [carForm, setCarForm] = useState({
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
    dealer: '',
    dealerNumber: '',
    dealerPlaces: '',
    notes: '',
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

  // Frontend View All Enquiries Filter State
  const [officeNameSearch, setOfficeNameSearch] = useState('');
  const [officePhoneSearch, setOfficePhoneSearch] = useState('');
  const [officeLocationSearch, setOfficeLocationSearch] = useState('');
  const [officeVehicleSearch, setOfficeVehicleSearch] = useState('');
  const [officeBudgetBand, setOfficeBudgetBand] = useState<BudgetBand>('all');
  const [olxNameSearch, setOlxNameSearch] = useState('');
  const [olxPhoneSearch, setOlxPhoneSearch] = useState('');
  const [olxLocationSearch, setOlxLocationSearch] = useState('');
  const [olxVehicleSearch, setOlxVehicleSearch] = useState('');
  const [olxEnquiryBudgetBand, setOlxEnquiryBudgetBand] = useState<BudgetBand>('all');
  const [olxStatusFilter, setOlxStatusFilter] = useState<EnquiryStatusFilter>('All');
  const [enqOfficePage, setEnqOfficePage] = useState(1);
  const [enqOlxPage, setEnqOlxPage] = useState(1);
  const [editingEnquiry, setEditingEnquiry] = useState<Enquiry | null>(null);
  const [enquiryEditCategory, setEnquiryEditCategory] = useState<'office' | 'olx'>('office');
  const [enquiryEditSaving, setEnquiryEditSaving] = useState(false);
  const [enquiryEditForm, setEnquiryEditForm] = useState({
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

  useEffect(() => {
    trackAnalytics({ type: 'page_view', path: '/', label: 'Storefront Home' });
  }, [trackAnalytics]);

  useEffect(() => {
    if (externalEnquiryTrigger && externalEnquiryTrigger > 0) {
      setEnquiryVehicle(null);
      setEnqSuccess(false);
      setEnquiryModalOpen(true);
    }
  }, [externalEnquiryTrigger]);

  useEffect(() => {
    if (user) {
      setEnqName((prev) => prev || user.name);
      setEnqEmail((prev) => prev || user.email);
      setEnqPhone((prev) => prev || user.phone || '');
      setInlineCustomer((prev) => prev || user.name);
      setInlinePhone((prev) => prev || user.phone || '');
    }
  }, [user]);

  const brands = useMemo(() => Array.from(new Set(vehicles.map((v) => v.brand))).sort(), [vehicles]);
  const fuels = useMemo(() => Array.from(new Set(vehicles.map((v) => v.fuel))).sort(), [vehicles]);
  const colours = useMemo(() => Array.from(new Set(vehicles.map((v) => v.colour))).sort(), [vehicles]);
  const years = useMemo(() => {
    const yrs = vehicles
      .map((v) => Number(String(v.year).match(/\d{4}/)?.[0] || 0))
      .filter((y) => y > 2000);
    return Array.from(new Set(yrs)).sort((a, b) => a - b);
  }, [vehicles]);

  const searchedVehicles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const dq = dealerQuery.trim().toLowerCase();
    const list = vehicles.filter((v) => {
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
          Number(a.km.replace(/[^0-9]/g, '') || 999999) - Number(b.km.replace(/[^0-9]/g, '') || 999999)
      );
    } else {
      sorted.sort((a, b) => Number(b.featured) - Number(a.featured));
    }
    return sorted;
  }, [
    vehicles,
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
    searchQuery,
    dealerQuery,
    sortBy,
  ]);

  // Section 1: Customer profile stocks (excludes OLX stock and dealer profile leads)
  const regularVehicles = useMemo(() => {
    const list = searchedVehicles.filter(
      (v) => !isOlxBoardType(v.boardType) && !isDealerLeadBoardType(v.boardType)
    );
    return list.filter((v) => matchesCollectionView(v, primaryTab, budgetBand));
  }, [searchedVehicles, primaryTab, budgetBand]);

  // Section 2: OLX stock cars
  const olxVehicles = useMemo(() => {
    const list = searchedVehicles.filter((v) => isOlxBoardType(v.boardType));
    return list.filter((v) => matchesCollectionView(v, olxView, olxBudgetBand));
  }, [searchedVehicles, olxView, olxBudgetBand]);

  // Section 3: Dealer profile leads cars
  const dealerLeadVehicles = useMemo(() => {
    const list = searchedVehicles.filter((v) => isDealerLeadBoardType(v.boardType));
    return list.filter((v) => matchesCollectionView(v, dealerView, dealerBudgetBand));
  }, [searchedVehicles, dealerView, dealerBudgetBand]);

  useEffect(() => {
    setVisibleCardCount(INITIAL_VISIBLE_CARDS);
    setOlxVisibleCount(INITIAL_VISIBLE_CARDS);
    setDealerVisibleCount(INITIAL_VISIBLE_CARDS);
  }, [
    primaryTab,
    budgetBand,
    olxView,
    olxBudgetBand,
    dealerView,
    dealerBudgetBand,
    searchQuery,
    dealerQuery,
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

  const handleOpenVehicle = (v: Vehicle) => {
    setSelectedVehicle(v);
    setSelectedVehicleImageIndex(0);
    trackAnalytics({
      type: 'vehicle_view',
      path: `/inventory/${v.id}`,
      vehicleId: v.id,
      label: `${v.brand} ${v.model} (${v.year})`,
    });
  };

  const handleOpenEnquiryForVehicle = (v: Vehicle) => {
    setSelectedVehicle(null);
    setSelectedVehicleImageIndex(0);
    setEnquiryVehicle(v);
    setEnqBudget(String(v.finalPrice));
    setEnqMessage(`I am interested in the ${v.brand} ${v.model} ${v.year} (${v.reg}). Please share full details.`);
    setEnqSuccess(false);
    setEnquiryModalOpen(true);
  };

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
      if (!matchesEnquiryBudgetBand(e.budget, officeBudgetBand)) return false;
      return true;
    });
  }, [enquiries, officeNameSearch, officePhoneSearch, officeLocationSearch, officeVehicleSearch, officeBudgetBand]);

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
      if (!matchesEnquiryBudgetBand(e.budget, olxEnquiryBudgetBand)) return false;
      return true;
    });
  }, [enquiries, olxNameSearch, olxPhoneSearch, olxLocationSearch, olxVehicleSearch, olxEnquiryBudgetBand, olxStatusFilter]);

  useEffect(() => {
    setEnqOfficePage(1);
  }, [officeNameSearch, officePhoneSearch, officeLocationSearch, officeVehicleSearch, officeBudgetBand]);

  useEffect(() => {
    setEnqOlxPage(1);
  }, [olxNameSearch, olxPhoneSearch, olxLocationSearch, olxVehicleSearch, olxEnquiryBudgetBand, olxStatusFilter]);

  useEffect(() => {
    const max = Math.max(1, Math.ceil(officeEnquiries.length / 10));
    if (enqOfficePage > max) setEnqOfficePage(max);
  }, [officeEnquiries.length, enqOfficePage]);

  useEffect(() => {
    const max = Math.max(1, Math.ceil(olxEnquiries.length / 10));
    if (enqOlxPage > max) setEnqOlxPage(max);
  }, [olxEnquiries.length, enqOlxPage]);

  const officePagedEnquiries = useMemo(
    () => paginate(officeEnquiries, enqOfficePage, 10),
    [officeEnquiries, enqOfficePage]
  );
  const olxPagedEnquiries = useMemo(
    () => paginate(olxEnquiries, enqOlxPage, 10),
    [olxEnquiries, enqOlxPage]
  );

  const scrollToSection = (id: string) => {
    setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleSelectWorkspaceTab = (tab: WorkspaceTab) => {
    setWorkspaceTab(tab);
    if (tab === 'all-cars') scrollToSection('inventory');
    if (tab === 'add-car') scrollToSection('add-car');
    if (tab === 'add-enquiry') scrollToSection('enquiries');
    if (tab === 'all-enquiries') scrollToSection('all-enquiries');
    if (tab === 'olx-stocks') scrollToSection('olx-stocks');
    if (tab === 'dealer-profile-leads') scrollToSection('dealer-profile-leads');
    if (tab === 'office-enquiries') scrollToSection('office-add-enquiry');
    if (tab === 'olx-enquiries') scrollToSection('olx-add-enquiry');
    if (tab === 'purchasing-dealers') scrollToSection('purchasing-dealers');
    if (tab === 'dealer-catalogs') scrollToSection('dealer-catalogs');
    if (tab === 'trichy-dealers') scrollToSection('trichy-dealers');
    if (tab === 'sales-followups') scrollToSection('sales-followups');
  };

  const openAddCarChooser = () => {
    setEditingVehicle(null);
    setCarSuccess(null);
    setWorkspaceTab('all-cars');
    setShowAddChooser(true);
    scrollToSection('add-car-category');
  };

  const handleOpenAddCarForm = (boardType: VehicleBoardType = '') => {
    setEditingVehicle(null);
    setCarSuccess(null);
    setShowAddChooser(false);
    setCarForm({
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
      fc: '',
      insurance: '',
      permit: '',
      tyres: '',
      mark: '',
      batteryCapacity: '',
      myOffer: '',
      boardType,
      status: 'Available' as Vehicle['status'],
      featured: false,
      images: [],
    });
    setWorkspaceTab('add-car');
    scrollToSection('add-car');
  };

  const handleStartEditCar = (v: Vehicle) => {
    setSelectedVehicle(null);
    setEditingVehicle(v);
    setCarSuccess(null);
    setShowAddChooser(false);
    setCarForm({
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
      fc: v.fc || '',
      insurance: v.insurance || '',
      permit: v.permit || '',
      boardType: v.boardType || '',
      tyres: (v as any).tyres || '',
      mark: (v as any).mark || '',
      batteryCapacity: (v as any).batteryCapacity || '',
      myOffer: normalizeAmountInput((v as any).myOffer || ''),
      status: v.status,
      featured: v.featured,
      images: getVehicleImages(v),
    });
    handleSelectWorkspaceTab('add-car');
  };

  const buildCarPayload = (boardType: VehicleBoardType = carForm.boardType) => {
    const payload: Record<string, unknown> = {
      date: carForm.date,
      brand: carForm.brand,
      model: carForm.model,
      year: carForm.year,
      variant: carForm.variant,
      reg: carForm.reg,
      owner: carForm.owner,
      colour: carForm.colour,
      fuel: carForm.fuel,
      trans: carForm.trans,
      km: carForm.km,
      dealer: carForm.dealer,
      dealerNumber: carForm.dealerNumber,
      dealerPlaces: carForm.dealerPlaces,
      notes: carForm.notes,
      fc: carForm.fc,
      insurance: carForm.insurance,
      permit: carForm.permit,
      tyres: carForm.tyres,
      mark: carForm.mark,
      batteryCapacity: carForm.batteryCapacity,
      myOffer: carForm.myOffer,
      boardType,
      status: carForm.status,
      featured: carForm.featured,
      imageUrl: carForm.images[0] || CAR_IMAGE_PRESETS[0].url,
      imageUrl2: carForm.images[1] || '',
      imageUrls: carForm.images,
    };
    if (!editingVehicle || canEditPrice) {
      const priceValue = Number(carForm.price);
      const finalValue = Number(carForm.finalPrice || carForm.price);
      payload.price = priceValue;
      payload.finalPrice = finalValue;
    }
    return payload;
  };

  const handleSaveFrontendCar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setCarSaving(true);
    setCarSuccess(null);
    try {
      const payload = buildCarPayload();

      if (editingVehicle) {
        await apiRequest(`/api/vehicles/${editingVehicle.id}`, {
          method: 'PATCH',
          body: payload,
          token,
        });
        setCarSuccess(`${carForm.year} ${carForm.brand} ${carForm.model} updated successfully.`);
        pushToast({
          title: 'Vehicle Updated',
          message: `${carForm.year} ${carForm.brand} ${carForm.model} saved.`,
          type: 'inventory',
        });
        setEditingVehicle(null);
      } else {
        await apiRequest('/api/vehicles', {
          method: 'POST',
          body: payload,
          token,
        });
        setCarSuccess(`${carForm.year} ${carForm.brand} ${carForm.model} added to live inventory.`);
        pushToast({
          title: 'Vehicle Added',
          message: `${carForm.year} ${carForm.brand} ${carForm.model} published.`,
          type: 'inventory',
        });
        setCarForm((prev) => ({
          ...prev,
          date: TODAY_ISO(),
          brand: '',
          model: '',
          variant: '',
          reg: 'TN-',
          km: '',
          price: '',
          finalPrice: '',
          dealerNumber: '',
          dealerPlaces: '',
          notes: '',
          fc: '',
          insurance: '',
          permit: '',
          tyres: '',
          mark: '',
          batteryCapacity: '',
          myOffer: '',
          boardType: '',
          images: [],
        }));
        resetFilters();
        setSortBy('newest');
        setWorkspaceTab('all-cars');
        scrollToSection('inventory');
      }
      await refreshProtected();
    } catch (err: unknown) {
      pushToast({
        title: 'Vehicle Save Failed',
        message: err instanceof Error ? err.message : 'Unable to save vehicle',
        type: 'system',
      });
    } finally {
      setCarSaving(false);
    }
  };

  /** Duplicates the vehicle being edited into the matching OLX Stock section. */
  const handleCopyToOlx = async () => {
    if (!token || !editingVehicle) return;
    const olxBoardType = getOlxCopyBoardType(carForm.boardType);
    if (!olxBoardType) return;
    setCopyingToOlx(true);
    setCarSuccess(null);
    try {
      const payload = buildCarPayload(olxBoardType);
      // A new listing always needs a price, even when the editor is price-locked.
      payload.price = Number(carForm.price);
      payload.finalPrice = Number(carForm.finalPrice || carForm.price);
      payload.status = 'Available';
      payload.dealerType = editingVehicle.dealerType;
      await apiRequest('/api/vehicles', {
        method: 'POST',
        body: payload,
        token,
      });
      await refreshProtected();
      setCarSuccess(
        `${carForm.year} ${carForm.brand} ${carForm.model} was also copied to OLX Stocks.`
      );
      pushToast({
        title: 'Copied to OLX',
        message: `${carForm.year} ${carForm.brand} ${carForm.model} was also added to OLX Stocks.`,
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

  const handleCarFormKeyDown = (event: React.KeyboardEvent<HTMLFormElement>) => {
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

  const scrollCarImages = (id: string, direction: -1 | 1) => {
    const element = carImageScrollRefs.current[id];
    if (!element) return;
    element.scrollBy({ left: direction * element.clientWidth, behavior: 'smooth' });
  };

  const handleCarImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    replaceIndex?: number
  ) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0 || !token) return;
    const slotsAvailable =
      replaceIndex !== undefined ? 1 : Math.max(0, MAX_VEHICLE_IMAGES - carForm.images.length);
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
      setCarForm((prev) => {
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

  const removeCarImage = (index: number) => {
    setCarForm((prev) => ({
      ...prev,
      images: prev.images.filter((_, imageIndex) => imageIndex !== index),
    }));
  };

  const applyCarImagePreset = (value: string) => {
    if (!value) return;
    setCarForm((prev) => {
      const next = [...prev.images];
      if (next.length === 0) next.push(value);
      else next[0] = value;
      return { ...prev, images: next.slice(0, MAX_VEHICLE_IMAGES) };
    });
  };

  const handleDeleteFrontendCar = async (v: Vehicle) => {
    if (!token || !canDeleteCar) return;
    if (!window.confirm(`Delete ${v.year} ${v.brand} ${v.model} from the inventory? This cannot be undone.`)) return;
    try {
      await apiRequest(`/api/vehicles/${v.id}`, { method: 'DELETE', token });
      setSelectedVehicle(null);
      setSelectedVehicleImageIndex(0);
      await refreshProtected();
      pushToast({
        title: 'Vehicle Removed',
        message: `${v.year} ${v.brand} ${v.model} removed from catalog.`,
        type: 'inventory',
      });
    } catch (err: unknown) {
      pushToast({
        title: 'Delete Failed',
        message: err instanceof Error ? err.message : 'Unable to delete vehicle',
        type: 'system',
      });
    }
  };

  const handleUpdateEnquiryStatus = async (id: string, status: EnquiryStatus) => {
    if (!token || !isOperator) return;
    try {
      await apiRequest(`/api/enquiries/${id}`, {
        method: 'PATCH',
        body: { status },
        token,
      });
      await refreshProtected();
    } catch (err: unknown) {
      pushToast({
        title: 'Status Update Failed',
        message: err instanceof Error ? err.message : 'Unable to update status',
        type: 'system',
      });
    }
  };

  const handleStartEditEnquiry = (enquiry: Enquiry) => {
    setEditingEnquiry(enquiry);
    setEnquiryEditCategory(
      enquiry.olxId || enquiry.status === 'OLX enquiry' ? 'olx' : 'office'
    );
    setEnquiryEditForm({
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

  const handleSaveEnquiryEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !editingEnquiry || !isOperator) return;
    const editIsOlx =
      enquiryEditCategory === 'olx' ||
      enquiryEditForm.status === 'OLX enquiry' ||
      Boolean(enquiryEditForm.olxId.trim());
    if (editIsOlx && !enquiryEditForm.olxId.trim()) {
      pushToast({ title: 'Missing OLX ID', message: 'Enter OLX ID for OLX enquiries.', type: 'system' });
      return;
    }
    setEnquiryEditSaving(true);
    try {
      await apiRequest(`/api/enquiries/${editingEnquiry.id}`, {
        method: 'PATCH',
        body: {
          customerName: enquiryEditForm.customerName,
          phone: enquiryEditForm.phone,
          vehicleId: '',
          vehicleLabel: enquiryEditForm.vehicleLabel.trim() || 'Custom Vehicle Request',
          budget: enquiryEditForm.budget,
          location: enquiryEditForm.location,
          date: enquiryEditForm.date,
          olxId: editIsOlx ? enquiryEditForm.olxId.trim() : '',
          preferredFuel:
            enquiryEditForm.preferredFuel === 'Any Fuel' ? '' : enquiryEditForm.preferredFuel,
          transmission:
            enquiryEditForm.transmission === 'Any Transmission'
              ? ''
              : enquiryEditForm.transmission,
          message: enquiryEditForm.message,
          notes: enquiryEditForm.notes,
          status: enquiryEditForm.status,
        },
        token,
      });
      await refreshProtected();
      setEditingEnquiry(null);
      pushToast({ title: 'Enquiry Updated', message: `${enquiryEditForm.customerName}'s enquiry was saved.`, type: 'enquiry' });
    } catch (err: unknown) {
      pushToast({ title: 'Update Failed', message: err instanceof Error ? err.message : 'Unable to update enquiry', type: 'system' });
    } finally {
      setEnquiryEditSaving(false);
    }
  };

  const handleDeleteEnquiry = async (enquiry: Enquiry) => {
    if (!token || !isAdmin) return;
    if (!window.confirm(`Delete ${enquiry.customerName}'s enquiry? This cannot be undone.`)) return;
    try {
      await apiRequest(`/api/enquiries/${enquiry.id}`, { method: 'DELETE', token });
      await refreshProtected();
      pushToast({ title: 'Enquiry Deleted', message: `${enquiry.customerName}'s enquiry was removed.`, type: 'enquiry' });
    } catch (err: unknown) {
      pushToast({ title: 'Delete Failed', message: err instanceof Error ? err.message : 'Unable to delete enquiry', type: 'system' });
    }
  };

  const handleExportEnquiriesCsv = () => {
    const rows = [
      ['ID', 'Customer', 'Phone', 'Email', 'Vehicle', 'Budget', 'Location', 'Date', 'OLX ID', 'Preferred Fuel', 'Transmission', 'Status', 'Source', 'Message', 'Created'],
      ...[...officeEnquiries, ...olxEnquiries].map((e) => [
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
        e.message,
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

  const handleSubmitModalEnquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setEnqSubmitting(true);
    try {
      const res = await apiRequest<{ enquiry: Enquiry }>('/api/enquiries', {
        method: 'POST',
        body: {
          vehicleId: enquiryVehicle?.id,
          vehicleLabel: enquiryVehicle
            ? `${enquiryVehicle.brand} ${enquiryVehicle.model} (${enquiryVehicle.year}) ${enquiryVehicle.variant}`
            : 'Showroom Visit / General Consultation',
          customerName: enqName,
          phone: enqPhone,
          email: enqEmail,
          budget: enqBudget,
          location: enqLocation,
          date: enqDate,
          olxId: enqStatus === 'OLX enquiry' ? enqOlxId : '',
          preferredFuel: enqPreferredFuel === 'Any Fuel' ? '' : enqPreferredFuel,
          transmission: enqTransmission === 'Any Transmission' ? '' : enqTransmission,
          status: enqStatus,
          message: enqMessage,
          source: 'website',
        },
        token,
      });
      prependEnquiry(res.enquiry);
      setEnqSuccess(true);
      pushToast({
        title: 'Enquiry Submitted',
        message: 'Our Trichy showroom team received your request.',
        type: 'enquiry',
      });
      setEnqName('');
      setEnqPhone('');
      setEnqEmail('');
      setEnqBudget('');
      setEnqLocation('');
      setEnqDate(TODAY_ISO());
      setEnqOlxId('');
      setEnqStatus('Just Enquiry');
      setEnqPreferredFuel('Any Fuel');
      setEnqTransmission('Any Transmission');
      setEnqMessage('');
    } catch (err: unknown) {
      pushToast({
        title: 'Submission Error',
        message: err instanceof Error ? err.message : 'Unable to submit enquiry',
        type: 'system',
      });
    } finally {
      setEnqSubmitting(false);
    }
  };

  const resetInlineEnquiryForm = () => {
    setInlineCustomer('');
    setInlinePhone('');
    setInlineVehicle('');
    setInlineBudget('');
    setInlineLocation('');
    setInlineDate(TODAY_ISO());
    setInlineOlxId('');
    setInlineEnquiryCategory('office');
    setInlineStatus('Just Enquiry');
    setInlinePreferredFuel('Any Fuel');
    setInlineTransmission('Any Transmission');
    setInlineMessage('');
    setInlineFormKey((key) => key + 1);
  };

  const handleSubmitInlineEnquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    if (inlineEnquiryCategory === 'olx' && !inlineOlxId.trim()) {
      pushToast({ title: 'Missing OLX ID', message: 'Enter OLX ID for OLX Add Enquiry.', type: 'system' });
      return;
    }
    setInlineSubmitting(true);
    setInlineSuccess(false);
    try {
      const vehicleLabel = inlineVehicle.trim() || 'Custom Vehicle Request';
      const composedMessage = inlineMessage.trim();

      const res = await apiRequest<{ enquiry: Enquiry }>('/api/enquiries', {
        method: 'POST',
        body: {
          vehicleLabel,
          customerName: inlineCustomer,
          phone: inlinePhone,
          budget: inlineBudget,
          location: inlineLocation,
          date: inlineDate,
          olxId: inlineEnquiryCategory === 'olx' ? inlineOlxId.trim() : '',
          preferredFuel: inlinePreferredFuel === 'Any Fuel' ? '' : inlinePreferredFuel,
          transmission: inlineTransmission === 'Any Transmission' ? '' : inlineTransmission,
          status: inlineStatus,
          message: composedMessage || 'Customer submitted an enquiry via the storefront form.',
          source: 'website',
        },
        token,
      });

      prependEnquiry(res.enquiry);
      setInlineSuccess(true);
      resetInlineEnquiryForm();
      pushToast({
        title: 'Enquiry Saved',
        message: `Enquiry for ${vehicleLabel} sent to the Auto Choice team.`,
        type: 'enquiry',
      });
    } catch (err: unknown) {
      pushToast({
        title: 'Submission Error',
        message: err instanceof Error ? err.message : 'Unable to submit enquiry',
        type: 'system',
      });
    } finally {
      setInlineSubmitting(false);
    }
  };

  const resetFilters = () => {
    setVisibleCardCount(INITIAL_VISIBLE_CARDS);
    setSearchQuery('');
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
    setPrimaryTab('all');
    setBudgetBand('all');
    setOlxView('all');
    setOlxBudgetBand('all');
    setDealerView('all');
    setDealerBudgetBand('all');
    setOlxVisibleCount(INITIAL_VISIBLE_CARDS);
    setDealerVisibleCount(INITIAL_VISIBLE_CARDS);
  };

  if (!siteContent) return null;

  const phoneNumbers = siteContent.contactPhone
    .split('/')
    .map((num) => num.trim())
    .filter(Boolean);

  const toCallDigits = (raw: string) => {
    const digits = (raw || '').replace(/[^0-9]/g, '');
    return digits.length >= 10 ? digits.slice(-10) : '';
  };

  const toWhatsappDigits = (raw: string) => {
    const digits = (raw || '').replace(/[^0-9]/g, '');
    if (digits.length >= 12) return digits.slice(-12);
    if (digits.length >= 10) return `91${digits.slice(-10)}`;
    return '';
  };

  const normalizeCustomerWhatsappNumbers = (raw: string): string[] => {
    const seen = new Set<string>();
    const numbers = raw
      .split(/[\n,;]+/)
      .map((part) => toWhatsappDigits(part.trim()))
      .filter(Boolean);
    return numbers.filter((number) => {
      if (seen.has(number)) return false;
      seen.add(number);
      return true;
    }).slice(0, 10);
  };

  const manualWhatsappRecipients = normalizeCustomerWhatsappNumbers(customerWhatsappNumbers);

  const getCardCallNumber = (vehicle?: Vehicle) => {
    const dealerNumber = vehicle ? toCallDigits(vehicle.dealerNumber || '') : '';
    if (dealerNumber) return dealerNumber;
    if (!isOperator) return DEFAULT_CARD_CALL_NUMBER;
    return toCallDigits(siteContent.cardCallNumber || '') || DEFAULT_CARD_CALL_NUMBER;
  };

  const getCardWhatsappNumber = (vehicle?: Vehicle) => {
    const dealerNumber = vehicle ? toWhatsappDigits(vehicle.dealerNumber || '') : '';
    if (dealerNumber) return dealerNumber;
    if (!isOperator) return DEFAULT_CARD_WHATSAPP_NUMBER;
    return toWhatsappDigits(siteContent.cardWhatsappNumber || '') || DEFAULT_CARD_WHATSAPP_NUMBER;
  };

  const formatCardContactNumber = (whatsappDigits: string) => {
    const tenDigits = whatsappDigits.slice(-10);
    return `+91 ${tenDigits.slice(0, 5)} ${tenDigits.slice(5)}`;
  };

  const toAbsoluteImageUrl = (url?: string): string => {
    if (!url) return '';
    const trimmed = url.trim();
    // Never put embedded/base64 or non-public URLs into share text.
    if (!trimmed || /^data:/i.test(trimmed) || /^blob:/i.test(trimmed)) return '';
    try {
      const parsed = new URL(trimmed, window.location.href);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
      return parsed.href;
    } catch {
      return '';
    }
  };

  const buildCustomerCarMessage = (vehicle: Vehicle): string => {
    const ownerLabel = formatOwnerLabel(vehicle.owner);
    const shareVersion = encodeURIComponent(vehicle.updatedAt || vehicle.date || '');
    const shareUrl = `${window.location.origin}/car/${encodeURIComponent(vehicle.id)}${shareVersion ? `?v=${shareVersion}` : ''}`;
    const displayPrice = vehicle.price || vehicle.finalPrice;
    const priceLines = [`Price: ${formatInrLakhs(displayPrice)} (${formatInrFull(displayPrice)})`];
    const imageUrl =
      getVehicleImages(vehicle)
        .map((url) => toAbsoluteImageUrl(url))
        .find((url) => url.length > 0) || '';
    const lines = [
      `*${vehicle.brand} ${vehicle.model}${vehicle.variant ? ` ${vehicle.variant}` : ''}*`,
      `Year: ${vehicle.year}`,
    ];
    if (imageUrl) {
      lines.push('', imageUrl);
    }
    lines.push(
      '',
      'View full details:',
      shareUrl,
      '',
      ...priceLines,
      `Registration: ${vehicle.reg}`,
      `Fuel: ${vehicle.fuel} | Transmission: ${vehicle.trans}`,
      `KM: ${formatKm(vehicle.km)} | Ownership: ${ownerLabel}`,
      `Colour: ${vehicle.colour}`,
    );
    if (vehicle.fc) lines.push(`FC: ${vehicle.fc}`);
    if (vehicle.insurance) lines.push(`Insurance: ${vehicle.insurance}`);
    if (vehicle.permit) lines.push(`Permit: ${vehicle.permit}`);
    if (vehicle.tyres) lines.push(`Tyres: ${vehicle.tyres}`);
    const contactNumbers = siteContent.contactPhone
      .split('/')
      .map((num) => num.trim())
      .filter(Boolean);
    lines.push('', 'Direct Contact', ...contactNumbers, siteContent.contactEmail);
    return lines.join('\n');
  };

  const fetchVehicleImageFiles = async (vehicle: Vehicle): Promise<File[]> => {
    const safeName =
      `${vehicle.brand}-${vehicle.model}`.replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '') || 'car';
    const urls = getVehicleImages(vehicle);
    const files = await Promise.all(
      urls.map(async (url, index) => {
        const absolute = toAbsoluteImageUrl(url);
        if (!absolute) return null;
        try {
          const response = await fetch(absolute);
          if (!response.ok) return null;
          const blob = await response.blob();
          if (!blob.type.startsWith('image/')) return null;
          const ext = (blob.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg').replace('svg+xml', 'svg');
          return new File([blob], `${safeName}-${index + 1}.${ext}`, { type: blob.type });
        } catch {
          return null;
        }
      })
    );
    return files.filter((file): file is File => file !== null);
  };

  const downloadVehicleImageFiles = (files: File[]) => {
    files.forEach((file) => {
      const href = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = href;
      link.download = file.name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(href), 1000);
    });
  };

  const handleShareCustomerWhatsapp = async (vehicle: Vehicle) => {
    setCustomerWhatsappBusy(true);
    try {
      const text = buildCustomerCarMessage(vehicle);
      const hasManualNumbers = customerWhatsappNumbers.trim().length > 0;
      if (hasManualNumbers && manualWhatsappRecipients.length === 0) {
        pushToast({
          title: 'Invalid WhatsApp Number',
          message: 'Enter a valid 10-digit number or leave the field blank.',
          type: 'system',
        });
        return;
      }

      if (manualWhatsappRecipients.length > 0) {
        manualWhatsappRecipients.forEach((number) => {
          window.open(
            `https://wa.me/${number}?text=${encodeURIComponent(text)}`,
            '_blank',
            'noopener,noreferrer'
          );
        });
        pushToast({
          title: 'WhatsApp Chat Opened',
          message: `${manualWhatsappRecipients.length} chat(s) opened with car details.`,
          type: 'enquiry',
        });
        setCustomerWhatsappOpen(false);
        setCustomerWhatsappNumbers('');
        return;
      }

      window.open(
        `https://wa.me/${getCardWhatsappNumber(vehicle)}?text=${encodeURIComponent(text)}`,
        '_blank',
        'noopener,noreferrer'
      );
      pushToast({
        title: 'WhatsApp Chat Opened',
        message: `Car details sent for ${vehicle.brand} ${vehicle.model}.`,
        type: 'enquiry',
      });
      setCustomerWhatsappOpen(false);
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      pushToast({
        title: 'Share Failed',
        message: err instanceof Error ? err.message : 'Unable to share car details',
        type: 'system',
      });
    } finally {
      setCustomerWhatsappBusy(false);
    }
  };

  const renderVehicleCard = (v: Vehicle) => {
    const isShortlisted = shortlist.includes(v.id);
    const saving = v.price - v.finalPrice;
    const images = getVehicleImages(v);
    return (
      <article
        key={v.id}
        className="group flex flex-col overflow-hidden rounded-2xl border transition-transform duration-200 hover:-translate-y-0.5"
        style={{
          backgroundColor: 'var(--site-surface)',
          borderColor: 'var(--site-border)',
        }}
      >
        {/* Image Container */}
        <div
          className="relative aspect-[16/11] w-full overflow-hidden cursor-pointer"
          style={{ backgroundColor: 'var(--site-surface-alt)' }}
          onClick={() => handleOpenVehicle(v)}
        >
          <div
            ref={(element) => {
              carImageScrollRefs.current[v.id] = element;
            }}
            className="car-image-scroll flex h-full w-full snap-x snap-mandatory overflow-x-auto"
          >
            {images.map((url, index) => {
              const imageKey = index === 0 ? v.id : `${v.id}-${index}`;
              if (failedImages[imageKey]) return null;
              return (
                <div key={`${url}-${index}`} className="h-full w-full shrink-0 snap-center">
                  <img
                    src={url}
                    alt={`${v.year} ${v.brand} ${v.model}${index > 0 ? ` view ${index + 1}` : ''}`}
                    referrerPolicy="no-referrer"
                    onError={() => setFailedImages((prev) => ({ ...prev, [imageKey]: true }))}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                </div>
              );
            })}
            {images.every((_, index) => failedImages[index === 0 ? v.id : `${v.id}-${index}`]) && (
              <div className="flex h-full w-full shrink-0 snap-center flex-col items-center justify-center p-6 text-center">
                <Car className="h-10 w-10 mb-2" style={{ color: 'var(--site-accent)' }} />
                <span className="text-sm font-semibold">{v.brand} {v.model}</span>
              </div>
            )}
          </div>
          {images.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  scrollCarImages(v.id, -1);
                }}
                aria-label={`Previous image of ${v.brand} ${v.model}`}
                className="absolute left-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm transition-colors hover:bg-black/85"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  scrollCarImages(v.id, 1);
                }}
                aria-label={`Next image of ${v.brand} ${v.model}`}
                className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm transition-colors hover:bg-black/85"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              void toggleShortlist(v.id);
            }}
            aria-label={isShortlisted ? `Remove ${v.model} from shortlist` : `Add ${v.model} to shortlist`}
            className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm transition-colors hover:bg-black/85"
          >
            <Heart
              className="h-4 w-4"
              fill={isShortlisted ? '#e8b06a' : 'none'}
              style={{ color: isShortlisted ? '#e8b06a' : '#ffffff' }}
            />
          </button>
        </div>

        {/* Clean Metadata & Price */}
        <div className="flex flex-1 flex-col justify-between p-3">
          <div>
            <p className="text-[11px] font-medium" style={{ color: 'var(--site-muted)' }}>
              Date: <span className="font-mono-tabular">{formatDateOnly(v.date)}</span>
            </p>

            <div className="mt-1.5 flex items-start justify-between gap-3">
              <button
                type="button"
                onClick={() => handleOpenVehicle(v)}
                className="text-left hover:underline"
                style={{ color: 'var(--site-text)' }}
              >
                <span className="block font-display text-base font-bold leading-snug">
                  <span className="block">{v.brand}</span>
                  <span className="block">{v.model}</span>
                </span>
                <span className="mt-1 block text-xs font-medium tracking-wide" style={{ color: 'var(--site-muted)' }}>{v.year}</span>
              </button>
              {v.status !== 'Available' && (
                <span
                  className="text-xs font-semibold shrink-0"
                  style={{ color: v.status === 'Reserved' ? '#fbbf24' : '#f87171' }}
                >
                  {v.status}
                </span>
              )}
            </div>

            <p className="mt-2 text-xs leading-relaxed" style={{ color: 'var(--site-text)' }}>
              Owner: {formatOwnerLabel(v.owner)}
            </p>

            <p className="mt-2 text-xs leading-relaxed" style={{ color: 'var(--site-text)' }}>
              {v.variant || 'Standard'} <span aria-hidden="true">·</span> {v.reg} <span aria-hidden="true">·</span> {v.colour} <span aria-hidden="true">·</span> {v.fuel}
            </p>

            <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--site-text)' }}>
              {v.trans} <span aria-hidden="true">·</span> Insurance: {v.insurance || '—'} <span aria-hidden="true">·</span> Tyres: {v.tyres || '—'} <span aria-hidden="true">·</span>{' '}
              <span className="font-mono-tabular">{formatKm(v.km)}</span>
            </p>

            {hasTboardBoardFields(v.boardType) && (v.fc || v.permit) && (
              <p className="mt-2 text-[11px] leading-relaxed" style={{ color: 'var(--site-text)' }}>
                Board: <span style={{ color: 'var(--site-text)' }}>{v.boardType || '—'}</span>
                {' · '}FC: <span style={{ color: 'var(--site-text)' }}>{v.fc || '—'}</span>
                {' · '}Permit: <span style={{ color: 'var(--site-text)' }}>{v.permit || '—'}</span>
              </p>
            )}
            {hasEvBoardFields(v.boardType) && v.batteryCapacity && (
              <p className="mt-1 text-[11px]" style={{ color: 'var(--site-muted)' }}>
                Battery Capacity: {v.batteryCapacity}
              </p>
            )}
            {isOperator && v.dealerPrice > 0 && (
              <p className="mt-1 text-[11px]" style={{ color: 'var(--site-accent-bright)' }}>
                Dealer Price: <span className="font-mono-tabular">{formatInrFull(v.dealerPrice)}</span>
              </p>
            )}
            {isOperator && isDealerLeadBoardType(v.boardType) && (
              <p className="mt-1 text-[11px]" style={{ color: 'var(--site-accent-bright)' }}>
                My Offer: <span className="font-mono-tabular">{formatInrAmount(v.myOffer)}</span>
              </p>
            )}

            {(v.dealer || v.dealerNumber || v.dealerPlaces) && (
              <div className="mt-3 space-y-1 text-[11px] leading-relaxed" style={{ color: 'var(--site-text)' }}>
                {v.dealer && (
                  <p>
                    Dealer / Customer Name: <span style={{ color: 'var(--site-text)' }}>{v.dealer}</span>
                  </p>
                )}
                {v.dealerNumber && (
                  <p>
                    Dealer / Customer Number: <span className="font-mono-tabular" style={{ color: 'var(--site-text)' }}>{v.dealerNumber}</span>
                  </p>
                )}
                {v.dealerPlaces && (
                  <p>
                    Dealer / Customer Place: <span style={{ color: 'var(--site-text)' }}>{v.dealerPlaces}</span>
                  </p>
                )}
              </div>
            )}
            {isOperator && v.notes && (
              <p className="mt-3 whitespace-pre-line text-[11px]" style={{ color: 'var(--site-muted)' }}>
                Notes: {v.notes}
              </p>
            )}
          </div>

            <div
              className="mt-4 border-t pt-4"
              style={{ borderColor: 'var(--site-border)' }}
            >
              {isOperator ? (
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[10px] uppercase tracking-wide" style={{ color: 'var(--site-muted)' }}>
                      Asking Price
                    </p>
                    <p className="font-mono-tabular text-lg font-bold" style={{ color: '#f87171' }}>
                      {formatInrLakhs(v.price)}
                    </p>
                    <p className="mt-1 font-mono-tabular text-[11px] font-semibold" style={{ color: 'var(--site-text)' }}>
                      You Save {saving > 0 ? formatInrLakhs(saving) : '₹0'}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] uppercase tracking-wide" style={{ color: 'var(--site-muted)' }}>
                      Final Price
                    </p>
                    <p className="font-mono-tabular text-lg font-bold" style={{ color: '#4ade80' }}>
                      {formatInrLakhs(v.finalPrice)}
                    </p>
                  </div>
                </div>
              ) : (
                <div>
                  <p className="text-[10px] uppercase tracking-wide" style={{ color: 'var(--site-muted)' }}>
                    Price
                  </p>
                  <p className="font-mono-tabular text-lg font-bold" style={{ color: 'var(--site-text)' }}>
                    {formatInrLakhs(v.finalPrice)}
                  </p>
                </div>
              )}

            <div
              className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3"
              style={{ borderColor: 'var(--site-border)' }}
            >
              {canEditCar && (
                <button
                  type="button"
                  onClick={() => handleStartEditCar(v)}
                  aria-label={`Edit ${v.brand} ${v.model}`}
                  className="flex h-9 w-9 items-center justify-center rounded-xl border transition-colors hover:opacity-80"
                  style={{ borderColor: 'var(--site-border)', backgroundColor: 'var(--site-bg)', color: 'var(--site-text)' }}
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              )}
              {canDeleteCar && (
                <button
                  type="button"
                  onClick={() => void handleDeleteFrontendCar(v)}
                  aria-label={`Delete ${v.brand} ${v.model}`}
                  className="flex h-9 w-9 items-center justify-center rounded-xl border transition-colors hover:opacity-80"
                  style={{ borderColor: 'var(--site-border)', backgroundColor: 'var(--site-bg)', color: '#f87171' }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
              <a
                href={safeExternalHref(`tel:${getCardCallNumber(v)}`)}
                className="ml-auto inline-flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition-opacity hover:opacity-90 whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--site-accent)',
                  color: 'var(--site-accent-contrast)',
                }}
              >
                <Phone className="h-3.5 w-3.5" />
                <span>Call</span>
              </a>
              <button
                type="button"
                onClick={() => handleOpenVehicle(v)}
                className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors hover:opacity-90 whitespace-nowrap"
                style={{
                  borderColor: 'var(--site-border)',
                  backgroundColor: 'var(--site-bg)',
                  color: 'var(--site-text)',
                }}
              >
                <span>Details</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </article>
    );
  };

  const renderVehicleGrid = (list: Vehicle[], count: number) => (
    <div className="mt-6 grid grid-cols-1 gap-4 sm:mt-8 sm:grid-cols-2 sm:gap-6 lg:grid-cols-4">
      {list.slice(0, count).map((v) => renderVehicleCard(v))}
    </div>
  );

  const renderVehicleGridFooter = (
    total: number,
    count: number,
    onShowAll: () => void,
    onShowLess: () => void
  ) =>
    total > count || count > INITIAL_VISIBLE_CARDS ? (
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        {total > count && (
          <button
            type="button"
            onClick={onShowAll}
            className="inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold transition-opacity hover:opacity-90"
            style={{ backgroundColor: 'var(--site-accent)', color: 'var(--site-accent-contrast)' }}
          >
            <span>View All Cars</span>
            <span className="font-mono-tabular text-xs opacity-80">
              ({total - count} more)
            </span>
          </button>
        )}
        {count > INITIAL_VISIBLE_CARDS && (
          <button
            type="button"
            onClick={onShowLess}
            className="rounded-xl border px-5 py-3 text-xs font-semibold"
            style={{ borderColor: 'var(--site-border)', color: 'var(--site-muted)' }}
          >
            Show Less
          </button>
        )}
      </div>
    ) : null;

  const renderHeroNavButton = (tab: WorkspaceTab, label: string) => (
    <button
      type="button"
      onClick={() => handleSelectWorkspaceTab(tab)}
      className="rounded-full px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 border"
      style={
        workspaceTab === tab
          ? {
              backgroundColor: 'var(--site-accent-bright)',
              borderColor: 'var(--site-accent-bright)',
              color: 'var(--site-accent-contrast)',
            }
          : {
              backgroundColor: 'var(--site-bg)',
              borderColor: 'var(--site-border)',
              color: 'var(--site-text)',
            }
      }
    >
      {label}
    </button>
  );

  const renderCollectionFilter = (
    ariaLabel: string,
    activeView: CollectionView,
    onViewChange: (view: CollectionView) => void,
    activeBand: BudgetBand,
    onBandChange: (band: BudgetBand) => void
  ) => (
    <div className="flex flex-col gap-2">
      <div
        className="flex items-center gap-1 overflow-x-auto rounded-xl border p-1"
        style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-border)' }}
        role="tablist"
        aria-label={ariaLabel}
      >
        {COLLECTION_VIEWS.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={activeView === key}
            onClick={() => onViewChange(key)}
            className="rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            style={
              activeView === key
                ? { backgroundColor: 'var(--site-accent)', color: 'var(--site-accent-contrast)' }
                : { color: 'var(--site-muted)' }
            }
          >
            {label}
          </button>
        ))}
      </div>
      {activeView === 'budget' && (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label={`${ariaLabel} budget bands`}>
          {BUDGET_BANDS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              aria-pressed={activeBand === key}
              onClick={() => onBandChange(key)}
              className="rounded-lg border px-3 py-1.5 text-xs font-semibold"
              style={
                activeBand === key
                  ? {
                      backgroundColor: 'var(--site-accent)',
                      borderColor: 'var(--site-accent)',
                      color: 'var(--site-accent-contrast)',
                    }
                  : { borderColor: 'var(--site-border)', color: 'var(--site-text)' }
              }
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  const renderEnquirySearchInputs = (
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
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2"
            style={{ color: 'var(--site-muted)' }}
          />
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

  const renderEnquiryStatusFilter = (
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
        {ENQUIRY_FILTER_STATUS_LIST.map((status) => (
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
      className="rounded-2xl border p-4 sm:p-5 flex flex-col justify-between gap-4"
      style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-border)' }}
    >
      <div className="space-y-1.5">
        {/* Date is always the first field shown on the card */}
        <div
          className="flex flex-wrap items-center justify-between gap-2 text-[11px]"
          style={{ color: 'var(--site-muted)' }}
        >
          <span className="font-semibold" style={{ color: 'var(--site-accent-bright)' }}>
            Date: {formatDateOnly(enq.date)}
          </span>
          <span className="font-mono-tabular">{formatRelativeTime(enq.createdAt)}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-display text-base font-bold">{enq.customerName}</span>
          <span aria-hidden="true" style={{ color: 'var(--site-muted)' }}>·</span>
          <a
            href={safeExternalHref(`tel:${enq.phone.replace(/\s+/g, '')}`)}
            className="inline-flex items-center py-1 font-mono-tabular font-medium hover:underline"
            style={{ color: 'var(--site-accent-bright)' }}
          >
            {enq.phone}
          </a>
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
          {enq.budget ? ` · Budget ${formatBudgetLabel(enq.budget)}` : ''} · {enq.source}
        </p>
        {(enq.location || enq.preferredFuel || enq.transmission) && (
          <div className="flex flex-wrap items-center gap-2 text-[11px]" style={{ color: 'var(--site-muted)' }}>
            {enq.location && <span>Location: {enq.location}</span>}
            {enq.preferredFuel && <span>Preferred Fuel: {enq.preferredFuel}</span>}
            {enq.transmission && <span>Transmission: {enq.transmission}</span>}
          </div>
        )}
        <p className="text-xs leading-relaxed" style={{ color: 'var(--site-text)' }}>
          {enq.message}
        </p>
      </div>

      <div
        className="flex flex-wrap items-center justify-between gap-3 border-t pt-3 text-xs"
        style={{ borderColor: 'var(--site-border)' }}
      >
        <span style={{ color: 'var(--site-muted)' }}>
          Status: <strong style={{ color: 'var(--site-text)' }}>{enq.status}</strong>
        </span>
        {isOperator && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleStartEditEnquiry(enq)}
              className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold"
              style={{ borderColor: 'var(--site-border)', color: 'var(--site-text)' }}
            >
              <Pencil className="h-3 w-3" />
              Edit
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => void handleDeleteEnquiry(enq)}
                className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold"
                style={{ borderColor: 'var(--site-border)', color: '#f87171' }}
              >
                <Trash2 className="h-3 w-3" />
                Delete
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div style={{ backgroundColor: 'var(--site-bg)', color: 'var(--site-text)' }}>
      {/* Slim Dismissible Announcement Bar */}
      {siteContent.announcementEnabled && !bannerDismissed && siteContent.announcementText && (
        <div
          className="border-b px-4 py-2 text-xs"
          style={{
            backgroundColor: 'var(--site-surface)',
            borderColor: 'var(--site-border)',
            color: 'var(--site-muted)',
          }}
        >
          <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-4">
            <p className="truncate">{siteContent.announcementText}</p>
            <button
              type="button"
              onClick={() => setBannerDismissed(true)}
              aria-label="Dismiss announcement"
              className="shrink-0 p-1 hover:opacity-80"
              style={{ color: 'var(--site-muted)' }}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Hero Split */}
      <section className="mx-auto max-w-[1360px] px-4 sm:px-6 pt-10 pb-12 lg:pt-14 lg:pb-16">
        <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
          <div className="flex flex-col justify-between gap-8 lg:col-span-6 lg:py-4">
            <div>
              <p className="text-sm font-medium tracking-wide" style={{ color: 'var(--site-accent-bright)' }}>
                {siteContent.heroKicker}
              </p>
              <h1
                className="mt-4 font-display font-bold tracking-tight"
                style={{
                  fontSize: 'clamp(1.5rem, 2.6vw, 2.25rem)',
                  lineHeight: 1.08,
                  textWrap: 'balance',
                  color: 'var(--site-text)',
                }}
              >
                {siteContent.heroHeadline}
              </h1>
              <p
                className="mt-5 max-w-xl text-sm leading-relaxed"
                style={{ color: 'var(--site-muted)' }}
              >
                {siteContent.heroSubheadline}
              </p>
            </div>

            {/* Showroom Quick-Action Switcher Card matching reference UI */}
            <div
              className="rounded-2xl border p-4 sm:p-5 space-y-3"
              style={{
                backgroundColor: 'var(--site-surface)',
                borderColor: 'var(--site-border)',
              }}
            >
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  {renderHeroNavButton('all-cars', 'Customer Profile Stocks')}
                  {renderHeroNavButton('olx-stocks', 'OLX Stocks')}
                  {renderHeroNavButton('dealer-profile-leads', 'Dealer Profile Leads')}
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {renderHeroNavButton('office-enquiries', 'Office Enquiry')}
                  {renderHeroNavButton('olx-enquiries', 'OLX Enquiry')}
                  {renderHeroNavButton('add-enquiry', 'Add Enquiry')}
                </div>

                {isOperator && (
                  <div className="flex flex-wrap items-center gap-2.5">
                    {renderHeroNavButton('purchasing-dealers', 'Purchase Dealer')}
                    {renderHeroNavButton('trichy-dealers', 'Trichy Dealer')}
                    {renderHeroNavButton('dealer-catalogs', 'Dealer Catlogs')}
                    {renderHeroNavButton('sales-followups', 'After Sale Follow-ups')}
                  </div>
                )}
              </div>

              <p className="text-xs leading-relaxed" style={{ color: 'var(--site-muted)' }}>
                {isAdmin
                  ? 'Owner can add, edit, delete cars, view every enquiry, manage dealer directories and staff.'
                  : isOperator
                  ? 'Staff can browse all cars, add vehicles per role permissions, log leads, manage enquiries and dealer directories.'
                  : 'Browse all verified cars, add showroom enquiries, and view your submitted enquiries.'}
              </p>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div
              className="relative h-full min-h-[280px] overflow-hidden rounded-2xl border"
              style={{
                borderColor: 'var(--site-border)',
                backgroundColor: 'var(--site-surface)',
              }}
            >
              {!failedImages['hero'] ? (
                <img
                  src={siteContent.heroImageUrl}
                  alt={`${siteContent.brandName} showroom`}
                  referrerPolicy="no-referrer"
                  onError={() => setFailedImages((prev) => ({ ...prev, hero: true }))}
                  className="h-full w-full object-cover lg:h-full"
                />
              ) : (
                <div className="flex h-full min-h-[320px] flex-col items-center justify-center p-8 text-center">
                  <Car className="h-12 w-12 mb-3" style={{ color: 'var(--site-accent)' }} />
                  <p className="font-display text-lg font-semibold">{siteContent.brandName}</p>
                </div>
              )}
              <div
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    'linear-gradient(to top, rgba(11,11,12,0.72) 0%, rgba(11,11,12,0.12) 45%, transparent 100%)',
                }}
              />
              <div className="absolute bottom-5 left-5 right-5 flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="text-sm font-medium" style={{ color: '#ffffff' }}>
                    {siteContent.tagline}
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-white">
                    {vehicles.filter((v) => v.status === 'Available').length} Verified Vehicles Ready for Delivery
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 4-Column Showroom Proof Strip */}
        <div
          className="mt-8 grid grid-cols-2 gap-4 rounded-2xl border p-5 sm:grid-cols-4"
          style={{
            backgroundColor: 'var(--site-surface)',
            borderColor: 'var(--site-border)',
          }}
        >
          {siteContent.trustMetrics.map((metric, idx) => {
            const metricValue = idx === 0 ? `${vehicles.length} Live` : metric.value;
            return (
              <div key={idx} className="px-2 py-1">
                <p className="font-display text-xl font-bold font-mono-tabular" style={{ color: 'var(--site-accent-bright)' }}>
                  {metricValue}
                </p>
                <p className="mt-1 text-xs" style={{ color: 'var(--site-muted)' }}>
                  {metric.label}
                </p>
              </div>
            );
          })}
        </div>

        {showAddChooser && canAddCar && !editingVehicle && (
          <div
            id="add-car-category"
            className="mt-8 rounded-2xl border p-4 sm:p-7"
            style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-accent)' }}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium" style={{ color: 'var(--site-accent-bright)' }}>Step 1 of 2</p>
                <h2 className="mt-1 font-display text-xl font-bold">Choose a car category</h2>
                <p className="mt-1 text-xs" style={{ color: 'var(--site-muted)' }}>
                  Pick a category, then choose Standard, Premium, EV or Tboard, and fill in the details.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowAddChooser(false);
                  setWorkspaceTab('all-cars');
                }}
                className="rounded-lg border px-3 py-1.5 text-xs font-semibold"
                style={{ borderColor: 'var(--site-border)', color: 'var(--site-muted)' }}
              >
                Close
              </button>
            </div>
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {ADD_CAR_CATEGORIES.map((category) => (
                <div
                  key={category.label}
                  className="rounded-xl border p-4"
                  style={{ borderColor: 'var(--site-border)', backgroundColor: 'var(--site-bg)' }}
                >
                  <span className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--site-text)' }}>
                    <Car className="h-4 w-4 shrink-0" style={{ color: 'var(--site-accent-bright)' }} />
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
                        onClick={() => handleOpenAddCarForm(option.boardType)}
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
        )}

        {/* Frontend Add / Edit New Car Section */}
        {(workspaceTab === 'add-car' || editingVehicle) && (canAddCar || (editingVehicle && canEditCar)) && (
          <div
            id="add-car"
            className="mt-8 rounded-2xl border p-4 sm:p-7"
            style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-accent)' }}
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium" style={{ color: 'var(--site-accent-bright)' }}>
                  {editingVehicle ? 'Edit Existing Listing' : 'Publish to Live Inventory'}
                </p>
                <h2 className="mt-1 font-display text-xl font-bold">
                  {editingVehicle
                    ? `Edit ${editingVehicle.year} ${editingVehicle.brand} ${editingVehicle.model}`
                    : `Add ${getAddCarCategoryLabel(carForm.boardType)}`}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingVehicle(null);
                  setShowAddChooser(false);
                  setWorkspaceTab('all-cars');
                }}
                aria-label="Close Add Car panel"
                className="rounded-lg border px-3 py-1.5 text-xs font-semibold"
                style={{ borderColor: 'var(--site-border)', color: 'var(--site-muted)' }}
              >
                Close
              </button>
            </div>

            {carSuccess && (
              <div
                className="mt-4 flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-medium"
                style={{
                  backgroundColor: 'rgba(34, 197, 94, 0.1)',
                  borderColor: '#22c55e',
                  color: '#86efac',
                }}
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{carSuccess}</span>
              </div>
            )}

            <form
              onSubmit={handleSaveFrontendCar}
              onKeyDown={handleCarFormKeyDown}
              className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
            >
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Category</label>
                <select
                  value={carForm.boardType}
                  onChange={(e) => setCarForm({ ...carForm, boardType: e.target.value as VehicleBoardType })}
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)', color: 'var(--site-text)' }}
                >
                  {carForm.boardType === 'Non Tboard Vehicles' && (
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
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Date</label>
                <input
                  type="date"
                  required
                  value={carForm.date}
                  onChange={(e) => setCarForm({ ...carForm, date: e.target.value })}
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                />
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Brand</label>
                <input
                  required
                  value={carForm.brand}
                  onChange={(e) => setCarForm({ ...carForm, brand: e.target.value })}
                  placeholder="e.g. Toyota"
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                />
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Model</label>
                <input
                  required
                  value={carForm.model}
                  onChange={(e) => setCarForm({ ...carForm, model: e.target.value })}
                  placeholder="e.g. Crysta"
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
                  value={carForm.year}
                  onChange={(e) =>
                    setCarForm({ ...carForm, year: e.target.value.replace(/[^0-9/ ]/g, '').slice(0, 20) })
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
                  value={carForm.variant}
                  onChange={(e) => setCarForm({ ...carForm, variant: e.target.value })}
                  placeholder="e.g. ZX"
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                />
              </div>
              {hasEvBoardFields(carForm.boardType) && (
                <div>
                  <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Battery Capacity</label>
                  <input
                    value={carForm.batteryCapacity}
                    onChange={(e) => setCarForm({ ...carForm, batteryCapacity: e.target.value })}
                    placeholder="e.g. 40 kWh"
                    className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                    style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                  />
                </div>
              )}

              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Registration</label>
                <input
                  value={carForm.reg}
                  onChange={(e) => setCarForm({ ...carForm, reg: e.target.value })}
                  placeholder="TN-45-AB-1234"
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                />
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Odometer (KM)</label>
                <input
                  value={carForm.km}
                  onChange={(e) => setCarForm({ ...carForm, km: e.target.value })}
                  placeholder="25000"
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                />
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Fuel</label>
                <select
                  value={carForm.fuel}
                  onChange={(e) => setCarForm({ ...carForm, fuel: e.target.value })}
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                >
                  <option value="PETROL">PETROL</option>
                  <option value="DIESEL">DIESEL</option>
                  <option value="EV">EV</option>
                  <option value="HYBRID">HYBRID</option>
                  <option value="PET / CNG">PET / CNG</option>
                  <option value="PET / STRONG HYBRID">PET / STRONG HYBRID</option>
                  <option value="PET / SMART HYBRID">PET / SMART HYBRID</option>
                </select>
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Transmission</label>
                <select
                  value={carForm.trans}
                  onChange={(e) => setCarForm({ ...carForm, trans: e.target.value })}
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                >
                  <option value="MT">MT (Manual)</option>
                  <option value="AT">AT (Automatic)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Owner</label>
                <select
                  value={carForm.owner}
                  onChange={(e) => setCarForm({ ...carForm, owner: e.target.value })}
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                >
                  {OWNER_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Colour</label>
                <input
                  value={carForm.colour}
                  onChange={(e) => setCarForm({ ...carForm, colour: e.target.value })}
                  placeholder="WHITE"
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                />
              </div>
              {hasTboardBoardFields(carForm.boardType) && (
                <div>
                  <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>FC</label>
                  <input
                    value={carForm.fc}
                    onChange={(e) => setCarForm({ ...carForm, fc: e.target.value })}
                    placeholder="e.g. 04/2028"
                    className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                    style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                  />
                </div>
              )}
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Insurance</label>
                <select
                  value={carForm.insurance}
                  onChange={(e) => setCarForm({ ...carForm, insurance: e.target.value })}
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                >
                  <option value="">Select insurance status…</option>
                  {carForm.insurance && !INSURANCE_STATUS_OPTIONS.includes(carForm.insurance) && (
                    <option value={carForm.insurance}>{carForm.insurance}</option>
                  )}
                  {INSURANCE_STATUS_OPTIONS.map((option) => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
              </div>
              {hasTboardBoardFields(carForm.boardType) && (
                <div>
                  <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Permit</label>
                  <input
                    value={carForm.permit}
                    onChange={(e) => setCarForm({ ...carForm, permit: e.target.value })}
                    placeholder="e.g. TN · 05/2027"
                    className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                    style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                  />
                </div>
              )}
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Tyres</label>
                <select
                  value={carForm.tyres}
                  onChange={(e) => setCarForm({ ...carForm, tyres: e.target.value })}
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                >
                  <option value="">Select tyre condition…</option>
                  {carForm.tyres && !TYRE_CONDITION_OPTIONS.includes(carForm.tyres) && (
                    <option value={carForm.tyres}>{carForm.tyres}</option>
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
                    value={formatIndianAmountInput(carForm.price)}
                    onChange={(e) => {
                      setCarForm({ ...carForm, price: normalizeAmountInput(e.target.value) });
                    }}
                    placeholder="12,50,000"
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
                    value={formatIndianAmountInput(carForm.finalPrice)}
                    onChange={(e) => setCarForm({ ...carForm, finalPrice: normalizeAmountInput(e.target.value) })}
                    placeholder="12,00,000"
                    className="w-full rounded-xl border px-3 py-2 pr-8 text-xs font-mono-tabular outline-none disabled:opacity-50"
                    style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs" style={{ color: 'var(--site-muted)' }}>
                    /-
                  </span>
                </div>
              </div>
              {isDealerLeadBoardType(carForm.boardType) && (
                <div>
                  <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>My Offer</label>
                  <div className="relative">
                    <input
                      type="text"
                      inputMode="numeric"
                      value={formatIndianAmountInput(carForm.myOffer)}
                      onChange={(e) => setCarForm({ ...carForm, myOffer: normalizeAmountInput(e.target.value) })}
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
                  value={carForm.dealer}
                  onChange={(e) => setCarForm({ ...carForm, dealer: e.target.value })}
                  placeholder="Showroom Direct"
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                />
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Dealer/Customer Number (Optional)</label>
                <input
                  value={carForm.dealerNumber}
                  onChange={(e) => setCarForm({ ...carForm, dealerNumber: e.target.value })}
                  placeholder="9385588888"
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                />
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Dealer/Customer place</label>
                <input
                  value={carForm.dealerPlaces}
                  onChange={(e) => setCarForm({ ...carForm, dealerPlaces: e.target.value })}
                  placeholder="e.g. Trichy, Thanjavur"
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                />
              </div>
              {isOlxBoardType(carForm.boardType) && (
                <>
                  <div className="sm:col-span-2 lg:col-span-4">
                    <p className="text-xs font-semibold" style={{ color: 'var(--site-accent-bright)' }}>
                      OLX Stock fields
                    </p>
                  </div>
                  <div>
                    <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Mark</label>
                    <input
                      value={carForm.mark}
                      onChange={(e) => setCarForm({ ...carForm, mark: e.target.value })}
                      placeholder="e.g. Good condition"
                      className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                      style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                    />
                  </div>
                </>
              )}
              <div className="sm:col-span-2 lg:col-span-4 space-y-3 rounded-xl border p-3" style={{ borderColor: 'var(--site-border)' }}>
                <div>
                  <label className="block text-xs mb-1" style={{ color: 'var(--site-muted)' }}>Notes</label>
                  <textarea
                    value={carForm.notes}
                    onChange={(e) => setCarForm({ ...carForm, notes: e.target.value })}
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
                      {carForm.images.length}/{MAX_VEHICLE_IMAGES} photos · tap Add Photos to pick several at once · auto-compressed to 2 MB each
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {carForm.images.map((url, index) => (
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
                              onChange={(e) => void handleCarImageUpload(e, index)}
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => removeCarImage(index)}
                            className="flex-1 rounded bg-red-600/85 px-1 py-1 text-[9px] font-semibold text-white"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    ))}
                    {carForm.images.length < MAX_VEHICLE_IMAGES && (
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
                            : carForm.images.length === 0
                              ? 'Add Photos'
                              : 'Add More Photos'}
                        </span>
                        <span className="text-[9px]">
                          {MAX_VEHICLE_IMAGES - carForm.images.length} photo
                          {MAX_VEHICLE_IMAGES - carForm.images.length === 1 ? '' : 's'} left
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          className="hidden"
                          disabled={imageUploading}
                          onChange={(e) => void handleCarImageUpload(e)}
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
                        CAR_IMAGE_PRESETS.some((preset) => preset.url === carForm.images[0])
                          ? carForm.images[0]
                          : ''
                      }
                      onChange={(e) => applyCarImagePreset(e.target.value)}
                      className="min-w-0 flex-1 rounded-lg border px-2 py-1.5 text-[11px] outline-none"
                      style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                    >
                      <option value="">Choose preset…</option>
                      {CAR_IMAGE_PRESETS.map((p) => (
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
                    checked={carForm.featured}
                    onChange={(e) => setCarForm({ ...carForm, featured: e.target.checked })}
                  />
                  <span>Mark as Featured</span>
                </label>
              </div>

              <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center justify-end gap-3 pt-2">
                {editingVehicle && canAddCar && getOlxCopyBoardType(carForm.boardType) && (
                  <button
                    type="button"
                    onClick={handleCopyToOlx}
                    disabled={carSaving || copyingToOlx}
                    className="mr-auto inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold disabled:opacity-60"
                    style={{ borderColor: 'var(--site-accent)', color: 'var(--site-accent-bright)' }}
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>{copyingToOlx ? 'Copying…' : 'Copy to OLX'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setEditingVehicle(null);
                    setShowAddChooser(false);
                    setWorkspaceTab('all-cars');
                  }}
                  className="rounded-xl border px-4 py-2.5 text-xs font-semibold"
                  style={{ borderColor: 'var(--site-border)' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={carSaving}
                  className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold"
                  style={{ backgroundColor: 'var(--site-accent)', color: 'var(--site-accent-contrast)' }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{carSaving ? 'Saving…' : editingVehicle ? 'Update Car' : 'Save'}</span>
                </button>
              </div>
            </form>
          </div>
        )}
      </section>

      {/* Catalog Section (All Cars) */}
      <section id="inventory" className="mx-auto max-w-[1360px] px-4 sm:px-6 py-12 border-t" style={{ borderColor: 'var(--site-border)' }}>
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-xs font-medium tracking-wide" style={{ color: 'var(--site-accent-bright)' }}>
              Customer Profile Stocks
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold tracking-tight sm:text-3xl">
              {siteContent.catalogTitle}
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed" style={{ color: 'var(--site-muted)' }}>
              {siteContent.catalogSubtitle}
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {canAddCar && (
              <button
                type="button"
                onClick={openAddCarChooser}
                className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
                style={{ backgroundColor: 'var(--site-accent)', color: 'var(--site-accent-contrast)' }}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add</span>
              </button>
            )}
            <p className="text-xs font-mono-tabular shrink-0" style={{ color: 'var(--site-muted)' }}>
              Showing {regularVehicles.length === 0 ? 0 : 1}–{Math.min(regularVehicles.length, visibleCardCount)} of{' '}
              {regularVehicles.length} cars
            </p>
          </div>
        </div>

        {/* Collection Tabs & Search/Filter Toolbar */}
        <div className="mt-8 flex flex-col gap-4">
          {renderCollectionFilter(
            'Customer profile stocks',
            primaryTab,
            setPrimaryTab,
            budgetBand,
            setBudgetBand
          )}
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-end">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px] sm:w-64">
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2"
                  style={{ color: 'var(--site-muted)' }}
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    if (e.target.value.length === 3) {
                      trackAnalytics({ type: 'search', path: '/inventory', label: e.target.value });
                    }
                  }}
                  placeholder="Search brand, model, reg. no…"
                  aria-label="Search inventory"
                  className="w-full rounded-xl border py-2.5 pl-10 pr-3 text-sm outline-none"
                  style={{
                    backgroundColor: 'var(--site-surface)',
                    borderColor: 'var(--site-border)',
                    color: 'var(--site-text)',
                  }}
                />
              </div>
              <div className="relative flex-1 min-w-[220px] sm:w-64">
                <Users
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2"
                  style={{ color: 'var(--site-muted)' }}
                />
                <input
                  type="search"
                  value={dealerQuery}
                  onChange={(e) => setDealerQuery(e.target.value)}
                  placeholder="Search dealer / customer name…"
                  aria-label="Search dealer or customer name"
                  className="w-full rounded-xl border py-2.5 pl-10 pr-3 text-sm outline-none"
                  style={{
                    backgroundColor: 'var(--site-surface)',
                    borderColor: 'var(--site-border)',
                    color: 'var(--site-text)',
                  }}
                />
              </div>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                aria-label="Sort vehicles"
                className="rounded-xl border px-3.5 py-2.5 text-xs font-medium outline-none"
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
                className="inline-flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap shrink-0"
                style={{
                  backgroundColor: filtersOpen ? 'var(--site-accent)' : 'var(--site-surface)',
                  borderColor: 'var(--site-border)',
                  color: filtersOpen ? 'var(--site-accent-contrast)' : 'var(--site-text)',
                }}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>Refine Search</span>
              </button>
            </div>
          </div>
        </div>
        {/* Multi-Facet Filter Panel (Full set from target site) */}
        {filtersOpen && (
          <div
            className="mt-4 grid grid-cols-1 gap-4 rounded-2xl border p-5 sm:grid-cols-2 lg:grid-cols-5"
            style={{
              backgroundColor: 'var(--site-surface)',
              borderColor: 'var(--site-border)',
            }}
          >
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>
                Brand
              </label>
              <select
                value={brandFilter}
                onChange={(e) => setBrandFilter(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)', color: 'var(--site-text)' }}
              >
                <option value="all">All Brands</option>
                {brands.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>
                Fuel Type
              </label>
              <select
                value={fuelFilter}
                onChange={(e) => setFuelFilter(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)', color: 'var(--site-text)' }}
              >
                <option value="all">All Fuels</option>
                {fuels.map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>
                Transmission
              </label>
              <select
                value={transFilter}
                onChange={(e) => setTransFilter(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)', color: 'var(--site-text)' }}
              >
                <option value="all">MT & AT</option>
                <option value="MT">Manual (MT)</option>
                <option value="AT">Automatic (AT)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>
                Ownership
              </label>
              <select
                value={ownerFilter}
                onChange={(e) => setOwnerFilter(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)', color: 'var(--site-text)' }}
              >
                <option value="all">Any Owner</option>
                {OWNER_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>
                Colour
              </label>
              <select
                value={colourFilter}
                onChange={(e) => setColourFilter(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)', color: 'var(--site-text)' }}
              >
                <option value="all">All Colours</option>
                {colours.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>
                From Year
              </label>
              <select
                value={yearMin}
                onChange={(e) => setYearMin(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)', color: 'var(--site-text)' }}
              >
                <option value="all">Any Year</option>
                {years.map((y) => (
                  <option key={y} value={String(y)}>{y}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>
                To Year
              </label>
              <select
                value={yearMax}
                onChange={(e) => setYearMax(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)', color: 'var(--site-text)' }}
              >
                <option value="all">Any Year</option>
                {years.map((y) => (
                  <option key={y} value={String(y)}>{y}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>
                Price Range: <span className="font-mono-tabular">₹{minPriceLakhs} L – ₹{maxPriceLakhs} L</span>
              </label>
              <div className="flex items-center gap-2 mt-2">
                <input
                  type="range"
                  min={0}
                  max={1000}
                  value={minPriceLakhs}
                  aria-label="Minimum price in lakhs"
                  onChange={(e) => setMinPriceLakhs(Math.min(Number(e.target.value), maxPriceLakhs))}
                  className="w-full accent-amber-500"
                />
                <input
                  type="range"
                  min={1}
                  max={1000}
                  value={maxPriceLakhs}
                  aria-label="Maximum price in lakhs"
                  onChange={(e) => setMaxPriceLakhs(Math.max(Number(e.target.value), minPriceLakhs))}
                  className="w-full accent-amber-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>
                Max KM: <span className="font-mono-tabular">{kmMax >= 200000 ? 'Any' : `${kmMax.toLocaleString('en-IN')} km`}</span>
              </label>
              <input
                type="range"
                min={5000}
                max={200000}
                step={5000}
                value={kmMax}
                aria-label="Maximum kilometres"
                onChange={(e) => setKmMax(Number(e.target.value))}
                className="w-full accent-amber-500 mt-2"
              />
            </div>

            <div className="flex items-end">
              <button
                type="button"
                onClick={resetFilters}
                className="w-full rounded-xl border px-4 py-2 text-xs font-semibold transition-colors hover:opacity-80"
                style={{
                  borderColor: 'var(--site-border)',
                  backgroundColor: 'var(--site-bg)',
                  color: 'var(--site-text)',
                }}
              >
                Clear All ({regularVehicles.length})
              </button>
            </div>
          </div>
        )}

        {/* Vehicle Grid */}
        {regularVehicles.length === 0 ? (
          <div
            className="mt-10 rounded-2xl border p-12 text-center"
            style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-border)' }}
          >
            <p className="font-display text-lg font-semibold">No cars found</p>
            <p className="mt-2 text-sm" style={{ color: 'var(--site-muted)' }}>
              Adjust your brand, fuel, year, or budget filter to explore verified Tamil Nadu vehicles.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="mt-5 rounded-xl px-5 py-2.5 text-xs font-semibold"
              style={{ backgroundColor: 'var(--site-accent)', color: 'var(--site-accent-contrast)' }}
            >
              Show All Cars
            </button>
          </div>
        ) : (
          <>
          <div className="mt-6 grid grid-cols-1 gap-4 sm:mt-8 sm:grid-cols-2 sm:gap-6 lg:grid-cols-4">
            {regularVehicles.slice(0, visibleCardCount).map((v) => {
              const isShortlisted = shortlist.includes(v.id);
              const saving = v.price - v.finalPrice;
              const images = getVehicleImages(v);
              return (
                <article
                  key={v.id}
                  className="group flex flex-col overflow-hidden rounded-2xl border transition-transform duration-200 hover:-translate-y-0.5"
                  style={{
                    backgroundColor: 'var(--site-surface)',
                    borderColor: 'var(--site-border)',
                  }}
                >
                  {/* Image Container */}
                  <div
                    className="relative aspect-[16/11] w-full overflow-hidden cursor-pointer"
                    style={{ backgroundColor: 'var(--site-surface-alt)' }}
                    onClick={() => handleOpenVehicle(v)}
                  >
                    <div
                      ref={(element) => {
                        carImageScrollRefs.current[v.id] = element;
                      }}
                      className="car-image-scroll flex h-full w-full snap-x snap-mandatory overflow-x-auto"
                    >
                      {images.map((url, index) => {
                        const imageKey = index === 0 ? v.id : `${v.id}-${index}`;
                        if (failedImages[imageKey]) return null;
                        return (
                          <div key={`${url}-${index}`} className="h-full w-full shrink-0 snap-center">
                            <img
                              src={url}
                              alt={`${v.year} ${v.brand} ${v.model}${index > 0 ? ` view ${index + 1}` : ''}`}
                              referrerPolicy="no-referrer"
                              onError={() => setFailedImages((prev) => ({ ...prev, [imageKey]: true }))}
                              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                            />
                          </div>
                        );
                      })}
                      {images.every((_, index) => failedImages[index === 0 ? v.id : `${v.id}-${index}`]) && (
                        <div className="flex h-full w-full shrink-0 snap-center flex-col items-center justify-center p-6 text-center">
                          <Car className="h-10 w-10 mb-2" style={{ color: 'var(--site-accent)' }} />
                          <span className="text-sm font-semibold">{v.brand} {v.model}</span>
                        </div>
                      )}
                    </div>
                    {images.length > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            scrollCarImages(v.id, -1);
                          }}
                          aria-label={`Previous image of ${v.brand} ${v.model}`}
                          className="absolute left-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm transition-colors hover:bg-black/85"
                        >
                          <ChevronLeft className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            scrollCarImages(v.id, 1);
                          }}
                          aria-label={`Next image of ${v.brand} ${v.model}`}
                          className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm transition-colors hover:bg-black/85"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void toggleShortlist(v.id);
                      }}
                      aria-label={isShortlisted ? `Remove ${v.model} from shortlist` : `Add ${v.model} to shortlist`}
                      className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm transition-colors hover:bg-black/85"
                    >
                      <Heart
                        className="h-4 w-4"
                        fill={isShortlisted ? '#e8b06a' : 'none'}
                        style={{ color: isShortlisted ? '#e8b06a' : '#ffffff' }}
                      />
                    </button>
                  </div>

                  {/* Clean Metadata & Price */}
                  <div className="flex flex-1 flex-col justify-between p-3">
                    <div>
                      <p className="text-[11px] font-medium" style={{ color: 'var(--site-muted)' }}>
                        Date: <span className="font-mono-tabular">{formatDateOnly(v.date)}</span>
                      </p>

                      <div className="mt-1.5 flex items-start justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => handleOpenVehicle(v)}
                          className="text-left hover:underline"
                          style={{ color: 'var(--site-text)' }}
                        >
                          <span className="block font-display text-base font-bold leading-snug">
                            <span className="block">{v.brand}</span>
                            <span className="block">{v.model}</span>
                          </span>
                          <span className="mt-1 block text-xs font-medium tracking-wide" style={{ color: 'var(--site-muted)' }}>{v.year}</span>
                        </button>
                        {v.status !== 'Available' && (
                          <span
                            className="text-xs font-semibold shrink-0"
                            style={{ color: v.status === 'Reserved' ? '#fbbf24' : '#f87171' }}
                          >
                            {v.status}
                          </span>
                        )}
                      </div>

                      <p className="mt-2 text-xs leading-relaxed" style={{ color: 'var(--site-text)' }}>
                        Owner: {formatOwnerLabel(v.owner)}
                      </p>

                      <p className="mt-2 text-xs leading-relaxed" style={{ color: 'var(--site-text)' }}>
                        {v.variant || 'Standard'} <span aria-hidden="true">·</span> {v.reg} <span aria-hidden="true">·</span> {v.colour} <span aria-hidden="true">·</span> {v.fuel}
                      </p>

                      <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--site-text)' }}>
                        {v.trans} <span aria-hidden="true">·</span> Insurance: {v.insurance || '—'} <span aria-hidden="true">·</span> Tyres: {v.tyres || '—'} <span aria-hidden="true">·</span>{' '}
                        <span className="font-mono-tabular">{formatKm(v.km)}</span>
                      </p>

                      {hasTboardBoardFields(v.boardType) && (v.fc || v.permit) && (
                        <p className="mt-2 text-[11px] leading-relaxed" style={{ color: 'var(--site-text)' }}>
                          Board: <span style={{ color: 'var(--site-text)' }}>{v.boardType || '—'}</span>
                          {' · '}FC: <span style={{ color: 'var(--site-text)' }}>{v.fc || '—'}</span>
                          {' · '}Permit: <span style={{ color: 'var(--site-text)' }}>{v.permit || '—'}</span>
                        </p>
                      )}
                      {hasEvBoardFields(v.boardType) && v.batteryCapacity && (
                        <p className="mt-1 text-[11px]" style={{ color: 'var(--site-muted)' }}>
                          Battery Capacity: {v.batteryCapacity}
                        </p>
                      )}
                      {isOperator && v.dealerPrice > 0 && (
                        <p className="mt-1 text-[11px]" style={{ color: 'var(--site-accent-bright)' }}>
                          Dealer Price: <span className="font-mono-tabular">{formatInrFull(v.dealerPrice)}</span>
                        </p>
                      )}
                      {isOperator && isDealerLeadBoardType(v.boardType) && (
                        <p className="mt-1 text-[11px]" style={{ color: 'var(--site-accent-bright)' }}>
                          My Offer: <span className="font-mono-tabular">{formatInrAmount(v.myOffer)}</span>
                        </p>
                      )}

                      {(v.dealer || v.dealerNumber || v.dealerPlaces) && (
                        <div className="mt-3 space-y-1 text-[11px] leading-relaxed" style={{ color: 'var(--site-text)' }}>
                          {v.dealer && (
                            <p>
                              Dealer / Customer Name: <span style={{ color: 'var(--site-text)' }}>{v.dealer}</span>
                            </p>
                          )}
                          {v.dealerNumber && (
                            <p>
                              Dealer / Customer Number: <span className="font-mono-tabular" style={{ color: 'var(--site-text)' }}>{v.dealerNumber}</span>
                            </p>
                          )}
                          {v.dealerPlaces && (
                            <p>
                              Dealer / Customer Place: <span style={{ color: 'var(--site-text)' }}>{v.dealerPlaces}</span>
                            </p>
                          )}
                        </div>
                      )}
                      {isOperator && v.notes && (
                        <p className="mt-3 whitespace-pre-line text-[11px]" style={{ color: 'var(--site-muted)' }}>
                          Notes: {v.notes}
                        </p>
                      )}
                    </div>

                      <div
                        className="mt-4 border-t pt-4"
                        style={{ borderColor: 'var(--site-border)' }}
                      >
                        {isOperator ? (
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <p className="text-[10px] uppercase tracking-wide" style={{ color: 'var(--site-muted)' }}>
                                Asking Price
                              </p>
                              <p className="font-mono-tabular text-lg font-bold" style={{ color: '#f87171' }}>
                                {formatInrLakhs(v.price)}
                              </p>
                              <p className="mt-1 font-mono-tabular text-[11px] font-semibold" style={{ color: 'var(--site-text)' }}>
                                You Save {saving > 0 ? formatInrLakhs(saving) : '₹0'}
                              </p>
                            </div>
                            <div className="text-right">
                              <p className="text-[10px] uppercase tracking-wide" style={{ color: 'var(--site-muted)' }}>
                                Final Price
                              </p>
                              <p className="font-mono-tabular text-lg font-bold" style={{ color: '#4ade80' }}>
                                {formatInrLakhs(v.finalPrice)}
                              </p>
                            </div>
                          </div>
                        ) : (
                          <div>
                            <p className="text-[10px] uppercase tracking-wide" style={{ color: 'var(--site-muted)' }}>
                              Price
                            </p>
                            <p className="font-mono-tabular text-lg font-bold" style={{ color: 'var(--site-text)' }}>
                              {formatInrLakhs(v.finalPrice)}
                            </p>
                          </div>
                        )}

                      <div
                        className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3"
                        style={{ borderColor: 'var(--site-border)' }}
                      >
                        {canEditCar && (
                          <button
                            type="button"
                            onClick={() => handleStartEditCar(v)}
                            aria-label={`Edit ${v.brand} ${v.model}`}
                            className="flex h-9 w-9 items-center justify-center rounded-xl border transition-colors hover:opacity-80"
                            style={{ borderColor: 'var(--site-border)', backgroundColor: 'var(--site-bg)', color: 'var(--site-text)' }}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canDeleteCar && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteFrontendCar(v)}
                            aria-label={`Delete ${v.brand} ${v.model}`}
                            className="flex h-9 w-9 items-center justify-center rounded-xl border transition-colors hover:opacity-80"
                            style={{ borderColor: 'var(--site-border)', backgroundColor: 'var(--site-bg)', color: '#f87171' }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <a
                          href={safeExternalHref(`tel:${getCardCallNumber(v)}`)}
                          className="ml-auto inline-flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition-opacity hover:opacity-90 whitespace-nowrap"
                          style={{
                            backgroundColor: 'var(--site-accent)',
                            color: 'var(--site-accent-contrast)',
                          }}
                        >
                          <Phone className="h-3.5 w-3.5" />
                          <span>Call</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => handleOpenVehicle(v)}
                          className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors hover:opacity-90 whitespace-nowrap"
                          style={{
                            borderColor: 'var(--site-border)',
                            backgroundColor: 'var(--site-bg)',
                            color: 'var(--site-text)',
                          }}
                        >
                          <span>Details</span>
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
          {(regularVehicles.length > visibleCardCount || visibleCardCount > INITIAL_VISIBLE_CARDS) && (
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              {regularVehicles.length > visibleCardCount && (
                <button
                  type="button"
                  onClick={() => setVisibleCardCount(regularVehicles.length)}
                  className="inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold transition-opacity hover:opacity-90"
                  style={{ backgroundColor: 'var(--site-accent)', color: 'var(--site-accent-contrast)' }}
                >
                  <span>View All Cars</span>
                  <span className="font-mono-tabular text-xs opacity-80">
                    ({regularVehicles.length - visibleCardCount} more)
                  </span>
                </button>
              )}
              {visibleCardCount > INITIAL_VISIBLE_CARDS && (
                <button
                  type="button"
                  onClick={() => setVisibleCardCount(INITIAL_VISIBLE_CARDS)}
                  className="rounded-xl border px-5 py-3 text-xs font-semibold"
                  style={{ borderColor: 'var(--site-border)', color: 'var(--site-muted)' }}
                >
                  Show Less
                </button>
              )}
            </div>
          )}
          </>
        )}
      </section>

      {/* OLX Stocks Section */}
      <section
        id="olx-stocks"
        className="mx-auto max-w-[1360px] px-4 sm:px-6 py-12 border-t"
        style={{ borderColor: 'var(--site-border)' }}
      >
        <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-xs font-medium tracking-wide" style={{ color: 'var(--site-accent-bright)' }}>
              OLX Stocks
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold tracking-tight sm:text-3xl">
              OLX Stocks
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed" style={{ color: 'var(--site-muted)' }}>
              Live OLX stock listings sourced from the market.
            </p>
          </div>
          <p className="text-xs font-mono-tabular shrink-0" style={{ color: 'var(--site-muted)' }}>
            {olxVehicles.length} OLX cars
          </p>
        </div>

        <div className="mt-6">
          {renderCollectionFilter(
            'OLX stock collections',
            olxView,
            setOlxView,
            olxBudgetBand,
            setOlxBudgetBand
          )}
        </div>

        {olxVehicles.length === 0 ? (
          <div
            className="mt-8 rounded-2xl border p-10 text-center"
            style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-border)' }}
          >
            <p className="font-display text-lg font-semibold">No OLX stock cars found</p>
            <p className="mt-2 text-sm" style={{ color: 'var(--site-muted)' }}>
              OLX stock vehicles will appear here.
            </p>
          </div>
        ) : (
          <>
            {renderVehicleGrid(olxVehicles, olxVisibleCount)}
            {renderVehicleGridFooter(
              olxVehicles.length,
              olxVisibleCount,
              () => setOlxVisibleCount(olxVehicles.length),
              () => setOlxVisibleCount(INITIAL_VISIBLE_CARDS)
            )}
          </>
        )}
      </section>

      {/* Dealer Profile Leads Section */}
      <section
        id="dealer-profile-leads"
        className="mx-auto max-w-[1360px] px-4 sm:px-6 py-12 border-t"
        style={{ borderColor: 'var(--site-border)' }}
      >
        <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-xs font-medium tracking-wide" style={{ color: 'var(--site-accent-bright)' }}>
              Dealer Profile Leads
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold tracking-tight sm:text-3xl">
              Dealer Profile Leads
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed" style={{ color: 'var(--site-muted)' }}>
              All dealer profile leads, including EV and Tboard board leads.
            </p>
          </div>
          <p className="text-xs font-mono-tabular shrink-0" style={{ color: 'var(--site-muted)' }}>
            {dealerLeadVehicles.length} dealer leads
          </p>
        </div>

        <div className="mt-6">
          {renderCollectionFilter(
            'Dealer profile lead collections',
            dealerView,
            setDealerView,
            dealerBudgetBand,
            setDealerBudgetBand
          )}
        </div>

        {dealerLeadVehicles.length === 0 ? (
          <div
            className="mt-8 rounded-2xl border p-10 text-center"
            style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-border)' }}
          >
            <p className="font-display text-lg font-semibold">No dealer profile leads found</p>
            <p className="mt-2 text-sm" style={{ color: 'var(--site-muted)' }}>
              Dealer profile lead vehicles will appear here.
            </p>
          </div>
        ) : (
          <>
            {renderVehicleGrid(dealerLeadVehicles, dealerVisibleCount)}
            {renderVehicleGridFooter(
              dealerLeadVehicles.length,
              dealerVisibleCount,
              () => setDealerVisibleCount(dealerLeadVehicles.length),
              () => setDealerVisibleCount(INITIAL_VISIBLE_CARDS)
            )}
          </>
        )}
      </section>

      {/* Dedicated Frontend "Add Enquiry" Section */}
      <section
        id="enquiries"
        className="mx-auto max-w-[1360px] px-4 sm:px-6 py-14 border-t"
        style={{ borderColor: 'var(--site-border)' }}
      >
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 items-start">
          <div className="lg:col-span-5 space-y-4">
            <p className="text-xs font-medium tracking-wide" style={{ color: 'var(--site-accent-bright)' }}>
              Add Enquiry · Instant Showroom Callback
            </p>
            <h2
              className="font-display text-2xl font-bold tracking-tight sm:text-3xl"
              style={{ textWrap: 'balance' }}
            >
              Tell us your preferred car or target budget
            </h2>
            <p className="text-sm leading-relaxed" style={{ color: 'var(--site-muted)' }}>
              Looking for a specific registration, financing option, exchange valuation, or test drive slot? Submit an enquiry directly here and our Cantonment, Trichy-1 team receives it immediately.
            </p>

            <div
              className="rounded-2xl border p-5 space-y-3"
              style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-border)' }}
            >
              <div className="flex items-center gap-3 text-xs">
                <Clock className="h-4 w-4 shrink-0" style={{ color: 'var(--site-accent)' }} />
                <div>
                  <p className="font-semibold" style={{ color: 'var(--site-text)' }}>Showroom Timings</p>
                  <p style={{ color: 'var(--site-muted)' }}>{siteContent.businessHours}</p>
                </div>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <Phone className="h-4 w-4 shrink-0" style={{ color: 'var(--site-accent)' }} />
                <div>
                  <p className="font-semibold" style={{ color: 'var(--site-text)' }}>Direct Desk</p>
                  <p className="font-mono-tabular" style={{ color: 'var(--site-muted)' }}>{siteContent.contactPhone}</p>
                </div>
              </div>
            </div>
          </div>

          <div
            className="lg:col-span-7 rounded-2xl border p-6 sm:p-7"
            style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-border)' }}
          >
            <h3 className="font-display text-lg font-bold">Add Customer Enquiry</h3>
            <p className="mt-1 text-xs" style={{ color: 'var(--site-muted)' }}>
              Every submitted enquiry syncs straight to our showroom CRM and advisor alerts.
            </p>

            {inlineSuccess && (
              <div
                className="mt-4 flex items-center gap-2.5 rounded-xl border px-4 py-3 text-xs font-medium"
                style={{
                  backgroundColor: 'rgba(34, 197, 94, 0.1)',
                  borderColor: '#22c55e',
                  color: '#86efac',
                }}
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Enquiry submitted successfully! An advisor will reach out to you shortly.</span>
              </div>
            )}

              <form key={inlineFormKey} onSubmit={handleSubmitInlineEnquiry} onKeyDown={focusNextFieldOnEnter} autoComplete="off" className="mt-5 space-y-4">
                <div>
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>
                    Enquiry Type
                  </label>
                  <select
                    value={inlineEnquiryCategory}
                    onChange={(e) => {
                      const v = e.target.value as 'office' | 'olx';
                      setInlineEnquiryCategory(v);
                      if (v === 'office') setInlineOlxId('');
                    }}
                    className="w-full rounded-xl border px-3.5 py-2.5 text-xs outline-none"
                    style={{
                      backgroundColor: 'var(--site-bg)',
                      borderColor: 'var(--site-border)',
                      color: 'var(--site-text)',
                    }}
                  >
                    <option value="office">Office Add Enquiry</option>
                    <option value="olx">OLX Add Enquiry</option>
                  </select>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>
                      Date
                    </label>
                    <input
                      type="date"
                      value={inlineDate}
                      onChange={(e) => setInlineDate(e.target.value)}
                      className="w-full rounded-xl border px-3.5 py-2.5 text-xs outline-none"
                      style={{
                        backgroundColor: 'var(--site-bg)',
                        borderColor: 'var(--site-border)',
                        color: 'var(--site-text)',
                      }}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>
                      Phone Number
                    </label>
                    <input
                      type="tel"
                      autoComplete="off"
                      value={inlinePhone}
                      onChange={(e) => setInlinePhone(e.target.value)}
                      placeholder="e.g. 93855 88888 (optional)"
                      className="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none"
                      style={{
                        backgroundColor: 'var(--site-bg)',
                        borderColor: 'var(--site-border)',
                        color: 'var(--site-text)',
                      }}
                    />
                  </div>
                </div>
                <div className={`grid grid-cols-1 gap-4 ${inlineEnquiryCategory === 'olx' ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
                  <div>
                    <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>
                      {inlineEnquiryCategory === 'olx' ? 'Customer Name' : 'Dealer / Customer Name'}
                    </label>
                    <input
                      type="text"
                      required={inlineEnquiryCategory !== 'olx'}
                      autoComplete="off"
                      value={inlineCustomer}
                      onChange={(e) => setInlineCustomer(e.target.value)}
                      placeholder={inlineEnquiryCategory === 'olx' ? 'Optional' : 'Your full name'}
                      className="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none"
                      style={{
                        backgroundColor: 'var(--site-bg)',
                        borderColor: 'var(--site-border)',
                        color: 'var(--site-text)',
                      }}
                    />
                  </div>
                  {inlineEnquiryCategory === 'olx' && (
                    <div>
                      <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>
                        OLX ID
                      </label>
                      <input
                        type="text"
                        required
                        value={inlineOlxId}
                        onChange={(e) => setInlineOlxId(e.target.value)}
                        placeholder="e.g. OLX-123456"
                        className="w-full rounded-xl border px-3.5 py-2.5 text-xs outline-none"
                        style={{
                          backgroundColor: 'var(--site-bg)',
                          borderColor: 'var(--site-border)',
                          color: 'var(--site-text)',
                        }}
                      />
                    </div>
                  )}
                  <div>
                    <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>
                      {inlineEnquiryCategory === 'olx' ? 'Customer Location' : 'Dealer / Customer Location'}
                    </label>
                    <input
                      type="text"
                      value={inlineLocation}
                      onChange={(e) => setInlineLocation(e.target.value)}
                      placeholder="e.g. Trichy"
                      className="w-full rounded-xl border px-3.5 py-2.5 text-xs outline-none"
                      style={{
                        backgroundColor: 'var(--site-bg)',
                        borderColor: 'var(--site-border)',
                        color: 'var(--site-text)',
                      }}
                    />
                  </div>
                </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <div>
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>
                    {inlineEnquiryCategory === 'olx' ? 'Vehicle Interested' : 'Requirements Vehicle'}
                  </label>
                  <input
                    type="text"
                    value={inlineVehicle}
                    onChange={(e) => setInlineVehicle(e.target.value)}
                    placeholder="Type vehicle / model, e.g. 2022 Honda City ZX"
                    className="w-full rounded-xl border px-3.5 py-2.5 text-xs outline-none"
                    style={{
                      backgroundColor: 'var(--site-bg)',
                      borderColor: 'var(--site-border)',
                      color: 'var(--site-text)',
                    }}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>
                    Preferred Fuel
                  </label>
                  <select
                    value={inlinePreferredFuel}
                    onChange={(e) => setInlinePreferredFuel(e.target.value)}
                    className="w-full rounded-xl border px-3.5 py-2.5 text-xs outline-none"
                    style={{
                      backgroundColor: 'var(--site-bg)',
                      borderColor: 'var(--site-border)',
                      color: 'var(--site-text)',
                    }}
                  >
                    {PREFERRED_FUEL_OPTIONS.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>
                    Transmission
                  </label>
                  <select
                    value={inlineTransmission}
                    onChange={(e) => setInlineTransmission(e.target.value)}
                    className="w-full rounded-xl border px-3.5 py-2.5 text-xs outline-none"
                    style={{
                      backgroundColor: 'var(--site-bg)',
                      borderColor: 'var(--site-border)',
                      color: 'var(--site-text)',
                    }}
                  >
                    {TRANSMISSION_OPTIONS.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>
                    Budget
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      inputMode="numeric"
                      value={formatIndianAmountInput(inlineBudget)}
                      onChange={(e) => setInlineBudget(normalizeAmountInput(e.target.value))}
                      placeholder="10,00,000"
                      className="w-full rounded-xl border px-3.5 py-2.5 pr-8 text-sm font-mono-tabular outline-none"
                      style={{
                        backgroundColor: 'var(--site-bg)',
                        borderColor: 'var(--site-border)',
                        color: 'var(--site-text)',
                      }}
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs" style={{ color: 'var(--site-muted)' }}>
                      /-
                    </span>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>
                    Status
                  </label>
                  <select
                    value={inlineStatus}
                    onChange={(e) => {
                      const nextStatus = e.target.value as EnquiryStatus;
                      setInlineStatus(nextStatus);
                    }}
                    className="w-full rounded-xl border px-3.5 py-2.5 text-xs outline-none"
                    style={{
                      backgroundColor: 'var(--site-bg)',
                      borderColor: 'var(--site-border)',
                      color: 'var(--site-text)',
                    }}
                  >
                    {NEW_ENQUIRY_STATUS_LIST.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>
                  Notes
                </label>
                <textarea
                  rows={3}
                  value={inlineMessage}
                  onChange={(e) => setInlineMessage(e.target.value)}
                  placeholder="Share preferred visit day, bank loan requirement, or exchange car details…"
                  className="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none resize-none"
                  style={{
                    backgroundColor: 'var(--site-bg)',
                    borderColor: 'var(--site-border)',
                    color: 'var(--site-text)',
                  }}
                />
              </div>

              <button
                type="submit"
                disabled={inlineSubmitting}
                className="w-full rounded-xl px-5 py-3 text-sm font-semibold transition-opacity disabled:opacity-60"
                style={{
                  backgroundColor: 'var(--site-accent)',
                  color: 'var(--site-accent-contrast)',
                }}
              >
                {inlineSubmitting ? 'Submitting Enquiry…' : 'Submit Enquiry'}
              </button>
            </form>
          </div>
        </div>
      </section>

      {/* Frontend View All Enquiries Section */}
      <section
        id="all-enquiries"
        className="mx-auto max-w-[1360px] px-4 sm:px-6 py-14 border-t"
        style={{ borderColor: 'var(--site-border)' }}
      >
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-xs font-medium tracking-wide" style={{ color: 'var(--site-accent-bright)' }}>
              {isOperator ? 'Showroom Enquiries Ledger' : 'Your Submitted Enquiries'}
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold tracking-tight sm:text-3xl">
              {isOperator ? `All Enquiries (${enquiries.length})` : `My Enquiries (${enquiries.length})`}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isOperator && (
              <button
                type="button"
                onClick={handleExportEnquiriesCsv}
                className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--site-surface)',
                  borderColor: 'var(--site-border)',
                  color: 'var(--site-text)',
                }}
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export CSV</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleSelectWorkspaceTab('add-enquiry')}
              className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
              style={{ backgroundColor: 'var(--site-accent)', color: 'var(--site-accent-contrast)' }}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Enquiry</span>
            </button>
          </div>
        </div>

        <div className="mt-5 space-y-6">
          <section id="office-add-enquiry" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-display text-lg font-bold">
                Office Add Enquiry ({officeEnquiries.length})
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                {renderEnquirySearchInputs(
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
                {enquiries.length === 0
                  ? 'No enquiries recorded yet. Use the Add Enquiry form above to log your first enquiry.'
                  : 'No office enquiries match your active search or status filter.'}
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border" style={{ borderColor: 'var(--site-border)' }}>
                <div className="grid grid-cols-1 gap-4 p-4 md:grid-cols-2" style={{ backgroundColor: 'transparent' }}>
                  {officePagedEnquiries.map(renderEnquiryCard)}
                </div>
                <Pagination currentPage={enqOfficePage} totalItems={officeEnquiries.length} pageSize={10} onPageChange={setEnqOfficePage} />
              </div>
            )}
          </section>

          <section id="olx-add-enquiry" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-display text-lg font-bold">
                OLX Add Enquiry ({olxEnquiries.length})
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                {renderEnquirySearchInputs(
                  olxNameSearch, setOlxNameSearch,
                  olxPhoneSearch, setOlxPhoneSearch,
                  olxLocationSearch, setOlxLocationSearch,
                  olxVehicleSearch, setOlxVehicleSearch,
                  olxEnquiryBudgetBand, setOlxEnquiryBudgetBand
                )}
                {renderEnquiryStatusFilter(olxStatusFilter, setOlxStatusFilter)}
                <button
                  type="button"
                  onClick={() => {
                    setOlxNameSearch('');
                    setOlxPhoneSearch('');
                    setOlxLocationSearch('');
                    setOlxVehicleSearch('');
                    setOlxEnquiryBudgetBand('all');
                    setOlxStatusFilter('All');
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
            {olxEnquiries.length === 0 ? (
              <div
                className="rounded-2xl border p-10 text-center text-sm"
                style={{
                  backgroundColor: 'var(--site-surface)',
                  borderColor: 'var(--site-border)',
                  color: 'var(--site-muted)',
                }}
              >
                No OLX enquiries match your active search or status filter.
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border" style={{ borderColor: 'var(--site-border)' }}>
                <div className="grid grid-cols-1 gap-4 p-4 md:grid-cols-2" style={{ backgroundColor: 'transparent' }}>
                  {olxPagedEnquiries.map(renderEnquiryCard)}
                </div>
                <Pagination currentPage={enqOlxPage} totalItems={olxEnquiries.length} pageSize={10} onPageChange={setEnqOlxPage} />
              </div>
            )}
          </section>
        </div>
      </section>

      {isOperator && (
        <section
          id="purchasing-dealers"
          className="mx-auto max-w-[1360px] px-4 sm:px-6 py-10 border-t"
          style={{ borderColor: 'var(--site-border)' }}
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider" style={{ color: 'var(--site-accent-bright)' }}>
                Dealer Network
              </p>
              <h2 className="mt-1 font-display text-2xl font-bold tracking-tight sm:text-3xl">Purchasing Dealers</h2>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed" style={{ color: 'var(--site-muted)' }}>
                Add, search, edit and remove purchase dealer contacts.
              </p>
            </div>
            <Users className="h-7 w-7" style={{ color: 'var(--site-accent-bright)' }} />
          </div>
          <div
            className="mt-6 rounded-2xl border p-4 sm:p-5"
            style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-border)' }}
          >
            <DealerDirectoryPanel kind="purchase" dateFirst />
          </div>
        </section>
      )}

      {isOperator && (
        <section
          id="dealer-catalogs"
          className="mx-auto max-w-[1360px] px-4 sm:px-6 py-10 border-t"
          style={{ borderColor: 'var(--site-border)' }}
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider" style={{ color: 'var(--site-accent-bright)' }}>
                Dealer Network
              </p>
              <h2 className="mt-1 font-display text-2xl font-bold tracking-tight sm:text-3xl">Dealers Catlogs</h2>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed" style={{ color: 'var(--site-muted)' }}>
                Maintain dealer catalogue names, locations and phone numbers.
              </p>
            </div>
            <BookOpen className="h-7 w-7" style={{ color: 'var(--site-accent-bright)' }} />
          </div>
          <div
            className="mt-6 rounded-2xl border p-4 sm:p-5"
            style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-border)' }}
          >
            <DealerDirectoryPanel kind="catalog" dateFirst />
          </div>
        </section>
      )}

      {isOperator && (
        <section
          id="sales-followups"
          className="mx-auto max-w-[1360px] px-4 sm:px-6 py-10 border-t"
          style={{ borderColor: 'var(--site-border)' }}
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider" style={{ color: 'var(--site-accent-bright)' }}>
                Sales
              </p>
              <h2 className="mt-1 font-display text-2xl font-bold tracking-tight sm:text-3xl">After Sale Follow-ups</h2>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed" style={{ color: 'var(--site-muted)' }}>
                Track sold/lead follow-ups with customer, vehicle and RC book status details.
              </p>
            </div>
            <ClipboardList className="h-7 w-7" style={{ color: 'var(--site-accent-bright)' }} />
          </div>
          <div
            className="mt-6 rounded-2xl border p-4 sm:p-5"
            style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-border)' }}
          >
            <SalesFollowUpsPanel />
          </div>
        </section>
      )}

      {isOperator && (
        <section
          id="trichy-dealers"
          className="mx-auto max-w-[1360px] px-4 sm:px-6 py-10 border-t"
          style={{ borderColor: 'var(--site-border)' }}
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider" style={{ color: 'var(--site-accent-bright)' }}>
                Dealer Network
              </p>
              <h2 className="mt-1 font-display text-2xl font-bold tracking-tight sm:text-3xl">Trichy Dealers</h2>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed" style={{ color: 'var(--site-muted)' }}>
                Keep Trichy dealer names and phone numbers up to date.
              </p>
            </div>
            <MapPin className="h-7 w-7" style={{ color: 'var(--site-accent-bright)' }} />
          </div>
          <div
            className="mt-6 rounded-2xl border p-4 sm:p-5"
            style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-border)' }}
          >
            <DealerDirectoryPanel kind="trichy" dateFirst />
          </div>
        </section>
      )}

      {editingEnquiry && (() => {
        const editIsOlx =
          enquiryEditCategory === 'olx' ||
          enquiryEditForm.status === 'OLX enquiry' ||
          Boolean(enquiryEditForm.olxId.trim());
        const editStatusOptions = Array.from(
          new Set<EnquiryStatus>([...NEW_ENQUIRY_STATUS_LIST, enquiryEditForm.status])
        );
        return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" role="dialog" aria-modal="true">
          <div
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border p-4 shadow-2xl sm:p-6"
            style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-border)', color: 'var(--site-text)' }}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">Edit Enquiry</h3>
              <button type="button" onClick={() => setEditingEnquiry(null)} aria-label="Close" style={{ color: 'var(--site-muted)' }}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEnquiryEdit} onKeyDown={focusNextFieldOnEnter} className="mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs" style={{ color: 'var(--site-muted)' }}>Date</label>
                <input type="date" value={enquiryEditForm.date} onChange={(e) => setEnquiryEditForm({ ...enquiryEditForm, date: e.target.value })} className="w-full rounded-xl border px-3 py-2 text-xs outline-none" style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }} />
              </div>
              <div>
                <label className="mb-1 block text-xs" style={{ color: 'var(--site-muted)' }}>Phone</label>
                <input value={enquiryEditForm.phone} onChange={(e) => setEnquiryEditForm({ ...enquiryEditForm, phone: e.target.value })} placeholder="Optional" className="w-full rounded-xl border px-3 py-2 text-xs outline-none" style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }} />
              </div>
              <div>
                <label className="mb-1 block text-xs" style={{ color: 'var(--site-muted)' }}>
                  {editIsOlx ? 'Customer Name' : 'Dealer / Customer Name'}
                </label>
                <input required={!editIsOlx} value={enquiryEditForm.customerName} onChange={(e) => setEnquiryEditForm({ ...enquiryEditForm, customerName: e.target.value })} className="w-full rounded-xl border px-3 py-2 text-xs outline-none" style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }} />
              </div>
              {editIsOlx && (
                <div>
                  <label className="mb-1 block text-xs" style={{ color: 'var(--site-muted)' }}>OLX ID</label>
                  <input required value={enquiryEditForm.olxId} onChange={(e) => setEnquiryEditForm({ ...enquiryEditForm, olxId: e.target.value })} className="w-full rounded-xl border px-3 py-2 text-xs outline-none" style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }} />
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs" style={{ color: 'var(--site-muted)' }}>
                  {editIsOlx ? 'Customer Location' : 'Dealer / Customer Location'}
                </label>
                <input value={enquiryEditForm.location} onChange={(e) => setEnquiryEditForm({ ...enquiryEditForm, location: e.target.value })} className="w-full rounded-xl border px-3 py-2 text-xs outline-none" style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }} />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs" style={{ color: 'var(--site-muted)' }}>
                  {editIsOlx ? 'Vehicle Interested' : 'Requirements Vehicle'}
                </label>
                <input value={enquiryEditForm.vehicleLabel} onChange={(e) => setEnquiryEditForm({ ...enquiryEditForm, vehicleLabel: e.target.value })} placeholder="Type vehicle / model" className="w-full rounded-xl border px-3 py-2 text-xs outline-none" style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }} />
              </div>
              <div>
                <label className="mb-1 block text-xs" style={{ color: 'var(--site-muted)' }}>Budget</label>
                <div className="relative">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={formatAmountLikeInput(enquiryEditForm.budget)}
                    onChange={(e) => setEnquiryEditForm({ ...enquiryEditForm, budget: normalizeAmountInput(e.target.value) })}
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
                <label className="mb-1 block text-xs" style={{ color: 'var(--site-muted)' }}>Status</label>
                <select
                  value={enquiryEditForm.status}
                  onChange={(e) => {
                    const nextStatus = e.target.value as EnquiryStatus;
                    setEnquiryEditForm({ ...enquiryEditForm, status: nextStatus });
                  }}
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                >
                  {editStatusOptions.map((status) => (
                    <option key={status} value={status}>{status}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs" style={{ color: 'var(--site-muted)' }}>Preferred Fuel</label>
                <select
                  value={enquiryEditForm.preferredFuel}
                  onChange={(e) => setEnquiryEditForm({ ...enquiryEditForm, preferredFuel: e.target.value })}
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                >
                  {PREFERRED_FUEL_OPTIONS.map((option) => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs" style={{ color: 'var(--site-muted)' }}>Transmission</label>
                <select
                  value={enquiryEditForm.transmission}
                  onChange={(e) => setEnquiryEditForm({ ...enquiryEditForm, transmission: e.target.value })}
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                >
                  {TRANSMISSION_OPTIONS.map((option) => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs" style={{ color: 'var(--site-muted)' }}>Notes</label>
                <textarea rows={3} value={enquiryEditForm.message} onChange={(e) => setEnquiryEditForm({ ...enquiryEditForm, message: e.target.value })} className="w-full resize-none rounded-xl border px-3 py-2 text-xs outline-none" style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }} />
              </div>
              <div className="flex justify-end gap-3 pt-2 sm:col-span-2">
                <button type="button" onClick={() => setEditingEnquiry(null)} className="rounded-xl border px-4 py-2 text-xs font-semibold" style={{ borderColor: 'var(--site-border)' }}>Cancel</button>
                <button type="submit" disabled={enquiryEditSaving} className="rounded-xl px-5 py-2 text-xs font-semibold" style={{ backgroundColor: 'var(--site-accent)', color: 'var(--site-accent-contrast)' }}>{enquiryEditSaving ? 'Saving…' : 'Save Changes'}</button>
              </div>
            </form>
          </div>
        </div>
        );
      })()}

      {/* Dealership Story & Why Choose Us */}
      <section id="process" className="mx-auto max-w-[1360px] px-4 sm:px-6 py-16 border-t" style={{ borderColor: 'var(--site-border)' }}>
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <p className="text-xs font-medium tracking-wide" style={{ color: 'var(--site-accent-bright)' }}>
              Why Choose Us
            </p>
            <h2
              className="mt-3 font-display text-2xl font-bold tracking-tight sm:text-3xl"
              style={{ textWrap: 'balance' }}
            >
              {siteContent.storyTitle}
            </h2>
            <p className="mt-4 text-sm leading-relaxed" style={{ color: 'var(--site-muted)' }}>
              {siteContent.storyBody}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:col-span-7">
            {siteContent.storyHighlights.map((item, idx) => (
              <div
                key={idx}
                className="flex flex-col justify-between rounded-2xl border p-5"
                style={{
                  backgroundColor: 'var(--site-surface)',
                  borderColor: 'var(--site-border)',
                }}
              >
                <div>
                  <p className="font-mono-tabular text-xs font-semibold" style={{ color: 'var(--site-accent-bright)' }}>
                    0{idx + 1}.
                  </p>
                  <h3 className="mt-2 font-display text-base font-semibold">{item.title}</h3>
                </div>
                <p className="mt-3 text-xs leading-relaxed" style={{ color: 'var(--site-muted)' }}>
                  {item.detail}
                </p>
              </div>
              ))}
            </div>
          </div>
      </section>

      {/* Showroom & Footer */}
      <footer id="showroom" className="border-t" style={{ borderColor: 'var(--site-border)', backgroundColor: 'var(--site-surface)' }}>
        <div className="mx-auto max-w-[1360px] px-4 sm:px-6 py-12">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-12 items-start">
            <div className="md:col-span-4 space-y-3">
              <div className="flex items-center gap-3">
                {siteContent.logoUrl && (
                  <img
                    src={siteContent.logoUrl}
                    alt={`${siteContent.brandName} logo`}
                    referrerPolicy="no-referrer"
                    className="h-20 max-w-[320px] rounded-md object-contain border shrink-0"
                    style={{ borderColor: 'var(--site-accent)' }}
                  />
                )}
                <div>
                  <h3 className="font-display text-2xl font-bold">{siteContent.brandName}</h3>
                  <p className="text-xs" style={{ color: 'var(--site-accent-bright)' }}>
                    {siteContent.tagline}
                  </p>
                </div>
              </div>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--site-muted)' }}>
                {siteContent.footerNote}
              </p>
            </div>

            <div className="md:col-span-4">
              <h4 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--site-muted)' }}>
                Visit Us · Showroom Location
              </h4>
              <p className="mt-3 flex items-start gap-2 text-sm leading-relaxed">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--site-accent)' }} />
                <span>
                  {siteContent.showroomAddress}
                  <br />
                  <span style={{ color: 'var(--site-muted)' }}>{siteContent.showroomCity}</span>
                </span>
              </p>
              <p className="mt-3 text-xs" style={{ color: 'var(--site-muted)' }}>
                {siteContent.businessHours} · Call before visiting for a test drive.
              </p>
            </div>

            <div className="md:col-span-4">
              <h4 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--site-muted)' }}>
                Direct Contact
              </h4>
              <div className="mt-3 space-y-2.5 text-sm">
                <div className="flex items-start gap-2">
                  <Phone className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--site-accent)' }} />
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono-tabular">
                    {phoneNumbers.map((num, idx) => (
                      <React.Fragment key={num}>
                        <a href={safeExternalHref(`tel:${num.replace(/\s+/g, '')}`)} className="hover:underline">
                          {num}
                        </a>
                        {idx < phoneNumbers.length - 1 && (
                          <span aria-hidden="true" style={{ color: 'var(--site-muted)' }}>
                            /
                          </span>
                        )}
                      </React.Fragment>
                    ))}
                  </div>
                </div>
                <a
                  href={safeExternalHref(`mailto:${siteContent.contactEmail}`)}
                  className="flex items-center gap-2 text-xs hover:underline"
                  style={{ color: 'var(--site-muted)' }}
                >
                  <Mail className="h-4 w-4 shrink-0" style={{ color: 'var(--site-accent)' }} />
                  <span>{siteContent.contactEmail}</span>
                </a>
              </div>
              <div className="mt-5 flex flex-wrap gap-2.5">
                <a
                  href={safeExternalHref(`tel:${phoneNumbers[0]?.replace(/\s+/g, '') || '04312410888'}`)}
                  className="rounded-xl px-4 py-2.5 text-xs font-semibold"
                  style={{
                    backgroundColor: 'var(--site-accent)',
                    color: 'var(--site-accent-contrast)',
                  }}
                >
                  Call Showroom
                </a>
                <a
                  href="#enquiries"
                  className="rounded-xl border px-4 py-2.5 text-xs font-semibold"
                  style={{
                    borderColor: 'var(--site-border)',
                    color: 'var(--site-text)',
                  }}
                >
                  Add Enquiry
                </a>
              </div>
            </div>
          </div>
        </div>
      </footer>

      {/* Vehicle Specification & Price Breakdown Modal */}
      {selectedVehicle && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border shadow-2xl"
            style={{
              backgroundColor: 'var(--site-surface)',
              borderColor: 'var(--site-border)',
              color: 'var(--site-text)',
            }}
          >
            <div
              className="relative aspect-[16/9] w-full overflow-hidden"
              style={{ backgroundColor: 'var(--site-surface-alt)' }}
            >
              {(() => {
                const imgs = getVehicleImages(selectedVehicle);
                if (imgs.length === 0) {
                  return (
                    <div className="flex h-full w-full items-center justify-center text-xs" style={{ color: 'var(--site-muted)' }}>
                      No images available
                    </div>
                  );
                }
                const idx = Math.min(selectedVehicleImageIndex, imgs.length - 1);
                return (
                  <>
                    <img
                      src={imgs[idx]}
                      alt={`${selectedVehicle.year} ${selectedVehicle.brand} ${selectedVehicle.model} view ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                    {imgs.length > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={() => setSelectedVehicleImageIndex((i) => (i - 1 + imgs.length) % imgs.length)}
                          aria-label="Previous image"
                          className="absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm hover:bg-black/85"
                        >
                          <ChevronLeft className="h-5 w-5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedVehicleImageIndex((i) => (i + 1) % imgs.length)}
                          aria-label="Next image"
                          className="absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm hover:bg-black/85"
                        >
                          <ChevronRight className="h-5 w-5" />
                        </button>
                        <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-black/50 px-2.5 py-1">
                          {imgs.map((_, i) => (
                            <button
                              key={i}
                              type="button"
                              aria-label={`Go to image ${i + 1}`}
                              onClick={() => setSelectedVehicleImageIndex(i)}
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: i === idx ? '#fff' : 'rgba(255,255,255,0.45)' }}
                            />
                          ))}
                        </div>
                        <div className="absolute left-3 top-3 rounded-full bg-black/60 px-2 py-1 text-[10px] font-semibold text-white">
                          {idx + 1}/{imgs.length}
                        </div>
                      </>
                    )}
                  </>
                );
              })()}
              <button
                type="button"
                onClick={() => { setSelectedVehicle(null); setSelectedVehicleImageIndex(0); }}
                aria-label="Close vehicle details"
                className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-black/70 text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-4 space-y-6 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-medium" style={{ color: 'var(--site-accent-bright)' }}>
                    {selectedVehicle.reg} · {selectedVehicle.colour} · {selectedVehicle.status}
                  </p>
                  <h3 className="mt-1 font-display text-2xl font-bold">
                    {selectedVehicle.brand} {selectedVehicle.model}
                  </h3>
                  <p className="mt-1 text-sm" style={{ color: 'var(--site-muted)' }}>
                    Year: {selectedVehicle.year} · Variant: {selectedVehicle.variant || 'Standard'}
                  </p>
                </div>

                <div className="text-right">
                  <p className="text-[10px] uppercase tracking-wide" style={{ color: 'var(--site-muted)' }}>
                    Asking Price
                  </p>
                  <p className="font-mono-tabular text-sm font-bold" style={{ color: '#f87171' }}>
                    {formatInrLakhs(selectedVehicle.price)}
                  </p>
                  <p className="font-mono-tabular text-[11px]" style={{ color: '#f87171' }}>
                    Exact: {formatInrFull(selectedVehicle.price)}
                  </p>
                  <p className="mt-1 text-[10px] uppercase tracking-wide" style={{ color: 'var(--site-muted)' }}>
                    Final Price
                  </p>
                  <p className="font-mono-tabular text-2xl font-bold" style={{ color: '#4ade80' }}>
                    {formatInrLakhs(selectedVehicle.finalPrice)}
                  </p>
                  <p className="font-mono-tabular text-xs" style={{ color: 'var(--site-muted)' }}>
                    Exact: {formatInrFull(selectedVehicle.finalPrice)}
                  </p>
                </div>
              </div>

              {/* Specification Grid */}
              <div
                className="grid grid-cols-2 gap-4 rounded-xl border p-4 sm:grid-cols-4"
                style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
              >
                <div>
                  <p className="text-xs" style={{ color: 'var(--site-muted)' }}>Date</p>
                  <p className="mt-1 text-sm font-semibold font-mono-tabular">{formatDateOnly(selectedVehicle.date)}</p>
                </div>
                <div>
                  <p className="text-xs" style={{ color: 'var(--site-muted)' }}>Fuel</p>
                  <p className="mt-1 text-sm font-semibold">{selectedVehicle.fuel}</p>
                </div>
                <div>
                  <p className="text-xs" style={{ color: 'var(--site-muted)' }}>Transmission</p>
                  <p className="mt-1 text-sm font-semibold">{selectedVehicle.trans}</p>
                </div>
                <div>
                  <p className="text-xs" style={{ color: 'var(--site-muted)' }}>Kilometres</p>
                  <p className="mt-1 font-mono-tabular text-sm font-semibold">{formatKm(selectedVehicle.km)}</p>
                </div>
                <div>
                  <p className="text-xs" style={{ color: 'var(--site-muted)' }}>Ownership</p>
                  <p className="mt-1 text-sm font-semibold">
                    {formatOwnerLabel(selectedVehicle.owner)}
                  </p>
                </div>
                {hasTboardBoardFields(selectedVehicle.boardType) && (
                  <div>
                    <p className="text-xs" style={{ color: 'var(--site-muted)' }}>Board Type</p>
                    <p className="mt-1 text-sm font-semibold">{selectedVehicle.boardType || '—'}</p>
                  </div>
                )}
                {hasTboardBoardFields(selectedVehicle.boardType) && (
                  <div>
                    <p className="text-xs" style={{ color: 'var(--site-muted)' }}>FC</p>
                    <p className="mt-1 text-sm font-semibold">{selectedVehicle.fc || '—'}</p>
                  </div>
                )}
                <div>
                  <p className="text-xs" style={{ color: 'var(--site-muted)' }}>Insurance</p>
                  <p className="mt-1 text-sm font-semibold">{selectedVehicle.insurance || '—'}</p>
                </div>
                {hasTboardBoardFields(selectedVehicle.boardType) && (
                  <div>
                    <p className="text-xs" style={{ color: 'var(--site-muted)' }}>Permit</p>
                    <p className="mt-1 text-sm font-semibold">{selectedVehicle.permit || '—'}</p>
                  </div>
                )}
                {hasEvBoardFields(selectedVehicle.boardType) && (
                  <div>
                    <p className="text-xs" style={{ color: 'var(--site-muted)' }}>Battery Capacity</p>
                    <p className="mt-1 text-sm font-semibold">{selectedVehicle.batteryCapacity || '—'}</p>
                  </div>
                )}
                {isDealerLeadBoardType(selectedVehicle.boardType) && (
                  <div>
                    <p className="text-xs" style={{ color: 'var(--site-muted)' }}>My Offer</p>
                    <p className="mt-1 text-sm font-semibold">{formatInrAmount(selectedVehicle.myOffer)}</p>
                  </div>
                )}
              </div>

              {/* Price Breakdown */}
              <div
                className="rounded-xl border p-4 space-y-2 text-xs"
                style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
              >
                <p className="font-display text-sm font-semibold">Price Breakdown</p>
                <div className="flex justify-between">
                  <span style={{ color: '#f87171' }}>Asking price</span>
                  <span className="font-mono-tabular" style={{ color: '#f87171' }}>
                    {formatInrFull(selectedVehicle.price)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span style={{ color: '#4ade80' }}>Final showroom price</span>
                  <span className="font-mono-tabular font-semibold" style={{ color: '#4ade80' }}>
                    {formatInrFull(selectedVehicle.finalPrice)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span style={{ color: '#ffffff' }}>You save</span>
                  <span className="font-mono-tabular font-semibold" style={{ color: '#ffffff' }}>
                    {selectedVehicle.price > selectedVehicle.finalPrice
                      ? formatInrFull(selectedVehicle.price - selectedVehicle.finalPrice)
                      : '₹0'}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1 text-xs" style={{ color: 'var(--site-muted)' }}>
                  <p>Dealer/Customer Name: {selectedVehicle.dealer}</p>
                  {selectedVehicle.dealerPlaces && (
                    <p>Dealer/Customer place: {selectedVehicle.dealerPlaces}</p>
                  )}
                  {isOperator && selectedVehicle.notes && (
                    <p className="whitespace-pre-line">Notes: {selectedVehicle.notes}</p>
                  )}
                  {isOperator && selectedVehicle.dealerPrice > 0 && (
                    <p style={{ color: 'var(--site-accent-bright)' }}>
                      Dealer Price: <span className="font-mono-tabular">{formatInrFull(selectedVehicle.dealerPrice)}</span>
                    </p>
                  )}
                  <p>
                    Dealer / Customer Call:{' '}
                    <span className="font-mono-tabular">
                      {formatCardContactNumber(getCardCallNumber(selectedVehicle))}
                    </span>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  {canEditCar && (
                    <button
                      type="button"
                      onClick={() => handleStartEditCar(selectedVehicle)}
                      className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold"
                      style={{ borderColor: 'var(--site-border)', color: 'var(--site-text)' }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Edit</span>
                    </button>
                  )}
                  {canDeleteCar && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteFrontendCar(selectedVehicle)}
                      className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold"
                      style={{ borderColor: 'var(--site-border)', color: '#f87171' }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete</span>
                    </button>
                  )}
                  <a
                    href={safeExternalHref(`tel:${getCardCallNumber(selectedVehicle)}`)}
                    className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold"
                    style={{ borderColor: 'var(--site-border)', color: 'var(--site-text)' }}
                  >
                    <Phone className="h-3.5 w-3.5" />
                    <span>Call</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setCustomerWhatsappOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold"
                    style={{ borderColor: 'var(--site-border)', color: '#4ade80' }}
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>Customer WhatsApp</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenEnquiryForVehicle(selectedVehicle)}
                    className="rounded-xl px-5 py-2.5 text-xs font-semibold"
                    style={{
                      backgroundColor: 'var(--site-accent)',
                      color: 'var(--site-accent-contrast)',
                    }}
                  >
                    Enquire Now
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Customer WhatsApp Car Card Share Dialog */}
      {customerWhatsappOpen && selectedVehicle && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border p-4 shadow-2xl sm:p-6"
            style={{
              backgroundColor: 'var(--site-surface)',
              borderColor: 'var(--site-border)',
              color: 'var(--site-text)',
            }}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium" style={{ color: 'var(--site-accent-bright)' }}>
                  Customer WhatsApp
                </p>
                <h3 className="mt-1 font-display text-xl font-bold">Send car card to customer</h3>
                <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--site-muted)' }}>
                  Share the actual {selectedVehicle.brand} {selectedVehicle.model} photos with the car
                  title, a tappable details link, and direct contact numbers on WhatsApp.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCustomerWhatsappOpen(false)}
                aria-label="Close customer WhatsApp dialog"
                className="rounded-lg p-2 hover:opacity-80"
                style={{ color: 'var(--site-muted)' }}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5">
              <label
                htmlFor="customer-whatsapp-numbers"
                className="block text-xs font-medium mb-1.5"
                style={{ color: 'var(--site-muted)' }}
              >
                Customer WhatsApp number(s)
              </label>
              <textarea
                id="customer-whatsapp-numbers"
                rows={3}
                value={customerWhatsappNumbers}
                onChange={(e) => setCustomerWhatsappNumbers(e.target.value)}
                placeholder="e.g. 9385588888, 9884588880"
                className="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none"
                style={{
                  backgroundColor: 'var(--site-bg)',
                  borderColor: 'var(--site-border)',
                  color: 'var(--site-text)',
                }}
              />
              <p className="mt-1 text-[11px] leading-relaxed" style={{ color: 'var(--site-muted)' }}>
                Separate multiple numbers with commas, semicolons, or new lines. Leave blank to pick
                contacts in the WhatsApp share sheet.
              </p>
            </div>

            <div className="mt-5">
              <p className="text-xs font-medium mb-2" style={{ color: 'var(--site-muted)' }}>
                Car photos (preview only, not attached) ({getVehicleImages(selectedVehicle).length})
              </p>
              <div className="grid grid-cols-2 gap-3">
                {getVehicleImages(selectedVehicle).map((url, index) => (
                    <img
                      key={`${url}-${index}`}
                      src={url}
                      alt={`${selectedVehicle.brand} ${selectedVehicle.model} photo ${index + 1}`}
                      referrerPolicy="no-referrer"
                      className="h-28 w-full rounded-xl border object-cover"
                      style={{ borderColor: 'var(--site-border)' }}
                    />
                  ))}
              </div>
            </div>

            <div className="mt-4">
              <p className="text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>
                Message preview
              </p>
              <div
                className="max-h-52 overflow-y-auto whitespace-pre-line rounded-xl border p-3.5 text-[11px] leading-relaxed"
                style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)', color: 'var(--site-text)' }}
              >
                {buildCustomerCarMessage(selectedVehicle)}
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setCustomerWhatsappOpen(false)}
                className="rounded-xl border px-4 py-2.5 text-xs font-semibold"
                style={{ borderColor: 'var(--site-border)', color: 'var(--site-text)' }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleShareCustomerWhatsapp(selectedVehicle)}
                disabled={customerWhatsappBusy}
                className="inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-xs font-semibold disabled:opacity-60"
                style={{ backgroundColor: '#22c55e', color: '#052e16' }}
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span>
                  {customerWhatsappBusy
                    ? 'Preparing photos…'
                    : manualWhatsappRecipients.length > 0
                      ? `Open WhatsApp Chat${manualWhatsappRecipients.length > 1 ? 's' : ''}`
                      : 'Share Photos on WhatsApp'}
                </span>
              </button>
            </div>
            <p className="mt-3 text-[11px] leading-relaxed" style={{ color: 'var(--site-muted)' }}>
              {customerWhatsappNumbers.trim()
                ? 'WhatsApp chat(s) will open with the message, and the car photo is shown with the shared link preview. The photos are also downloaded so you can attach them in each chat.'
                : 'WhatsApp shows the car photo and title as a link preview. Tapping it opens the full details page. Choose WhatsApp in the share sheet, then pick one or more customer contacts.'}
            </p>
          </div>
        </div>
      )}

      {/* Modal Enquiry & Test Drive Dialog */}
      {enquiryModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-lg rounded-2xl border p-4 shadow-2xl sm:p-6"
            style={{
              backgroundColor: 'var(--site-surface)',
              borderColor: 'var(--site-border)',
              color: 'var(--site-text)',
            }}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium" style={{ color: 'var(--site-accent-bright)' }}>
                  Showroom Advisor Desk
                </p>
                <h3 className="mt-1 font-display text-xl font-bold">
                  {enquiryVehicle
                    ? `${enquiryVehicle.brand} ${enquiryVehicle.model}`
                    : 'Book a Showroom Visit'}
                </h3>
                {enquiryVehicle && (
                  <p className="mt-1 text-xs" style={{ color: 'var(--site-muted)' }}>
                    Year: {enquiryVehicle.year}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setEnquiryModalOpen(false)}
                aria-label="Close enquiry dialog"
                className="rounded-lg p-2 hover:opacity-80"
                style={{ color: 'var(--site-muted)' }}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {enqSuccess ? (
              <div
                className="mt-6 rounded-xl border p-5 text-center"
                style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
              >
                <p className="font-display text-base font-semibold" style={{ color: 'var(--site-accent-bright)' }}>
                  Request Confirmed
                </p>
                <p className="mt-2 text-xs leading-relaxed" style={{ color: 'var(--site-muted)' }}>
                  Your enquiry has been logged and pushed in real time to our showroom advisors.
                </p>
                <button
                  type="button"
                  onClick={() => setEnquiryModalOpen(false)}
                  className="mt-4 rounded-xl px-5 py-2.5 text-xs font-semibold"
                  style={{ backgroundColor: 'var(--site-accent)', color: 'var(--site-accent-contrast)' }}
                >
                  Back to Inventory
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitModalEnquiry} onKeyDown={focusNextFieldOnEnter} className="mt-5 space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>
                      Customer Name
                    </label>
                    <input
                      type="text"
                      required={enqStatus !== 'OLX enquiry'}
                      value={enqName}
                      onChange={(e) => setEnqName(e.target.value)}
                      placeholder={enqStatus === 'OLX enquiry' ? 'Optional' : 'Full name'}
                      className="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none"
                      style={{
                        backgroundColor: 'var(--site-bg)',
                        borderColor: 'var(--site-border)',
                        color: 'var(--site-text)',
                      }}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>
                      Phone Number
                    </label>
                    <input
                      type="tel"
                      value={enqPhone}
                      onChange={(e) => setEnqPhone(e.target.value)}
                      placeholder="e.g. 93855 88888 (optional)"
                      className="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none"
                      style={{
                        backgroundColor: 'var(--site-bg)',
                        borderColor: 'var(--site-border)',
                        color: 'var(--site-text)',
                      }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>
                      Customer Location
                    </label>
                    <input
                      type="text"
                      value={enqLocation}
                      onChange={(e) => setEnqLocation(e.target.value)}
                      placeholder="e.g. Trichy"
                      className="w-full rounded-xl border px-3.5 py-2.5 text-xs outline-none"
                      style={{
                        backgroundColor: 'var(--site-bg)',
                        borderColor: 'var(--site-border)',
                        color: 'var(--site-text)',
                      }}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>
                      Budget
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={formatIndianAmountInput(enqBudget)}
                        onChange={(e) => setEnqBudget(normalizeAmountInput(e.target.value))}
                        placeholder="14,50,000"
                        className="w-full rounded-xl border px-3.5 py-2.5 pr-8 text-sm font-mono-tabular outline-none"
                        style={{
                          backgroundColor: 'var(--site-bg)',
                          borderColor: 'var(--site-border)',
                          color: 'var(--site-text)',
                        }}
                      />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs" style={{ color: 'var(--site-muted)' }}>
                        /-
                      </span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>
                      Customer Location
                    </label>
                    <input
                      type="text"
                      value={enqLocation}
                      onChange={(e) => setEnqLocation(e.target.value)}
                      placeholder="e.g. Trichy"
                      className="w-full rounded-xl border px-3.5 py-2.5 text-xs outline-none"
                      style={{
                        backgroundColor: 'var(--site-bg)',
                        borderColor: 'var(--site-border)',
                        color: 'var(--site-text)',
                      }}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>
                      Date
                    </label>
                    <input
                      type="date"
                      value={enqDate}
                      onChange={(e) => setEnqDate(e.target.value)}
                      className="w-full rounded-xl border px-3.5 py-2.5 text-xs outline-none"
                      style={{
                        backgroundColor: 'var(--site-bg)',
                        borderColor: 'var(--site-border)',
                        color: 'var(--site-text)',
                      }}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>
                      Status
                    </label>
                    <select
                      value={enqStatus}
                      onChange={(e) => {
                        const nextStatus = e.target.value as EnquiryStatus;
                        setEnqStatus(nextStatus);
                        if (nextStatus !== 'OLX enquiry') setEnqOlxId('');
                      }}
                      className="w-full rounded-xl border px-3.5 py-2.5 text-xs outline-none"
                      style={{
                        backgroundColor: 'var(--site-bg)',
                        borderColor: 'var(--site-border)',
                        color: 'var(--site-text)',
                      }}
                    >
                      {NEW_ENQUIRY_STATUS_LIST.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                  {enqStatus === 'OLX enquiry' && (
                    <div>
                      <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>
                        OLX ID
                      </label>
                      <input
                        type="text"
                        required
                        value={enqOlxId}
                        onChange={(e) => setEnqOlxId(e.target.value)}
                        placeholder="e.g. OLX-123456"
                        className="w-full rounded-xl border px-3.5 py-2.5 text-xs outline-none"
                        style={{
                          backgroundColor: 'var(--site-bg)',
                          borderColor: 'var(--site-border)',
                          color: 'var(--site-text)',
                        }}
                      />
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>
                      Preferred Fuel
                    </label>
                    <select
                      value={enqPreferredFuel}
                      onChange={(e) => setEnqPreferredFuel(e.target.value)}
                      className="w-full rounded-xl border px-3.5 py-2.5 text-xs outline-none"
                      style={{
                        backgroundColor: 'var(--site-bg)',
                        borderColor: 'var(--site-border)',
                        color: 'var(--site-text)',
                      }}
                    >
                      {PREFERRED_FUEL_OPTIONS.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>
                      Transmission
                    </label>
                    <select
                      value={enqTransmission}
                      onChange={(e) => setEnqTransmission(e.target.value)}
                      className="w-full rounded-xl border px-3.5 py-2.5 text-xs outline-none"
                      style={{
                        backgroundColor: 'var(--site-bg)',
                        borderColor: 'var(--site-border)',
                        color: 'var(--site-text)',
                      }}
                    >
                      {TRANSMISSION_OPTIONS.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--site-muted)' }}>
                    Message / Preferred Inspection Time
                  </label>
                  <textarea
                    rows={3}
                    value={enqMessage}
                    onChange={(e) => setEnqMessage(e.target.value)}
                    placeholder="Share preferred test drive slot, loan requirement, or exchange details…"
                    className="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none resize-none"
                    style={{
                      backgroundColor: 'var(--site-bg)',
                      borderColor: 'var(--site-border)',
                      color: 'var(--site-text)',
                    }}
                  />
                </div>

                <button
                  type="submit"
                  disabled={enqSubmitting}
                  className="w-full rounded-xl px-4 py-3 text-sm font-semibold transition-opacity disabled:opacity-60"
                  style={{
                    backgroundColor: 'var(--site-accent)',
                    color: 'var(--site-accent-contrast)',
                  }}
                >
                  {enqSubmitting ? 'Sending Enquiry…' : 'Send Enquiry to Showroom'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
