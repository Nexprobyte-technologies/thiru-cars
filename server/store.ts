import os from 'node:os';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import pg from 'pg';
import {
  MAX_VEHICLE_IMAGES,
  MAX_SALES_FOLLOW_UP_IMAGES,
  type AnalyticsEvent,
  type AnalyticsSummary,
  type AppNotification,
  type DealerContact,
  type DealerContactKind,
  type DealerType,
  type Enquiry,
  type RcBookStatus,
  type SalesFollowUp,
  type SiteContent,
  type StaffPermissions,
  type ThemeColors,
  type UserAccount,
  type Vehicle,
} from '../shared/types.ts';

export interface StoredUser extends UserAccount {
  passwordHash: string;
}

export interface DataStore {
  users: StoredUser[];
  vehicles: Vehicle[];
  enquiries: Enquiry[];
  dealerContacts: DealerContact[];
  salesFollowUps: SalesFollowUp[];
  siteContent: SiteContent;
  themeColors: ThemeColors;
  analyticsEvents: AnalyticsEvent[];
  notifications: AppNotification[];
  catalogTrimmedToTen?: boolean;
}

type StoreSectionKey =
  | 'users'
  | 'vehicles'
  | 'enquiries'
  | 'dealerContacts'
  | 'salesFollowUps'
  | 'siteContent'
  | 'themeColors'
  | 'analyticsEvents'
  | 'notifications';

const STORE_SECTION_KEYS: StoreSectionKey[] = [
  'users',
  'vehicles',
  'enquiries',
  'dealerContacts',
  'salesFollowUps',
  'siteContent',
  'themeColors',
  'analyticsEvents',
  'notifications',
];

const SEED_DATA_DIR = path.resolve(process.cwd(), 'data');
const SEED_STORE_PATH = path.join(SEED_DATA_DIR, 'store.json');
const WRITABLE_DATA_DIR =
  process.env.VERCEL === '1' ? path.join(os.tmpdir(), 'thiru-cars-data') : SEED_DATA_DIR;
const STORE_PATH = path.join(WRITABLE_DATA_DIR, 'store.json');
const MAX_SAMPLE_VEHICLES = 10;
export const VALID_DEALER_TYPES: DealerType[] = ['dealer', 'tricy dealer', 'purchase dealer'];
export const VALID_DEALER_CONTACT_KINDS: DealerContactKind[] = ['purchase', 'catalog', 'trichy'];
export const VALID_RC_BOOK_STATUSES: RcBookStatus[] = ['Done', 'Bending'];

const IMG_HERO = '/src/assets/images/hero_showroom_luxury_1795250937369.jpg';
const IMG_SUV = '/src/assets/images/vehicle_suv_flagship_1795250937139.jpg';
const IMG_CROSSOVER = '/src/assets/images/vehicle_crossover_silver_1795250937315.jpg';
const IMG_EV_RED = '/src/assets/images/vehicle_electric_crimson_1795250939150.jpg';

function pickVehicleImage(brand: string, model: string, colour: string, fuel: string): string {
  const m = model.toUpperCase();
  const c = colour.toUpperCase();
  const f = fuel.toUpperCase();
  if (c.includes('RED') || c.includes('MEROON') || f === 'EV' || m.includes('THAR')) {
    return IMG_EV_RED;
  }
  if (
    m.includes('CRYSTA') ||
    m.includes('FORTUNER') ||
    m.includes('XUV') ||
    m.includes('SCORPIO') ||
    m.includes('HECTOR') ||
    m.includes('VELLARE') ||
    m.includes('HYCROSS') ||
    m.includes('X7') ||
    m.includes('X1') ||
    m.includes('ALCAZAR')
  ) {
    return IMG_SUV;
  }
  return IMG_CROSSOVER;
}

const RAW_SEED_VEHICLES = [
  { brand: 'Maruti', model: 'XL6', year: '2022', variant: 'ALFA', reg: 'TN-82-U-7520', owner: '1', colour: 'SILVER', fuel: 'PETROL', trans: 'AT', km: '51000', price: 1200000, finalPrice: 1160000, dealer: 'TN-82-C-MOHAMMED ASFAQ (96296-29493)', phone: '96296-29493', featured: false },
  { brand: 'Maruti', model: 'WAGON-R', year: '2021', variant: 'VXI', reg: 'TN-78-P-5454', owner: '1', colour: 'SILVER', fuel: 'PET / CNG', trans: 'MT', km: '21000', price: 550000, finalPrice: 525000, dealer: 'TN-45-B-MURUGESH [ BRAMMA CARS ]', phone: '', featured: false },
  { brand: 'Toyota', model: 'CRYSTA', year: '2024', variant: 'ZX', reg: 'TN-41-BQ-0007', owner: '1', colour: 'WHITE', fuel: 'DIESEL', trans: 'MT', km: '18000', price: 3350000, finalPrice: 3300000, dealer: 'TN-41-D-GOPALA KRISHNAN', phone: '', featured: true },
  { brand: 'Hyundai', model: 'VENUE', year: '2025', variant: 'S+', reg: 'TN-83-MF-3377', owner: '1', colour: 'WHITE', fuel: 'DIESEL', trans: 'MT', km: '21000', price: 1050000, finalPrice: 1000000, dealer: 'TN-83-M-SELVARAJ', phone: '', featured: false },
  { brand: 'Skoda', model: 'KYLAQ', year: '2025', variant: 'PRESTIGE', reg: 'TN-49-CS-2526', owner: '1', colour: 'RED', fuel: 'PETROL', trans: 'AT', km: '15000', price: 1300000, finalPrice: 1300000, dealer: 'SARAVANAN (98941-40215) [ THANJAVUR ]', phone: '98941-40215', featured: true },
  { brand: 'Hyundai', model: 'I 10', year: '2014 / 2015', variant: 'SPORTZ', reg: 'TN-45-BF-4197', owner: '1', colour: 'SILVER', fuel: 'PETROL', trans: 'MT', km: '54000', price: 350000, finalPrice: 350000, dealer: 'TN-32-D-ABDULLA', phone: '', featured: false },
  { brand: 'Mahindra', model: 'XUV 700', year: '2024', variant: 'AX7', reg: 'TN-48-BM-8194', owner: '1', colour: 'WHITE', fuel: 'DIESEL', trans: 'MT', km: '42000', price: 2250000, finalPrice: 2200000, dealer: 'MUBARAK', phone: '98424-85432', featured: true },
  { brand: 'Hyundai', model: 'VENUE', year: '2024', variant: 'S [ O ]', reg: 'TN-46', owner: '1', colour: 'WHITE', fuel: 'PETROL', trans: 'MT', km: '18000', price: 925000, finalPrice: 850000, dealer: 'PRASHATH MAGNUM LIGHTS', phone: '', featured: false },
  { brand: 'Hyundai', model: 'CRETA', year: '2024', variant: 'SX [ O ]', reg: 'TN-76-BC-7272', owner: '1', colour: 'GREY', fuel: 'DIESEL', trans: 'AT', km: '60000', price: 1900000, finalPrice: 1850000, dealer: 'TN-72-D-AM-CARS', phone: '', featured: true },
  { brand: 'Volvo', model: 'ELECTRIC C 40', year: '2023', variant: 'E 80', reg: 'TN-49', owner: '1', colour: 'RED', fuel: 'EV', trans: 'AT', km: '45000', price: 3500000, finalPrice: 3200000, dealer: 'TN-49-D-SANJAY', phone: '', featured: true },
  { brand: 'Toyota', model: 'CRYSTA', year: '2026', variant: 'ZX', reg: 'TN-42', owner: '1', colour: 'SILVER', fuel: 'DIESEL', trans: 'MT', km: '4500', price: 3500000, finalPrice: 3400000, dealer: 'CBE-D-CHALSON', phone: '', featured: true },
  { brand: 'Mahindra', model: 'SCORPIO', year: '2011', variant: 'VLX', reg: 'TN-38-BF-0919', owner: '2', colour: 'WHITE', fuel: 'DIESEL', trans: 'MT', km: '145000', price: 650000, finalPrice: 600000, dealer: 'TN-33-D-VIJAYA KUMAR [ NAMBIYUR ]', phone: '', featured: false },
  { brand: 'Maruti', model: 'ERTIGA', year: '2024', variant: 'VXI', reg: 'TN-49', owner: '1', colour: 'SILVER', fuel: 'PETROL', trans: 'MT', km: '10000', price: 1150000, finalPrice: 1150000, dealer: 'TN-68-D-KARTHI', phone: '', featured: false },
  { brand: 'Maruti', model: 'ERTIGA', year: '2019', variant: 'ZDI +', reg: 'TN-66', owner: '1', colour: 'SILVER', fuel: 'DIESEL', trans: 'MT', km: '100000', price: 1150000, finalPrice: 1100000, dealer: 'TN-30-D-JEEVA', phone: '', featured: false },
  { brand: 'Mahindra', model: 'THAR ROXX', year: '2025', variant: '4*2 AX7 L', reg: 'TN-43-U-7799', owner: '1', colour: 'BLACK', fuel: 'DIESEL', trans: 'MT', km: '40000', price: 2050000, finalPrice: 1975000, dealer: 'TN-60-D-VENKATESH [ BALAJI CARS ]', phone: '', featured: true },
  { brand: 'Hyundai', model: 'CRETA', year: '2023', variant: 'E', reg: 'TN-65', owner: '1', colour: 'BLACK', fuel: 'DIESEL', trans: 'MT', km: '67000', price: 1200000, finalPrice: 1175000, dealer: 'TN-58-M-AGAAMED [ FORD ]', phone: '', featured: false },
  { brand: 'Mahindra', model: 'XUV 500', year: '2012', variant: 'W8', reg: 'TN-37-CB-2727', owner: '1', colour: 'WHITE', fuel: 'DIESEL', trans: 'MT', km: '195000', price: 650000, finalPrice: 625000, dealer: 'CBE-D-RENGANATHAN [ GANAPATHY ]', phone: '', featured: false },
  { brand: 'Ford', model: 'ECO SPORT', year: '2020', variant: 'TITANIUM', reg: 'TN-99-TT-5776', owner: '1', colour: 'BLACK', fuel: 'DIESEL', trans: 'MT', km: '48000', price: 850000, finalPrice: 800000, dealer: 'MANOJ', phone: '', featured: false },
  { brand: 'Mahindra', model: 'SCORPIO - N', year: '2023', variant: 'Z8', reg: 'TN-45-BF-4884', owner: '1', colour: 'WHITE', fuel: 'DIESEL', trans: 'AT', km: '70000', price: 2050000, finalPrice: 1950000, dealer: 'MANOJ', phone: '', featured: true },
  { brand: 'Honda', model: 'JAZZ', year: '2020', variant: 'VX', reg: 'TN-99', owner: '1', colour: 'WHITE', fuel: 'PETROL', trans: 'MT', km: '50000', price: 725000, finalPrice: 685000, dealer: 'SIVA - SIVAM CARS', phone: '', featured: false },
  { brand: 'Toyota', model: 'RUMION', year: '2024', variant: 'V', reg: 'TN-68-AQ-0613', owner: '1', colour: 'E-GREY', fuel: 'PETROL', trans: 'AT', km: '19000', price: 1360000, finalPrice: 1350000, dealer: 'ISMAYIL', phone: '', featured: false },
  { brand: 'Toyota', model: 'FORTUNER', year: '2020', variant: '4*2', reg: 'TN-57-BV-6888', owner: '1', colour: 'WHITE', fuel: 'DIESEL', trans: 'AT', km: '60000', price: 3350000, finalPrice: 3300000, dealer: 'ISMAYIL', phone: '', featured: true },
  { brand: 'Maruti', model: 'SWIFT', year: '2023', variant: 'ZXI', reg: 'TN-82-M-6836', owner: '1', colour: 'RED', fuel: 'PETROL', trans: 'MT', km: '40000', price: 750000, finalPrice: 725000, dealer: 'GANESH ARASU CARS', phone: '', featured: false },
  { brand: 'Maruti', model: 'SWIFT', year: '2024', variant: 'VXI', reg: 'TN-82-P-8725', owner: '1', colour: 'E-GREY', fuel: 'PETROL', trans: 'MT', km: '36000', price: 730000, finalPrice: 700000, dealer: 'GANESH ARASU CARS', phone: '', featured: false },
  { brand: 'MG', model: 'HECTOR', year: '2023', variant: 'SHARP', reg: 'TN-47-BV-7410', owner: '1', colour: 'WHITE', fuel: 'DIESEL', trans: 'MT', km: '26000', price: 1650000, finalPrice: 1600000, dealer: 'GANESH ARASU CARS', phone: '', featured: false },
  { brand: 'Mahindra', model: 'THAR', year: '2023', variant: '4*4', reg: 'TN-51-AR-5110', owner: '1', colour: 'RED', fuel: 'DIESEL', trans: 'MT', km: '28000', price: 1575000, finalPrice: 1500000, dealer: 'KEERTHI', phone: '', featured: false },
  { brand: 'Kia', model: 'SONET', year: '2022', variant: 'GT LINE', reg: 'TN-33-BW-6509', owner: '1', colour: 'WHITE', fuel: 'DIESEL', trans: 'MT', km: '44000', price: 1100000, finalPrice: 1075000, dealer: 'RAJAN FINANCE', phone: '', featured: false },
  { brand: 'Kia', model: 'CARENS', year: '2024 / 2025', variant: 'PREM [ O ]', reg: 'TN-81-AY-9273', owner: '1', colour: 'GREY', fuel: 'PET / CNG', trans: 'MT', km: '32000', price: 1325000, finalPrice: 1300000, dealer: 'GANESH ARASU CARS', phone: '', featured: false },
  { brand: 'BMW', model: 'X1', year: '2022', variant: 'X LINE', reg: 'TN-59', owner: '1', colour: 'BLACK', fuel: 'DIESEL', trans: 'AT', km: '56000', price: 3400000, finalPrice: 3200000, dealer: 'CBE-D-DEVA', phone: '', featured: true },
  { brand: 'Range Rover', model: 'VELAR', year: '2020 / 2021', variant: 'DYNAMIC S', reg: 'TN-48', owner: '1', colour: 'WHITE', fuel: 'PETROL', trans: 'AT', km: '70000', price: 5000000, finalPrice: 5000000, dealer: 'TN-45-R-GNANA SEKAR', phone: '', featured: true },
  { brand: 'Volkswagen', model: 'VIRTUS', year: '2023', variant: 'TOP LINE', reg: 'TN-51-AT-1251', owner: '1', colour: 'WHITE', fuel: 'PETROL', trans: 'MT', km: '30000', price: 1100000, finalPrice: 1100000, dealer: 'VIGNESH', phone: '', featured: false },
  { brand: 'Ford', model: 'ASPIRE', year: '2017', variant: 'TITANIUM', reg: 'TN-32-AK-7195', owner: '1', colour: 'MAROON', fuel: 'DIESEL', trans: 'MT', km: '98000', price: 325000, finalPrice: 315000, dealer: 'PALANI SWAMY', phone: '', featured: false },
  { brand: 'Tata', model: 'PUNCH EV', year: '2024', variant: 'ADVENTURE', reg: 'TN-63-CV-9358', owner: '2', colour: 'E-GREY', fuel: 'EV', trans: 'AT', km: '45000', price: 650000, finalPrice: 650000, dealer: 'GNANA SEKAR LOAN', phone: '', featured: false },
  { brand: 'MG', model: 'WINDSOR EV', year: '2025', variant: 'TOP END', reg: 'TN-12-BU-5555', owner: '1', colour: 'BLACK', fuel: 'EV', trans: 'AT', km: '22000', price: 1500000, finalPrice: 1500000, dealer: 'TN-55-B-MURALI', phone: '', featured: true },
  { brand: 'Hyundai', model: 'CRETA', year: '2021', variant: 'E', reg: 'TN-37', owner: '1', colour: 'MAROON', fuel: 'PETROL', trans: 'MT', km: '82000', price: 850000, finalPrice: 850000, dealer: 'AKIL', phone: '', featured: false },
  { brand: 'Toyota', model: 'FORTUNER', year: '2023', variant: '2 WHEEL DRIVE', reg: 'TN-69', owner: '1', colour: 'WHITE', fuel: 'DIESEL', trans: 'MT', km: '50000', price: 3600000, finalPrice: 3600000, dealer: 'TN-69-M-KARTHIK [ HYUNDAI ]', phone: '', featured: true },
  { brand: 'Hyundai', model: 'CRETA', year: '2024', variant: 'S OPTIONAL', reg: 'TN-69', owner: '1', colour: 'WHITE', fuel: 'DIESEL', trans: 'MT', km: '95000', price: 1350000, finalPrice: 1350000, dealer: 'TN-69-M-KARTHIK [ HYUNDAI ]', phone: '', featured: false },
  { brand: 'Hyundai', model: 'VENUE', year: '2023', variant: 'N LINE 1 LITRE TURBO', reg: 'TN-63-CX-9779', owner: '1', colour: 'WHITE', fuel: 'PETROL', trans: 'AT', km: '85000', price: 1000000, finalPrice: 1000000, dealer: 'TN-63-B-KIRUBA', phone: '', featured: false },
  { brand: 'Maruti', model: 'GRAND VITARA', year: '2022', variant: 'ALPHA+ STRONG HYBRID', reg: 'TN-38-DC-9757', owner: '1', colour: 'BLUE', fuel: 'PET / HYBRID', trans: 'AT', km: '14500', price: 1450000, finalPrice: 1450000, dealer: 'TN-46-D-UMER FAROOK', phone: '', featured: false },
  { brand: 'Kia', model: 'SELTOS', year: '2020', variant: 'HTE', reg: 'TN-66-AD-9037', owner: '1', colour: 'SILVER', fuel: 'DIESEL', trans: 'MT', km: '98000', price: 750000, finalPrice: 700000, dealer: 'TN-45-R-SURESH [ TOYOTA ]', phone: '', featured: false },
  { brand: 'Kia', model: 'SONET', year: '2022', variant: 'HTX', reg: 'TN-99-W-5801', owner: '1', colour: 'E-GREY', fuel: 'DIESEL', trans: 'MT', km: '78000', price: 875000, finalPrice: 850000, dealer: 'TN-45-R-SURESH [ TOYOTA ]', phone: '', featured: false },
  { brand: 'BMW', model: 'X7', year: '2023', variant: '40 D', reg: 'TN-58', owner: '1', colour: 'E-GREY', fuel: 'DIESEL', trans: 'AT', km: '34000', price: 12500000, finalPrice: 11000000, dealer: 'TN-72-D-SURESH', phone: '', featured: true },
  { brand: 'Tata', model: 'NEXON EV', year: '2025 / 2026', variant: 'FEARLESS 45 KW', reg: 'TN-72', owner: '1', colour: 'GREY', fuel: 'EV', trans: 'AT', km: '21000', price: 1000000, finalPrice: 1000000, dealer: 'TN-72-D-SURESH', phone: '', featured: false },
  { brand: 'Mahindra', model: 'THAR', year: '2026', variant: 'AXD', reg: 'TN-72', owner: '1', colour: 'RED', fuel: 'DIESEL', trans: 'MT', km: '600', price: 1325000, finalPrice: 1300000, dealer: 'TN-72-D-SURESH', phone: '', featured: true },
  { brand: 'Hyundai', model: 'ALCAZAR', year: '2022', variant: 'SIGNATURE [ O ]', reg: 'TN-63', owner: '1', colour: 'BLUE', fuel: 'DIESEL', trans: 'AT', km: '160000', price: 1100000, finalPrice: 900000, dealer: 'ARANTHANGI-D-VELAVAN', phone: '', featured: false },
  { brand: 'Tata', model: 'BOLT', year: '2017', variant: 'XE', reg: 'TN-49-BL-4467', owner: '2', colour: 'WHITE', fuel: 'DIESEL', trans: 'MT', km: '185000', price: 160000, finalPrice: 140000, dealer: 'MELVIN JOE', phone: '', featured: false },
  { brand: 'Maruti', model: 'FRONX', year: '2023', variant: 'DELTA +', reg: 'TN-55-BM-2210', owner: '1', colour: 'BLUE', fuel: 'PETROL', trans: 'MT', km: '104000', price: 710000, finalPrice: 675000, dealer: 'TN-49-D-SAKTHI VELAN', phone: '', featured: false },
  { brand: 'Kia', model: 'SONET', year: '2024', variant: 'HTK', reg: 'TN-49', owner: '1', colour: 'WHITE', fuel: 'PETROL', trans: 'MT', km: '45000', price: 725000, finalPrice: 700000, dealer: 'TN-49-D-SAKTHI VELAN', phone: '', featured: false },
  { brand: 'Maruti', model: 'SWIFT', year: '2023', variant: 'ZXI', reg: 'TN-02-BY-4307', owner: '1', colour: 'WHITE', fuel: 'PETROL', trans: 'MT', km: '20000', price: 750000, finalPrice: 750000, dealer: 'KESAVAN', phone: '', featured: false },
  { brand: 'Toyota', model: 'HYCROSS', year: '2025', variant: 'VX', reg: 'TN-24', owner: '1', colour: 'WHITE', fuel: 'HYBRID', trans: 'AT', km: '97000', price: 2500000, finalPrice: 2500000, dealer: 'TN-24-D-SIRANJIVI', phone: '', featured: false },
  { brand: 'Maruti', model: 'XL6', year: '2021', variant: 'ZETA', reg: 'TN-58-BF-1441', owner: '2', colour: 'WHITE', fuel: 'PET / CNG', trans: 'AT', km: '86000', price: 950000, finalPrice: 900000, dealer: 'KUMAR', phone: '', featured: false },
  { brand: 'Hyundai', model: 'CRETA', year: '2020', variant: 'SX [ O ]', reg: 'TN-84-K-3784', owner: '1', colour: 'BLUE', fuel: 'DIESEL', trans: 'AT', km: '102000', price: 1050000, finalPrice: 1050000, dealer: 'VIJAYAKUMAR LALITHA CARS', phone: '', featured: false },
  { brand: 'Tata', model: 'NEXON', year: '2025', variant: 'CREATIVE 45 KWT', reg: 'TN-99-AE-7652', owner: '1', colour: 'WHITE', fuel: 'EV', trans: 'AT', km: '56000', price: 1000000, finalPrice: 1000000, dealer: 'TN-55-B-ABU', phone: '', featured: false },
  { brand: 'BMW', model: '5 SERIES', year: '2023', variant: 'TOP END', reg: 'TN-55', owner: '1', colour: 'WHITE', fuel: 'DIESEL', trans: 'AT', km: '96000', price: 3500000, finalPrice: 3500000, dealer: 'TN-58-D-SEKAR', phone: '', featured: true },
  { brand: 'Hyundai', model: 'CRETA', year: '2023', variant: 'EX', reg: 'TN-61', owner: '1', colour: 'BLACK', fuel: 'PETROL', trans: 'MT', km: '37000', price: 900000, finalPrice: 900000, dealer: 'ROSHAN', phone: '', featured: false },
];

export const DEFAULT_THEME_COLORS: ThemeColors = {
  presetId: 'obsidian-gold',
  mode: 'dark',
  bg: '#0b0b0c',
  surface: '#161514',
  surfaceAlt: '#1d1b19',
  border: '#2c251e',
  text: '#f6efe6',
  muted: '#a99f92',
  accent: '#c98a4b',
  accentBright: '#e8b06a',
  accentContrast: '#12100e',
};

export const DEFAULT_SITE_CONTENT: SiteContent = {
  brandName: 'Thiru Annamalaiyar Cars',
  tagline: 'The Auto Choice',
  logoUrl: '/assets/aistudio/image_20261121_123728_f2e9b349.jpg',
  bannerUrl: '/assets/aistudio/WhatsApp_Image_2026-11-21_at_12.27.17_6ac12c63.jpeg',
  announcementEnabled: true,
  announcementText: 'Verified 150-point inspected pre-owned vehicles in Trichy · Instant RTO transfer & financing available.',
  heroKicker: 'Trusted Pre-Owned Showroom · Cantonment, Trichy-1',
  heroHeadline: 'THE AUTO CHOICE',
  heroSubheadline: 'Your Journey Begins Here',
  heroPrimaryCta: 'Browse Inventory',
  heroSecondaryCta: 'Book Showroom Visit',
  heroImageUrl: IMG_HERO,
  trustMetrics: [
    { value: 'All Live', label: 'Verified Pre-Owned Cars' },
    { value: '14+ Brands', label: 'Hatchbacks to Flagship SUVs' },
    { value: '₹1.40 L+', label: 'Starting Showroom Price' },
    { value: '100% Check', label: 'RC & History Verified' },
  ],
  catalogTitle: 'Curated Pre-Owned Inventory',
  catalogSubtitle:
    'Filter by brand, fuel type, transmission, ownership history, colour, year, or budget in Lakhs. Save favourites to compare or send an enquiry directly.',
  storyTitle: 'Talk to the Auto Choice team',
  storyBody:
    'A wide, hand-checked selection across Trichy — from dependable daily cars to premium SUVs. Tell us your budget and we will help you shortlist the right match.',
  storyHighlights: [
    {
      title: 'Verified Ownership Records',
      detail: 'RC authenticity, hypothecation clearance, and insurance validity checked prior to listing.',
    },
    {
      title: 'Direct Dealership Pricing',
      detail: 'Clear asking and final showroom rates in INR Lakhs with instant savings breakdown.',
    },
    {
      title: 'Same-Day Test Drives',
      detail: 'Visit our Jenne Plaza, Cantonment showroom or call ahead for quick vehicle inspection.',
    },
  ],
  showroomAddress: 'A-2, Ground Floor, Jenne Plaza, Cantonment',
  showroomCity: 'Trichy-1, Tamil Nadu',
  contactPhone: '04312410888 / 9385588888 / 9884588880',
  contactEmail: 'thiruannamalaiyarcars1981@gmail.com',
  whatsappNumber: '919385588888',
  cardCallNumber: '9385588888',
  cardWhatsappNumber: '9385588888',
  businessHours: 'Monday – Sunday · 9:30 AM – 7:30 PM',
  footerNote: 'Thiru Annamalaiyar Cars — The Auto Choice. A-2 Ground Floor, Jenne Plaza, Cantonment, Trichy-1.',
};

export const FULL_ADMIN_PERMISSIONS: StaffPermissions = {
  canAddCar: true,
  canEditCar: true,
  canDeleteCar: true,
  canEditPrice: true,
  canViewAllEnquiries: true,
  canEditSiteContent: true,
};

export const DEFAULT_STAFF_PERMISSIONS: StaffPermissions = {
  canAddCar: true,
  canEditCar: true,
  canDeleteCar: false,
  canEditPrice: false,
  canViewAllEnquiries: false,
  canEditSiteContent: false,
};

export const CUSTOMER_PERMISSIONS: StaffPermissions = {
  canAddCar: false,
  canEditCar: false,
  canDeleteCar: false,
  canEditPrice: false,
  canViewAllEnquiries: false,
  canEditSiteContent: false,
};

function createInitialStore(): DataStore {
  const now = new Date();
  const vehicles: Vehicle[] = RAW_SEED_VEHICLES.slice(0, MAX_SAMPLE_VEHICLES).map((item, idx) => {
    const createdAt = new Date(now.getTime() - (RAW_SEED_VEHICLES.length - idx) * 3600_000 * 6).toISOString();
    return {
      id: `veh-${String(idx + 1).padStart(3, '0')}`,
      brand: item.brand,
      model: item.model,
      year: item.year,
      variant: item.variant,
      reg: item.reg,
      owner: item.owner,
      colour: item.colour,
      fuel: item.fuel,
      trans: item.trans,
      km: item.km,
      price: item.price,
      finalPrice: item.finalPrice,
      dealerPrice: item.price,
      dealer: item.dealer,
      dealerType: 'dealer' as DealerType,
      dealerNumber: item.phone,
      dealerPlaces: '',
      notes: '',
      phone: item.phone,
      fc: '',
      insurance: '',
      permit: '',
      tyres: '',
      mark: '',
      batteryCapacity: '',
      myOffer: '',
      boardType: 'Non Tboard Vehicles',
      status: 'Available',
      featured: item.featured,
      imageUrl: pickVehicleImage(item.brand, item.model, item.colour, item.fuel),
      views: Math.max(12, 180 - idx * 4),
      date: createdAt.slice(0, 10),
      createdAt,
      updatedAt: createdAt,
    };
  });

  const enquiries: Enquiry[] = [
    {
      id: 'enq-1001',
      vehicleId: 'veh-004',
      vehicleLabel: '2024 Toyota Innova Crysta ZX',
      customerName: 'Karthikeyan S.',
      phone: '+91 98421 44019',
      email: 'karthikeyan.s@example.in',
      budget: '₹32.5 L',
      location: 'Trichy',
      date: new Date(now.getTime() - 1000 * 60 * 95).toISOString().slice(0, 10),
      olxId: 'OLX-204817',
      message: 'Interested in inspecting the Crysta ZX this Saturday morning. Need loan quotation for 5 years.',
      source: 'website',
      status: 'Hot',
      notes: 'Scheduled showroom test drive at 11:00 AM.',
      createdAt: new Date(now.getTime() - 1000 * 60 * 95).toISOString(),
      updatedAt: new Date(now.getTime() - 1000 * 60 * 40).toISOString(),
    },
    {
      id: 'enq-1002',
      vehicleId: 'veh-007',
      vehicleLabel: '2024 Mahindra XUV700 AX7',
      customerName: 'Priyadharshini R.',
      phone: '+91 94430 89211',
      email: 'priya.r@example.in',
      budget: '₹21.5 L',
      location: 'Srirangam',
      date: new Date(now.getTime() - 1000 * 60 * 35).toISOString().slice(0, 10),
      olxId: 'OLX-204822',
      message: 'Please share service history PDF and confirm whether exchange for 2019 Swift is accepted.',
      source: 'website',
      status: 'Just Enquiry',
      createdAt: new Date(now.getTime() - 1000 * 60 * 35).toISOString(),
      updatedAt: new Date(now.getTime() - 1000 * 60 * 35).toISOString(),
    },
    {
      id: 'enq-1003',
      vehicleLabel: '2025 MG Windsor EV Essence Top End',
      customerName: 'Aravind Kumar M.',
      phone: '+91 96291 77402',
      budget: '₹14.5 L',
      location: 'Trichy',
      date: new Date(now.getTime() - 1000 * 60 * 60 * 14).toISOString().slice(0, 10),
      olxId: 'OLX-204836',
      message: 'Checking battery warranty transfer process and fast charger inclusion.',
      source: 'walk-in',
      status: 'Enquiry',
      createdAt: new Date(now.getTime() - 1000 * 60 * 60 * 14).toISOString(),
      updatedAt: new Date(now.getTime() - 1000 * 60 * 60 * 8).toISOString(),
    },
  ];

  // Seed realistic 7-day analytics baseline so charts are populated on day 1 while live events append dynamically
  const analyticsEvents: AnalyticsEvent[] = [];
  const devices = ['Desktop Chrome', 'Mobile Safari', 'Mobile Android', 'Desktop Edge'];
  for (let dayOffset = 6; dayOffset >= 0; dayOffset--) {
    const dayDate = new Date(now.getTime() - dayOffset * 86400_000);
    const viewsForDay = 18 + (6 - dayOffset) * 4;
    for (let i = 0; i < viewsForDay; i++) {
      const evTime = new Date(dayDate.getTime() - i * 900_000).toISOString();
      const targetVeh = vehicles[(i + dayOffset) % 10];
      analyticsEvents.push({
        id: `evt-seed-${dayOffset}-${i}`,
        type: i % 3 === 0 ? 'vehicle_view' : 'page_view',
        path: i % 3 === 0 ? `/inventory/${targetVeh.id}` : '/',
        vehicleId: i % 3 === 0 ? targetVeh.id : undefined,
        label: i % 3 === 0 ? `${targetVeh.year} ${targetVeh.brand} ${targetVeh.model}` : 'Storefront Home',
        sessionId: `sess-${dayOffset}-${Math.floor(i / 2)}`,
        device: devices[i % devices.length],
        createdAt: evTime,
      });
    }
  }

  const notifications: AppNotification[] = [
    {
      id: 'notif-seed-1',
      type: 'enquiry',
      title: 'New Website Enquiry',
      message: 'Priyadharshini R. enquired about 2024 Mahindra XUV700 AX7.',
      actorName: 'Priyadharshini R.',
      targetRole: 'staff',
      readBy: [],
      createdAt: new Date(now.getTime() - 1000 * 60 * 35).toISOString(),
    },
    {
      id: 'notif-seed-2',
      type: 'system',
      title: 'Live Showroom Console Ready',
      message: 'Real-time WebSocket notifications and full-page CMS controls are active.',
      targetRole: 'all',
      readBy: [],
      createdAt: new Date(now.getTime() - 1000 * 60 * 120).toISOString(),
    },
  ];

  return {
    users: [],
    vehicles,
    enquiries,
    dealerContacts: [],
    salesFollowUps: [],
    siteContent: DEFAULT_SITE_CONTENT,
    themeColors: DEFAULT_THEME_COLORS,
    analyticsEvents,
    notifications,
    catalogTrimmedToTen: true,
  };
}

class StoreManager {
  private data: DataStore = createInitialStore();
  private initialized = false;
  private writeChain: Promise<void> = Promise.resolve();

  private activeDataDir = WRITABLE_DATA_DIR;
  private activeStorePath = STORE_PATH;
  private readOnlyMemoryMode = false;
  private pool: pg.Pool | null = null;
  private sectionVersions = new Map<StoreSectionKey, number>();
  private lastDbError: string | null = null;
  private lastPgRetryAt = 0;

  private normalizeParsedStore(parsed: Partial<DataStore>): { data: DataStore; changed: boolean } {
    const initial = createInitialStore();
    const rawContent = parsed.siteContent ? { ...initial.siteContent, ...parsed.siteContent } : initial.siteContent;
    const needsBrandSync =
      !parsed.siteContent?.logoUrl ||
      parsed.siteContent?.contactEmail === 'sales@annamalaiyarcars.in';
    const syncedContent: SiteContent = needsBrandSync
      ? {
          ...rawContent,
          logoUrl: initial.siteContent.logoUrl,
          bannerUrl: initial.siteContent.bannerUrl,
          heroKicker: initial.siteContent.heroKicker,
          showroomAddress: initial.siteContent.showroomAddress,
          showroomCity: initial.siteContent.showroomCity,
          contactPhone: initial.siteContent.contactPhone,
          contactEmail: initial.siteContent.contactEmail,
          whatsappNumber: initial.siteContent.whatsappNumber,
          footerNote: initial.siteContent.footerNote,
        }
      : rawContent;

    const existingVehicles = Array.isArray(parsed.vehicles) ? parsed.vehicles : [];
    const baseVehicles = existingVehicles.length > 0 ? existingVehicles : initial.vehicles;
    const needsVehicleFieldsUpgrade = baseVehicles.some(
      (v: any) =>
        v.fc === undefined ||
        v.insurance === undefined ||
        v.permit === undefined ||
        v.tyres === undefined ||
        v.mark === undefined ||
        v.batteryCapacity === undefined ||
        v.myOffer === undefined ||
        v.dealerPrice === undefined ||
        v.dealerType === undefined ||
        v.dealerNumber === undefined ||
        v.dealerPlaces === undefined ||
        v.notes === undefined ||
        v.date === undefined ||
        v.imageUrl2 === undefined ||
        !Array.isArray(v.imageUrls) ||
        !VALID_DEALER_TYPES.includes(v.dealerType)
    );
    const normalizedVehicles = baseVehicles.map((v: any) => {
      const imageUrls = Array.from(
        new Set(
          [...(Array.isArray(v.imageUrls) ? v.imageUrls : []), v.imageUrl, v.imageUrl2]
            .filter((url): url is string => typeof url === 'string' && url.trim().length > 0)
            .map((url) => url.trim())
        )
      ).slice(0, MAX_VEHICLE_IMAGES);
      return {
        ...v,
        imageUrl: imageUrls[0] || v.imageUrl || '',
        imageUrl2: imageUrls[1] || '',
        imageUrls,
        fc: v.fc ?? '',
        insurance: v.insurance ?? '',
        permit: v.permit ?? '',
        tyres: v.tyres ?? '',
        mark: v.mark ?? '',
        batteryCapacity: v.batteryCapacity ?? '',
        myOffer: v.myOffer ?? '',
        dealerPrice: v.dealerPrice ?? 0,
        dealerType: VALID_DEALER_TYPES.includes(v.dealerType) ? v.dealerType : ('dealer' as DealerType),
        dealerNumber: v.dealerNumber ?? '',
        dealerPlaces: v.dealerPlaces ?? '',
        notes: v.notes ?? '',
        date:
          typeof v.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.date)
            ? v.date
            : String(v.createdAt || new Date().toISOString()).slice(0, 10),
        boardType:
          v.boardType === '' ||
          v.boardType === 'Tboard Vehicles' ||
          v.boardType === 'Non Tboard Vehicles' ||
          v.boardType === 'EV' ||
          v.boardType === 'Premium' ||
          v.boardType === 'OLX Stock' ||
          v.boardType === 'OLX Stock EV' ||
          v.boardType === 'OLX Stock Premium' ||
          v.boardType === 'OLX Stock Tboard' ||
          v.boardType === 'Dealer Profile Lead' ||
          v.boardType === 'Dealer Profile Lead EV' ||
          v.boardType === 'Dealer Profile Lead Premium' ||
          v.boardType === 'Dealer Profile Lead Tboard'
            ? v.boardType
            : ('' as const),
      };
    });
    const needsCatalogMarker = parsed.catalogTrimmedToTen !== true;
    const shouldTrimSampleCatalog = needsCatalogMarker && normalizedVehicles.length > MAX_SAMPLE_VEHICLES;
    const keptVehicles = shouldTrimSampleCatalog
      ? normalizedVehicles.slice(0, MAX_SAMPLE_VEHICLES)
      : normalizedVehicles;
    const keptVehicleIds = new Set(keptVehicles.map((v) => v.id));

    const rawEnquiries = Array.isArray(parsed.enquiries) ? parsed.enquiries : initial.enquiries;
    const syncedEnquiries = shouldTrimSampleCatalog
      ? rawEnquiries.map((e) =>
          e.vehicleId && !keptVehicleIds.has(e.vehicleId) ? { ...e, vehicleId: undefined } : e
        )
      : rawEnquiries;
    const rawEvents = Array.isArray(parsed.analyticsEvents) ? parsed.analyticsEvents : initial.analyticsEvents;
    const syncedEvents = shouldTrimSampleCatalog
      ? rawEvents.map((ev) =>
          ev.vehicleId && !keptVehicleIds.has(ev.vehicleId) ? { ...ev, vehicleId: undefined } : ev
        )
      : rawEvents;
    const needsReferenceCleanup =
      shouldTrimSampleCatalog &&
      (syncedEnquiries.some((e, i) => e !== rawEnquiries[i]) ||
        syncedEvents.some((ev, i) => ev !== rawEvents[i]));

    const rawDealerContacts = Array.isArray(parsed.dealerContacts)
      ? parsed.dealerContacts
      : initial.dealerContacts;
    const today = (() => {
      const now = new Date();
      return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    })();
    const dealerContacts = rawDealerContacts
      .filter((contact) => VALID_DEALER_CONTACT_KINDS.includes(contact.kind))
      .map((contact) => ({
        ...contact,
        name: typeof contact.name === 'string' ? contact.name : String(contact.name ?? ''),
        location: typeof contact.location === 'string' ? contact.location : String(contact.location ?? ''),
        phone: typeof contact.phone === 'string' ? contact.phone : String(contact.phone ?? ''),
        date:
          typeof contact.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(contact.date)
            ? contact.date
            : String(contact.createdAt || '').slice(0, 10) || today,
      }));
    const needsDealerContactCleanup = rawDealerContacts.some(
      (contact) =>
        !VALID_DEALER_CONTACT_KINDS.includes(contact.kind) ||
        typeof contact.name !== 'string' ||
        typeof contact.location !== 'string' ||
        typeof contact.phone !== 'string' ||
        typeof contact.date !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(contact.date)
    );

    const rawSalesFollowUps = Array.isArray(parsed.salesFollowUps) ? parsed.salesFollowUps : initial.salesFollowUps;
    const salesFollowUps = rawSalesFollowUps.map((item: any) => ({
      id: typeof item?.id === 'string' ? item.id : `sfu-${crypto.randomUUID().slice(0, 8)}`,
      date:
        typeof item?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.date)
          ? item.date
          : String(item?.createdAt || '').slice(0, 10) || today,
      brand: typeof item?.brand === 'string' ? item.brand : String(item?.brand ?? ''),
      model: typeof item?.model === 'string' ? item.model : String(item?.model ?? ''),
      year: typeof item?.year === 'string' ? item.year : String(item?.year ?? ''),
      variant: typeof item?.variant === 'string' ? item.variant : String(item?.variant ?? ''),
      registration:
        typeof item?.registration === 'string'
          ? item.registration
          : typeof item?.reg === 'string'
            ? item.reg
            : String(item?.registration ?? ''),
      customerName: typeof item?.customerName === 'string' ? item.customerName : String(item?.customerName ?? ''),
      customerNumber: typeof item?.customerNumber === 'string' ? item.customerNumber : String(item?.customerNumber ?? ''),
      customerPlace: typeof item?.customerPlace === 'string' ? item.customerPlace : String(item?.customerPlace ?? ''),
      salerName: typeof item?.salerName === 'string' ? item.salerName : String(item?.salerName ?? ''),
      salerNumber: typeof item?.salerNumber === 'string' ? item.salerNumber : String(item?.salerNumber ?? ''),
      salerPlace: typeof item?.salerPlace === 'string' ? item.salerPlace : String(item?.salerPlace ?? ''),
      rcBookStatus: VALID_RC_BOOK_STATUSES.includes(item?.rcBookStatus) ? item.rcBookStatus : ('Bending' as RcBookStatus),
      notes: typeof item?.notes === 'string' ? item.notes : String(item?.notes ?? ''),
      imageUrls: Array.isArray(item?.imageUrls)
        ? item.imageUrls.filter((url: unknown): url is string => typeof url === 'string' && url.trim().length > 0).slice(0, MAX_SALES_FOLLOW_UP_IMAGES)
        : [],
      createdAt: typeof item?.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
      updatedAt: typeof item?.updatedAt === 'string' ? item.updatedAt : typeof item?.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
    }));
    const needsSalesFollowUpCleanup = rawSalesFollowUps.some((item: any) =>
      typeof item?.id !== 'string' ||
      typeof item?.date !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(item.date) ||
      typeof item?.brand !== 'string' ||
      typeof item?.model !== 'string' ||
      typeof item?.year !== 'string' ||
      typeof item?.variant !== 'string' ||
      (typeof item?.registration !== 'string' && typeof item?.reg !== 'string') ||
      typeof item?.customerName !== 'string' ||
      typeof item?.customerNumber !== 'string' ||
      typeof item?.customerPlace !== 'string' ||
      typeof item?.salerName !== 'string' ||
      typeof item?.salerNumber !== 'string' ||
      typeof item?.salerPlace !== 'string' ||
      !VALID_RC_BOOK_STATUSES.includes(item?.rcBookStatus) ||
      typeof item?.notes !== 'string' ||
      !Array.isArray(item?.imageUrls) ||
      item.imageUrls.some((url: unknown) => typeof url !== 'string') ||
      typeof item?.createdAt !== 'string' ||
      typeof item?.updatedAt !== 'string'
    );

    return {
      data: {
        users: Array.isArray(parsed.users) ? parsed.users : initial.users,
        vehicles: keptVehicles,
        enquiries: syncedEnquiries,
        dealerContacts,
        salesFollowUps,
        siteContent: syncedContent,
        themeColors: parsed.themeColors ? { ...initial.themeColors, ...parsed.themeColors } : initial.themeColors,
        analyticsEvents: syncedEvents,
        notifications: Array.isArray(parsed.notifications) ? parsed.notifications : initial.notifications,
        catalogTrimmedToTen: true,
      },
      changed:
        needsBrandSync ||
        needsVehicleFieldsUpgrade ||
        shouldTrimSampleCatalog ||
        needsCatalogMarker ||
        needsReferenceCleanup ||
        needsDealerContactCleanup ||
        needsSalesFollowUpCleanup,
    };
  }

  private async readSeedJsonOrInitial(): Promise<{ data: DataStore; fromDisk: boolean }> {
    try {
      let raw: string;
      try {
        raw = await fs.readFile(this.activeStorePath, 'utf8');
      } catch {
        raw = await fs.readFile(SEED_STORE_PATH, 'utf8');
      }
      const parsed = JSON.parse(raw) as Partial<DataStore>;
      return { data: this.normalizeParsedStore(parsed).data, fromDisk: true };
    } catch {
      return { data: createInitialStore(), fromDisk: false };
    }
  }

  private async initPostgres(): Promise<boolean> {
    const dbUrl = (process.env.DATABASE_URL || process.env.POSTGRES_URL || '').trim();
    if (!dbUrl) return false;

    try {
      const parsedUrl = new URL(dbUrl);
      const sslMode = parsedUrl.searchParams.get('sslmode');
      parsedUrl.searchParams.delete('channel_binding');
      parsedUrl.searchParams.delete('sslmode');
      const needsSsl =
        sslMode !== 'disable' &&
        parsedUrl.hostname !== 'localhost' &&
        parsedUrl.hostname !== '127.0.0.1';

      const pool = new pg.Pool({
        connectionString: parsedUrl.toString(),
        max: 3,
        connectionTimeoutMillis: 15000,
        idleTimeoutMillis: 15000,
        ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
      });
      this.pool = pool;
      this.lastDbError = null;

      await pool.query(`
        CREATE TABLE IF NOT EXISTS app_store_sections (
          key TEXT PRIMARY KEY,
          data JSONB NOT NULL,
          version BIGINT NOT NULL DEFAULT 1,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);

      const existing = await pool.query<{ key: string; data: unknown; version: string }>(
        'SELECT key, data, version FROM app_store_sections'
      );

      if (existing.rows.length === 0) {
        const seed = await this.readSeedJsonOrInitial();
        this.data = seed.data;
        for (const key of STORE_SECTION_KEYS) {
          const res = await pool.query<{ version: string }>(
            `INSERT INTO app_store_sections (key, data, version, updated_at)
             VALUES ($1, $2::jsonb, 1, NOW())
             ON CONFLICT (key) DO NOTHING
             RETURNING version`,
            [key, JSON.stringify(this.data[key])]
          );
          if (res.rows[0]) {
            this.sectionVersions.set(key, Number(res.rows[0].version));
          }
        }
        const refreshed = await pool.query<{ key: string; data: unknown; version: string }>(
          'SELECT key, data, version FROM app_store_sections'
        );
        for (const row of refreshed.rows) {
          if ((STORE_SECTION_KEYS as string[]).includes(row.key)) {
            const k = row.key as StoreSectionKey;
            (this.data as unknown as Record<string, unknown>)[k] = row.data;
            this.sectionVersions.set(k, Number(row.version));
          }
        }
      } else {
        const initial = createInitialStore();
        const assembled: Partial<DataStore> = { catalogTrimmedToTen: true };
        for (const row of existing.rows) {
          if ((STORE_SECTION_KEYS as string[]).includes(row.key)) {
            const k = row.key as StoreSectionKey;
            (assembled as unknown as Record<string, unknown>)[k] = row.data;
            this.sectionVersions.set(k, Number(row.version));
          }
        }
        for (const key of STORE_SECTION_KEYS) {
          if (assembled[key] === undefined) {
            (assembled as unknown as Record<string, unknown>)[key] = initial[key];
            await pool.query(
              `INSERT INTO app_store_sections (key, data, version, updated_at)
               VALUES ($1, $2::jsonb, 1, NOW())
               ON CONFLICT (key) DO NOTHING`,
              [key, JSON.stringify(initial[key])]
            );
            this.sectionVersions.set(key, 1);
          }
        }
        const normalized = this.normalizeParsedStore(assembled);
        this.data = normalized.data;
        if (normalized.changed) {
          await this.persist();
        }
      }

      return true;
    } catch (err) {
      this.lastDbError = (err as Error)?.message || 'PostgreSQL connection failed';
      console.warn('PostgreSQL unavailable, falling back to local JSON store:', this.lastDbError);
      this.pool = null;
      return false;
    }
  }

  getStorageMode(): 'postgres' | 'json' | 'memory' {
    if (this.pool) return 'postgres';
    return this.readOnlyMemoryMode ? 'memory' : 'json';
  }

  getLastDbError(): string | null {
    return this.lastDbError;
  }

  async ensureFresh(): Promise<void> {
    if (!this.pool) {
      const hasEnv = Boolean((process.env.DATABASE_URL || process.env.POSTGRES_URL || '').trim());
      if (hasEnv && Date.now() - this.lastPgRetryAt > 10000) {
        this.lastPgRetryAt = Date.now();
        await this.initPostgres();
      }
      if (!this.pool) return;
    }
    try {
      const res = await this.pool.query<{ key: string; version: string }>(
        'SELECT key, version FROM app_store_sections'
      );
      const staleKeys: StoreSectionKey[] = [];
      for (const row of res.rows) {
        if ((STORE_SECTION_KEYS as string[]).includes(row.key)) {
          const k = row.key as StoreSectionKey;
          const dbVer = Number(row.version);
          if (this.sectionVersions.get(k) !== dbVer) {
            staleKeys.push(k);
          }
        }
      }
      if (staleKeys.length > 0) {
        const dataRes = await this.pool.query<{ key: string; data: unknown; version: string }>(
          'SELECT key, data, version FROM app_store_sections WHERE key = ANY($1)',
          [staleKeys]
        );
        for (const row of dataRes.rows) {
          const k = row.key as StoreSectionKey;
          (this.data as unknown as Record<string, unknown>)[k] = row.data;
          this.sectionVersions.set(k, Number(row.version));
        }
      }
    } catch (err) {
      console.warn('Failed to refresh sections from PostgreSQL:', (err as Error)?.message || err);
    }
  }

  async init(): Promise<void> {
    if (this.initialized) return;

    const pgReady = await this.initPostgres();
    if (pgReady) {
      this.initialized = true;
      return;
    }

    try {
      await fs.mkdir(this.activeDataDir, { recursive: true });
    } catch {
      const fallbackDir = path.join(os.tmpdir(), 'thiru-cars-data');
      try {
        await fs.mkdir(fallbackDir, { recursive: true });
        this.activeDataDir = fallbackDir;
        this.activeStorePath = path.join(fallbackDir, 'store.json');
      } catch {
        this.readOnlyMemoryMode = true;
      }
    }
    try {
      let raw: string;
      try {
        raw = await fs.readFile(this.activeStorePath, 'utf8');
      } catch {
        raw = await fs.readFile(SEED_STORE_PATH, 'utf8');
      }
      const parsed = JSON.parse(raw) as Partial<DataStore>;
      const normalized = this.normalizeParsedStore(parsed);
      this.data = normalized.data;
      if (normalized.changed) {
        await this.persist();
      }
    } catch {
      this.data = createInitialStore();
      await this.persist();
    }
    this.initialized = true;
  }

  private persist(sections: StoreSectionKey[] = STORE_SECTION_KEYS): Promise<void> {
    if (this.pool) {
      const pool = this.pool;
      this.writeChain = this.writeChain
        .then(async () => {
          for (const key of sections) {
            const res = await pool.query<{ version: string }>(
              `INSERT INTO app_store_sections (key, data, version, updated_at)
               VALUES ($1, $2::jsonb, 1, NOW())
               ON CONFLICT (key) DO UPDATE
               SET data = EXCLUDED.data,
                   version = app_store_sections.version + 1,
                   updated_at = NOW()
               RETURNING version`,
              [key, JSON.stringify(this.data[key])]
            );
            if (res.rows[0]) {
              this.sectionVersions.set(key, Number(res.rows[0].version));
            }
          }
        })
        .catch((err) => {
          console.error('Failed to persist store to PostgreSQL:', err);
        });
      return this.writeChain;
    }

    if (this.readOnlyMemoryMode) {
      return Promise.resolve();
    }
    const snapshot = JSON.stringify(this.data, null, 2);
    this.writeChain = this.writeChain
      .then(async () => {
        await fs.mkdir(this.activeDataDir, { recursive: true });
        const tmp = `${this.activeStorePath}.${crypto.randomUUID()}.tmp`;
        await fs.writeFile(tmp, snapshot, 'utf8');
        await fs.rename(tmp, this.activeStorePath);
      })
      .catch(async () => {
        const fallbackDir = path.join(os.tmpdir(), 'thiru-cars-data');
        if (this.activeDataDir !== fallbackDir) {
          try {
            await fs.mkdir(fallbackDir, { recursive: true });
            this.activeDataDir = fallbackDir;
            this.activeStorePath = path.join(fallbackDir, 'store.json');
            const tmp = `${this.activeStorePath}.${crypto.randomUUID()}.tmp`;
            await fs.writeFile(tmp, snapshot, 'utf8');
            await fs.rename(tmp, this.activeStorePath);
            return;
          } catch {
            // Fall through to memory-only mode
          }
        }
        this.readOnlyMemoryMode = true;
      });
    return this.writeChain;
  }

  toPublicUser(user: StoredUser): UserAccount {
    const { passwordHash: _omit, ...rest } = user;
    return rest;
  }

  getUsers(): UserAccount[] {
    return this.data.users.map((u) => this.toPublicUser(u));
  }

  getStoredUserByEmail(email: string): StoredUser | undefined {
    const normalized = email.trim().toLowerCase();
    if (!normalized) return undefined;
    return this.data.users.find((u) => u.email.toLowerCase() === normalized);
  }

  getStoredUserByUsername(username: string): StoredUser | undefined {
    const normalized = username.trim().toLowerCase();
    if (!normalized) return undefined;
    return this.data.users.find((u) => u.username?.toLowerCase() === normalized);
  }

  getStoredUserByIdentifier(identifier: string): StoredUser | undefined {
    const normalized = identifier.trim().toLowerCase();
    if (!normalized) return undefined;
    return this.data.users.find(
      (u) =>
        u.username?.toLowerCase() === normalized ||
        u.email.toLowerCase() === normalized ||
        u.staffCode?.toLowerCase() === normalized
    );
  }

  getUserById(id: string): UserAccount | undefined {
    const found = this.data.users.find((u) => u.id === id);
    return found ? this.toPublicUser(found) : undefined;
  }

  getStoredUserById(id: string): StoredUser | undefined {
    return this.data.users.find((u) => u.id === id);
  }

  hasAdminUser(): boolean {
    return this.data.users.some((u) => u.role === 'admin');
  }

  async addUser(user: StoredUser): Promise<UserAccount> {
    await this.ensureFresh();
    this.data.users.unshift(user);
    await this.persist(['users']);
    return this.toPublicUser(user);
  }

  async updateUser(id: string, patch: Partial<StoredUser>): Promise<UserAccount | null> {
    await this.ensureFresh();
    const idx = this.data.users.findIndex((u) => u.id === id);
    if (idx === -1) return null;
    this.data.users[idx] = { ...this.data.users[idx], ...patch };
    await this.persist(['users']);
    return this.toPublicUser(this.data.users[idx]);
  }

  async deleteUser(id: string): Promise<boolean> {
    await this.ensureFresh();
    const before = this.data.users.length;
    this.data.users = this.data.users.filter((u) => u.id !== id);
    if (this.data.users.length === before) return false;
    await this.persist(['users']);
    return true;
  }

  getVehicles(): Vehicle[] {
    return this.data.vehicles;
  }

  getVehicleById(id: string): Vehicle | undefined {
    return this.data.vehicles.find((v) => v.id === id);
  }

  async addVehicle(vehicle: Vehicle): Promise<Vehicle> {
    await this.ensureFresh();
    this.data.vehicles.unshift(vehicle);
    await this.persist(['vehicles']);
    return vehicle;
  }

  async updateVehicle(id: string, patch: Partial<Vehicle>): Promise<Vehicle | null> {
    await this.ensureFresh();
    const idx = this.data.vehicles.findIndex((v) => v.id === id);
    if (idx === -1) return null;
    this.data.vehicles[idx] = {
      ...this.data.vehicles[idx],
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    await this.persist(['vehicles']);
    return this.data.vehicles[idx];
  }

  async deleteVehicle(id: string): Promise<boolean> {
    await this.ensureFresh();
    const before = this.data.vehicles.length;
    this.data.vehicles = this.data.vehicles.filter((v) => v.id !== id);
    if (this.data.vehicles.length === before) return false;
    await this.persist(['vehicles']);
    return true;
  }

  getEnquiries(): Enquiry[] {
    return this.data.enquiries;
  }

  async addEnquiry(enquiry: Enquiry): Promise<Enquiry> {
    await this.ensureFresh();
    this.data.enquiries.unshift(enquiry);
    await this.persist(['enquiries']);
    return enquiry;
  }

  async updateEnquiry(id: string, patch: Partial<Enquiry>): Promise<Enquiry | null> {
    await this.ensureFresh();
    const idx = this.data.enquiries.findIndex((e) => e.id === id);
    if (idx === -1) return null;
    this.data.enquiries[idx] = {
      ...this.data.enquiries[idx],
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    await this.persist(['enquiries']);
    return this.data.enquiries[idx];
  }

  async deleteEnquiry(id: string): Promise<boolean> {
    await this.ensureFresh();
    const before = this.data.enquiries.length;
    this.data.enquiries = this.data.enquiries.filter((enquiry) => enquiry.id !== id);
    if (this.data.enquiries.length === before) return false;
    await this.persist(['enquiries']);
    return true;
  }

  getDealerContacts(kind?: DealerContactKind): DealerContact[] {
    return kind ? this.data.dealerContacts.filter((contact) => contact.kind === kind) : this.data.dealerContacts;
  }

  getDealerContactById(id: string): DealerContact | undefined {
    return this.data.dealerContacts.find((contact) => contact.id === id);
  }

  async addDealerContact(contact: DealerContact): Promise<DealerContact> {
    await this.ensureFresh();
    this.data.dealerContacts.unshift(contact);
    await this.persist(['dealerContacts']);
    return contact;
  }

  async updateDealerContact(id: string, patch: Partial<DealerContact>): Promise<DealerContact | null> {
    await this.ensureFresh();
    const idx = this.data.dealerContacts.findIndex((contact) => contact.id === id);
    if (idx === -1) return null;
    this.data.dealerContacts[idx] = {
      ...this.data.dealerContacts[idx],
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    await this.persist(['dealerContacts']);
    return this.data.dealerContacts[idx];
  }

  async deleteDealerContact(id: string): Promise<boolean> {
    await this.ensureFresh();
    const before = this.data.dealerContacts.length;
    this.data.dealerContacts = this.data.dealerContacts.filter((contact) => contact.id !== id);
    if (this.data.dealerContacts.length === before) return false;
    await this.persist(['dealerContacts']);
    return true;
  }

  getSalesFollowUps(): SalesFollowUp[] {
    return this.data.salesFollowUps;
  }

  getSalesFollowUpById(id: string): SalesFollowUp | undefined {
    return this.data.salesFollowUps.find((item) => item.id === id);
  }

  async addSalesFollowUp(item: SalesFollowUp): Promise<SalesFollowUp> {
    await this.ensureFresh();
    this.data.salesFollowUps.unshift(item);
    await this.persist(['salesFollowUps']);
    return item;
  }

  async updateSalesFollowUp(id: string, patch: Partial<SalesFollowUp>): Promise<SalesFollowUp | null> {
    await this.ensureFresh();
    const idx = this.data.salesFollowUps.findIndex((item) => item.id === id);
    if (idx === -1) return null;
    this.data.salesFollowUps[idx] = {
      ...this.data.salesFollowUps[idx],
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    await this.persist(['salesFollowUps']);
    return this.data.salesFollowUps[idx];
  }

  async deleteSalesFollowUp(id: string): Promise<boolean> {
    await this.ensureFresh();
    const before = this.data.salesFollowUps.length;
    this.data.salesFollowUps = this.data.salesFollowUps.filter((item) => item.id !== id);
    if (this.data.salesFollowUps.length === before) return false;
    await this.persist(['salesFollowUps']);
    return true;
  }

  getSiteContent(): SiteContent {
    return this.data.siteContent;
  }

  async updateSiteContent(patch: Partial<SiteContent>): Promise<SiteContent> {
    await this.ensureFresh();
    this.data.siteContent = { ...this.data.siteContent, ...patch };
    await this.persist(['siteContent']);
    return this.data.siteContent;
  }

  getThemeColors(): ThemeColors {
    return this.data.themeColors;
  }

  async updateThemeColors(patch: Partial<ThemeColors>): Promise<ThemeColors> {
    await this.ensureFresh();
    this.data.themeColors = { ...this.data.themeColors, ...patch };
    await this.persist(['themeColors']);
    return this.data.themeColors;
  }

  async trackEvent(event: AnalyticsEvent): Promise<void> {
    await this.ensureFresh();
    this.data.analyticsEvents.unshift(event);
    if (this.data.analyticsEvents.length > 2500) {
      this.data.analyticsEvents = this.data.analyticsEvents.slice(0, 2500);
    }
    const sections: StoreSectionKey[] = ['analyticsEvents'];
    if (event.type === 'vehicle_view' && event.vehicleId) {
      const veh = this.data.vehicles.find((v) => v.id === event.vehicleId);
      if (veh) {
        veh.views += 1;
        sections.push('vehicles');
      }
    }
    await this.persist(sections);
  }

  getAnalyticsSummary(): AnalyticsSummary {
    const events = this.data.analyticsEvents;
    const totalPageViews = events.filter((e) => e.type === 'page_view' || e.type === 'vehicle_view').length;
    const uniqueSessions = new Set(events.map((e) => e.sessionId)).size;
    const totalVehicleViews = events.filter((e) => e.type === 'vehicle_view').length;
    const totalEnquiries = this.data.enquiries.length;
    const conversionRate = totalPageViews > 0 ? Number(((totalEnquiries / totalPageViews) * 100).toFixed(1)) : 0;

    // Last 7 days daily series
    const dailyMap = new Map<string, { views: number; enquiries: number }>();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400_000).toISOString().slice(0, 10);
      dailyMap.set(d, { views: 0, enquiries: 0 });
    }
    for (const ev of events) {
      const day = ev.createdAt.slice(0, 10);
      const bucket = dailyMap.get(day);
      if (bucket && (ev.type === 'page_view' || ev.type === 'vehicle_view')) {
        bucket.views += 1;
      }
    }
    for (const enq of this.data.enquiries) {
      const day = enq.createdAt.slice(0, 10);
      const bucket = dailyMap.get(day);
      if (bucket) {
        bucket.enquiries += 1;
      }
    }

    const dailySeries = Array.from(dailyMap.entries()).map(([date, val]) => ({
      date,
      views: val.views,
      enquiries: val.enquiries,
    }));

    const topVehicles = [...this.data.vehicles]
      .sort((a, b) => b.views - a.views)
      .slice(0, 6)
      .map((v) => ({
        id: v.id,
        label: `${v.year} ${v.brand} ${v.model}`,
        views: v.views,
        enquiries: this.data.enquiries.filter((e) => e.vehicleId === v.id).length,
      }));

    const fuelCounts = new Map<string, number>();
    for (const v of this.data.vehicles) {
      fuelCounts.set(v.fuel, (fuelCounts.get(v.fuel) || 0) + 1);
    }
    const fuelBreakdown = Array.from(fuelCounts.entries())
      .map(([fuel, count]) => ({ fuel, count }))
      .sort((a, b) => b.count - a.count);

    return {
      totalPageViews,
      uniqueSessions,
      totalVehicleViews,
      totalEnquiries,
      conversionRate,
      dailySeries,
      topVehicles,
      fuelBreakdown,
      recentEvents: events.slice(0, 20),
    };
  }

  getNotifications(role: 'admin' | 'staff' | 'customer'): AppNotification[] {
    return this.data.notifications.filter((n) => {
      if (role === 'admin') return true;
      if (role === 'staff') return n.targetRole === 'all' || n.targetRole === 'staff';
      return n.targetRole === 'all';
    });
  }

  async addNotification(notif: AppNotification): Promise<AppNotification> {
    await this.ensureFresh();
    this.data.notifications.unshift(notif);
    if (this.data.notifications.length > 200) {
      this.data.notifications = this.data.notifications.slice(0, 200);
    }
    await this.persist(['notifications']);
    return notif;
  }

  async markNotificationRead(id: string, userId: string): Promise<void> {
    await this.ensureFresh();
    const n = this.data.notifications.find((item) => item.id === id);
    if (n && !n.readBy.includes(userId)) {
      n.readBy.push(userId);
      await this.persist(['notifications']);
    }
  }

  async markAllNotificationsRead(userId: string): Promise<void> {
    await this.ensureFresh();
    for (const n of this.data.notifications) {
      if (!n.readBy.includes(userId)) {
        n.readBy.push(userId);
      }
    }
    await this.persist(['notifications']);
  }

  async deleteNotification(id: string): Promise<boolean> {
    await this.ensureFresh();
    const before = this.data.notifications.length;
    this.data.notifications = this.data.notifications.filter((n) => n.id !== id);
    if (this.data.notifications.length === before) return false;
    await this.persist(['notifications']);
    return true;
  }
}

export const store = new StoreManager();
