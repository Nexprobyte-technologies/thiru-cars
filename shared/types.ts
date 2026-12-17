export type UserRole = 'admin' | 'staff' | 'customer';

export interface StaffPermissions {
  canAddCar: boolean;
  canEditCar: boolean;
  canDeleteCar: boolean;
  canEditPrice: boolean;
  canViewAllEnquiries: boolean;
  canEditSiteContent: boolean;
}

export interface UserAccount {
  id: string;
  name: string;
  username?: string;
  email: string;
  phone?: string;
  role: UserRole;
  staffCode?: string;
  title?: string;
  active: boolean;
  permissions: StaffPermissions;
  shortlistedIds: string[];
  createdAt: string;
  lastLoginAt?: string;
}

export type VehicleBoardType =
  | ''
  | 'Tboard Vehicles'
  | 'Non Tboard Vehicles'
  | 'EV'
  | 'Premium'
  | 'OLX Stock'
  | 'OLX Stock EV'
  | 'OLX Stock Premium'
  | 'OLX Stock Tboard'
  | 'Dealer Profile Lead'
  | 'Dealer Profile Lead EV'
  | 'Dealer Profile Lead Premium'
  | 'Dealer Profile Lead Tboard';

export const OLX_BOARD_TYPES: VehicleBoardType[] = [
  'OLX Stock',
  'OLX Stock EV',
  'OLX Stock Premium',
  'OLX Stock Tboard',
];

export const DEALER_LEAD_BOARD_TYPES: VehicleBoardType[] = [
  'Dealer Profile Lead',
  'Dealer Profile Lead EV',
  'Dealer Profile Lead Premium',
  'Dealer Profile Lead Tboard',
];

export const PREMIUM_BOARD_TYPES: VehicleBoardType[] = [
  'Premium',
  'OLX Stock Premium',
  'Dealer Profile Lead Premium',
];

export const isOlxBoardType = (boardType: VehicleBoardType): boolean =>
  OLX_BOARD_TYPES.includes(boardType);

/**
 * Maps a Customer Profile Stocks board type to the matching OLX Stock board type.
 * Returns null for OLX / dealer-lead listings that have no copy target.
 */
export const getOlxCopyBoardType = (boardType: VehicleBoardType): VehicleBoardType | null => {
  switch (boardType) {
    case '':
    case 'Non Tboard Vehicles':
      return 'OLX Stock';
    case 'Premium':
      return 'OLX Stock Premium';
    case 'EV':
      return 'OLX Stock EV';
    case 'Tboard Vehicles':
      return 'OLX Stock Tboard';
    default:
      return null;
  }
};

export const isDealerLeadBoardType = (boardType: VehicleBoardType): boolean =>
  DEALER_LEAD_BOARD_TYPES.includes(boardType);

export const isPremiumBoardType = (boardType: VehicleBoardType): boolean =>
  PREMIUM_BOARD_TYPES.includes(boardType);

export const hasEvBoardFields = (boardType: VehicleBoardType): boolean =>
  boardType === 'EV' || boardType === 'OLX Stock EV' || boardType === 'Dealer Profile Lead EV';

export const hasTboardBoardFields = (boardType: VehicleBoardType): boolean =>
  boardType === 'Tboard Vehicles' ||
  boardType === 'OLX Stock Tboard' ||
  boardType === 'Dealer Profile Lead Tboard';

export type DealerType = 'dealer' | 'tricy dealer' | 'purchase dealer';

export type DealerContactKind = 'purchase' | 'catalog' | 'trichy';

export interface DealerContact {
  id: string;
  kind: DealerContactKind;
  name: string;
  location: string;
  phone: string;
  date?: string;
  createdAt: string;
  updatedAt: string;
}

export type RcBookStatus = 'Done' | 'Bending';

export interface SalesFollowUp {
  id: string;
  date: string;
  brand: string;
  model: string;
  year: string;
  variant: string;
  registration: string;
  customerName: string;
  customerNumber: string;
  customerPlace: string;
  salerName: string;
  salerNumber: string;
  salerPlace: string;
  rcBookStatus: RcBookStatus;
  notes: string;
  imageUrls: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Vehicle {
  id: string;
  brand: string;
  model: string;
  year: string;
  variant: string;
  reg: string;
  owner: string;
  colour: string;
  fuel: string;
  trans: string;
  km: string;
  price: number;
  finalPrice: number;
  dealerPrice: number;
  dealer: string;
  dealerType: DealerType;
  dealerNumber: string;
  dealerPlaces: string;
  notes?: string;
  phone: string;
  fc: string;
  insurance: string;
  permit: string;
  tyres: string;
  mark: string;
  batteryCapacity: string;
  myOffer: string;
  boardType: VehicleBoardType;
  status: 'Available' | 'Reserved' | 'Sold';
  featured: boolean;
  imageUrl: string;
  imageUrl2?: string;
  imageUrls?: string[];
  views: number;
  date: string;
  createdAt: string;
  updatedAt: string;
}

export const MAX_VEHICLE_IMAGES = 10;
export const MAX_SALES_FOLLOW_UP_IMAGES = 2;

type VehicleImageSource = Pick<Vehicle, 'imageUrl' | 'imageUrl2' | 'imageUrls'>;

export function getVehicleImages(vehicle: VehicleImageSource | null | undefined): string[] {
  if (!vehicle) return [];
  const candidates = [
    ...(Array.isArray(vehicle.imageUrls) ? vehicle.imageUrls : []),
    vehicle.imageUrl,
    vehicle.imageUrl2,
  ];
  const seen = new Set<string>();
  const images: string[] = [];
  for (const candidate of candidates) {
    if (typeof candidate !== 'string') continue;
    const url = candidate.trim();
    if (!url || seen.has(url)) continue;
    seen.add(url);
    images.push(url);
    if (images.length >= MAX_VEHICLE_IMAGES) break;
  }
  return images;
}

export type EnquiryStatus =
  | 'New'
  | 'Contacted'
  | 'Test Drive'
  | 'Negotiation'
  | 'Closed'
  | 'Just Enquiry'
  | 'Enquiry'
  | 'OLX enquiry'
  | 'Hot'
  | 'No Response';

export interface Enquiry {
  id: string;
  vehicleId?: string;
  vehicleLabel: string;
  customerName: string;
  phone: string;
  email?: string;
  budget?: string;
  location?: string;
  date?: string;
  olxId?: string;
  preferredFuel?: string;
  transmission?: string;
  message: string;
  source: 'website' | 'staff' | 'walk-in';
  status: EnquiryStatus;
  assignedStaffId?: string;
  assignedStaffName?: string;
  createdByUserId?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ThemeColors {
  presetId: string;
  mode: 'dark' | 'light';
  bg: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  accentBright: string;
  accentContrast: string;
}

export interface TrustMetric {
  value: string;
  label: string;
}

export interface StoryHighlight {
  title: string;
  detail: string;
}

export interface SiteContent {
  brandName: string;
  tagline: string;
  logoUrl: string;
  bannerUrl: string;
  announcementEnabled: boolean;
  announcementText: string;
  heroKicker: string;
  heroHeadline: string;
  heroSubheadline: string;
  heroPrimaryCta: string;
  heroSecondaryCta: string;
  heroImageUrl: string;
  trustMetrics: TrustMetric[];
  catalogTitle: string;
  catalogSubtitle: string;
  storyTitle: string;
  storyBody: string;
  storyHighlights: StoryHighlight[];
  showroomAddress: string;
  showroomCity: string;
  contactPhone: string;
  contactEmail: string;
  whatsappNumber: string;
  cardCallNumber: string;
  cardWhatsappNumber: string;
  businessHours: string;
  footerNote: string;
}

export interface AnalyticsEvent {
  id: string;
  type: 'page_view' | 'vehicle_view' | 'search' | 'shortlist' | 'enquiry';
  path: string;
  vehicleId?: string;
  label?: string;
  sessionId: string;
  device: string;
  createdAt: string;
}

export interface AnalyticsSummary {
  totalPageViews: number;
  uniqueSessions: number;
  totalVehicleViews: number;
  totalEnquiries: number;
  conversionRate: number;
  dailySeries: Array<{ date: string; views: number; enquiries: number }>;
  topVehicles: Array<{ id: string; label: string; views: number; enquiries: number }>;
  fuelBreakdown: Array<{ fuel: string; count: number }>;
  recentEvents: AnalyticsEvent[];
}

export interface AppNotification {
  id: string;
  type: 'enquiry' | 'inventory' | 'user' | 'cms' | 'system';
  title: string;
  message: string;
  actorName?: string;
  targetRole: 'all' | 'staff' | 'admin';
  readBy: string[];
  createdAt: string;
}

export interface BootstrapStatus {
  adminClaimed: boolean;
  envOverrideActive: boolean;
}
