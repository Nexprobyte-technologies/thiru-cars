import 'dotenv/config';
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import {
  CUSTOMER_PERMISSIONS,
  DEFAULT_SITE_CONTENT,
  DEFAULT_STAFF_PERMISSIONS,
  DEFAULT_THEME_COLORS,
  FULL_ADMIN_PERMISSIONS,
  VALID_DEALER_CONTACT_KINDS,
  VALID_DEALER_TYPES,
  VALID_RC_BOOK_STATUSES,
  store,
  type StoredUser,
} from './server/store.ts';
import {
  createAuthMiddleware,
  hashPassword,
  signToken,
  verifyEnvAdminPasscode,
  verifyPassword,
  type AuthenticatedRequest,
} from './server/auth.ts';
import { attachWebSocketServer, type WsHub } from './server/ws.ts';
import {
  getVehicleImages,
  MAX_SALES_FOLLOW_UP_IMAGES,
  MAX_VEHICLE_IMAGES,
  type DealerContact,
  type DealerContactKind,
  type DealerType,
  type EnquiryStatus,
  type RcBookStatus,
  type SalesFollowUp,
  type SiteContent,
  type StaffPermissions,
  type ThemeColors,
  type UserRole,
  type Vehicle,
  type VehicleBoardType,
} from './shared/types.ts';

const LOCAL_UPLOADS_DIR = path.resolve(process.cwd(), 'data', 'uploads');
const UPLOADS_DIR =
  process.env.VERCEL === '1' ? path.join(os.tmpdir(), 'thiru-cars-uploads') : LOCAL_UPLOADS_DIR;
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

const DEFAULT_VEHICLE_IMAGE = '/src/assets/images/vehicle_suv_flagship_1795250937139.jpg';

function normalizeVehicleImageInput(input: unknown): { images: string[]; error?: string } {
  const candidates = Array.isArray(input) ? input : [];
  const images: string[] = [];
  const seen = new Set<string>();
  for (const raw of candidates) {
    if (typeof raw !== 'string') continue;
    const url = raw.trim();
    if (!url) continue;
    if (!isSafeImageUrl(url)) {
      return { images, error: 'One of the selected images is not valid.' };
    }
    if (seen.has(url)) continue;
    seen.add(url);
    images.push(url);
    if (images.length >= MAX_VEHICLE_IMAGES) break;
  }
  return { images };
}

function normalizeSalesFollowUpImageInput(input: unknown): { images: string[]; error?: string } {
  const candidates = Array.isArray(input) ? input : [];
  const images: string[] = [];
  const seen = new Set<string>();
  for (const raw of candidates) {
    if (typeof raw !== 'string') continue;
    const url = raw.trim();
    if (!url) continue;
    if (!isSafeImageUrl(url)) {
      return { images, error: 'One of the selected images is not valid.' };
    }
    if (seen.has(url)) continue;
    seen.add(url);
    images.push(url);
    if (images.length >= MAX_SALES_FOLLOW_UP_IMAGES) break;
  }
  return { images };
}

function isSafeImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/src/assets/') || trimmed.startsWith('/assets/') || trimmed.startsWith('/uploads/')) return true;
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(trimmed) && trimmed.length <= 6 * 1024 * 1024) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

type ShareImage = { buffer: Buffer; contentType: string };

const shareImageCache = new Map<string, ShareImage>();

function imageContentTypeForPath(filePath: string): string {
  const ext = path.extname(filePath).slice(1).toLowerCase();
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  return 'image/jpeg';
}

async function readVehicleImageSource(source: string): Promise<ShareImage | null> {
  const trimmed = source.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('data:image/')) {
    const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/.exec(trimmed);
    if (!match) return null;
    const buffer = Buffer.from(match[2], 'base64');
    return buffer.length > 0 ? { buffer, contentType: match[1] } : null;
  }

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const response = await fetch(trimmed, { signal: AbortSignal.timeout(8000) });
      if (!response.ok) return null;
      const contentType = (response.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
      if (!contentType.startsWith('image/')) return null;
      const buffer = Buffer.from(await response.arrayBuffer());
      return buffer.length > 0 ? { buffer, contentType } : null;
    } catch {
      return null;
    }
  }

  const relative = trimmed.replace(/^\/+/, '');
  const baseName = path.basename(relative);
  const candidates = [
    path.resolve(process.cwd(), relative),
    path.resolve(process.cwd(), 'dist', relative),
    path.resolve(process.cwd(), 'public', relative),
    path.resolve(process.cwd(), 'src', 'assets', 'images', baseName),
    path.join(LOCAL_UPLOADS_DIR, baseName),
    path.join(UPLOADS_DIR, baseName),
  ];

  for (const filePath of candidates) {
    try {
      const buffer = await fs.readFile(filePath);
      if (buffer.length > 0) {
        return { buffer, contentType: imageContentTypeForPath(filePath) };
      }
    } catch {
      // Try the next candidate location.
    }
  }
  return null;
}

async function getVehicleShareImage(vehicle: Vehicle): Promise<ShareImage | null> {
  const images = getVehicleImages(vehicle);
  const cacheKey = `${vehicle.id}:${images.map((url) => url.length).join('-')}`;
  const cached = shareImageCache.get(cacheKey);
  if (cached) return cached;

  let image: ShareImage | null = null;
  for (const source of images) {
    if (!source) continue;
    image = await readVehicleImageSource(source);
    if (image) break;
  }
  if (!image) return null;

  try {
    const sharp = (await import('sharp')).default;
    const buffer = await sharp(image.buffer, { animated: false })
      .rotate()
      .resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer();
    image = { buffer, contentType: 'image/jpeg' };
  } catch (error) {
    console.warn('Unable to optimise share image:', error);
  }

  if (shareImageCache.size >= 24) {
    const oldestKey = shareImageCache.keys().next().value;
    if (oldestKey) shareImageCache.delete(oldestKey);
  }
  shareImageCache.set(cacheKey, image);
  return image;
}

function hasImageSignature(buffer: Buffer, ext: string): boolean {
  if (ext === 'png') {
    return buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  if (ext === 'jpg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (ext === 'gif') {
    const header = buffer.subarray(0, 6).toString('ascii');
    return header === 'GIF87a' || header === 'GIF89a';
  }
  if (ext === 'webp') {
    return buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  return false;
}

async function saveUploadedImage(raw: unknown): Promise<{ url: string } | { error: string }> {
  if (typeof raw !== 'string') {
    return { error: 'Image data is required.' };
  }
  const trimmed = raw.trim();
  const match = /^data:image\/(jpeg|jpg|png|webp|gif);base64,([A-Za-z0-9+/=\s]+)$/i.exec(trimmed);
  if (!match) {
    return { error: 'Only JPEG, PNG, WEBP, or GIF images are supported.' };
  }
  const buffer = Buffer.from(match[2].replace(/\s/g, ''), 'base64');
  if (!buffer.length || buffer.length > MAX_UPLOAD_BYTES) {
    return { error: 'Image must be non-empty and under 4 MB.' };
  }
  const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
  if (!hasImageSignature(buffer, ext)) {
    return { error: 'The file content does not match its image type.' };
  }
  if (process.env.VERCEL === '1') {
    return { url: trimmed };
  }
  try {
    await fs.mkdir(UPLOADS_DIR, { recursive: true });
    const fileName = `car-${crypto.randomUUID()}.${ext}`;
    await fs.writeFile(path.join(UPLOADS_DIR, fileName), buffer);
    return { url: `/uploads/${fileName}` };
  } catch {
    return { url: trimmed };
  }
}

function isHexColor(val: unknown): val is string {
  return typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim());
}

function cleanText(val: unknown, maxLen = 200): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function cleanDateOnly(val: unknown): string {
  const text = cleanText(val, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return '';
  const parsed = new Date(`${text}T00:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== text ? '' : text;
}

function todayDateOnly(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

const VALID_BOARD_TYPES: VehicleBoardType[] = [
  '',
  'Tboard Vehicles',
  'Non Tboard Vehicles',
  'EV',
  'Premium',
  'OLX Stock',
  'OLX Stock EV',
  'OLX Stock Premium',
  'OLX Stock Tboard',
  'Dealer Profile Lead',
  'Dealer Profile Lead EV',
  'Dealer Profile Lead Premium',
  'Dealer Profile Lead Tboard',
];

function isOperatorRole(role: UserRole | 'guest'): boolean {
  return role === 'admin' || role === 'staff';
}

function vehicleForRole(vehicle: Vehicle, role: UserRole | 'guest'): Vehicle {
  if (isOperatorRole(role)) return vehicle;
  return { ...vehicle, dealerNumber: '', dealerPrice: 0, notes: '', phone: '' };
}

function inventoryUpdatePayload(action: 'create' | 'update', vehicle: Vehicle) {
  return (role: UserRole | 'guest') => ({ action, vehicle: vehicleForRole(vehicle, role) });
}

function parseDealerContactKind(value: unknown): DealerContactKind | null {
  return VALID_DEALER_CONTACT_KINDS.includes(value as DealerContactKind) ? (value as DealerContactKind) : null;
}

function parseRcBookStatus(value: unknown): RcBookStatus | null {
  return VALID_RC_BOOK_STATUSES.includes(value as RcBookStatus) ? (value as RcBookStatus) : null;
}

let vercelApp: any;

async function bootstrap() {
  await store.init();

  const app = express();
  vercelApp = app;
  app.set('trust proxy', 1);
  app.use((req: any, _res, next) => {
    if (req.body !== undefined && req._body === undefined) {
      if (typeof req.body === 'string' && req.headers['content-type']?.includes('application/json')) {
        try {
          req.body = JSON.parse(req.body);
        } catch {
          // Let downstream handle invalid body
        }
      }
      req._body = true;
    }
    next();
  });
  app.use(express.json({ limit: '16mb' }));

  const httpServer = http.createServer(app);
  const wsHub: WsHub =
    process.env.VERCEL === '1'
      ? {
          broadcastAll: () => {},
          broadcastAllByRole: () => {},
          broadcastStaffOrAdmin: () => {},
          broadcastAdminOnly: () => {},
          getClientCount: () => 0,
        }
      : attachWebSocketServer(httpServer);
  const { requireAuth, requireRoles, requirePermission } = createAuthMiddleware((id) => store.getUserById(id));

  async function emitNotification(params: {
    type: 'enquiry' | 'inventory' | 'user' | 'cms' | 'system';
    title: string;
    message: string;
    actorName?: string;
    targetRole: 'all' | 'staff' | 'admin';
  }) {
    const notif = await store.addNotification({
      id: `notif-${crypto.randomUUID().slice(0, 8)}`,
      type: params.type,
      title: params.title,
      message: params.message,
      actorName: params.actorName,
      targetRole: params.targetRole,
      readBy: [],
      createdAt: new Date().toISOString(),
    });
    if (params.targetRole === 'all') {
      wsHub.broadcastAll('notification:new', notif);
    } else if (params.targetRole === 'staff') {
      wsHub.broadcastStaffOrAdmin('notification:new', notif);
    } else {
      wsHub.broadcastAdminOnly('notification:new', notif);
    }
    return notif;
  }

  // --- Health ---
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      wsClients: wsHub.getClientCount(),
      storage: store.getStorageMode(),
      hasDbEnv: Boolean(process.env.DATABASE_URL || process.env.POSTGRES_URL),
    });
  });

  // --- Uploaded Vehicle Images ---
  app.use('/uploads', express.static(UPLOADS_DIR));
  if (UPLOADS_DIR !== LOCAL_UPLOADS_DIR) {
    app.use('/uploads', express.static(LOCAL_UPLOADS_DIR));
  }

  app.post('/api/upload-image', requireAuth, async (req: AuthenticatedRequest, res) => {
    const result = await saveUploadedImage(req.body?.image);
    if ('error' in result) {
      return res.status(400).json({ error: result.error });
    }
    return res.status(201).json({ url: result.url });
  });

  app.post('/api/upload-images', requireAuth, async (req: AuthenticatedRequest, res) => {
    const images = req.body?.images;
    if (!Array.isArray(images) || images.length === 0) {
      return res.status(400).json({ error: 'At least one image is required.' });
    }
    if (images.length > MAX_VEHICLE_IMAGES) {
      return res.status(400).json({ error: `You can upload up to ${MAX_VEHICLE_IMAGES} images at a time.` });
    }
    const urls: string[] = [];
    for (const image of images) {
      const result = await saveUploadedImage(image);
      if ('error' in result) {
        return res.status(400).json({ error: result.error });
      }
      urls.push(result.url);
    }
    return res.status(201).json({ urls });
  });

  // --- Public Site Content & Theme ---
  app.get('/api/site', (_req, res) => {
    res.json({
      content: store.getSiteContent(),
      theme: store.getThemeColors(),
      wsEnabled: process.env.VERCEL !== '1',
    });
  });

  // --- Public Single-Car Page (WhatsApp share links) ---
  app.get('/api/car/:id', (req, res) => {
    const vehicle = store.getVehicleById(req.params.id);
    if (!vehicle) {
      return res.status(404).json({ error: 'Car not found' });
    }
    res.json({ vehicle: vehicleForRole(vehicle, 'guest'), content: store.getSiteContent() });
  });

  // --- Protected Vehicles Catalog (requires portal sign-in) ---
  app.get('/api/vehicles', requireAuth, (req: AuthenticatedRequest, res) => {
    const role = req.authUser!.role;
    res.json({ vehicles: store.getVehicles().map((v) => vehicleForRole(v, role)) });
  });

  // --- Auth Bootstrap Status ---
  app.get('/api/auth/bootstrap-status', (_req, res) => {
    const envOverrideActive = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
    const adminClaimed = store.hasAdminUser();
    res.json({ adminClaimed, envOverrideActive });
  });

  const normalizeUsername = (raw: unknown): string => {
    if (typeof raw !== 'string') return '';
    return raw
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '')
      .slice(0, 40);
  };

  // --- First-Run Admin Claim ---
  app.post('/api/auth/claim-admin', async (req, res) => {
    const envOverrideActive = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
    if (envOverrideActive || store.hasAdminUser()) {
      return res.status(409).json({ error: 'Admin account has already been claimed. Please sign in.' });
    }

    const name = cleanText(req.body?.name, 80);
    const rawEmail = cleanText(req.body?.email, 120).toLowerCase();
    const rawUsername = normalizeUsername(req.body?.username);
    const username = rawUsername || normalizeUsername(rawEmail.split('@')[0]) || 'admin';
    const email = rawEmail && rawEmail.includes('@') ? rawEmail : `${username}@annamalaiyarcars.in`;
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (name.length < 2 || username.length < 3 || password.length < 8) {
      return res
        .status(400)
        .json({ error: 'Provide a valid name, username (3+ chars), and password (minimum 8 characters).' });
    }

    if (store.getStoredUserByEmail(email) || store.getStoredUserByUsername(username)) {
      return res.status(409).json({ error: 'An account with this username or email already exists.' });
    }

    const adminUser: StoredUser = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      name,
      username,
      email,
      role: 'admin',
      staffCode: 'OWNER-01',
      title: 'Showroom Administrator',
      active: true,
      permissions: { ...FULL_ADMIN_PERMISSIONS },
      shortlistedIds: [],
      passwordHash: hashPassword(password),
      createdAt: new Date().toISOString(),
      lastLoginAt: new Date().toISOString(),
    };

    const publicUser = await store.addUser(adminUser);
    const token = signToken(publicUser);

    await emitNotification({
      type: 'system',
      title: 'Admin Account Initialized',
      message: `${publicUser.name} (@${username}) claimed primary Administrator access.`,
      actorName: publicUser.name,
      targetRole: 'admin',
    });

    res.status(201).json({ user: publicUser, token });
  });

  // --- Customer / Member Self-Registration ---
  app.post('/api/auth/register', async (req, res) => {
    const name = cleanText(req.body?.name, 80);
    const rawEmail = cleanText(req.body?.email, 120).toLowerCase();
    const rawUsername = normalizeUsername(req.body?.username);
    const username = rawUsername || normalizeUsername(rawEmail.split('@')[0]);
    const email = rawEmail && rawEmail.includes('@') ? rawEmail : `${username}@member.annamalaiyarcars.in`;
    const phone = cleanText(req.body?.phone, 24);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (name.length < 2 || username.length < 3 || password.length < 6) {
      return res.status(400).json({ error: 'Valid name, username (3+ chars), and password (6+ chars) are required.' });
    }

    if (store.getStoredUserByUsername(username) || (rawEmail && store.getStoredUserByEmail(email))) {
      return res.status(409).json({ error: 'An account with this username or email already exists.' });
    }

    const customer: StoredUser = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      name,
      username,
      email,
      phone,
      role: 'customer',
      active: true,
      permissions: { ...CUSTOMER_PERMISSIONS },
      shortlistedIds: [],
      passwordHash: hashPassword(password),
      createdAt: new Date().toISOString(),
      lastLoginAt: new Date().toISOString(),
    };

    const publicUser = await store.addUser(customer);
    const token = signToken(publicUser);

    await emitNotification({
      type: 'user',
      title: 'New Member Registered',
      message: `${publicUser.name} (@${username}) created a showroom portal account.`,
      actorName: publicUser.name,
      targetRole: 'staff',
    });

    res.status(201).json({ user: publicUser, token });
  });

  // --- Login (Username, Email, or Staff Code + Password / ADMIN_PASSCODE override) ---
  app.post('/api/auth/login', async (req, res) => {
    const identifier = cleanText(req.body?.username ?? req.body?.identifier ?? req.body?.email, 120).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!identifier || !password) {
      return res.status(400).json({ error: 'Username and password are required.' });
    }

    // Check configured ADMIN_PASSCODE override first
    if (verifyEnvAdminPasscode(password)) {
      let existingAdmin = store.getUsers().find((u) => u.role === 'admin');
      if (!existingAdmin) {
        const fallbackUsername = normalizeUsername(identifier.split('@')[0]) || 'admin';
        const fallbackEmail = identifier.includes('@') ? identifier : `${fallbackUsername}@annamalaiyarcars.in`;
        const created = await store.addUser({
          id: `usr-${crypto.randomUUID().slice(0, 8)}`,
          name: 'Showroom Owner',
          username: fallbackUsername,
          email: fallbackEmail,
          role: 'admin',
          staffCode: 'OWNER-01',
          title: 'Showroom Administrator',
          active: true,
          permissions: { ...FULL_ADMIN_PERMISSIONS },
          shortlistedIds: [],
          passwordHash: hashPassword(password),
          createdAt: new Date().toISOString(),
          lastLoginAt: new Date().toISOString(),
        });
        existingAdmin = created;
      } else {
        await store.updateUser(existingAdmin.id, { lastLoginAt: new Date().toISOString() });
      }
      const token = signToken(existingAdmin);
      return res.json({ user: existingAdmin, token });
    }

    const stored = store.getStoredUserByIdentifier(identifier);
    if (!stored || !verifyPassword(password, stored.passwordHash)) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    if (!stored.active) {
      return res.status(403).json({ error: 'This account has been deactivated by an administrator.' });
    }

    const updated = await store.updateUser(stored.id, { lastLoginAt: new Date().toISOString() });
    const user = updated || store.toPublicUser(stored);
    const token = signToken(user);
    res.json({ user, token });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.authUser });
  });

  app.patch('/api/auth/me', requireAuth, async (req: AuthenticatedRequest, res) => {
    const current = req.authUser!;
    const stored = store.getStoredUserById(current.id);
    if (!stored) {
      return res.status(404).json({ error: 'Account not found' });
    }

    const wantsNewPassword = typeof req.body?.newPassword === 'string' && req.body.newPassword.length > 0;
    if (wantsNewPassword) {
      const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
      const passwordMatches =
        verifyPassword(currentPassword, stored.passwordHash) ||
        (current.role === 'admin' && verifyEnvAdminPasscode(currentPassword));
      if (!passwordMatches) {
        return res.status(403).json({ error: 'Current password is incorrect.' });
      }
    }

    const patch: Partial<StoredUser> = {};
    if (req.body?.name !== undefined) {
      const name = cleanText(req.body.name, 80);
      if (name.length < 2) {
        return res.status(400).json({ error: 'Name must be at least 2 characters.' });
      }
      patch.name = name;
    }
    if (req.body?.username !== undefined) {
      const username = normalizeUsername(req.body.username);
      if (username.length < 3) {
        return res.status(400).json({ error: 'Username must be at least 3 characters.' });
      }
      const duplicate = store.getStoredUserByUsername(username);
      if (duplicate && duplicate.id !== stored.id) {
        return res.status(409).json({ error: 'That username is already in use.' });
      }
      patch.username = username;
    }
    if (req.body?.email !== undefined) {
      const email = cleanText(req.body.email, 120).toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: 'Enter a valid email address.' });
      }
      const duplicate = store.getStoredUserByEmail(email);
      if (duplicate && duplicate.id !== stored.id) {
        return res.status(409).json({ error: 'That email is already in use.' });
      }
      patch.email = email;
    }
    if (req.body?.phone !== undefined) {
      patch.phone = cleanText(req.body.phone, 30);
    }
    if (wantsNewPassword) {
      if (req.body.newPassword.length < 8) {
        return res.status(400).json({ error: 'New password must be at least 8 characters.' });
      }
      patch.passwordHash = hashPassword(req.body.newPassword);
    }

    if (Object.keys(patch).length === 0) {
      return res.status(400).json({ error: 'No changes were supplied.' });
    }

    const updated = await store.updateUser(stored.id, patch);
    const token = signToken(updated!);
    res.json({ user: updated, token });
    void emitNotification({
      type: 'user',
      title: 'Account Details Updated',
      message: `${updated!.name} updated their login details.`,
      actorName: updated!.name,
      targetRole: 'admin',
    }).catch(() => {});
  });

  // --- Customer Shortlist Sync ---
  app.post('/api/me/shortlist', requireAuth, async (req: AuthenticatedRequest, res) => {
    const vehicleId = cleanText(req.body?.vehicleId, 40);
    if (!vehicleId || !store.getVehicleById(vehicleId)) {
      return res.status(400).json({ error: 'Invalid vehicleId' });
    }
    const user = req.authUser!;
    const exists = user.shortlistedIds.includes(vehicleId);
    const nextList = exists
      ? user.shortlistedIds.filter((id) => id !== vehicleId)
      : [...user.shortlistedIds, vehicleId];

    const updated = await store.updateUser(user.id, { shortlistedIds: nextList });
    res.json({ user: updated });
  });

  // --- Analytics Ingestion (Public) ---
  app.post('/api/analytics/track', async (req, res) => {
    const allowedTypes = ['page_view', 'vehicle_view', 'search', 'shortlist', 'enquiry'] as const;
    const type = req.body?.type;
    if (!allowedTypes.includes(type)) {
      return res.status(400).json({ error: 'Invalid event type' });
    }

    const event = {
      id: `evt-${crypto.randomUUID().slice(0, 8)}`,
      type,
      path: cleanText(req.body?.path, 120) || '/',
      vehicleId: cleanText(req.body?.vehicleId, 40) || undefined,
      label: cleanText(req.body?.label, 120) || undefined,
      sessionId: cleanText(req.body?.sessionId, 64) || 'anonymous',
      device: cleanText(req.body?.device, 64) || 'Web Browser',
      createdAt: new Date().toISOString(),
    };

    await store.trackEvent(event);
    wsHub.broadcastStaffOrAdmin('analytics:tick', {
      event,
      summary: store.getAnalyticsSummary(),
    });
    res.status(202).json({ tracked: true });
  });

  // --- Vehicle CRUD ---
  app.post('/api/vehicles', requireAuth, requirePermission('canAddCar'), async (req: AuthenticatedRequest, res) => {
    const brand = cleanText(req.body?.brand, 60);
    const model = cleanText(req.body?.model, 80);
    const year = cleanText(req.body?.year, 20);
    const variant = cleanText(req.body?.variant, 80);
    const reg = cleanText(req.body?.reg, 40);
    const owner = cleanText(req.body?.owner, 10) || '1';
    const colour = cleanText(req.body?.colour, 40) || 'White';
    const fuel = cleanText(req.body?.fuel, 30) || 'Petrol';
    const trans = cleanText(req.body?.trans, 20) || 'MT';
    const km = cleanText(req.body?.km, 24) || '0';
    const date = cleanDateOnly(req.body?.date) || new Date().toISOString().slice(0, 10);
    const price = Number(req.body?.price);
    const finalPrice = Number(req.body?.finalPrice || req.body?.price);
    const rawDealerPrice = Number(req.body?.dealerPrice ?? 0);
    const dealerPrice = Number.isNaN(rawDealerPrice) || rawDealerPrice < 0 ? 0 : rawDealerPrice;
    const dealer = cleanText(req.body?.dealer, 80) || req.authUser!.name;
    const requestedDealerType = req.body?.dealerType as DealerType;
    const dealerType: DealerType = VALID_DEALER_TYPES.includes(requestedDealerType)
      ? requestedDealerType
      : 'dealer';
    const dealerNumber = cleanText(req.body?.dealerNumber, 30);
    const dealerPlaces = cleanText(req.body?.dealerPlaces, 120);
    const notes = cleanText(req.body?.notes, 2000);
    const phone = cleanText(req.body?.phone, 30);
    const fc = cleanText(req.body?.fc, 40);
    const insurance = cleanText(req.body?.insurance, 60);
    const permit = cleanText(req.body?.permit, 60);
    const tyres = cleanText(req.body?.tyres, 60);
    const mark = cleanText(req.body?.mark, 60);
    const batteryCapacity = cleanText(req.body?.batteryCapacity, 60);
    const myOffer = cleanText(req.body?.myOffer, 120);
    const requestedBoardType = req.body?.boardType as VehicleBoardType;
    const boardType: VehicleBoardType = VALID_BOARD_TYPES.includes(requestedBoardType)
      ? requestedBoardType
      : '';
    const featured = Boolean(req.body?.featured);
    const rawImg = typeof req.body?.imageUrl === 'string' ? req.body.imageUrl.trim() : '';
    const rawImg2 = typeof req.body?.imageUrl2 === 'string' ? req.body.imageUrl2.trim() : '';
    const rawImages =
      Array.isArray(req.body?.imageUrls) && req.body.imageUrls.length > 0
        ? req.body.imageUrls
        : [rawImg, rawImg2];
    const normalizedImages = normalizeVehicleImageInput(rawImages);
    if (normalizedImages.error) {
      return res.status(400).json({ error: normalizedImages.error });
    }
    const imageUrls =
      normalizedImages.images.length > 0 ? normalizedImages.images : [DEFAULT_VEHICLE_IMAGE];
    const [imageUrl, imageUrl2 = ''] = imageUrls;

    if (!brand || !model || !year || Number.isNaN(price) || price <= 0) {
      return res.status(400).json({ error: 'Brand, model, year, and valid price are required.' });
    }

    const now = new Date().toISOString();
    const vehicle: Vehicle = {
      id: `veh-${crypto.randomUUID().slice(0, 8)}`,
      brand,
      model,
      year,
      variant,
      reg,
      owner,
      colour,
      fuel,
      trans,
      km,
      price,
      finalPrice: Number.isNaN(finalPrice) || finalPrice <= 0 ? price : finalPrice,
      dealerPrice,
      dealer,
      dealerType,
      dealerNumber,
      dealerPlaces,
      notes,
      phone,
      fc,
      insurance,
      permit,
      tyres,
      mark,
      batteryCapacity,
      myOffer,
      boardType,
      status: 'Available',
      featured,
      imageUrl,
      imageUrl2,
      imageUrls,
      views: 0,
      date,
      createdAt: now,
      updatedAt: now,
    };

    const created = await store.addVehicle(vehicle);
    wsHub.broadcastAllByRole('inventory:updated', inventoryUpdatePayload('create', created));
    await emitNotification({
      type: 'inventory',
      title: 'New Vehicle Added',
      message: `${created.year} ${created.brand} ${created.model} added by ${req.authUser!.name}.`,
      actorName: req.authUser!.name,
      targetRole: 'staff',
    });

    res.status(201).json({ vehicle: created });
  });

  app.patch('/api/vehicles/:id', requireAuth, requirePermission('canEditCar'), async (req: AuthenticatedRequest, res) => {
    const existing = store.getVehicleById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Vehicle not found' });
    }

    const isChangingPrice =
      (req.body?.price !== undefined && Number(req.body.price) !== existing.price) ||
      (req.body?.finalPrice !== undefined && Number(req.body.finalPrice) !== existing.finalPrice) ||
      (req.body?.dealerPrice !== undefined && Number(req.body.dealerPrice) !== existing.dealerPrice);

    if (isChangingPrice && req.authUser!.role !== 'admin' && !req.authUser!.permissions.canEditPrice) {
      return res.status(403).json({ error: 'You do not have permission to modify vehicle pricing.' });
    }

    const patch: Partial<Vehicle> = {};
    if (req.body?.brand !== undefined) patch.brand = cleanText(req.body.brand, 60) || existing.brand;
    if (req.body?.model !== undefined) patch.model = cleanText(req.body.model, 80) || existing.model;
    if (req.body?.year !== undefined) patch.year = cleanText(req.body.year, 20) || existing.year;
    if (req.body?.variant !== undefined) patch.variant = cleanText(req.body.variant, 80);
    if (req.body?.reg !== undefined) patch.reg = cleanText(req.body.reg, 40);
    if (req.body?.owner !== undefined) patch.owner = cleanText(req.body.owner, 10);
    if (req.body?.colour !== undefined) patch.colour = cleanText(req.body.colour, 40);
    if (req.body?.fuel !== undefined) patch.fuel = cleanText(req.body.fuel, 30);
    if (req.body?.trans !== undefined) patch.trans = cleanText(req.body.trans, 20);
    if (req.body?.km !== undefined) patch.km = cleanText(req.body.km, 24);
    if (req.body?.date !== undefined) {
      const date = cleanDateOnly(req.body.date);
      if (date) patch.date = date;
    }
    if (req.body?.dealer !== undefined) patch.dealer = cleanText(req.body.dealer, 80);
    if (req.body?.dealerType !== undefined && VALID_DEALER_TYPES.includes(req.body.dealerType as DealerType)) {
      patch.dealerType = req.body.dealerType as DealerType;
    }
    if (req.body?.dealerNumber !== undefined) patch.dealerNumber = cleanText(req.body.dealerNumber, 30);
    if (req.body?.dealerPlaces !== undefined) patch.dealerPlaces = cleanText(req.body.dealerPlaces, 120);
    if (req.body?.notes !== undefined) patch.notes = cleanText(req.body.notes, 2000);
    if (req.body?.phone !== undefined) patch.phone = cleanText(req.body.phone, 30);
    if (req.body?.fc !== undefined) patch.fc = cleanText(req.body.fc, 40);
    if (req.body?.insurance !== undefined) patch.insurance = cleanText(req.body.insurance, 60);
    if (req.body?.permit !== undefined) patch.permit = cleanText(req.body.permit, 60);
    if (req.body?.tyres !== undefined) patch.tyres = cleanText(req.body.tyres, 60);
    if (req.body?.mark !== undefined) patch.mark = cleanText(req.body.mark, 60);
    if (req.body?.batteryCapacity !== undefined) patch.batteryCapacity = cleanText(req.body.batteryCapacity, 60);
    if (req.body?.myOffer !== undefined) patch.myOffer = cleanText(req.body.myOffer, 120);
    if (req.body?.boardType !== undefined && VALID_BOARD_TYPES.includes(req.body.boardType as VehicleBoardType)) {
      patch.boardType = req.body.boardType as VehicleBoardType;
    }
    if (req.body?.featured !== undefined) patch.featured = Boolean(req.body.featured);
    if (req.body?.status && ['Available', 'Reserved', 'Sold'].includes(req.body.status)) {
      patch.status = req.body.status;
    }
    if (req.body?.price !== undefined && !Number.isNaN(Number(req.body.price)) && Number(req.body.price) > 0) {
      patch.price = Number(req.body.price);
    }
    if (req.body?.finalPrice !== undefined && !Number.isNaN(Number(req.body.finalPrice)) && Number(req.body.finalPrice) > 0) {
      patch.finalPrice = Number(req.body.finalPrice);
    }
    if (
      req.body?.dealerPrice !== undefined &&
      !Number.isNaN(Number(req.body.dealerPrice)) &&
      Number(req.body.dealerPrice) >= 0
    ) {
      patch.dealerPrice = Number(req.body.dealerPrice);
    }
    if (
      req.body?.imageUrls !== undefined ||
      req.body?.imageUrl !== undefined ||
      req.body?.imageUrl2 !== undefined
    ) {
      let requestedImages: unknown;
      if (req.body?.imageUrls !== undefined) {
        if (!Array.isArray(req.body.imageUrls)) {
          return res.status(400).json({ error: 'Image list is not valid.' });
        }
        requestedImages = req.body.imageUrls;
      } else {
        requestedImages = [
          req.body?.imageUrl !== undefined ? String(req.body.imageUrl || '').trim() : existing.imageUrl,
          req.body?.imageUrl2 !== undefined
            ? String(req.body.imageUrl2 || '').trim()
            : existing.imageUrl2 || '',
        ];
      }
      const normalizedImages = normalizeVehicleImageInput(requestedImages);
      if (normalizedImages.error) {
        return res.status(400).json({ error: normalizedImages.error });
      }
      const images =
        normalizedImages.images.length > 0 ? normalizedImages.images : [DEFAULT_VEHICLE_IMAGE];
      patch.imageUrls = images;
      patch.imageUrl = images[0];
      patch.imageUrl2 = images[1] || '';
    }

    const updated = await store.updateVehicle(existing.id, patch);
    wsHub.broadcastAllByRole('inventory:updated', inventoryUpdatePayload('update', updated!));
    await emitNotification({
      type: 'inventory',
      title: 'Vehicle Updated',
      message: `${updated!.year} ${updated!.brand} ${updated!.model} (${updated!.status}) updated by ${req.authUser!.name}.`,
      actorName: req.authUser!.name,
      targetRole: 'staff',
    });

    res.json({ vehicle: updated });
  });

  app.delete('/api/vehicles/:id', requireAuth, requirePermission('canDeleteCar'), async (req: AuthenticatedRequest, res) => {
    const existing = store.getVehicleById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Vehicle not found' });
    }
    await store.deleteVehicle(existing.id);
    wsHub.broadcastAll('inventory:updated', { action: 'delete', id: existing.id });
    await emitNotification({
      type: 'inventory',
      title: 'Vehicle Removed',
      message: `${existing.year} ${existing.brand} ${existing.model} was removed from inventory by ${req.authUser!.name}.`,
      actorName: req.authUser!.name,
      targetRole: 'admin',
    });
    res.json({ deleted: true });
  });

  // --- Enquiries ---
  app.post('/api/enquiries', requireAuth, async (req: AuthenticatedRequest, res) => {
    const customerName = cleanText(req.body?.customerName, 80);
    const phone = cleanText(req.body?.phone, 30);
    const email = cleanText(req.body?.email, 120);
    const budget = cleanText(req.body?.budget, 40);
    const location = cleanText(req.body?.location, 120);
    const date = cleanText(req.body?.date, 20);
    const olxId = cleanText(req.body?.olxId, 60);
    const preferredFuel = cleanText(req.body?.preferredFuel, 40);
    const transmission = cleanText(req.body?.transmission, 40);
    const message = cleanText(req.body?.message, 600);
    const vehicleId = cleanText(req.body?.vehicleId, 40) || undefined;
    const vehicleLabel = cleanText(req.body?.vehicleLabel, 120) || 'General Showroom Enquiry';
    const source = req.body?.source === 'staff' || req.body?.source === 'walk-in' ? req.body.source : 'website';
    const requestedStatus = cleanText(req.body?.status, 40);
    const status: EnquiryStatus = (requestedStatus || 'Just Enquiry') as EnquiryStatus;

    const isOlxEnquiry = Boolean(olxId) || status === 'OLX enquiry';
    if (!isOlxEnquiry && customerName.length < 2) {
      return res.status(400).json({ error: 'Customer name is required.' });
    }
    if (status === 'OLX enquiry' && !olxId) {
      return res.status(400).json({ error: 'OLX ID is required for OLX enquiries.' });
    }

    const now = new Date().toISOString();
    const enquiry = await store.addEnquiry({
      id: `enq-${crypto.randomUUID().slice(0, 8)}`,
      vehicleId,
      vehicleLabel,
      customerName,
      phone,
      email: email || undefined,
      budget: budget || undefined,
      location: location || undefined,
      date: date || undefined,
      olxId: olxId || undefined,
      preferredFuel: preferredFuel || undefined,
      transmission: transmission || undefined,
      message: message || 'Requested callback from showroom advisor.',
      source,
      status,
      createdByUserId: req.authUser?.id,
      createdAt: now,
      updatedAt: now,
    });

    await store.trackEvent({
      id: `evt-${crypto.randomUUID().slice(0, 8)}`,
      type: 'enquiry',
      path: vehicleId ? `/inventory/${vehicleId}` : '/enquire',
      vehicleId,
      label: vehicleLabel,
      sessionId: cleanText(req.body?.sessionId, 64) || 'website',
      device: 'Web Browser',
      createdAt: now,
    });

    wsHub.broadcastStaffOrAdmin('enquiry:updated', { action: 'create', enquiry });
    wsHub.broadcastStaffOrAdmin('analytics:tick', { summary: store.getAnalyticsSummary() });
    const enquiryContactLabel = customerName || olxId || 'OLX enquiry';
    await emitNotification({
      type: 'enquiry',
      title: 'New Customer Enquiry',
      message: `${enquiryContactLabel}${phone ? ` (${phone})` : ''} enquired about ${vehicleLabel}.`,
      actorName: enquiryContactLabel,
      targetRole: 'staff',
    });

    res.status(201).json({ enquiry });
  });

  app.get('/api/me/enquiries', requireAuth, (req: AuthenticatedRequest, res) => {
    const mine = store.getEnquiries().filter((e) => e.createdByUserId === req.authUser!.id);
    res.json({ enquiries: mine });
  });

  app.get('/api/enquiries', requireAuth, requireRoles(['admin', 'staff']), (req: AuthenticatedRequest, res) => {
    const all = store.getEnquiries();
    const user = req.authUser!;
    if (user.role === 'admin' || user.permissions.canViewAllEnquiries) {
      return res.json({ enquiries: all });
    }
    const scoped = all.filter(
      (e) => e.assignedStaffId === user.id || e.createdByUserId === user.id || e.status === 'New' || e.status === 'OLX enquiry'
    );
    res.json({ enquiries: scoped });
  });

  app.patch('/api/enquiries/:id', requireAuth, requireRoles(['admin', 'staff']), async (req: AuthenticatedRequest, res) => {
    const existing = store.getEnquiries().find((e) => e.id === req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Enquiry not found' });
    }
    const patch: Record<string, unknown> = {};
    if (req.body?.customerName !== undefined) {
      patch.customerName = cleanText(req.body.customerName, 80);
    }
    if (req.body?.phone !== undefined) patch.phone = cleanText(req.body.phone, 30);
    if (req.body?.email !== undefined) patch.email = cleanText(req.body.email, 120) || undefined;
    if (req.body?.budget !== undefined) patch.budget = cleanText(req.body.budget, 40) || undefined;
    if (req.body?.location !== undefined) patch.location = cleanText(req.body.location, 120) || undefined;
    if (req.body?.date !== undefined) patch.date = cleanText(req.body.date, 20) || undefined;
    if (req.body?.olxId !== undefined) patch.olxId = cleanText(req.body.olxId, 60) || undefined;
    if (req.body?.preferredFuel !== undefined) {
      patch.preferredFuel = cleanText(req.body.preferredFuel, 40) || undefined;
    }
    if (req.body?.transmission !== undefined) {
      patch.transmission = cleanText(req.body.transmission, 40) || undefined;
    }
    if (req.body?.message !== undefined) patch.message = cleanText(req.body.message, 600) || 'Requested callback from showroom advisor.';
    if (req.body?.vehicleId !== undefined) {
      const vehicleId = cleanText(req.body.vehicleId, 40);
      if (!vehicleId) {
        patch.vehicleId = undefined;
        patch.vehicleLabel = cleanText(req.body?.vehicleLabel, 120) || 'General Showroom Enquiry';
      } else {
        const vehicle = store.getVehicleById(vehicleId);
        if (!vehicle) return res.status(400).json({ error: 'Selected vehicle was not found.' });
        patch.vehicleId = vehicle.id;
        if (vehicle.id !== existing.vehicleId) {
          patch.vehicleLabel = `${vehicle.year} ${vehicle.brand} ${vehicle.model}`;
        }
      }
    }
    if (req.body?.vehicleLabel !== undefined && patch.vehicleLabel === undefined) {
      patch.vehicleLabel = cleanText(req.body.vehicleLabel, 120) || existing.vehicleLabel;
    }
    if (req.body?.status !== undefined) {
      const status = cleanText(req.body.status, 40);
      if (status) patch.status = status as EnquiryStatus;
    }

    const finalStatus = patch.status ?? existing.status;
    const olxIdCleared = finalStatus !== 'OLX enquiry' && patch.olxId === undefined && Boolean(existing.olxId);
    if (olxIdCleared) patch.olxId = undefined;
    const finalOlxId = olxIdCleared ? undefined : patch.olxId !== undefined ? patch.olxId : existing.olxId;
    const finalCustomerName = (patch.customerName !== undefined ? patch.customerName : existing.customerName) as string;
    if (!finalOlxId && finalStatus !== 'OLX enquiry' && finalCustomerName.length < 2) {
      return res.status(400).json({ error: 'Customer name must contain at least 2 characters.' });
    }
    if (finalStatus === 'OLX enquiry' && !finalOlxId) {
      return res.status(400).json({ error: 'OLX ID is required for OLX enquiries.' });
    }

    if (req.body?.notes !== undefined) {
      patch.notes = cleanText(req.body.notes, 500);
    }
    if (req.body?.assignedStaffId !== undefined) {
      const staffId = cleanText(req.body.assignedStaffId, 40);
      const staffUser = staffId ? store.getUserById(staffId) : undefined;
      patch.assignedStaffId = staffUser?.id || undefined;
      patch.assignedStaffName = staffUser?.name || undefined;
    }

    const updated = await store.updateEnquiry(req.params.id, patch);
    if (!updated) {
      return res.status(404).json({ error: 'Enquiry not found' });
    }

    wsHub.broadcastStaffOrAdmin('enquiry:updated', { action: 'update', enquiry: updated });
    await emitNotification({
      type: 'enquiry',
      title: 'Enquiry Status Updated',
      message: `${updated.customerName} (${updated.vehicleLabel}) moved to ${updated.status} by ${req.authUser!.name}.`,
      actorName: req.authUser!.name,
      targetRole: 'staff',
    });

    res.json({ enquiry: updated });
  });

  app.delete('/api/enquiries/:id', requireAuth, requireRoles(['admin']), async (req: AuthenticatedRequest, res) => {
    const existing = store.getEnquiries().find((enquiry) => enquiry.id === req.params.id);
    if (!existing) return res.status(404).json({ error: 'Enquiry not found' });

    await store.deleteEnquiry(existing.id);
    wsHub.broadcastStaffOrAdmin('enquiry:updated', { action: 'delete', id: existing.id });
    await emitNotification({
      type: 'enquiry',
      title: 'Enquiry Removed',
      message: `${existing.customerName}'s enquiry was removed by ${req.authUser!.name}.`,
      actorName: req.authUser!.name,
      targetRole: 'admin',
    });
    res.json({ deleted: true });
  });

  // --- Dealer Contacts ---
  app.get('/api/dealer-contacts', requireAuth, requireRoles(['admin', 'staff']), (req: AuthenticatedRequest, res) => {
    if (req.query.kind !== undefined && parseDealerContactKind(req.query.kind) === null) {
      return res.status(400).json({ error: 'A valid dealer directory is required.' });
    }
    const kind = parseDealerContactKind(req.query.kind);
    res.json({ contacts: store.getDealerContacts(kind || undefined) });
  });

  app.post('/api/dealer-contacts', requireAuth, requirePermission('canAddCar'), async (req: AuthenticatedRequest, res) => {
    const kind = parseDealerContactKind(req.body?.kind);
    const name = cleanText(req.body?.name, 80);
    const location = cleanText(req.body?.location, 120);
    const phone = cleanText(req.body?.phone, 30);
    const date = cleanDateOnly(req.body?.date) || todayDateOnly();
    if (!kind) {
      return res.status(400).json({ error: 'A valid dealer directory is required.' });
    }
    if (name.length < 2 || phone.length < 6) {
      return res.status(400).json({ error: 'Name and a valid phone number are required.' });
    }
    const now = new Date().toISOString();
    const contact = await store.addDealerContact({
      id: `dct-${crypto.randomUUID().slice(0, 8)}`,
      kind,
      name,
      location,
      phone,
      date,
      createdAt: now,
      updatedAt: now,
    });
    wsHub.broadcastStaffOrAdmin('dealer-contacts:updated', { action: 'create', contact });
    res.status(201).json({ contact });
  });

  app.patch('/api/dealer-contacts/:id', requireAuth, requirePermission('canEditCar'), async (req: AuthenticatedRequest, res) => {
    const existing = store.getDealerContactById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Dealer contact not found' });
    }
    const patch: Partial<DealerContact> = {};
    if (req.body?.name !== undefined) {
      const name = cleanText(req.body.name, 80);
      if (name.length < 2) {
        return res.status(400).json({ error: 'Name must contain at least 2 characters.' });
      }
      patch.name = name;
    }
    if (req.body?.location !== undefined) patch.location = cleanText(req.body.location, 120);
    if (req.body?.phone !== undefined) {
      const phone = cleanText(req.body.phone, 30);
      if (phone.length < 6) {
        return res.status(400).json({ error: 'A valid phone number is required.' });
      }
      patch.phone = phone;
    }
    if (req.body?.date !== undefined) {
      patch.date = cleanDateOnly(req.body.date) || existing.date || todayDateOnly();
    }
    const updated = await store.updateDealerContact(existing.id, patch);
    if (!updated) {
      return res.status(404).json({ error: 'Dealer contact not found' });
    }
    wsHub.broadcastStaffOrAdmin('dealer-contacts:updated', { action: 'update', contact: updated });
    res.json({ contact: updated });
  });

  app.delete('/api/dealer-contacts/:id', requireAuth, requirePermission('canDeleteCar'), async (req: AuthenticatedRequest, res) => {
    const existing = store.getDealerContactById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Dealer contact not found' });
    }
    await store.deleteDealerContact(existing.id);
    wsHub.broadcastStaffOrAdmin('dealer-contacts:updated', { action: 'delete', id: existing.id });
    res.json({ deleted: true });
  });

  // --- After Sale Follow-ups ---
  app.get('/api/sales-followups', requireAuth, requireRoles(['admin', 'staff']), (_req, res) => {
    res.json({ followUps: store.getSalesFollowUps() });
  });

  app.post('/api/sales-followups', requireAuth, requirePermission('canAddCar'), async (req: AuthenticatedRequest, res) => {
    const date = cleanDateOnly(req.body?.date) || todayDateOnly();
    const brand = cleanText(req.body?.brand, 60);
    const model = cleanText(req.body?.model, 80);
    const year = cleanText(req.body?.year, 20);
    const variant = cleanText(req.body?.variant, 80);
    const registration = cleanText(req.body?.registration ?? req.body?.reg, 40);
    const customerName = cleanText(req.body?.customerName, 80);
    const customerNumber = cleanText(req.body?.customerNumber, 30);
    const customerPlace = cleanText(req.body?.customerPlace, 120);
    const salerName = cleanText(req.body?.salerName, 80);
    const salerNumber = cleanText(req.body?.salerNumber, 30);
    const salerPlace = cleanText(req.body?.salerPlace, 120);
    const rcBookStatus = parseRcBookStatus(req.body?.rcBookStatus) ?? 'Bending';
    const notes = cleanText(req.body?.notes, 2000);
    const normalizedImages = normalizeSalesFollowUpImageInput(req.body?.imageUrls);

    if (!customerName || !customerNumber) {
      return res.status(400).json({ error: 'Buyer / Dealer name and number are required.' });
    }
    if (normalizedImages.error) return res.status(400).json({ error: normalizedImages.error });

    const now = new Date().toISOString();
    const followUp = await store.addSalesFollowUp({
      id: `sfu-${crypto.randomUUID().slice(0, 8)}`,
      date,
      brand,
      model,
      year,
      variant,
      registration,
      customerName,
      customerNumber,
      customerPlace,
      salerName,
      salerNumber,
      salerPlace,
      rcBookStatus,
      notes,
      imageUrls: normalizedImages.images,
      createdAt: now,
      updatedAt: now,
    });
    wsHub.broadcastStaffOrAdmin('sales-followups:updated', { action: 'create', followUp });
    res.status(201).json({ followUp });
  });

  app.patch('/api/sales-followups/:id', requireAuth, requirePermission('canEditCar'), async (req: AuthenticatedRequest, res) => {
    const existing = store.getSalesFollowUpById(req.params.id);
    if (!existing) return res.status(404).json({ error: 'After Sale Follow-up not found' });

    const patch: Partial<SalesFollowUp> = {};
    if (req.body?.date !== undefined) patch.date = cleanDateOnly(req.body.date) || existing.date;
    if (req.body?.brand !== undefined) patch.brand = cleanText(req.body.brand, 60);
    if (req.body?.model !== undefined) patch.model = cleanText(req.body.model, 80);
    if (req.body?.year !== undefined) patch.year = cleanText(req.body.year, 20);
    if (req.body?.variant !== undefined) patch.variant = cleanText(req.body.variant, 80);
    if (req.body?.registration !== undefined || req.body?.reg !== undefined) {
      patch.registration = cleanText(req.body?.registration ?? req.body?.reg, 40);
    }
    if (req.body?.customerName !== undefined) {
      const customerName = cleanText(req.body.customerName, 80);
      if (!customerName) return res.status(400).json({ error: 'Buyer / Dealer name is required.' });
      patch.customerName = customerName;
    }
    if (req.body?.customerNumber !== undefined) {
      const customerNumber = cleanText(req.body.customerNumber, 30);
      if (!customerNumber) return res.status(400).json({ error: 'Buyer / Dealer number is required.' });
      patch.customerNumber = customerNumber;
    }
    if (req.body?.customerPlace !== undefined) patch.customerPlace = cleanText(req.body.customerPlace, 120);
    if (req.body?.salerName !== undefined) patch.salerName = cleanText(req.body.salerName, 80);
    if (req.body?.salerNumber !== undefined) patch.salerNumber = cleanText(req.body.salerNumber, 30);
    if (req.body?.salerPlace !== undefined) patch.salerPlace = cleanText(req.body.salerPlace, 120);
    if (req.body?.rcBookStatus !== undefined) {
      const rc = parseRcBookStatus(req.body.rcBookStatus);
      if (!rc) return res.status(400).json({ error: 'RC Book Status must be Done or Bending.' });
      patch.rcBookStatus = rc;
    }
    if (req.body?.notes !== undefined) patch.notes = cleanText(req.body.notes, 2000);
    if (req.body?.imageUrls !== undefined) {
      const normalizedImages = normalizeSalesFollowUpImageInput(req.body.imageUrls);
      if (normalizedImages.error) return res.status(400).json({ error: normalizedImages.error });
      patch.imageUrls = normalizedImages.images;
    }

    const updated = await store.updateSalesFollowUp(existing.id, patch);
    if (!updated) return res.status(404).json({ error: 'After Sale Follow-up not found' });
    wsHub.broadcastStaffOrAdmin('sales-followups:updated', { action: 'update', followUp: updated });
    res.json({ followUp: updated });
  });

  app.delete('/api/sales-followups/:id', requireAuth, requirePermission('canDeleteCar'), async (req: AuthenticatedRequest, res) => {
    const existing = store.getSalesFollowUpById(req.params.id);
    if (!existing) return res.status(404).json({ error: 'After Sale Follow-up not found' });
    await store.deleteSalesFollowUp(existing.id);
    wsHub.broadcastStaffOrAdmin('sales-followups:updated', { action: 'delete', id: existing.id });
    res.json({ deleted: true });
  });

  // --- Admin Analytics ---
  app.get('/api/admin/analytics', requireAuth, requireRoles(['admin', 'staff']), (_req, res) => {
    res.json({ summary: store.getAnalyticsSummary(), wsClients: wsHub.getClientCount() });
  });

  // --- Admin User & Staff Management ---
  app.get('/api/admin/users', requireAuth, requireRoles(['admin', 'staff']), (req: AuthenticatedRequest, res) => {
    const users = store.getUsers();
    if (req.authUser!.role === 'admin') {
      return res.json({ users });
    }
    return res.json({ users: users.filter((u) => u.role === 'customer') });
  });

  app.patch('/api/admin/users/:id', requireAuth, requireRoles(['admin']), async (req: AuthenticatedRequest, res) => {
    const target = store.getStoredUserById(req.params.id);
    if (!target) {
      return res.status(404).json({ error: 'User not found' });
    }
    if (target.id === req.authUser!.id && req.body?.active === false) {
      return res.status(400).json({ error: 'You cannot deactivate your own active admin account.' });
    }

    const patch: Partial<StoredUser> = {};
    if (req.body?.name !== undefined) patch.name = cleanText(req.body.name, 80) || target.name;
    if (req.body?.phone !== undefined) patch.phone = cleanText(req.body.phone, 30);
    if (req.body?.active !== undefined) patch.active = Boolean(req.body.active);
    if (req.body?.title !== undefined) patch.title = cleanText(req.body.title, 80);
    if (req.body?.staffCode !== undefined) patch.staffCode = cleanText(req.body.staffCode, 30);
    if (req.body?.permissions && typeof req.body.permissions === 'object') {
      const p = req.body.permissions as Partial<StaffPermissions>;
      patch.permissions = {
        canAddCar: p.canAddCar ?? target.permissions.canAddCar,
        canEditCar: p.canEditCar ?? target.permissions.canEditCar,
        canDeleteCar: p.canDeleteCar ?? target.permissions.canDeleteCar,
        canEditPrice: p.canEditPrice ?? target.permissions.canEditPrice,
        canViewAllEnquiries: p.canViewAllEnquiries ?? target.permissions.canViewAllEnquiries,
        canEditSiteContent: p.canEditSiteContent ?? target.permissions.canEditSiteContent,
      };
    }
    if (typeof req.body?.newPassword === 'string' && req.body.newPassword.length >= 6) {
      patch.passwordHash = hashPassword(req.body.newPassword);
    }

    const updated = await store.updateUser(target.id, patch);
    await emitNotification({
      type: 'user',
      title: 'User Account Updated',
      message: `Account settings for ${updated!.name} were updated by ${req.authUser!.name}.`,
      actorName: req.authUser!.name,
      targetRole: 'admin',
    });
    res.json({ user: updated });
  });

  app.delete('/api/admin/users/:id', requireAuth, requireRoles(['admin']), async (req: AuthenticatedRequest, res) => {
    if (req.params.id === req.authUser!.id) {
      return res.status(400).json({ error: 'You cannot delete your own active admin account.' });
    }
    const target = store.getUserById(req.params.id);
    if (!target) {
      return res.status(404).json({ error: 'User not found' });
    }
    await store.deleteUser(target.id);
    res.json({ deleted: true });
  });

  // --- Admin Staff & Portal User Onboarding ---
  app.post('/api/admin/staff', requireAuth, requireRoles(['admin']), async (req: AuthenticatedRequest, res) => {
    const name = cleanText(req.body?.name, 80);
    const rawEmail = cleanText(req.body?.email, 120).toLowerCase();
    const rawUsername = normalizeUsername(req.body?.username);
    const username = rawUsername || normalizeUsername(rawEmail.split('@')[0]);
    const email = rawEmail && rawEmail.includes('@') ? rawEmail : `${username}@annamalaiyarcars.in`;
    const phone = cleanText(req.body?.phone, 30);
    const targetRole = req.body?.role === 'customer' ? 'customer' : 'staff';
    const staffCode =
      targetRole === 'staff'
        ? cleanText(req.body?.staffCode, 30) || `STF-${Math.floor(100 + Math.random() * 900)}`
        : undefined;
    const title = targetRole === 'staff' ? cleanText(req.body?.title, 80) || 'Sales Advisor' : 'Portal Member';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (name.length < 2 || username.length < 3 || password.length < 6) {
      return res.status(400).json({ error: 'Valid name, username (3+ chars), and password (6+ chars) are required.' });
    }
    if (store.getStoredUserByUsername(username) || (rawEmail && store.getStoredUserByEmail(email))) {
      return res.status(409).json({ error: 'An account with this username or email already exists.' });
    }

    const rawPerms = (req.body?.permissions || {}) as Partial<StaffPermissions>;
    const permissions: StaffPermissions =
      targetRole === 'customer'
        ? { ...CUSTOMER_PERMISSIONS }
        : {
            canAddCar: rawPerms.canAddCar ?? DEFAULT_STAFF_PERMISSIONS.canAddCar,
            canEditCar: rawPerms.canEditCar ?? DEFAULT_STAFF_PERMISSIONS.canEditCar,
            canDeleteCar: rawPerms.canDeleteCar ?? DEFAULT_STAFF_PERMISSIONS.canDeleteCar,
            canEditPrice: rawPerms.canEditPrice ?? DEFAULT_STAFF_PERMISSIONS.canEditPrice,
            canViewAllEnquiries: rawPerms.canViewAllEnquiries ?? DEFAULT_STAFF_PERMISSIONS.canViewAllEnquiries,
            canEditSiteContent: rawPerms.canEditSiteContent ?? DEFAULT_STAFF_PERMISSIONS.canEditSiteContent,
          };

    const staffUser: StoredUser = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      name,
      username,
      email,
      phone,
      role: targetRole,
      staffCode,
      title,
      active: true,
      permissions,
      shortlistedIds: [],
      passwordHash: hashPassword(password),
      createdAt: new Date().toISOString(),
    };

    const created = await store.addUser(staffUser);
    await emitNotification({
      type: 'user',
      title: targetRole === 'staff' ? 'Staff Member Added' : 'Portal Member Added',
      message: `${created.name} (@${username}) onboarded by ${req.authUser!.name}.`,
      actorName: req.authUser!.name,
      targetRole: 'admin',
    });

    res.status(201).json({ user: created });
  });

  // --- Full-Page Edit Control (CMS) ---
  app.put('/api/admin/content', requireAuth, requirePermission('canEditSiteContent'), async (req: AuthenticatedRequest, res) => {
    const incoming = req.body as Partial<SiteContent>;
    const current = store.getSiteContent();

    const heroImageUrl =
      incoming.heroImageUrl && isSafeImageUrl(incoming.heroImageUrl)
        ? incoming.heroImageUrl.trim()
        : current.heroImageUrl;

    const logoUrl =
      incoming.logoUrl && isSafeImageUrl(incoming.logoUrl)
        ? incoming.logoUrl.trim()
        : current.logoUrl;

    const bannerUrl =
      incoming.bannerUrl && isSafeImageUrl(incoming.bannerUrl)
        ? incoming.bannerUrl.trim()
        : current.bannerUrl;

    const updated = await store.updateSiteContent({
      brandName: cleanText(incoming.brandName ?? current.brandName, 80) || current.brandName,
      tagline: cleanText(incoming.tagline ?? current.tagline, 80),
      logoUrl,
      bannerUrl,
      announcementEnabled: incoming.announcementEnabled ?? current.announcementEnabled,
      announcementText: cleanText(incoming.announcementText ?? current.announcementText, 240),
      heroKicker: cleanText(incoming.heroKicker ?? current.heroKicker, 100),
      heroHeadline: cleanText(incoming.heroHeadline ?? current.heroHeadline, 140) || current.heroHeadline,
      heroSubheadline: cleanText(incoming.heroSubheadline ?? current.heroSubheadline, 360),
      heroPrimaryCta: cleanText(incoming.heroPrimaryCta ?? current.heroPrimaryCta, 40) || current.heroPrimaryCta,
      heroSecondaryCta: cleanText(incoming.heroSecondaryCta ?? current.heroSecondaryCta, 40) || current.heroSecondaryCta,
      heroImageUrl,
      trustMetrics: Array.isArray(incoming.trustMetrics)
        ? incoming.trustMetrics.slice(0, 4).map((m) => ({
            value: cleanText(m.value, 30),
            label: cleanText(m.label, 60),
          }))
        : current.trustMetrics,
      catalogTitle: cleanText(incoming.catalogTitle ?? current.catalogTitle, 100),
      catalogSubtitle: cleanText(incoming.catalogSubtitle ?? current.catalogSubtitle, 300),
      storyTitle: cleanText(incoming.storyTitle ?? current.storyTitle, 140),
      storyBody: cleanText(incoming.storyBody ?? current.storyBody, 500),
      storyHighlights: Array.isArray(incoming.storyHighlights)
        ? incoming.storyHighlights.slice(0, 3).map((h) => ({
            title: cleanText(h.title, 80),
            detail: cleanText(h.detail, 240),
          }))
        : current.storyHighlights,
      showroomAddress: cleanText(incoming.showroomAddress ?? current.showroomAddress, 180),
      showroomCity: cleanText(incoming.showroomCity ?? current.showroomCity, 120),
      contactPhone: cleanText(incoming.contactPhone ?? current.contactPhone, 40),
      contactEmail: cleanText(incoming.contactEmail ?? current.contactEmail, 120),
      whatsappNumber: cleanText(incoming.whatsappNumber ?? current.whatsappNumber, 30),
      cardCallNumber: cleanText(incoming.cardCallNumber ?? current.cardCallNumber, 30),
      cardWhatsappNumber: cleanText(incoming.cardWhatsappNumber ?? current.cardWhatsappNumber, 30),
      businessHours: cleanText(incoming.businessHours ?? current.businessHours, 100),
      footerNote: cleanText(incoming.footerNote ?? current.footerNote, 200),
    });

    wsHub.broadcastAll('content:updated', { content: updated });
    await emitNotification({
      type: 'cms',
      title: 'Website Content Updated',
      message: `Full-page storefront copy published by ${req.authUser!.name}.`,
      actorName: req.authUser!.name,
      targetRole: 'all',
    });

    res.json({ content: updated });
  });

  app.post('/api/admin/content/reset', requireAuth, requireRoles(['admin']), async (req: AuthenticatedRequest, res) => {
    const reset = await store.updateSiteContent(DEFAULT_SITE_CONTENT);
    wsHub.broadcastAll('content:updated', { content: reset });
    res.json({ content: reset });
  });

  // --- Website Color & Theme Studio ---
  app.put('/api/admin/theme', requireAuth, requirePermission('canEditSiteContent'), async (req: AuthenticatedRequest, res) => {
    const incoming = req.body as Partial<ThemeColors>;
    const current = store.getThemeColors();

    const updated = await store.updateThemeColors({
      presetId: cleanText(incoming.presetId ?? current.presetId, 40) || 'custom',
      mode: incoming.mode === 'light' || incoming.mode === 'dark' ? incoming.mode : current.mode,
      bg: isHexColor(incoming.bg) ? incoming.bg : current.bg,
      surface: isHexColor(incoming.surface) ? incoming.surface : current.surface,
      surfaceAlt: isHexColor(incoming.surfaceAlt) ? incoming.surfaceAlt : current.surfaceAlt,
      border: isHexColor(incoming.border) ? incoming.border : current.border,
      text: isHexColor(incoming.text) ? incoming.text : current.text,
      muted: isHexColor(incoming.muted) ? incoming.muted : current.muted,
      accent: isHexColor(incoming.accent) ? incoming.accent : current.accent,
      accentBright: isHexColor(incoming.accentBright) ? incoming.accentBright : current.accentBright,
      accentContrast: isHexColor(incoming.accentContrast) ? incoming.accentContrast : current.accentContrast,
    });

    wsHub.broadcastAll('theme:updated', { theme: updated });
    await emitNotification({
      type: 'cms',
      title: 'Website Colors Updated',
      message: `Theme palette "${updated.presetId}" applied live by ${req.authUser!.name}.`,
      actorName: req.authUser!.name,
      targetRole: 'all',
    });

    res.json({ theme: updated });
  });

  app.post('/api/admin/theme/reset', requireAuth, requireRoles(['admin']), async (_req, res) => {
    const reset = await store.updateThemeColors(DEFAULT_THEME_COLORS);
    wsHub.broadcastAll('theme:updated', { theme: reset });
    res.json({ theme: reset });
  });

  // --- Notifications ---
  app.get('/api/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
    const list = store.getNotifications(req.authUser!.role);
    res.json({ notifications: list });
  });

  app.post('/api/notifications/:id/read', requireAuth, async (req: AuthenticatedRequest, res) => {
    await store.markNotificationRead(req.params.id, req.authUser!.id);
    res.json({ ok: true });
  });

  app.post('/api/notifications/read-all', requireAuth, async (req: AuthenticatedRequest, res) => {
    await store.markAllNotificationsRead(req.authUser!.id);
    res.json({ ok: true });
  });

  app.delete('/api/notifications/:id', requireAuth, requireRoles(['admin']), async (req: AuthenticatedRequest, res) => {
    const existing = store.getNotifications('admin').find((n) => n.id === req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Notification not found' });
    }
    await store.deleteNotification(existing.id);
    wsHub.broadcastAll('notification:deleted', { id: existing.id });
    res.json({ deleted: true });
  });

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  // --- Public Car Share Page with WhatsApp/OpenGraph preview ---
  const escapeHtml = (value: string): string =>
    value.replace(/[&<>"']/g, (char) => {
      if (char === '&') return '&amp;';
      if (char === '<') return '&lt;';
      if (char === '>') return '&gt;';
      if (char === '"') return '&quot;';
      return '&#39;';
    });

  const absoluteShareUrl = (req: express.Request, value: string): string => {
    if (!value) return '';
    if (/^https?:\/\//i.test(value)) return value;
    const host = req.get('host') || 'localhost';
    const forwarded = req.get('x-forwarded-proto') || req.protocol || 'http';
    const protocol = forwarded.split(',')[0].trim();
    return `${protocol}://${host}${value.startsWith('/') ? value : `/${value}`}`;
  };

  app.get('/car/:id/image', async (req, res) => {
    const vehicle = store.getVehicleById(req.params.id);
    if (!vehicle) {
      res.status(404).end();
      return;
    }

    const image = await getVehicleShareImage(vehicle);
    if (!image) {
      res.status(404).end();
      return;
    }

    res.setHeader('Content-Type', image.contentType);
    res.setHeader('Content-Length', String(image.buffer.length));
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400');
    res.send(image.buffer);
  });

  app.get('/car/:id', async (req, res) => {
    const vehicle = store.getVehicleById(req.params.id);
    if (!vehicle) {
      res.status(404).type('html').send('<!doctype html><html><head><title>Car not found</title></head><body><h1>Car not found</h1></body></html>');
      return;
    }

    const content = store.getSiteContent();
    const title = `${vehicle.brand} ${vehicle.model} (${vehicle.year}) - ${content.brandName}`;
    const priceLabel = vehicle.price > 0 ? `Price Rs.${vehicle.price.toLocaleString('en-IN')}` : 'Price on request';
    const description = [vehicle.variant, vehicle.fuel, vehicle.trans, `${vehicle.km} km`, priceLabel]
      .filter(Boolean)
      .join(' | ');
    const shareVersion = encodeURIComponent(vehicle.updatedAt || vehicle.date || '');
    const imageUrl = absoluteShareUrl(
      req,
      `/car/${encodeURIComponent(vehicle.id)}/image${shareVersion ? `?v=${shareVersion}` : ''}`
    );
    const pageUrl = absoluteShareUrl(req, `/car/${vehicle.id}`);

    let html = '';
    try {
      const htmlPath =
        process.env.NODE_ENV === 'production'
          ? path.resolve(process.cwd(), 'dist', 'index.html')
          : path.resolve(process.cwd(), 'index.html');
      html = await fs.readFile(htmlPath, 'utf8');
    } catch {
      html = '<!doctype html><html><head></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>';
    }

    const metaTags = [
      `<meta property="og:type" content="website" />`,
      `<meta property="og:title" content="${escapeHtml(title)}" />`,
      `<meta property="og:description" content="${escapeHtml(description)}" />`,
      `<meta property="og:image" content="${escapeHtml(imageUrl)}" />`,
      `<meta property="og:image:type" content="image/jpeg" />`,
      `<meta property="og:image:alt" content="${escapeHtml(`${vehicle.brand} ${vehicle.model} (${vehicle.year})`)}" />`,
      `<meta property="og:url" content="${escapeHtml(pageUrl)}" />`,
      `<meta name="twitter:card" content="summary_large_image" />`,
      `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
      `<meta name="twitter:description" content="${escapeHtml(description)}" />`,
      `<meta name="twitter:image" content="${escapeHtml(imageUrl)}" />`,
    ].join('\n    ');

    html = html
      .replace(/<meta property="og:type"[^>]*>/g, '')
      .replace(/<meta property="og:title"[^>]*>/g, '')
      .replace(/<meta property="og:description"[^>]*>/g, '')
      .replace(/<meta property="og:image"[^>]*>/g, '')
      .replace(/<meta property="og:url"[^>]*>/g, '')
      .replace(/<meta name="twitter:card"[^>]*>/g, '')
      .replace(/<meta name="twitter:title"[^>]*>/g, '')
      .replace(/<meta name="twitter:description"[^>]*>/g, '')
      .replace(/<meta name="twitter:image"[^>]*>/g, '');

    html = html.includes('</head>')
      ? html.replace('</head>', `    ${metaTags}\n  </head>`)
      : `${html.replace('<html', `<html><head>${metaTags}</head>`)}`;

    res.type('html').send(html);
  });

  // --- Vite / Static Serving ---
  if (process.env.VERCEL !== '1') {
    if (process.env.NODE_ENV !== 'production') {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else {
      const distDir = path.resolve(process.cwd(), 'dist');
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }

    const PORT = Number(process.env.PORT) || 3000;
    httpServer.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'EADDRINUSE') {
        console.error(`Port ${PORT} is already in use. Stop the other process or run with a different PORT.`);
        process.exit(1);
      }
      throw err;
    });
    httpServer.listen(PORT, '0.0.0.0', () => {
      console.log(`Server running on http://0.0.0.0:${PORT}`);
    });
  }
}

const bootstrapPromise = bootstrap();

bootstrapPromise.catch((err) => {
  console.error('Failed to start server:', err);
});

export default async function handler(req: any, res: any) {
  try {
    await bootstrapPromise;
    await store.ensureFresh();
    vercelApp(req, res);
  } catch (error) {
    console.error('Vercel handler error:', error);
    res.status(500).json({ error: 'Server initialization failed' });
  }
}
