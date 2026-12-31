import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import nodemailer from 'nodemailer';
import {
  BOGO_MIN_ITEMS_REQUIRED,
  calculateBogoDiscount,
  calculateCouponDiscount,
  computeOfflineOrderTotals,
  computeOrderTotals,
  countCouponEligibleUnits,
  FLAT_SHIPPING_FEE_INR,
  formatCouponOfferLabel,
  FREE_SHIPPING_THRESHOLD_INR,
  getEffectiveStockStatus,
  GST_RATE,
  isCouponOfferConfigured,
  isProductAvailable,
  isStorewideBogoCode,
  isValidBarcodeFormat,
  isValidCouponCodeFormat,
  MAX_BAG_QUANTITY,
  MAX_COUPON_FIXED_AMOUNT,
  MAX_COUPON_PERCENT,
  MAX_DISTRIBUTOR_DISCOUNT_PERCENT,
  normalizeBarcode,
  normalizeCouponCode,
  normalizeCouponDiscountType,
  normalizeCouponDiscountValue,
  normalizeDistributorDiscountPercent,
  normalizeProductImageUrls,
  normalizeStockStatus,
  normalizeStoreOffersConfig,
  PRODUCT_CATEGORIES,
  syncOnlineProductToOfflineProduct,
  type CouponDiscountType,
  type CouponLineItemInput,
  type CouponRecord,
  type CustomerAccountRecord,
  type DeliveryStatusType,
  type DistributorRecord,
  type DistributorStatusType,
  type LoginAuditRecord,
  type OfflineProduct,
  type OrderItem,
  type OrderRecord,
  type PaymentMethodType,
  type PaymentQrConfig,
  type PaymentStatusType,
  type Product,
  type ProductCategory,
  type StockStatusType,
  type StoreOffersConfig,
  type SubcategoryMap,
  type TrackingEvent,
} from './src/shared/catalog.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const firebaseConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf-8')) as {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId?: string;
};

// Ephemeral fallback signing key in memory if no env secret is provided (never hardcoded)
const SERVER_SIGNING_SECRET =
  process.env.PAYMENT_SIGNING_SECRET || crypto.randomBytes(32).toString('hex');

const DATA_DIR = process.env.BLISS_DATA_DIR?.trim()
  ? path.resolve(process.env.BLISS_DATA_DIR.trim())
  : path.resolve(__dirname, '.bliss-data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const ADMIN_AUTH_FILE = path.join(DATA_DIR, 'admin-auth.json');
const OFFLINE_AUTH_FILE = path.join(DATA_DIR, 'offline-auth.json');
const STORE_DATA_FILE = path.join(DATA_DIR, 'store-data.json');
const STORE_DATA_BACKUP_FILE = path.join(DATA_DIR, 'store-data.backup.json');
const MAX_PRODUCT_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB limit

interface StoredAdminAuth {
  username: string;
  salt: string;
  hash: string;
  createdAt: string;
}

interface ContactInquiryRecord {
  id: string;
  name: string;
  phone: string;
  email: string;
  message: string;
  recipientEmail: string;
  emailed: boolean;
  createdAt: string;
}

const KYC_MEDIA_DIR = path.join(DATA_DIR, 'kyc-media');

interface StoredCatalogAndOrders {
  catalogInitialized: boolean;
  lastOrderNumber?: number;
  lastDistributorNumber?: number;
  orderSequenceByYear?: Record<string, number>;
  invoiceSequenceByYear?: Record<string, number>;
  categories?: string[];
  subcategories?: SubcategoryMap;
  products: Product[];
  offlineProducts?: OfflineProduct[];
  orders: OrderRecord[];
  customers?: CustomerAccountRecord[];
  distributors?: DistributorRecord[];
  loginEvents?: LoginAuditRecord[];
  contactInquiries?: ContactInquiryRecord[];
  paymentQrConfig?: PaymentQrConfig;
  storeOffers?: StoreOffersConfig;
  coupons?: CouponRecord[];
}

const DEFAULT_PAYMENT_QR_CONFIG: PaymentQrConfig = {
  enabled: false,
  qrImageUrl: '',
  upiId: '',
  merchantName: 'Bliss',
  instructions:
    'Scan this PhonePe / UPI QR code using PhonePe, Google Pay, or Paytm, pay the exact total amount, and enter your 12-digit UTR / Transaction ID below. Your order will be verified manually by our team.',
};

function normalizePaymentQrConfig(raw?: Partial<PaymentQrConfig> | null): PaymentQrConfig {
  const cleanInstructions =
    typeof raw?.instructions === 'string' && raw.instructions.trim().length > 0
      ? raw.instructions.trim().slice(0, 400)
      : DEFAULT_PAYMENT_QR_CONFIG.instructions;
  const cleanMerchant =
    typeof raw?.merchantName === 'string' && raw.merchantName.trim().length > 0
      ? raw.merchantName.trim().slice(0, 80)
      : DEFAULT_PAYMENT_QR_CONFIG.merchantName;
  const cleanUpi = typeof raw?.upiId === 'string' ? raw.upiId.trim().slice(0, 100) : '';
  const cleanImage =
    typeof raw?.qrImageUrl === 'string'
      ? raw.qrImageUrl.trim().slice(0, 1500)
      : DEFAULT_PAYMENT_QR_CONFIG.qrImageUrl;
  const safeImage =
    cleanImage === '/assets/phonepe-qr.png'
      ? ''
      : isSafeImagePathOrUrl(cleanImage)
        ? cleanImage
        : '';
  return {
    enabled: false,
    qrImageUrl: safeImage,
    upiId: cleanUpi,
    merchantName: cleanMerchant,
    instructions: cleanInstructions,
    ...(typeof raw?.updatedAt === 'string' && raw.updatedAt ? { updatedAt: raw.updatedAt } : {}),
  };
}

function normalizeTaxonomyLabel(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ').slice(0, 48) : '';
}

function mergeCategories(
  savedCategories?: string[],
  products?: Product[],
  seedDefaultsWhenUnset = true
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  const addUnique = (raw: string | undefined) => {
    const clean = normalizeTaxonomyLabel(raw);
    if (clean.length < 2) return;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(clean);
    }
  };
  if (Array.isArray(savedCategories)) {
    for (const cat of savedCategories) addUnique(cat);
  } else if (seedDefaultsWhenUnset) {
    for (const cat of PRODUCT_CATEGORIES) addUnique(cat);
  }
  if (Array.isArray(products)) {
    for (const prod of products) addUnique(prod.category);
  }
  return result;
}

function mergeSubcategories(
  savedSubcategories: SubcategoryMap | undefined,
  categories: string[],
  products?: Product[]
): SubcategoryMap {
  const canonicalCategoryByLower = new Map<string, string>();
  for (const cat of categories) {
    const clean = normalizeTaxonomyLabel(cat);
    if (clean.length >= 2) {
      canonicalCategoryByLower.set(clean.toLowerCase(), clean);
    }
  }

  const result: SubcategoryMap = {};
  const seenByCat = new Map<string, Set<string>>();

  const addSub = (rawCat: string | undefined, rawSub: string | undefined) => {
    const cleanCat = normalizeTaxonomyLabel(rawCat);
    const cleanSub = normalizeTaxonomyLabel(rawSub);
    if (cleanCat.length < 2 || cleanSub.length < 2) return;
    const canonicalCat = canonicalCategoryByLower.get(cleanCat.toLowerCase());
    if (!canonicalCat) return;
    if (!seenByCat.has(canonicalCat)) {
      seenByCat.set(canonicalCat, new Set());
      result[canonicalCat] = [];
    }
    const subKey = cleanSub.toLowerCase();
    const seen = seenByCat.get(canonicalCat)!;
    if (!seen.has(subKey)) {
      seen.add(subKey);
      result[canonicalCat].push(cleanSub);
    }
  };

  if (savedSubcategories && typeof savedSubcategories === 'object') {
    for (const [catName, list] of Object.entries(savedSubcategories)) {
      if (!Array.isArray(list)) continue;
      for (const subName of list) {
        addSub(catName, typeof subName === 'string' ? subName : '');
      }
    }
  }

  if (Array.isArray(products)) {
    for (const prod of products) {
      if (prod.subcategory) {
        addSub(prod.category, prod.subcategory);
      }
    }
  }

  return result;
}

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function writeJsonAtomic(filePath: string, data: unknown) {
  ensureDataDir();
  const tmpPath = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function readAdminAuthFile(): StoredAdminAuth | null {
  try {
    if (!fs.existsSync(ADMIN_AUTH_FILE)) return null;
    const raw = JSON.parse(fs.readFileSync(ADMIN_AUTH_FILE, 'utf8')) as Partial<StoredAdminAuth>;
    if (
      typeof raw.username === 'string' &&
      raw.username.length > 0 &&
      typeof raw.salt === 'string' &&
      raw.salt.length >= 16 &&
      typeof raw.hash === 'string' &&
      raw.hash.length >= 64
    ) {
      return {
        username: raw.username,
        salt: raw.salt,
        hash: raw.hash,
        createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function isEnvAdminConfigured(): boolean {
  const user = process.env.ADMIN_USERNAME?.trim();
  const pass = process.env.ADMIN_PASSWORD?.trim();
  return Boolean(user && pass && pass.length > 0);
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const digestB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function hashPasswordScrypt(password: string, saltHex: string): string {
  return crypto.scryptSync(password, saltHex, 64).toString('hex');
}

function verifyPasswordScrypt(password: string, saltHex: string, storedHashHex: string): boolean {
  try {
    const derived = crypto.scryptSync(password, saltHex, 64);
    const stored = Buffer.from(storedHashHex, 'hex');
    if (derived.length !== stored.length) return false;
    return crypto.timingSafeEqual(derived, stored);
  } catch {
    return false;
  }
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function issueAdminBearerToken(username: string): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = {
    sub: 'store-admin',
    username,
    iat: nowSec,
    exp: nowSec + 8 * 3600,
  };
  const payloadB64 = base64UrlEncode(JSON.stringify(payload));
  const sig = crypto.createHmac('sha256', SERVER_SIGNING_SECRET).update(payloadB64).digest();
  return `${payloadB64}.${base64UrlEncode(sig)}`;
}

function verifyAdminBearerToken(token: string): { username: string } | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payloadB64, sigB64] = parts;
    if (!payloadB64 || !sigB64) return null;
    const expectedSig = crypto
      .createHmac('sha256', SERVER_SIGNING_SECRET)
      .update(payloadB64)
      .digest();
    const providedSig = base64UrlDecode(sigB64);
    if (expectedSig.length !== providedSig.length) return null;
    if (!crypto.timingSafeEqual(expectedSig, providedSig)) return null;

    const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8')) as {
      sub?: string;
      username?: string;
      exp?: number;
    };
    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.sub !== 'store-admin' || !payload.username || !payload.exp || payload.exp <= nowSec) {
      return null;
    }
    return { username: payload.username };
  } catch {
    return null;
  }
}

interface AdminRequest extends Request {
  adminUser?: { username: string };
}

function extractAdminSession(req: Request): { username: string } | null {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  return verifyAdminBearerToken(token);
}

function requireAdmin(req: AdminRequest, res: Response, next: NextFunction) {
  const session = extractAdminSession(req);
  if (!session) {
    res.status(401).json({ error: 'Store admin sign-in required' });
    return;
  }
  req.adminUser = session;
  next();
}

const adminLoginAttempts = new Map<string, { count: number; resetAt: number }>();

function checkAdminLoginRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = adminLoginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    return true;
  }
  return entry.count < 10;
}

function recordAdminLoginFailure(ip: string) {
  const now = Date.now();
  const entry = adminLoginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    adminLoginAttempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
  } else {
    entry.count += 1;
  }
}

function clearAdminLoginFailures(ip: string) {
  adminLoginAttempts.delete(ip);
}

// Offline Store Employee POS Authentication (strictly separate from Store Admin)
const DEFAULT_OFFLINE_CASHIER_AUTH: StoredAdminAuth = {
  username: '2026@PMCoffline',
  salt: 'f49c8e12a7b3094d551e8a2c709f3b14',
  hash: '25eff81d58e59d77b4104353966d29cb8ae7e07bb49fb4efdea1085dad9c3103a4d8543ae769515e3c42956cc95940fb047df59c04261591fcc9ef992f541097',
  createdAt: '2026-01-01T00:00:00.000Z',
};

function isEnvOfflinePosConfigured(): boolean {
  const user = process.env.OFFLINE_POS_USERNAME?.trim();
  const pass = process.env.OFFLINE_POS_PASSWORD?.trim();
  return Boolean(user && pass && pass.length > 0);
}

function readOfflineAuthFile(): StoredAdminAuth | null {
  try {
    if (!fs.existsSync(OFFLINE_AUTH_FILE)) return null;
    const raw = JSON.parse(fs.readFileSync(OFFLINE_AUTH_FILE, 'utf8')) as Partial<StoredAdminAuth>;
    if (
      typeof raw.username === 'string' &&
      raw.username.trim().length > 0 &&
      typeof raw.salt === 'string' &&
      raw.salt.length >= 16 &&
      typeof raw.hash === 'string' &&
      raw.hash.length >= 64
    ) {
      return {
        username: raw.username.trim(),
        salt: raw.salt,
        hash: raw.hash,
        createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function issueOfflineCashierToken(username: string): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = {
    sub: 'offline-cashier',
    username,
    iat: nowSec,
    exp: nowSec + 12 * 3600,
  };
  const payloadB64 = base64UrlEncode(JSON.stringify(payload));
  const sig = crypto.createHmac('sha256', SERVER_SIGNING_SECRET).update(payloadB64).digest();
  return `${payloadB64}.${base64UrlEncode(sig)}`;
}

function verifyOfflineCashierToken(token: string): { username: string } | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payloadB64, sigB64] = parts;
    if (!payloadB64 || !sigB64) return null;
    const expectedSig = crypto
      .createHmac('sha256', SERVER_SIGNING_SECRET)
      .update(payloadB64)
      .digest();
    const providedSig = base64UrlDecode(sigB64);
    if (expectedSig.length !== providedSig.length) return null;
    if (!crypto.timingSafeEqual(expectedSig, providedSig)) return null;

    const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8')) as {
      sub?: string;
      username?: string;
      exp?: number;
    };
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      payload.sub !== 'offline-cashier' ||
      !payload.username ||
      !payload.exp ||
      payload.exp <= nowSec
    ) {
      return null;
    }
    return { username: payload.username };
  } catch {
    return null;
  }
}

interface OfflineCashierRequest extends Request {
  cashierUser?: { username: string };
}

function requireOfflineCashier(req: OfflineCashierRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Offline store employee login required' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const session = token ? verifyOfflineCashierToken(token) : null;
  if (!session) {
    res.status(401).json({ error: 'Offline store session invalid or expired' });
    return;
  }
  req.cashierUser = session;
  next();
}

const offlineLoginAttempts = new Map<string, { count: number; resetAt: number }>();

function checkOfflineLoginRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = offlineLoginAttempts.get(ip);
  if (!entry || now > entry.resetAt) return true;
  return entry.count < 15;
}

function recordOfflineLoginFailure(ip: string) {
  const now = Date.now();
  const entry = offlineLoginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    offlineLoginAttempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
  } else {
    entry.count += 1;
  }
}

function clearOfflineLoginFailures(ip: string) {
  offlineLoginAttempts.delete(ip);
}

function normalizeLegacyProductNumbers(items: Product[]): {
  products: Product[];
  changed: boolean;
} {
  let changed = false;
  const used = new Set<number>();
  for (const p of items) {
    const raw = (p.sku || '').trim();
    if (/^\d+$/.test(raw)) {
      used.add(Number.parseInt(raw, 10));
    }
  }
  const legacyMap: Record<string, string> = {
    'BL-CAP-001': '01',
    'BL-CAP-002': '02',
    'BL-CAP-003': '03',
  };
  let nextNum = 1;
  const normalized = items.map((p) => {
    const raw = (p.sku || '').trim();
    if (!raw || raw === 'BL-ITEM' || /^BL-CAP-\d+$/i.test(raw)) {
      const mapped = legacyMap[raw.toUpperCase()];
      if (mapped && !used.has(Number.parseInt(mapped, 10))) {
        used.add(Number.parseInt(mapped, 10));
        changed = true;
        return { ...p, sku: mapped };
      }
      while (used.has(nextNum)) nextNum += 1;
      used.add(nextNum);
      changed = true;
      return { ...p, sku: String(nextNum).padStart(2, '0') };
    }
    return p;
  });

  return { products: normalized, changed };
}

function getInvoiceYearMonth(dateIso?: string): { year: string; month: string } {
  const parsed = dateIso ? new Date(dateIso) : new Date();
  const safeDate = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(safeDate);
  const year = parts.find((p) => p.type === 'year')?.value || String(safeDate.getUTCFullYear());
  const month =
    parts.find((p) => p.type === 'month')?.value || String(safeDate.getUTCMonth() + 1).padStart(2, '0');
  return { year, month };
}

function getStoreDayKey(dateIso?: string): string {
  const parsed = dateIso ? new Date(dateIso) : new Date();
  const safeDate = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(safeDate);
}

function isYearlyInvoiceFormat(inv?: string): boolean {
  return typeof inv === 'string' && /^INV\d{4}\d{2}\d{3,}$/.test(inv.trim().toUpperCase());
}

function parseYearlyInvoiceParts(inv?: string): { year: string; month?: string; seq: number } | null {
  if (typeof inv !== 'string') return null;
  const trimmed = inv.trim().toUpperCase();
  const compactMatch = /^INV(\d{4})(\d{2})(\d{3,})$/.exec(trimmed);
  if (compactMatch) {
    const seq = Number.parseInt(compactMatch[3], 10);
    if (!Number.isFinite(seq) || seq < 1) return null;
    return { year: compactMatch[1], month: compactMatch[2], seq };
  }
  const legacyMatch = /^INV-(\d{4})-(\d{2})-(\d+)$/.exec(trimmed);
  if (!legacyMatch) return null;
  const seq = Number.parseInt(legacyMatch[3], 10);
  if (!Number.isFinite(seq) || seq < 1) return null;
  return { year: legacyMatch[1], month: legacyMatch[2], seq };
}

function generateNextYearlyInvoiceNumber(store: StoredCatalogAndOrders, dateIso?: string): string {
  const { year, month } = getInvoiceYearMonth(dateIso);
  const seqMap = store.invoiceSequenceByYear || {};
  let maxSeq =
    typeof seqMap[year] === 'number' && Number.isFinite(seqMap[year])
      ? Math.max(0, Math.floor(seqMap[year]))
      : 0;
  for (const ord of store.orders) {
    const parsed = parseYearlyInvoiceParts(ord.invoiceNumber);
    if (parsed && parsed.year === year && parsed.seq > maxSeq) {
      maxSeq = parsed.seq;
    }
  }
  const nextSeq = maxSeq + 1;
  store.invoiceSequenceByYear = {
    ...seqMap,
    [year]: nextSeq,
  };
  return `INV${year}${month}${String(nextSeq).padStart(3, '0')}`;
}

function parseStoreDataPayload(
  parsed: Partial<StoredCatalogAndOrders>
): { data: StoredCatalogAndOrders; needsRewrite: boolean } {
  const rawProducts = Array.isArray(parsed.products) ? parsed.products : [];
  const { products: normalizedProducts, changed } = normalizeLegacyProductNumbers(rawProducts);
  const rawOrders = Array.isArray(parsed.orders) ? parsed.orders : [];
  const seqByYear: Record<string, number> = {};
  if (parsed.invoiceSequenceByYear && typeof parsed.invoiceSequenceByYear === 'object') {
    for (const [yr, val] of Object.entries(parsed.invoiceSequenceByYear)) {
      if (/^\d{4}$/.test(yr) && typeof val === 'number' && Number.isFinite(val) && val >= 0) {
        seqByYear[yr] = Math.floor(val);
      }
    }
  }

  const orderSeqByYear: Record<string, number> = {};
  if (parsed.orderSequenceByYear && typeof parsed.orderSequenceByYear === 'object') {
    for (const [yr, val] of Object.entries(parsed.orderSequenceByYear)) {
      if (/^\d{4}$/.test(yr) && typeof val === 'number' && Number.isFinite(val) && val >= 0) {
        orderSeqByYear[yr] = Math.floor(val);
      }
    }
  }

  let maxNumericOrderSeq =
    typeof parsed.lastOrderNumber === 'number' && Number.isFinite(parsed.lastOrderNumber)
      ? Math.max(0, Math.floor(parsed.lastOrderNumber))
      : 0;

  let ordersNormalized = false;
  const workingOrders: OrderRecord[] = rawOrders.map((ord) => {
    const cleanOrd = (ord.orderNumber || '').trim();
    if (/^\d+$/.test(cleanOrd)) {
      maxNumericOrderSeq = Math.max(maxNumericOrderSeq, Number.parseInt(cleanOrd, 10));
    }
    if (ord.paymentStatus !== 'verified') {
      if ((ord.invoiceNumber || '') !== '') {
        ordersNormalized = true;
        return { ...ord, invoiceNumber: '' };
      }
      return ord;
    }
    const invParts = parseYearlyInvoiceParts(ord.invoiceNumber);
    if (invParts) {
      seqByYear[invParts.year] = Math.max(seqByYear[invParts.year] || 0, invParts.seq);
      if (!isYearlyInvoiceFormat(ord.invoiceNumber) && invParts.month) {
        ordersNormalized = true;
        return {
          ...ord,
          invoiceNumber: `INV${invParts.year}${invParts.month}${String(invParts.seq).padStart(3, '0')}`,
        };
      }
    }
    return ord;
  });

  // Migrate any legacy verified orders chronologically into INVYYYYMM001 format
  const legacyIndices = workingOrders
    .map((ord, index) => ({ ord, index }))
    .filter(({ ord }) => ord.paymentStatus === 'verified' && !isYearlyInvoiceFormat(ord.invoiceNumber))
    .sort((a, b) => {
      const tA = typeof a.ord.createdAt === 'string' ? Date.parse(a.ord.createdAt) || 0 : 0;
      const tB = typeof b.ord.createdAt === 'string' ? Date.parse(b.ord.createdAt) || 0 : 0;
      return tA - tB;
    });

  for (const { ord, index } of legacyIndices) {
    const refDate =
      ord.paymentVerification?.verifiedAtIso ||
      (typeof ord.createdAt === 'string' ? ord.createdAt : undefined);
    const { year, month } = getInvoiceYearMonth(refDate);
    const nextSeq = (seqByYear[year] || 0) + 1;
    seqByYear[year] = nextSeq;
    workingOrders[index] = {
      ...ord,
      invoiceNumber: `INV${year}${month}${String(nextSeq).padStart(3, '0')}`,
    };
    ordersNormalized = true;
  }

  const mergedCategories = mergeCategories(parsed.categories, normalizedProducts);
  const mergedSubcategories = mergeSubcategories(
    parsed.subcategories,
    mergedCategories,
    normalizedProducts
  );

  const data: StoredCatalogAndOrders = {
    catalogInitialized: true,
    lastOrderNumber: maxNumericOrderSeq,
    lastDistributorNumber:
      typeof parsed.lastDistributorNumber === 'number' && Number.isFinite(parsed.lastDistributorNumber)
        ? Math.max(0, Math.floor(parsed.lastDistributorNumber))
        : 0,
    orderSequenceByYear: orderSeqByYear,
    invoiceSequenceByYear: seqByYear,
    categories: mergedCategories,
    subcategories: mergedSubcategories,
    products: normalizedProducts,
    offlineProducts: Array.isArray(parsed.offlineProducts)
      ? parsed.offlineProducts
          .map((item) => normalizeOfflineProductRecord(item))
          .filter((item): item is OfflineProduct => item !== null)
      : [],
    orders: workingOrders,
    customers: Array.isArray(parsed.customers) ? parsed.customers : [],
    distributors: Array.isArray(parsed.distributors)
      ? parsed.distributors.map((d) => ({
          ...d,
          discountPercent: normalizeDistributorDiscountPercent(d.discountPercent),
        }))
      : [],
    loginEvents: Array.isArray(parsed.loginEvents) ? parsed.loginEvents : [],
    contactInquiries: Array.isArray(parsed.contactInquiries) ? parsed.contactInquiries : [],
    paymentQrConfig: normalizePaymentQrConfig(parsed.paymentQrConfig),
    storeOffers: normalizeStoreOffersConfig(parsed.storeOffers),
    coupons: Array.isArray(parsed.coupons)
      ? parsed.coupons
          .map((c) => normalizeCouponRecord(c))
          .filter((c): c is CouponRecord => c !== null)
      : [],
  };

  return {
    data,
    needsRewrite: changed || ordersNormalized || parsed.catalogInitialized !== true,
  };
}

function loadStoreDataFromDisk(): StoredCatalogAndOrders {
  for (const candidateFile of [STORE_DATA_FILE, STORE_DATA_BACKUP_FILE]) {
    try {
      if (!fs.existsSync(candidateFile)) continue;
      const parsed = JSON.parse(
        fs.readFileSync(candidateFile, 'utf8')
      ) as Partial<StoredCatalogAndOrders>;
      if (!parsed || typeof parsed !== 'object') continue;
      const { data, needsRewrite } = parseStoreDataPayload(parsed);
      if (needsRewrite || candidateFile === STORE_DATA_BACKUP_FILE) {
        saveStoreDataToDisk(data);
      }
      return data;
    } catch {
      // Try backup file or empty initialization below
    }
  }

  const emptyStore: StoredCatalogAndOrders = {
    catalogInitialized: true,
    lastOrderNumber: 0,
    lastDistributorNumber: 0,
    orderSequenceByYear: {},
    invoiceSequenceByYear: {},
    categories: [...PRODUCT_CATEGORIES],
    subcategories: {},
    products: [],
    offlineProducts: [],
    orders: [],
    customers: [],
    distributors: [],
    loginEvents: [],
    contactInquiries: [],
    paymentQrConfig: { ...DEFAULT_PAYMENT_QR_CONFIG },
    storeOffers: { bogoActive: false },
    coupons: [],
  };
  saveStoreDataToDisk(emptyStore);
  return emptyStore;
}

function saveStoreDataToDisk(data: StoredCatalogAndOrders) {
  writeJsonAtomic(STORE_DATA_FILE, data);
  writeJsonAtomic(STORE_DATA_BACKUP_FILE, data);
}

function isSafeImagePathOrUrl(val: string): boolean {
  if (!val) return true;
  const trimmed = val.trim();
  if (trimmed.length > 1500) return false;
  if (/^bliss-vessel:(bottle|capsule|jar):[a-z]+$/.test(trimmed)) return true;
  if (trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

let storeMutationQueue: Promise<void> = Promise.resolve();

function withStoreLock<T>(task: (store: StoredCatalogAndOrders) => Promise<T> | T): Promise<T> {
  const next = storeMutationQueue.then(async () => {
    const store = loadStoreDataFromDisk();
    return task(store);
  });
  storeMutationQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

async function ensureStoreDataLoaded(): Promise<StoredCatalogAndOrders> {
  await storeMutationQueue;
  return loadStoreDataFromDisk();
}

interface AuthenticatedUser {
  uid: string;
  email: string;
  name: string;
  authProvider: string;
  emailVerified: boolean;
  rawToken: string;
}

interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

// Cache Google's Firebase public certificates for RS256 ID token verification
let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < certsExpiresAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('Unable to fetch Firebase public keys');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedCerts = (await resp.json()) as Record<string, string>;
  certsExpiresAt = now + maxAgeSec * 1000;
  return cachedCerts;
}

function base64UrlDecode(segment: string): Buffer {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

async function verifyFirebaseIdToken(token: string): Promise<AuthenticatedUser> {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed token');
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(base64UrlDecode(headerB64).toString('utf-8')) as {
    alg?: string;
    kid?: string;
  };
  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Invalid token algorithm or key ID');
  }

  const certs = await getFirebasePublicCerts();
  const cert = certs[header.kid];
  if (!cert) {
    throw new Error('Unknown signing key');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const signatureValid = verifier.verify(cert, base64UrlDecode(sigB64));
  if (!signatureValid) {
    throw new Error('Invalid token signature');
  }

  const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf-8')) as {
    iss?: string;
    aud?: string;
    exp?: number;
    iat?: number;
    sub?: string;
    email?: string;
    name?: string;
    email_verified?: boolean;
    firebase?: { sign_in_provider?: string };
  };

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${firebaseConfig.projectId}`;
  if (payload.iss !== expectedIssuer || payload.aud !== firebaseConfig.projectId) {
    throw new Error('Token project mismatch');
  }
  if (!payload.exp || payload.exp <= nowSec) {
    throw new Error('Token expired');
  }
  if (!payload.iat || payload.iat > nowSec + 300) {
    throw new Error('Token issued in the future');
  }
  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error('Missing subject');
  }

  return {
    uid: payload.sub,
    email: payload.email || '',
    name: typeof payload.name === 'string' ? payload.name.trim() : '',
    authProvider: formatAuthProviderLabel(payload.firebase?.sign_in_provider),
    emailVerified: Boolean(payload.email_verified),
    rawToken: token,
  };
}

function formatAuthProviderLabel(provider?: string): string {
  const clean = (provider || '').trim().toLowerCase();
  if (clean === 'google.com') return 'Google';
  if (clean === 'password') return 'Email & Password';
  if (clean === 'phone') return 'Phone';
  return clean ? clean.replace(/\.com$/i, '') : 'Email & Password';
}

async function requireSignedIn(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const token = authHeader.slice(7).trim();
    if (!token) {
      res.status(401).json({ error: 'Missing bearer token' });
      return;
    }
    req.user = await verifyFirebaseIdToken(token);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token' });
  }
}

async function optionalAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader) {
      next();
      return;
    }
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Invalid authorization header' });
      return;
    }
    const token = authHeader.slice(7).trim();
    if (!token) {
      next();
      return;
    }
    const user = await verifyFirebaseIdToken(token);
    if (!user.emailVerified) {
      res.status(403).json({ error: 'Verified email required for signed-in checkout' });
      return;
    }
    req.user = user;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token' });
  }
}

async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const token = authHeader.slice(7).trim();
    if (!token) {
      res.status(401).json({ error: 'Missing bearer token' });
      return;
    }
    const user = await verifyFirebaseIdToken(token);
    if (!user.emailVerified) {
      res.status(403).json({ error: 'Verified email required to place or verify orders' });
      return;
    }
    req.user = user;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token' });
  }
}

type FirestoreRestValue = {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  arrayValue?: { values?: FirestoreRestValue[] };
  mapValue?: { fields?: Record<string, FirestoreRestValue> };
};

function decodeFirestoreRestValue(val: FirestoreRestValue | undefined): unknown {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return val.stringValue ?? '';
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('arrayValue' in val) {
    return (val.arrayValue?.values || []).map((v) => decodeFirestoreRestValue(v));
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    const fields = val.mapValue?.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreRestValue(v);
    }
    return out;
  }
  return undefined;
}

function mapFirestoreRestProductDoc(docName: string, fields: Record<string, FirestoreRestValue>): Product {
  const raw: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    raw[k] = decodeFirestoreRestValue(v);
  }
  const id = docName.split('/').pop() || '';
  const stockStatus: StockStatusType = normalizeStockStatus(raw.stockStatus);
  const sub = typeof raw.subcategory === 'string' ? raw.subcategory.trim() : '';
  return {
    id,
    sku: typeof raw.sku === 'string' ? raw.sku : '01',
    name: typeof raw.name === 'string' ? raw.name : 'Unnamed Product',
    category: typeof raw.category === 'string' ? raw.category : '',
    ...(sub ? { subcategory: sub } : {}),
    origin: typeof raw.origin === 'string' ? raw.origin : 'India',
    description: typeof raw.description === 'string' ? raw.description : '',
    longDescription: typeof raw.longDescription === 'string' ? raw.longDescription : '',
    keyBenefits: typeof raw.keyBenefits === 'string' ? raw.keyBenefits : '',
    whyChoose: typeof raw.whyChoose === 'string' ? raw.whyChoose : '',
    howToUse: typeof raw.howToUse === 'string' ? raw.howToUse : '',
    productDetails: typeof raw.productDetails === 'string' ? raw.productDetails : '',
    unitLabel: typeof raw.unitLabel === 'string' ? raw.unitLabel : 'Standard Pack',
    certifications: typeof raw.certifications === 'string' ? raw.certifications : '100% Natural',
    price: typeof raw.price === 'number' ? raw.price : 0,
    stock: typeof raw.stock === 'number' ? raw.stock : 0,
    stockStatus,
    imageUrl: typeof raw.imageUrl === 'string' ? raw.imageUrl : '',
    imageUrls: normalizeProductImageUrls(raw.imageUrl, raw.imageUrls),
    isActive: typeof raw.isActive === 'boolean' ? raw.isActive : true,
  };
}

async function fetchFirestoreProductById(productId: string): Promise<Product | null> {
  try {
    const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      firebaseConfig.projectId
    )}/databases/${encodeURIComponent(dbId)}/documents/products/${encodeURIComponent(
      productId
    )}?key=${encodeURIComponent(firebaseConfig.apiKey)}`;
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const docData = (await resp.json()) as {
      name?: string;
      fields?: Record<string, FirestoreRestValue>;
    };
    if (!docData?.name || !docData?.fields) return null;
    const prod = mapFirestoreRestProductDoc(docData.name, docData.fields);
    return prod.isActive ? prod : null;
  } catch {
    return null;
  }
}

async function fetchFirestorePublicCatalog(): Promise<{
  products: Product[];
  categories: string[];
  subcategories: SubcategoryMap;
  hasCloudData: boolean;
}> {
  const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId
  )}/databases/${encodeURIComponent(dbId)}/documents`;

  let cloudCategories: string[] = [];
  let cloudSubcategories: SubcategoryMap = {};
  let hasTaxonomyDoc = false;
  const cloudProducts: Product[] = [];

  try {
    const [taxResp, prodResp] = await Promise.all([
      fetch(`${baseUrl}/catalogConfig/taxonomy?key=${encodeURIComponent(firebaseConfig.apiKey)}`),
      fetch(`${baseUrl}:runQuery?key=${encodeURIComponent(firebaseConfig.apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: 'products' }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'isActive' },
                op: 'EQUAL',
                value: { booleanValue: true },
              },
            },
            limit: 200,
          },
        }),
      }),
    ]);

    if (taxResp.ok) {
      const taxJson = (await taxResp.json()) as {
        fields?: Record<string, FirestoreRestValue>;
      };
      if (taxJson.fields) {
        hasTaxonomyDoc = true;
        const decodedCats = decodeFirestoreRestValue(taxJson.fields.categories);
        const decodedSubs = decodeFirestoreRestValue(taxJson.fields.subcategories);
        if (Array.isArray(decodedCats)) {
          cloudCategories = decodedCats.map((c) => normalizeTaxonomyLabel(c)).filter(Boolean);
        }
        if (decodedSubs && typeof decodedSubs === 'object') {
          cloudSubcategories = decodedSubs as SubcategoryMap;
        }
      }
    }

    if (prodResp.ok) {
      const rows = (await prodResp.json()) as Array<{
        document?: { name?: string; fields?: Record<string, FirestoreRestValue> };
      }>;
      if (Array.isArray(rows)) {
        for (const row of rows) {
          if (row.document?.name && row.document.fields) {
            cloudProducts.push(
              mapFirestoreRestProductDoc(row.document.name, row.document.fields)
            );
          }
        }
      }
    }
  } catch {
    return { products: [], categories: [], subcategories: {}, hasCloudData: false };
  }

  const hasCloudData = hasTaxonomyDoc || cloudProducts.length > 0;
  const mergedCats = mergeCategories(cloudCategories, cloudProducts);
  const mergedSubs = mergeSubcategories(cloudSubcategories, mergedCats, cloudProducts);
  cloudProducts.sort((a, b) => a.sku.localeCompare(b.sku) || a.name.localeCompare(b.name));
  return {
    products: cloudProducts,
    categories: mergedCats,
    subcategories: mergedSubs,
    hasCloudData,
  };
}

async function fetchAuthoritativeProduct(productId: string): Promise<Product | null> {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(productId)) {
    return null;
  }
  const cloudMatch = await fetchFirestoreProductById(productId);
  if (cloudMatch) return cloudMatch;
  const store = await ensureStoreDataLoaded();
  const match = store.products.find((p) => p.id === productId && p.isActive);
  if (match) return match;
  return null;
}

async function fetchFirestorePaymentConfig(): Promise<PaymentQrConfig | null> {
  try {
    const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      firebaseConfig.projectId
    )}/databases/${encodeURIComponent(dbId)}/documents/catalogConfig/payment?key=${encodeURIComponent(
      firebaseConfig.apiKey
    )}`;
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const docJson = (await resp.json()) as {
      fields?: Record<string, FirestoreRestValue>;
    };
    if (!docJson?.fields) return null;
    const decoded: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(docJson.fields)) {
      decoded[k] = decodeFirestoreRestValue(v);
    }
    return normalizePaymentQrConfig(decoded as Partial<PaymentQrConfig>);
  } catch {
    return null;
  }
}

async function fetchFirestoreStoreOffers(): Promise<StoreOffersConfig | null> {
  try {
    const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      firebaseConfig.projectId
    )}/databases/${encodeURIComponent(dbId)}/documents/catalogConfig/offers?key=${encodeURIComponent(
      firebaseConfig.apiKey
    )}`;
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const docJson = (await resp.json()) as {
      fields?: Record<string, FirestoreRestValue>;
    };
    if (!docJson?.fields) return null;
    const decoded: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(docJson.fields)) {
      decoded[k] = decodeFirestoreRestValue(v);
    }
    return normalizeStoreOffersConfig(decoded as Partial<StoreOffersConfig>);
  } catch {
    return null;
  }
}

async function fetchAuthoritativeStoreOffers(): Promise<StoreOffersConfig> {
  const [cloudOffers, store] = await Promise.all([
    fetchFirestoreStoreOffers(),
    ensureStoreDataLoaded(),
  ]);
  return cloudOffers ? cloudOffers : normalizeStoreOffersConfig(store.storeOffers);
}

function normalizeCouponRecord(raw: unknown): CouponRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const code = normalizeCouponCode(obj.code);
  if (!isValidCouponCodeFormat(code)) return null;
  const discountType = normalizeCouponDiscountType(obj.discountType);
  const discountValue = normalizeCouponDiscountValue(discountType, obj.discountValue);
  if (discountType !== 'bogo' && discountValue <= 0) return null;
  const description =
    typeof obj.description === 'string' ? obj.description.trim().slice(0, 120) : '';
  const nowIso = new Date().toISOString();
  return {
    code,
    discountType,
    discountValue,
    description,
    isActive: Boolean(obj.isActive),
    createdAt: typeof obj.createdAt === 'string' && obj.createdAt ? obj.createdAt : nowIso,
    updatedAt: typeof obj.updatedAt === 'string' && obj.updatedAt ? obj.updatedAt : nowIso,
  };
}

async function fetchFirestoreCouponByCode(rawCode: string): Promise<CouponRecord | null> {
  const code = normalizeCouponCode(rawCode);
  if (!isValidCouponCodeFormat(code)) return null;
  try {
    const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      firebaseConfig.projectId
    )}/databases/${encodeURIComponent(dbId)}/documents/coupons/${encodeURIComponent(
      code
    )}?key=${encodeURIComponent(firebaseConfig.apiKey)}`;
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const docJson = (await resp.json()) as {
      fields?: Record<string, FirestoreRestValue>;
    };
    if (!docJson?.fields) return null;
    const decoded: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(docJson.fields)) {
      decoded[k] = decodeFirestoreRestValue(v);
    }
    return normalizeCouponRecord({ ...decoded, code });
  } catch {
    return null;
  }
}

async function fetchAuthoritativeCoupon(rawCode: unknown): Promise<CouponRecord | null> {
  const code = normalizeCouponCode(rawCode);
  if (!isValidCouponCodeFormat(code)) return null;
  const store = await ensureStoreDataLoaded();
  const localMatch = (store.coupons || []).find((c) => c.code === code) || null;
  const cloudMatch = await fetchFirestoreCouponByCode(code);
  if (localMatch && cloudMatch) {
    const localMs = Date.parse(localMatch.updatedAt || '') || 0;
    const cloudMs = Date.parse(cloudMatch.updatedAt || '') || 0;
    return cloudMs >= localMs ? cloudMatch : localMatch;
  }
  return cloudMatch || localMatch || null;
}

function normalizeOfflineProductRecord(raw: unknown): OfflineProduct | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' ? obj.id.trim() : '';
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return null;
  const sku =
    typeof obj.sku === 'string'
      ? obj.sku
          .toUpperCase()
          .replace(/[^A-Z0-9-]/g, '')
          .slice(0, 32)
      : '';
  const barcode = normalizeBarcode(obj.barcode);
  const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 120) : '';
  const category = normalizeTaxonomyLabel(obj.category) || 'Offline Store';
  const unitLabel =
    typeof obj.unitLabel === 'string' && obj.unitLabel.trim().length > 0
      ? obj.unitLabel.trim().slice(0, 40)
      : 'Standard Pack';
  const price = roundTwo(Number(obj.price));
  if (
    !sku ||
    (barcode !== '' && !isValidBarcodeFormat(barcode)) ||
    name.length < 2 ||
    !Number.isFinite(price) ||
    price <= 0 ||
    price > 50000
  ) {
    return null;
  }
  const requestedStatus: StockStatusType = normalizeStockStatus(obj.stockStatus);
  const parsedStock = Number.isFinite(Number(obj.stock))
    ? Math.min(100000, Math.max(0, Math.round(Number(obj.stock))))
    : 0;
  const stock =
    requestedStatus === 'out_of_stock' || requestedStatus === 'upcoming' ? 0 : parsedStock;
  const stockStatus: StockStatusType =
    requestedStatus === 'in_stock' && stock <= 0 ? 'out_of_stock' : requestedStatus;
  const rawImage = typeof obj.imageUrl === 'string' ? obj.imageUrl.trim() : '';
  const imageUrls = normalizeProductImageUrls(rawImage, obj.imageUrls).filter((u) =>
    isSafeImagePathOrUrl(u)
  );
  const imageUrl = imageUrls[0] || '';
  const nowIso = new Date().toISOString();
  return {
    id,
    sku,
    barcode,
    name,
    category,
    unitLabel,
    price,
    stock,
    stockStatus,
    imageUrl,
    imageUrls,
    isActive: typeof obj.isActive === 'boolean' ? obj.isActive : true,
    createdAt: typeof obj.createdAt === 'string' && obj.createdAt ? obj.createdAt : nowIso,
    updatedAt: typeof obj.updatedAt === 'string' && obj.updatedAt ? obj.updatedAt : nowIso,
  };
}

function ensureMissingOnlineProductsInOffline(store: StoredCatalogAndOrders): boolean {
  const existingList = Array.isArray(store.offlineProducts) ? store.offlineProducts : [];
  const existingById = new Map(existingList.map((op) => [op.id, op]));
  const usedBarcodes = new Set(
    existingList.map((op) => normalizeBarcode(op.barcode).toLowerCase()).filter(Boolean)
  );
  const nowIso = new Date().toISOString();
  let changed = false;

  for (const online of store.products || []) {
    if (!online?.id || !/^[a-zA-Z0-9_-]{1,128}$/.test(online.id)) continue;
    if (!Number.isFinite(Number(online.price)) || Number(online.price) <= 0) continue;
    if (existingById.has(online.id)) continue;
    const mirrored = syncOnlineProductToOfflineProduct(online, undefined, usedBarcodes, nowIso);
    existingList.push(mirrored);
    existingById.set(mirrored.id, mirrored);
    changed = true;
  }

  if (changed) {
    store.offlineProducts = existingList;
  }
  return changed;
}

async function fetchFirestoreStoreCounters(): Promise<{
  lastOrderNumber: number;
  invoiceSequenceByYear: Record<string, number>;
} | null> {
  try {
    const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      firebaseConfig.projectId
    )}/databases/${encodeURIComponent(dbId)}/documents/appSettings/counters?key=${encodeURIComponent(
      firebaseConfig.apiKey
    )}`;
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const docJson = (await resp.json()) as {
      fields?: Record<string, FirestoreRestValue>;
    };
    if (!docJson?.fields) return null;
    const rawLast = decodeFirestoreRestValue(docJson.fields.lastOrderNumber);
    const rawInvMap = decodeFirestoreRestValue(docJson.fields.invoiceSequenceByYear);
    const invoiceSequenceByYear: Record<string, number> = {};
    if (rawInvMap && typeof rawInvMap === 'object' && !Array.isArray(rawInvMap)) {
      for (const [yr, val] of Object.entries(rawInvMap as Record<string, unknown>)) {
        if (/^\d{4}$/.test(yr) && typeof val === 'number' && Number.isFinite(val) && val >= 0) {
          invoiceSequenceByYear[yr] = Math.floor(val);
        }
      }
    }
    return {
      lastOrderNumber:
        typeof rawLast === 'number' && Number.isFinite(rawLast) && rawLast >= 0
          ? Math.floor(rawLast)
          : 0,
      invoiceSequenceByYear,
    };
  } catch {
    return null;
  }
}

function mergeCloudCountersIntoStore(
  store: StoredCatalogAndOrders,
  cloudCounters: { lastOrderNumber: number; invoiceSequenceByYear: Record<string, number> } | null
) {
  if (!cloudCounters) return;
  store.lastOrderNumber = Math.max(store.lastOrderNumber || 0, cloudCounters.lastOrderNumber || 0);
  const nextInvMap: Record<string, number> = { ...(store.invoiceSequenceByYear || {}) };
  for (const [yr, seq] of Object.entries(cloudCounters.invoiceSequenceByYear || {})) {
    nextInvMap[yr] = Math.max(nextInvMap[yr] || 0, seq || 0);
  }
  store.invoiceSequenceByYear = nextInvMap;
}

function signPayload(payloadObj: unknown): string {
  const serialized = JSON.stringify(payloadObj);
  return crypto.createHmac('sha256', SERVER_SIGNING_SECRET).update(serialized).digest('hex');
}

function verifySignedPayload(payloadObj: unknown, signatureHex: string): boolean {
  if (!/^[a-f0-9]{64}$/i.test(signatureHex)) {
    return false;
  }
  const expected = signPayload(payloadObj);
  return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(signatureHex, 'hex'));
}

function roundTwo(val: number): number {
  return Math.round(val * 100) / 100;
}

const pendingOrderReservations = new Map<
  string,
  { seq: number; uid: string; expiresAt: number }
>();

function getMaxCommittedOrderSequence(store: StoredCatalogAndOrders): number {
  let maxSeq =
    typeof store.lastOrderNumber === 'number' && Number.isFinite(store.lastOrderNumber)
      ? Math.max(0, Math.floor(store.lastOrderNumber))
      : 0;
  for (const ord of store.orders) {
    const clean = (ord.orderNumber || '').trim();
    if (/^\d+$/.test(clean)) {
      const parsed = Number.parseInt(clean, 10);
      if (parsed > maxSeq) {
        maxSeq = parsed;
      }
    }
  }
  return maxSeq;
}

async function generateSequentialOrderCodes(uid: string, expiresAt: number) {
  const [store, cloudCounters] = await Promise.all([
    ensureStoreDataLoaded(),
    fetchFirestoreStoreCounters(),
  ]);
  mergeCloudCountersIntoStore(store, cloudCounters);
  const now = Date.now();

  for (const [key, entry] of pendingOrderReservations.entries()) {
    if (entry.expiresAt <= now || entry.uid === uid) {
      pendingOrderReservations.delete(key);
    }
  }

  let seq = getMaxCommittedOrderSequence(store) + 1;
  while (pendingOrderReservations.has(String(seq))) {
    seq += 1;
  }
  pendingOrderReservations.set(String(seq), { seq, uid, expiresAt });

  const orderNumber = String(seq).padStart(4, '0');
  return {
    orderNumber,
    invoiceNumber: '',
    trackingNumber: '',
  };
}

async function getCatalogDataForChat(): Promise<{
  products: Product[];
  categories: string[];
  subcategories: SubcategoryMap;
}> {
  const cloudCatalog = await fetchFirestorePublicCatalog();
  const store = await ensureStoreDataLoaded();
  const sourceProducts = cloudCatalog.hasCloudData
    ? cloudCatalog.products
    : store.products.filter((p) => p.isActive);
  const categories = cloudCatalog.hasCloudData
    ? cloudCatalog.categories
    : mergeCategories(store.categories, store.products);
  const subcategories = cloudCatalog.hasCloudData
    ? cloudCatalog.subcategories
    : mergeSubcategories(store.subcategories, categories, store.products);

  return {
    products: sourceProducts.filter((p) => p.isActive),
    categories,
    subcategories,
  };
}

function tokenizeChatQuery(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3);
}

function cleanChatSnippet(raw: string, maxLen = 220): string {
  const singleLine = raw.replace(/\s+/g, ' ').trim();
  if (singleLine.length <= maxLen) return singleLine;
  return `${singleLine.slice(0, maxLen - 1).trimEnd()}…`;
}

function formatProductForChat(p: Product, includeDetails: boolean): string {
  const stockStatus = getEffectiveStockStatus(p);
  const stockLabel =
    stockStatus === 'unlimited'
      ? 'In Stock'
      : stockStatus === 'upcoming'
        ? 'Upcoming (Coming Soon)'
        : stockStatus === 'out_of_stock'
          ? 'Currently Out of Stock'
          : `In Stock (${p.stock} available)`;
  const catLabel = p.category
    ? p.subcategory
      ? `${p.category} · ${p.subcategory}`
      : p.category
    : 'Wellness';
  const baseLine = `• ${p.name} (${p.unitLabel}) — ₹${p.price} [${catLabel} · ${stockLabel}]`;
  if (!includeDetails) {
    return baseLine;
  }
  const extraParts: string[] = [];
  if (p.description) extraParts.push(cleanChatSnippet(p.description, 200));
  if (p.keyBenefits) extraParts.push(`Key Benefits: ${cleanChatSnippet(p.keyBenefits, 220)}`);
  if (p.howToUse) extraParts.push(`How to Use: ${cleanChatSnippet(p.howToUse, 180)}`);
  if (p.certifications) extraParts.push(`Quality: ${cleanChatSnippet(p.certifications, 120)}`);
  return extraParts.length > 0 ? `${baseLine}\n  ${extraParts.join('\n  ')}` : baseLine;
}

async function buildWebsiteOnlyChatReply(
  message: string,
  history: { role: 'user' | 'model'; text: string }[]
): Promise<string> {
  const lower = message.trim().toLowerCase();
  const tokens = tokenizeChatQuery(message);
  const { products, categories, subcategories } = await getCatalogDataForChat();

  const stopWords = new Set([
    'what',
    'which',
    'where',
    'when',
    'how',
    'does',
    'have',
    'tell',
    'about',
    'your',
    'with',
    'this',
    'that',
    'from',
    'the',
    'and',
    'for',
    'are',
    'not',
    'you',
    'all',
    'can',
    'price',
    'cost',
    'rate',
    'stock',
    'available',
    'use',
    'benefits',
    'bliss',
    'product',
    'products',
    'details',
    'please',
    'want',
    'need',
    'know',
    'more',
    'info',
    'information',
    'support',
    'policy',
    'return',
    'refund',
    'contact',
    'help',
    'care',
  ]);
  const meaningfulTokens = tokens.filter((t) => !stopWords.has(t));

  // Direct product-name / SKU match (highest priority)
  const exactProductMatches = products.filter(
    (p) =>
      (p.name.trim() && lower.includes(p.name.toLowerCase())) ||
      (p.sku.trim() && p.sku.trim().length >= 3 && lower.includes(p.sku.toLowerCase())) ||
      p.name
        .toLowerCase()
        .split(/\s+/)
        .some(
          (word) =>
            word.length >= 4 &&
            !['care', 'caps', 'capsule', 'capsules', 'powder', 'fresh', 'herbs'].includes(word) &&
            lower.includes(word)
        )
  );

  if (exactProductMatches.length > 0) {
    const lines = exactProductMatches
      .slice(0, 3)
      .map((p) => formatProductForChat(p, true))
      .join('\n\n');
    return `${lines}\n\nNote: Always read product labels before use and consult a healthcare professional if pregnant, nursing, or taking medication. Free shipping applies on orders ₹${FREE_SHIPPING_THRESHOLD_INR}+ (₹${FLAT_SHIPPING_FEE_INR} below that).`;
  }

  // Score keyword matches across website catalog using whole-word token sets
  const scoreProducts = (queryLower: string, queryTokens: string[]) =>
    products
      .map((p) => {
        const nameWords = new Set(tokenizeChatQuery(p.name));
        const haystackWords = new Set(
          tokenizeChatQuery(
            [
              p.name,
              p.sku,
              p.category,
              p.subcategory || '',
              p.origin,
              p.description,
              p.keyBenefits || '',
              p.whyChoose || '',
              p.howToUse || '',
              p.productDetails || '',
            ].join(' ')
          )
        );
        let score = 0;
        if (p.category && queryLower.includes(p.category.toLowerCase())) score += 4;
        if (p.subcategory && queryLower.includes(p.subcategory.toLowerCase())) score += 4;
        for (const tok of queryTokens) {
          if (nameWords.has(tok)) score += 4;
          else if (haystackWords.has(tok)) score += 1.5;
        }
        return { product: p, score };
      })
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score);

  // 1. Contact / customer support inquiry
  if (
    /\b(contact|phone|call|mobile|number|email|mail|support|helpdesk|reach|customer\s*care)\b/i.test(
      lower
    )
  ) {
    return [
      'You can reach Bliss Customer Care directly using the contact details on our website:',
      '• Phone: +91 90913 33666',
      '• Email: support@blisskart.in',
      'You can also submit an enquiry anytime from the Contact Us page in the top navigation.',
    ].join('\n');
  }

  // 2. Return, refund, replacement & cancellation policy
  if (
    /\b(return|refund|replace|replacement|exchange|cancel|cancellation|damaged|expired|defective|wrong|missing)\b/i.test(
      lower
    )
  ) {
    return [
      'Bliss 7-Day Return & Refund Policy:',
      '• Eligible within 7 days of delivery for damaged, defective, expired, incorrect, missing, or tampered-seal items.',
      '• Opened or used organic/herbal consumables are not eligible for change-of-mind returns for hygiene & safety.',
      '• To request a return, share your Order ID and photos via Contact Us, +91 90913 33666, or support@blisskart.in.',
      '• Approved refunds are initiated within 7 business days to your original payment method. Unpacked orders can be cancelled in "My Orders".',
    ].join('\n');
  }

  // 3. Order tracking & invoices
  if (
    /\b(track|tracking|shipment|dispatch|courier|status|order|orders|invoice|bill|receipt|pdf)\b/i.test(
      lower
    )
  ) {
    return [
      'Orders, Tracking & Invoices on Bliss:',
      '• Track Shipment: Open "Track Delivery" in the header or footer and enter your Order ID (e.g., 0001) or Tracking Number to view live milestones.',
      '• View Orders & PDF Invoices: Open "My Orders" (or sign in via Customer Login) to check order status and download your PDF invoice once payment is verified.',
    ].join('\n');
  }

  // 4. Shipping, delivery fee, & bag quantity rules
  if (/\b(ship|shipping|delivery|fee|charge|free|threshold|quantity|limit|max)\b/i.test(lower)) {
    return [
      'Bliss Shipping & Bag Guidelines:',
      `• Free Delivery on orders of ₹${FREE_SHIPPING_THRESHOLD_INR} and above.`,
      `• Flat ₹${FLAT_SHIPPING_FEE_INR} shipping fee for orders below ₹${FREE_SHIPPING_THRESHOLD_INR}.`,
      `• Up to ${MAX_BAG_QUANTITY} units per product can be added per order.`,
    ].join('\n');
  }

  // 5. Payments & checkout
  if (
    /\b(pay|payment|payments|razorpay|upi|card|credit|debit|netbanking|stripe|cod|cash|checkout)\b/i.test(
      lower
    )
  ) {
    return [
      'Online Payments at Bliss:',
      '• We support verified online checkout in INR (UPI, Credit/Debit Cards, and Razorpay where enabled).',
      '• Bliss never stores full card numbers, CVV, or UPI PINs.',
      '• Once payment is verified, your order confirmation and PDF invoice become available immediately in "My Orders".',
    ].join('\n');
  }

  // 6. Distributor Partner Program & Cart Discount
  if (
    /\b(distributor|partner|wholesale|bulk|kyc|aadhaar|pan|discount|commission)\b/i.test(lower)
  ) {
    return [
      'Bliss Distributor Partner Network:',
      '• Apply via "Distributor Portal" → "Distributor Sign Up (KYC)" with your contact details, address, Aadhaar (front & back), and PAN Card.',
      '• Store administrators review KYC and issue a Distributor Code upon approval, unlocking Distributor Login.',
      '• Approved distributors with an admin-assigned discount percentage automatically receive that deduction off their overall cart total at checkout.',
    ].join('\n');
  }

  // 7. Catalog, categories, or general product listing queries
  if (
    /\b(catalog|catalogue|category|categories|product\s*list|all\s*products)\b/i.test(lower) ||
    /\b(what|which|show|list|view|do you|currently)\b.*\b(product|products|items|sell|offer|offering)\b/i.test(
      lower
    )
  ) {
    if (products.length === 0) {
      return 'No active products are currently published in the store catalog. Please check the Shop page or contact support at +91 90913 33666.';
    }
    const catList =
      categories.length > 0
        ? categories
            .map((cat) => {
              const subs = subcategories[cat] || [];
              return subs.length > 0 ? `${cat} (${subs.join(', ')})` : cat;
            })
            .join(' · ')
        : 'Ayurvedic & Herbal Wellness';
    const preview = products
      .slice(0, 8)
      .map((p) => formatProductForChat(p, false))
      .join('\n');
    const moreNote =
      products.length > 8
        ? `\n...and ${products.length - 8} more items on the Shop page.`
        : '';
    return [
      `Categories: ${catList}`,
      '',
      'Available Bliss Products:',
      preview + moreNote,
      '',
      'Ask me the name of any product above for full details, benefits, or usage instructions.',
    ].join('\n');
  }

  // 8. Safety, quality, privacy & policy
  if (
    /\b(policy|policies|privacy|terms|safe|safety|quality|authentic|genuine|label|allergy|pregnant)\b/i.test(
      lower
    )
  ) {
    return [
      'Bliss Quality, Safety & Privacy Summary:',
      '• We source genuine organic, herbal, and Ayurvedic products from trusted brands and inspect expiry dates & packaging.',
      '• Please read product labels carefully and consult a qualified healthcare professional before using supplements or Ayurvedic products, especially during pregnancy, breastfeeding, or while on medication.',
      '• Full details are available on our Privacy & Product Policy, Return & Refund Policy, and Terms & Conditions pages.',
    ].join('\n');
  }

  // 9. Keyword search over website catalog (plus follow-up context)
  let matchedProducts =
    meaningfulTokens.length > 0 ? scoreProducts(lower, meaningfulTokens) : [];

  if (
    matchedProducts.length === 0 &&
    history.length > 0 &&
    /\b(price|cost|use|usage|benefit|benefits|stock|available|detail|details|pack|size|it|that)\b/i.test(
      lower
    )
  ) {
    const recentText = history
      .slice(-4)
      .map((h) => h.text)
      .join(' ')
      .toLowerCase();
    const recentTokens = tokenizeChatQuery(recentText).filter((t) => !stopWords.has(t));
    matchedProducts = scoreProducts(recentText, recentTokens).slice(0, 2);
  }

  if (matchedProducts.length > 0) {
    const topMatches = matchedProducts.slice(0, 3).map((m) => m.product);
    const lines = topMatches.map((p) => formatProductForChat(p, true)).join('\n\n');
    return `${lines}\n\nNote: Always read product labels before use and consult a healthcare professional if pregnant, nursing, or taking medication.`;
  }

  // 10. Greeting
  if (/^(hi|hello|hey|namaste|good\s*(morning|afternoon|evening)|thanks|thank you)\b/i.test(lower)) {
    return [
      'Welcome to Bliss! I answer questions directly from our website and live store catalog.',
      'You can ask me about:',
      '• Products, prices, ingredients & usage (e.g., "Which products do you currently offer?")',
      '• Shipping rates (Free above ₹999) & order tracking / PDF invoices',
      '• 7-Day Return & Refund Policy or Distributor Partner KYC & Discounts',
      '• Support contact (+91 90913 33666 · support@blisskart.in)',
    ].join('\n');
  }

  // 11. Website-only fallback
  return [
    'I can only share information available within the Bliss website.',
    'Try asking about:',
    '• Current products, categories, prices, or product usage',
    '• Shipping charges, online payments, order tracking, or invoices',
    '• 7-Day Return & Refund Policy or Privacy & Product Policy',
    '• Distributor KYC sign up & partner cart discounts',
    '• Customer care: +91 90913 33666 or support@blisskart.in',
  ].join('\n');
}

function adjustCatalogStockForOrder(
  store: StoredCatalogAndOrders,
  items: OrderItem[],
  direction: 'decrement' | 'restore'
) {
  for (const item of items) {
    const product = store.products.find((p) => p.id === item.productId);
    if (!product) continue;
    if (product.stockStatus === 'unlimited' || product.stockStatus === 'upcoming') continue;

    if (direction === 'decrement') {
      const nextStock = Math.max(0, product.stock - item.quantity);
      product.stock = nextStock;
      if (nextStock === 0) {
        product.stockStatus = 'out_of_stock';
      }
    } else {
      const nextStock = Math.min(100000, Math.max(0, product.stock) + item.quantity);
      product.stock = nextStock;
      if (nextStock > 0 && product.stockStatus === 'out_of_stock') {
        product.stockStatus = 'in_stock';
      }
    }
  }
}

function adjustOfflineCatalogStockForOrder(
  store: StoredCatalogAndOrders,
  items: OrderItem[],
  direction: 'decrement' | 'restore'
) {
  const list = store.offlineProducts || [];
  for (const item of items) {
    const product = list.find((p) => p.id === item.productId);
    if (!product) continue;
    if (product.stockStatus === 'unlimited' || product.stockStatus === 'upcoming') continue;

    if (direction === 'decrement') {
      const nextStock = Math.max(0, product.stock - item.quantity);
      product.stock = nextStock;
      if (nextStock === 0) {
        product.stockStatus = 'out_of_stock';
      }
    } else {
      const nextStock = Math.min(100000, Math.max(0, product.stock) + item.quantity);
      product.stock = nextStock;
      if (nextStock > 0 && product.stockStatus === 'out_of_stock') {
        product.stockStatus = 'in_stock';
      }
    }
    product.updatedAt = new Date().toISOString();
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  const defaultJsonParser = express.json({ limit: '256kb' });
  app.use((req, res, next) => {
    if (
      req.path === '/api/distributor/kyc-media' ||
      req.path === '/api/distributor/signup-fallback' ||
      req.path === '/api/admin/customers/sync' ||
      req.path === '/api/admin/distributors/sync' ||
      req.path === '/api/admin/orders/sync'
    ) {
      next();
      return;
    }
    defaultJsonParser(req, res, next);
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'bliss-store',
      timestamp: new Date().toISOString(),
    });
  });

  // 1. Gateway Configuration Capability Endpoint (no secrets exposed)
  app.get('/api/payments/config', async (_req, res) => {
    const razorpayConfigured = Boolean(
      process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET
    );
    const stripeConfigured = Boolean(process.env.STRIPE_SECRET_KEY);
    const sandboxEnabled = !razorpayConfigured && !stripeConfigured;
    const [store, cloudPayment, cloudOffers] = await Promise.all([
      ensureStoreDataLoaded(),
      fetchFirestorePaymentConfig(),
      fetchFirestoreStoreOffers(),
    ]);
    const effectiveQr = cloudPayment
      ? cloudPayment
      : normalizePaymentQrConfig(store.paymentQrConfig);
    const effectiveOffers = cloudOffers
      ? cloudOffers
      : normalizeStoreOffersConfig(store.storeOffers);
    res.json({
      currency: 'INR',
      razorpayConfigured,
      stripeConfigured,
      sandboxEnabled,
      paymentQr: effectiveQr,
      storeOffers: effectiveOffers,
      gstRate: GST_RATE,
      freeShippingThreshold: FREE_SHIPPING_THRESHOLD_INR,
      flatShippingFee: FLAT_SHIPPING_FEE_INR,
    });
  });

  function escapeContactHtml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  app.post('/api/contact', async (req, res) => {
    try {
      const body = (req.body || {}) as {
        name?: unknown;
        phone?: unknown;
        email?: unknown;
        message?: unknown;
      };
      const cleanName = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
      const cleanPhone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 30) : '';
      const cleanEmail = typeof body.email === 'string' ? body.email.trim().slice(0, 160) : '';
      const cleanMessage = typeof body.message === 'string' ? body.message.trim().slice(0, 3000) : '';

      const phoneDigits = cleanPhone.replace(/\D/g, '');
      const validPhoneFormat =
        /^\+?[\d\s\-()]+$/.test(cleanPhone) && phoneDigits.length >= 10 && phoneDigits.length <= 13;
      const validEmailFormat =
        /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/.test(cleanEmail);

      if (cleanName.length < 2) {
        res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
        return;
      }
      if (!validPhoneFormat) {
        res.status(400).json({
          error: 'Please enter a valid phone number (10 to 13 digits, e.g., +91 98765 43210).',
        });
        return;
      }
      if (!validEmailFormat) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (cleanMessage.length < 10) {
        res.status(400).json({ error: 'Please enter a message of at least 10 characters.' });
        return;
      }

      const recipientEmail = (process.env.CONTACT_RECIPIENT_EMAIL || 'support@blisskart.in').trim();
      const createdAt = new Date().toISOString();
      const inquiryId = `inq_${crypto.randomBytes(6).toString('hex')}`;

      let emailed = false;
      const smtpHost = process.env.SMTP_HOST?.trim();
      const smtpUser = process.env.SMTP_USER?.trim();
      const smtpPass = process.env.SMTP_PASS?.trim();
      const smtpPort = Number.parseInt(process.env.SMTP_PORT || '587', 10) || 587;
      const smtpSecure = process.env.SMTP_SECURE === 'true' || smtpPort === 465;

      if (smtpHost && smtpUser && smtpPass) {
        try {
          const transporter = nodemailer.createTransport({
            host: smtpHost,
            port: smtpPort,
            secure: smtpSecure,
            auth: {
              user: smtpUser,
              pass: smtpPass,
            },
          });

          const fromAddress = (process.env.SMTP_FROM || `Bliss Support <${smtpUser}>`).trim();
          await transporter.sendMail({
            from: fromAddress,
            to: recipientEmail,
            replyTo: cleanEmail,
            subject: `New Bliss Customer Enquiry from ${cleanName}`,
            text: [
              `New Contact Enquiry (${inquiryId})`,
              `Name: ${cleanName}`,
              `Phone: ${cleanPhone}`,
              `Email: ${cleanEmail}`,
              `Submitted At: ${createdAt}`,
              '',
              'Message:',
              cleanMessage,
            ].join('\n'),
            html: `
              <div style="font-family:Arial,sans-serif;color:#161d18;line-height:1.5;">
                <h2 style="color:#1a3a2a;margin:0 0 12px;">New Contact Enquiry</h2>
                <p style="margin:4px 0;"><strong>Name:</strong> ${escapeContactHtml(cleanName)}</p>
                <p style="margin:4px 0;"><strong>Phone:</strong> ${escapeContactHtml(cleanPhone)}</p>
                <p style="margin:4px 0;"><strong>Email:</strong> ${escapeContactHtml(cleanEmail)}</p>
                <p style="margin:4px 0;"><strong>Submitted:</strong> ${escapeContactHtml(createdAt)}</p>
                <hr style="border:none;border-top:1px solid #e1e5dd;margin:14px 0;" />
                <p style="margin:0 0 6px;"><strong>Message:</strong></p>
                <p style="white-space:pre-wrap;margin:0;">${escapeContactHtml(cleanMessage)}</p>
              </div>
            `,
          });
          emailed = true;
        } catch (mailErr) {
          console.error('Failed to send contact enquiry email via SMTP:', mailErr);
        }
      }

      await withStoreLock((store) => {
        const record: ContactInquiryRecord = {
          id: inquiryId,
          name: cleanName,
          phone: cleanPhone,
          email: cleanEmail,
          message: cleanMessage,
          recipientEmail,
          emailed,
          createdAt,
        };
        store.contactInquiries = [record, ...(store.contactInquiries || [])].slice(0, 500);
        saveStoreDataToDisk(store);
      });

      res.status(201).json({
        ok: true,
        id: inquiryId,
        emailed,
        recipientEmail,
      });
    } catch {
      res.status(500).json({ error: 'Unable to submit your enquiry right now.' });
    }
  });

  // 2. Server-Authoritative Payment Session Creation
  app.post('/api/payments/create-session', optionalAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { items, paymentMethod, couponCode: rawCouponCode } = req.body as {
        items?: { productId?: unknown; quantity?: unknown }[];
        paymentMethod?: PaymentMethodType;
        couponCode?: unknown;
      };

      if (!Array.isArray(items) || items.length === 0 || items.length > 25) {
        res.status(400).json({ error: 'Cart must contain between 1 and 25 items' });
        return;
      }

      const liveRazorpayActive = Boolean(
        process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET
      );
      const liveStripeActive = Boolean(process.env.STRIPE_SECRET_KEY);
      const allowedMethods: PaymentMethodType[] = [
        ...(liveRazorpayActive ? (['razorpay'] as const) : []),
        ...(liveStripeActive ? (['stripe'] as const) : []),
        ...(!liveRazorpayActive && !liveStripeActive
          ? (['sandbox_upi', 'sandbox_card'] as const)
          : []),
      ];
      if (!paymentMethod || !allowedMethods.includes(paymentMethod)) {
        res.status(400).json({ error: 'Selected payment method is currently unavailable.' });
        return;
      }

      const effectivePaymentQr: PaymentQrConfig | undefined = undefined;

      const resolvedItems: OrderItem[] = [];
      let subtotal = 0;

      for (const entry of items) {
        if (
          typeof entry?.productId !== 'string' ||
          typeof entry?.quantity !== 'number' ||
          !Number.isInteger(entry.quantity) ||
          entry.quantity < 1 ||
          entry.quantity > MAX_BAG_QUANTITY
        ) {
          res.status(400).json({ error: `Invalid item or quantity (max ${MAX_BAG_QUANTITY} per item)` });
          return;
        }
        const product = await fetchAuthoritativeProduct(entry.productId);
        if (!product) {
          res.status(400).json({ error: `Product not found: ${entry.productId}` });
          return;
        }
        const stockMode = getEffectiveStockStatus(product);
        if (!isProductAvailable(product)) {
          res.status(400).json({
            error:
              stockMode === 'upcoming'
                ? `"${product.name}" is upcoming and not yet available for sale.`
                : `"${product.name}" is currently out of stock.`,
          });
          return;
        }
        if (stockMode === 'in_stock' && entry.quantity > product.stock) {
          res.status(400).json({
            error: `Only ${product.stock} left in stock for "${product.name}".`,
          });
          return;
        }
        const lineTotal = roundTwo(product.price * entry.quantity);
        subtotal = roundTwo(subtotal + lineTotal);
        resolvedItems.push({
          productId: product.id,
          sku: product.sku,
          name: product.name,
          unitLabel: product.unitLabel,
          unitPrice: product.price,
          quantity: entry.quantity,
          lineTotal,
        });
      }

      // Authoritatively resolve approved distributor discount on the server (never trust client discount)
      let authoritativeDiscountPercent = 0;
      const distHeaderRaw = req.headers['x-distributor-token'];
      const distHeaderToken =
        typeof distHeaderRaw === 'string'
          ? distHeaderRaw.trim()
          : Array.isArray(distHeaderRaw) && typeof distHeaderRaw[0] === 'string'
            ? distHeaderRaw[0].trim()
            : '';
      const distTokenSession = distHeaderToken ? verifyDistributorBearerToken(distHeaderToken) : null;
      const candidateDistributorUid =
        req.user?.uid ||
        (distTokenSession?.uid ? distTokenSession.uid : '');

      if (
        candidateDistributorUid &&
        (!req.user || !distTokenSession || distTokenSession.uid === req.user.uid)
      ) {
        const store = await ensureStoreDataLoaded();
        const localDist = (store.distributors || []).find(
          (d) => d.uid === candidateDistributorUid
        );
        const cloudDist = req.user?.rawToken
          ? await fetchFirestoreDistributorDoc(candidateDistributorUid, req.user.rawToken)
          : null;
        let resolvedDist: DistributorRecord | null = localDist || cloudDist || null;
        if (localDist && cloudDist) {
          const cloudMs = Date.parse(cloudDist.updatedAt || '') || 0;
          const localMs = Date.parse(localDist.updatedAt || '') || 0;
          resolvedDist = cloudMs >= localMs ? { ...localDist, ...cloudDist } : localDist;
        }
        if (resolvedDist && resolvedDist.status === 'approved') {
          authoritativeDiscountPercent = normalizeDistributorDiscountPercent(
            resolvedDist.discountPercent
          );
        }
      }

      // Authoritatively validate optional customer coupon code on the server
      let authoritativeCoupon: CouponRecord | null = null;
      const requestedCouponCode = normalizeCouponCode(rawCouponCode);
      if (requestedCouponCode) {
        if (!isValidCouponCodeFormat(requestedCouponCode)) {
          res.status(400).json({ error: 'Invalid coupon code format.' });
          return;
        }
        const resolvedCoupon = await fetchAuthoritativeCoupon(requestedCouponCode);
        if (!resolvedCoupon) {
          res.status(400).json({ error: `Coupon code "${requestedCouponCode}" was not found.` });
          return;
        }
        if (!resolvedCoupon.isActive) {
          res.status(400).json({ error: `Coupon code "${requestedCouponCode}" is not active.` });
          return;
        }
        if (
          resolvedCoupon.discountType === 'bogo' &&
          countCouponEligibleUnits(resolvedItems) < BOGO_MIN_ITEMS_REQUIRED
        ) {
          res.status(400).json({
            error: `Coupon code "${requestedCouponCode}" is a 1+1 offer and requires buying at least ${BOGO_MIN_ITEMS_REQUIRED} products.`,
          });
          return;
        }
        authoritativeCoupon = resolvedCoupon;
      }

      const authoritativeOffers = await fetchAuthoritativeStoreOffers();
      const totals = computeOrderTotals(
        subtotal,
        authoritativeDiscountPercent,
        authoritativeCoupon,
        resolvedItems,
        authoritativeOffers.bogoActive
      );
      const taxAmount = totals.taxAmount;
      const shippingFee = totals.shippingFee;
      const discountPercent = totals.discountPercent;
      const discountAmount = totals.discountAmount;
      const couponCode = totals.couponCode;
      const couponDiscountType = totals.couponDiscountType;
      const couponDiscountValue = totals.couponDiscountValue;
      const couponDiscountAmount = totals.couponDiscountAmount;
      const totalAmount = totals.totalAmount;
      const sessionId = `sess_${crypto.randomBytes(12).toString('hex')}`;
      const expiresAt = Date.now() + 30 * 60 * 1000;
      const sessionUid = req.user?.uid || `guest_${crypto.randomBytes(8).toString('hex')}`;
      const codes = await generateSequentialOrderCodes(sessionUid, expiresAt);

      const sessionPayload = {
        sessionId,
        uid: sessionUid,
        orderNumber: codes.orderNumber,
        invoiceNumber: '',
        trackingNumber: codes.trackingNumber,
        items: resolvedItems,
        subtotal,
        taxAmount,
        shippingFee,
        discountPercent,
        discountAmount,
        ...(couponCode && couponDiscountAmount > 0
          ? {
              couponCode,
              couponDiscountType,
              couponDiscountValue,
              couponDiscountAmount,
            }
          : {}),
        totalAmount,
        currency: 'INR' as const,
        paymentMethod,
        expiresAt,
      };

      const sessionSignature = signPayload(sessionPayload);

      // Live Razorpay order creation when keys are configured
      if (paymentMethod === 'razorpay') {
        if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
          res.status(400).json({ error: 'Razorpay payment gateway is not configured on the server' });
          return;
        }
        const auth = Buffer.from(
          `${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`
        ).toString('base64');
        const rpResp = await fetch('https://api.razorpay.com/v1/orders', {
          method: 'POST',
          headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount: Math.round(totalAmount * 100),
            currency: 'INR',
            receipt: codes.orderNumber,
          }),
        });
        if (!rpResp.ok) {
          res.status(502).json({ error: 'Razorpay order initialization failed' });
          return;
        }
        const rpOrder = (await rpResp.json()) as { id: string; amount: number };
        const razorpaySessionPayload = {
          ...sessionPayload,
          razorpayOrderId: rpOrder.id,
        };
        res.json({
          mode: 'razorpay',
          razorpayOrderId: rpOrder.id,
          razorpayKeyId: process.env.RAZORPAY_KEY_ID,
          amountPaise: rpOrder.amount,
          sessionPayload: razorpaySessionPayload,
          sessionSignature: signPayload(razorpaySessionPayload),
        });
        return;
      }

      // Optional live Stripe Checkout session when STRIPE_SECRET_KEY is configured
      if (paymentMethod === 'stripe' && process.env.STRIPE_SECRET_KEY) {
        const originUrl = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
        const form = new URLSearchParams();
        form.append('mode', 'payment');
        form.append('success_url', `${originUrl}/?stripe_session_id={CHECKOUT_SESSION_ID}`);
        form.append('cancel_url', `${originUrl}/?stripe_cancelled=1`);
        if (discountAmount > 0 || couponDiscountAmount > 0) {
          const discountTags: string[] = [];
          if (discountAmount > 0) discountTags.push(`${discountPercent}% Distributor Discount`);
          if (couponDiscountAmount > 0 && couponCode) {
            discountTags.push(
              isStorewideBogoCode(couponCode) ? 'Storewide 1+1 Offer' : `Coupon ${couponCode}`
            );
          }
          form.append('line_items[0][price_data][currency]', 'inr');
          form.append(
            'line_items[0][price_data][product_data][name]',
            `Bliss Order ${codes.orderNumber} (${resolvedItems.length} ${resolvedItems.length === 1 ? 'item' : 'items'} · ${discountTags.join(' + ')})`
          );
          form.append(
            'line_items[0][price_data][unit_amount]',
            String(Math.round(totalAmount * 100))
          );
          form.append('line_items[0][quantity]', '1');
        } else {
          resolvedItems.forEach((item, idx) => {
            form.append(`line_items[${idx}][price_data][currency]`, 'inr');
            form.append(`line_items[${idx}][price_data][product_data][name]`, item.name);
            form.append(
              `line_items[${idx}][price_data][unit_amount]`,
              String(Math.round(item.unitPrice * 100))
            );
            form.append(`line_items[${idx}][quantity]`, String(item.quantity));
          });
          if (taxAmount > 0) {
            const i = resolvedItems.length;
            form.append(`line_items[${i}][price_data][currency]`, 'inr');
            form.append(`line_items[${i}][price_data][product_data][name]`, 'Organic GST (5%)');
            form.append(
              `line_items[${i}][price_data][unit_amount]`,
              String(Math.round(taxAmount * 100))
            );
            form.append(`line_items[${i}][quantity]`, '1');
          }
          if (shippingFee > 0) {
            const i = resolvedItems.length + (taxAmount > 0 ? 1 : 0);
            form.append(`line_items[${i}][price_data][currency]`, 'inr');
            form.append(
              `line_items[${i}][price_data][product_data][name]`,
              'Express Shipping'
            );
            form.append(
              `line_items[${i}][price_data][unit_amount]`,
              String(Math.round(shippingFee * 100))
            );
            form.append(`line_items[${i}][quantity]`, '1');
          }
        }

        const stripeResp = await fetch('https://api.stripe.com/v1/checkout/sessions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
        });
        if (!stripeResp.ok) {
          res.status(502).json({ error: 'Stripe session creation failed' });
          return;
        }
        const stripeData = (await stripeResp.json()) as { id: string; url: string };
        res.json({
          mode: 'stripe',
          stripeSessionId: stripeData.id,
          checkoutUrl: stripeData.url,
          sessionPayload,
          sessionSignature,
        });
        return;
      }

      if (paymentMethod === 'upi_qr') {
        const store = await ensureStoreDataLoaded();
        res.json({
          mode: 'upi_qr',
          paymentQr: effectivePaymentQr || normalizePaymentQrConfig(store.paymentQrConfig),
          sessionPayload,
          sessionSignature,
        });
        return;
      }

      // Default: Cryptographically signed Sandbox Checkout session
      res.json({
        mode: 'sandbox',
        sessionPayload,
        sessionSignature,
      });
    } catch {
      res.status(500).json({ error: 'Failed to create payment session' });
    }
  });

  // 3. Server-Side Payment Verification
  app.post('/api/payments/verify', optionalAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const {
        sessionPayload,
        sessionSignature,
        razorpayPaymentId,
        razorpayOrderId,
        razorpaySignature,
        stripeSessionId,
        sandboxInstrument,
        utrNumber,
      } = req.body as {
        sessionPayload?: {
          sessionId: string;
          uid: string;
          orderNumber: string;
          invoiceNumber: string;
          trackingNumber: string;
          totalAmount: number;
          currency: string;
          paymentMethod: PaymentMethodType;
          razorpayOrderId?: string;
          expiresAt: number;
        };
        sessionSignature?: string;
        razorpayPaymentId?: string;
        razorpayOrderId?: string;
        razorpaySignature?: string;
        stripeSessionId?: string;
        sandboxInstrument?: { channel?: string; referenceHint?: string };
        utrNumber?: string;
      };

      if (!sessionPayload || !sessionSignature) {
        res.status(400).json({ error: 'Missing payment session proof' });
        return;
      }
      if (!verifySignedPayload(sessionPayload, sessionSignature)) {
        res.status(403).json({ error: 'Payment session signature verification failed' });
        return;
      }
      if (req.user) {
        if (sessionPayload.uid !== req.user.uid) {
          res.status(403).json({ error: 'Session does not belong to authenticated user' });
          return;
        }
      } else if (!sessionPayload.uid || !sessionPayload.uid.startsWith('guest_')) {
        res.status(403).json({ error: 'Authentication required for non-guest payment session' });
        return;
      }
      if (Date.now() > sessionPayload.expiresAt) {
        res.status(400).json({ error: 'Payment session expired, please retry checkout' });
        return;
      }

      let transactionRef = '';
      let gatewayLabel = 'Sandbox Verified Gateway';
      let paymentStatus: PaymentStatusType = 'verified';
      let verifiedByServer = true;

      if (sessionPayload.paymentMethod === 'upi_qr') {
        const rawRef =
          typeof utrNumber === 'string'
            ? utrNumber
            : typeof sandboxInstrument?.referenceHint === 'string'
              ? sandboxInstrument.referenceHint
              : '';
        const cleanRef = rawRef
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9_-]/g, '')
          .slice(0, 64);
        if (cleanRef.length < 6) {
          res.status(400).json({
            error:
              'Please enter your UPI Transaction ID / 12-digit UTR number (minimum 6 characters).',
          });
          return;
        }
        transactionRef = cleanRef;
        gatewayLabel = 'PhonePe / UPI QR (Manual Check)';
        paymentStatus = 'pending_verification';
        verifiedByServer = false;
      } else if (sessionPayload.paymentMethod === 'razorpay') {
        if (!process.env.RAZORPAY_KEY_SECRET) {
          res.status(500).json({ error: 'Razorpay secret is not configured on the server' });
          return;
        }
        if (!razorpayPaymentId || !razorpayOrderId || !razorpaySignature) {
          res.status(400).json({ error: 'Missing Razorpay payment confirmation signature' });
          return;
        }
        if (
          sessionPayload.razorpayOrderId &&
          sessionPayload.razorpayOrderId !== razorpayOrderId
        ) {
          res.status(403).json({ error: 'Razorpay order identifier mismatch' });
          return;
        }
        const expectedSig = crypto
          .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
          .update(`${razorpayOrderId}|${razorpayPaymentId}`)
          .digest('hex');
        if (
          expectedSig.length !== razorpaySignature.length ||
          !crypto.timingSafeEqual(Buffer.from(expectedSig), Buffer.from(razorpaySignature))
        ) {
          res.status(403).json({ error: 'Razorpay payment signature mismatch' });
          return;
        }
        transactionRef = razorpayPaymentId;
        gatewayLabel = 'Razorpay Verified';
      } else if (stripeSessionId && process.env.STRIPE_SECRET_KEY) {
        if (!/^cs_[a-zA-Z0-9_]+$/.test(stripeSessionId)) {
          res.status(400).json({ error: 'Invalid Stripe session identifier' });
          return;
        }
        const stripeResp = await fetch(
          `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(stripeSessionId)}`,
          {
            headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}` },
          }
        );
        if (!stripeResp.ok) {
          res.status(502).json({ error: 'Unable to verify Stripe payment status' });
          return;
        }
        const stripeSession = (await stripeResp.json()) as {
          payment_status?: string;
          amount_total?: number;
          payment_intent?: string;
        };
        if (
          stripeSession.payment_status !== 'paid' ||
          stripeSession.amount_total !== Math.round(sessionPayload.totalAmount * 100)
        ) {
          res.status(403).json({ error: 'Stripe payment not settled or amount mismatch' });
          return;
        }
        transactionRef = stripeSession.payment_intent || stripeSessionId;
        gatewayLabel = 'Stripe Verified';
      } else {
        // Sandbox gateway verification with instrument format check
        const channel = sandboxInstrument?.channel === 'upi' ? 'UPI' : 'CARD';
        transactionRef = `PAY-${channel}-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
        gatewayLabel =
          channel === 'UPI' ? 'UPI Verified (Sandbox)' : 'Card Verified (Sandbox)';
      }

      const verifiedAtIso = new Date().toISOString();
      const verificationDigest = signPayload({
        orderNumber: sessionPayload.orderNumber,
        uid: sessionPayload.uid,
        totalAmount: sessionPayload.totalAmount,
        transactionRef,
        gateway: gatewayLabel,
        verifiedAtIso,
      });

      let invoiceNumber = '';
      if (paymentStatus === 'verified') {
        const cloudCounters = await fetchFirestoreStoreCounters();
        invoiceNumber = await withStoreLock((store) => {
          mergeCloudCountersIntoStore(store, cloudCounters);
          const nextInv = generateNextYearlyInvoiceNumber(store, verifiedAtIso);
          saveStoreDataToDisk(store);
          return nextInv;
        });
      }

      res.json({
        verified: true,
        paymentStatus,
        invoiceNumber,
        paymentVerification: {
          transactionRef,
          gateway: gatewayLabel,
          verifiedByServer,
          verificationDigest,
          verifiedAtIso,
        },
      });
    } catch {
      res.status(500).json({ error: 'Payment verification error' });
    }
  });

  // 4. Cryptographic Verification Audit for Invoices & Admin Inspector
  app.post('/api/payments/verify-receipt', optionalAuth, (req: AuthenticatedRequest, res) => {
    const { orderNumber, userId, totalAmount, paymentVerification } = req.body as {
      orderNumber?: string;
      userId?: string;
      totalAmount?: number;
      paymentVerification?: {
        transactionRef?: string;
        gateway?: string;
        verifiedAtIso?: string;
        verificationDigest?: string;
      };
    };
    if (
      !orderNumber ||
      !userId ||
      typeof totalAmount !== 'number' ||
      !paymentVerification?.transactionRef ||
      !paymentVerification?.gateway ||
      !paymentVerification?.verifiedAtIso ||
      !paymentVerification?.verificationDigest
    ) {
      res.status(400).json({ error: 'Incomplete payment proof fields' });
      return;
    }

    const authentic = verifySignedPayload(
      {
        orderNumber,
        uid: userId,
        totalAmount,
        transactionRef: paymentVerification.transactionRef,
        gateway: paymentVerification.gateway,
        verifiedAtIso: paymentVerification.verifiedAtIso,
      },
      paymentVerification.verificationDigest
    );

    res.json({
      authentic,
      checkedAtIso: new Date().toISOString(),
    });
  });

  // 5. Bliss Website-Only Support & Catalog Chatbot (No external AI API key required)
  app.post('/api/chat', async (req, res) => {
    try {
      const { message, history } = req.body as {
        message?: unknown;
        history?: { role?: unknown; text?: unknown }[];
      };

      if (typeof message !== 'string' || message.trim().length === 0 || message.trim().length > 1000) {
        res.status(400).json({ error: 'Please enter a message between 1 and 1000 characters.' });
        return;
      }

      const cleanHistory = Array.isArray(history)
        ? history
            .filter(
              (turn): turn is { role: 'user' | 'model'; text: string } =>
                Boolean(turn) &&
                (turn.role === 'user' || turn.role === 'model') &&
                typeof turn.text === 'string' &&
                turn.text.trim().length > 0
            )
            .slice(-10)
            .map((turn) => ({
              role: turn.role,
              text: turn.text.trim().slice(0, 2000),
            }))
        : [];

      const reply = await buildWebsiteOnlyChatReply(message.trim(), cleanHistory);
      res.json({ reply });
    } catch {
      res.status(500).json({ error: 'Unable to reach the assistant right now. Please try again.' });
    }
  });

  function getNextCustomerNumber(customers: CustomerAccountRecord[]): string {
    let maxSeq = 0;
    for (const c of customers) {
      const clean = (c.customerNumber || '').trim();
      if (/^\d+$/.test(clean)) {
        maxSeq = Math.max(maxSeq, Number.parseInt(clean, 10));
      }
    }
    return String(maxSeq + 1).padStart(2, '0');
  }

  function getNextLoginEntryNumber(events: LoginAuditRecord[]): string {
    let maxSeq = 0;
    for (const evt of events) {
      const clean = (evt.entryNumber || '').trim();
      if (/^\d+$/.test(clean)) {
        maxSeq = Math.max(maxSeq, Number.parseInt(clean, 10));
      }
    }
    return String(maxSeq + 1).padStart(2, '0');
  }

  function appendLoginAuditEvent(
    store: StoredCatalogAndOrders,
    input: Omit<LoginAuditRecord, 'id' | 'entryNumber'>
  ) {
    if (!Array.isArray(store.loginEvents)) {
      store.loginEvents = [];
    }
    const entryNumber = getNextLoginEntryNumber(store.loginEvents);
    const record: LoginAuditRecord = {
      id: `log_${crypto.randomBytes(6).toString('hex')}`,
      entryNumber,
      ...input,
    };
    store.loginEvents.unshift(record);
    if (store.loginEvents.length > 2000) {
      store.loginEvents = store.loginEvents.slice(0, 2000);
    }
  }

  function upsertCustomerFromAuth(
    store: StoredCatalogAndOrders,
    params: {
      uid: string;
      email: string;
      emailVerified: boolean;
      authProvider: string;
      displayName?: string;
      phone?: string;
      addressLine1?: string;
      city?: string;
      state?: string;
      postalCode?: string;
      country?: string;
      eventType?: 'signup' | 'login' | 'profile_update' | 'session';
    }
  ): CustomerAccountRecord {
    if (!Array.isArray(store.customers)) {
      store.customers = [];
    }
    if (!Array.isArray(store.loginEvents)) {
      store.loginEvents = [];
    }

    const nowIso = new Date().toISOString();
    const cleanStr = (val: unknown, maxLen: number): string =>
      typeof val === 'string' ? val.trim().slice(0, maxLen) : '';

    const nextName = cleanStr(params.displayName, 100);
    const nextPhone = cleanStr(params.phone, 30);
    const nextLine1 = cleanStr(params.addressLine1, 160);
    const nextCity = cleanStr(params.city, 80);
    const nextState = cleanStr(params.state, 80);
    const nextPostal = cleanStr(params.postalCode, 24);
    const nextCountry = cleanStr(params.country, 80);
    const cleanEmail = cleanStr(params.email, 160);
    const eventType = params.eventType || 'session';

    const existingIdx = store.customers.findIndex((c) => c.uid === params.uid);
    if (existingIdx < 0) {
      const fallbackName =
        nextName || (cleanEmail ? cleanEmail.split('@')[0] : '') || 'Blisskart Customer';
      const created: CustomerAccountRecord = {
        id: params.uid,
        customerNumber: getNextCustomerNumber(store.customers),
        uid: params.uid,
        displayName: fallbackName,
        email: cleanEmail,
        phone: nextPhone,
        addressLine1: nextLine1,
        city: nextCity,
        state: nextState,
        postalCode: nextPostal,
        country: nextCountry || 'India',
        authProvider: params.authProvider || 'Email & Password',
        emailVerified: params.emailVerified,
        registeredAt: nowIso,
        lastLoginAt: nowIso,
        loginCount: 1,
      };
      store.customers.push(created);
      appendLoginAuditEvent(store, {
        accountType: 'Customer',
        eventType: eventType === 'login' ? 'Login' : 'Sign Up',
        userIdentifier: created.uid,
        name: created.displayName,
        email: created.email,
        phone: created.phone,
        authMethod: created.authProvider,
        emailVerified: created.emailVerified ? 'Yes' : 'No',
        timestampIso: nowIso,
      });
      return created;
    }

    const prev = store.customers[existingIdx];
    const lastMs = Date.parse(prev.lastLoginAt || '');
    const nowMs = Date.now();
    const recentSessionWindowMs = 30 * 60 * 1000;
    const recentExplicitWindowMs = 15 * 1000;

    let shouldLogLogin = false;
    let auditEventLabel: LoginAuditRecord['eventType'] = 'Login';
    let nextLoginCount = prev.loginCount || 1;

    if (eventType === 'signup') {
      shouldLogLogin = true;
      auditEventLabel = 'Sign Up';
      nextLoginCount += 1;
    } else if (eventType === 'login') {
      if (Number.isNaN(lastMs) || nowMs - lastMs > recentExplicitWindowMs) {
        shouldLogLogin = true;
        auditEventLabel = 'Login';
        nextLoginCount += 1;
      }
    } else if (eventType === 'session') {
      if (Number.isNaN(lastMs) || nowMs - lastMs > recentSessionWindowMs) {
        shouldLogLogin = true;
        auditEventLabel = 'Login';
        nextLoginCount += 1;
      }
    } else if (eventType === 'profile_update') {
      shouldLogLogin = true;
      auditEventLabel = 'Profile Updated';
    }

    const updated: CustomerAccountRecord = {
      ...prev,
      displayName: nextName || prev.displayName,
      email: cleanEmail || prev.email,
      phone: nextPhone || prev.phone,
      addressLine1: nextLine1 || prev.addressLine1,
      city: nextCity || prev.city,
      state: nextState || prev.state,
      postalCode: nextPostal || prev.postalCode,
      country: nextCountry || prev.country || 'India',
      authProvider: params.authProvider || prev.authProvider || 'Email & Password',
      emailVerified: params.emailVerified,
      lastLoginAt: eventType === 'profile_update' ? prev.lastLoginAt : nowIso,
      loginCount: nextLoginCount,
    };
    store.customers[existingIdx] = updated;

    if (shouldLogLogin) {
      appendLoginAuditEvent(store, {
        accountType: 'Customer',
        eventType: auditEventLabel,
        userIdentifier: updated.uid,
        name: updated.displayName,
        email: updated.email,
        phone: updated.phone,
        authMethod: updated.authProvider,
        emailVerified: updated.emailVerified ? 'Yes' : 'No',
        timestampIso: nowIso,
      });
    }

    return updated;
  }

  function enrichCustomersWithOrderStats(store: StoredCatalogAndOrders): CustomerAccountRecord[] {
    const orderStatsByUid = new Map<string, { count: number; totalSpent: number }>();
    for (const order of store.orders) {
      if (!order.userId) continue;
      const cur = orderStatsByUid.get(order.userId) || { count: 0, totalSpent: 0 };
      cur.count += 1;
      if (order.deliveryStatus !== 'cancelled') {
        cur.totalSpent = roundTwo(cur.totalSpent + (Number(order.totalAmount) || 0));
      }
      orderStatsByUid.set(order.userId, cur);
    }

    return [...(store.customers || [])]
      .map((cust) => {
        const stats = orderStatsByUid.get(cust.uid) || { count: 0, totalSpent: 0 };
        return {
          ...cust,
          totalOrders: stats.count,
          totalSpent: stats.totalSpent,
        };
      })
      .sort((a, b) => Date.parse(b.lastLoginAt || '') - Date.parse(a.lastLoginAt || ''));
  }

  // 6. Store Admin Authentication (Username & Password)
  app.get('/api/admin/status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const envConfigured = isEnvAdminConfigured();
    const stored = readAdminAuthFile();
    const setupRequired = !envConfigured && !stored;
    res.json({
      envConfigured,
      setupRequired,
      configured: !setupRequired,
    });
  });

  app.post('/api/admin/setup', async (req, res) => {
    if (isEnvAdminConfigured()) {
      res.status(403).json({
        error: 'Admin credentials are managed by environment variables on this server.',
      });
      return;
    }
    if (readAdminAuthFile()) {
      res.status(409).json({
        error: 'Admin credentials have already been claimed. Please sign in.',
      });
      return;
    }

    const { username, password } = req.body as {
      username?: unknown;
      password?: unknown;
    };

    if (typeof username !== 'string' || username.trim().length < 4 || username.trim().length > 64) {
      res.status(400).json({ error: 'Admin username must be between 4 and 64 characters.' });
      return;
    }
    if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'Admin password must be between 8 and 128 characters.' });
      return;
    }

    const cleanUsername = username.trim();
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashPasswordScrypt(password, salt);

    writeJsonAtomic(ADMIN_AUTH_FILE, {
      username: cleanUsername,
      salt,
      hash,
      createdAt: new Date().toISOString(),
    });

    try {
      await withStoreLock((store) => {
        appendLoginAuditEvent(store, {
          accountType: 'Admin',
          eventType: 'Admin Setup',
          userIdentifier: cleanUsername,
          name: 'Store Administrator',
          email: cleanUsername,
          phone: '',
          authMethod: 'Admin Username & Password',
          emailVerified: 'Verified',
          timestampIso: new Date().toISOString(),
        });
        saveStoreDataToDisk(store);
      });
    } catch {
      // Non-blocking audit write
    }

    const token = issueAdminBearerToken(cleanUsername);
    res.status(201).json({ token, username: cleanUsername });
  });

  app.post('/api/admin/login', async (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkAdminLoginRateLimit(ip)) {
      res.status(429).json({
        error: 'Too many login attempts. Please wait a few minutes before trying again.',
      });
      return;
    }

    const { username, password } = req.body as {
      username?: unknown;
      password?: unknown;
    };

    if (
      typeof username !== 'string' ||
      typeof password !== 'string' ||
      !username.trim() ||
      !password
    ) {
      res.status(400).json({ error: 'Please enter both admin username and password.' });
      return;
    }

    const cleanUsername = username.trim();

    if (isEnvAdminConfigured()) {
      const envUser = process.env.ADMIN_USERNAME!.trim();
      const rawEnvPass = process.env.ADMIN_PASSWORD!;
      const trimmedEnvPass = rawEnvPass.trim();
      const userOk = timingSafeStringEqual(cleanUsername, envUser);
      const passOk =
        timingSafeStringEqual(password, rawEnvPass) ||
        (trimmedEnvPass.length > 0 &&
          (timingSafeStringEqual(password, trimmedEnvPass) ||
            timingSafeStringEqual(password.trim(), trimmedEnvPass)));
      if (!userOk || !passOk) {
        recordAdminLoginFailure(ip);
        res.status(401).json({ error: 'Invalid admin username or password.' });
        return;
      }
      clearAdminLoginFailures(ip);
      try {
        await withStoreLock((store) => {
          appendLoginAuditEvent(store, {
            accountType: 'Admin',
            eventType: 'Admin Login',
            userIdentifier: envUser,
            name: 'Store Administrator',
            email: envUser,
            phone: '',
            authMethod: 'Admin Username & Password',
            emailVerified: 'Verified',
            timestampIso: new Date().toISOString(),
          });
          saveStoreDataToDisk(store);
        });
      } catch {
        // Non-blocking audit write
      }
      const token = issueAdminBearerToken(envUser);
      res.json({ token, username: envUser });
      return;
    }

    const stored = readAdminAuthFile();
    if (!stored) {
      res.status(409).json({
        error: 'Admin account is not set up yet. Complete the initial admin setup first.',
      });
      return;
    }

    const userOk = timingSafeStringEqual(cleanUsername, stored.username);
    const passOk = verifyPasswordScrypt(password, stored.salt, stored.hash);
    if (!userOk || !passOk) {
      recordAdminLoginFailure(ip);
      res.status(401).json({ error: 'Invalid admin username or password.' });
      return;
    }

    clearAdminLoginFailures(ip);
    try {
      await withStoreLock((store) => {
        appendLoginAuditEvent(store, {
          accountType: 'Admin',
          eventType: 'Admin Login',
          userIdentifier: stored.username,
          name: 'Store Administrator',
          email: stored.username,
          phone: '',
          authMethod: 'Admin Username & Password',
          emailVerified: 'Verified',
          timestampIso: new Date().toISOString(),
        });
        saveStoreDataToDisk(store);
      });
    } catch {
      // Non-blocking audit write
    }
    const token = issueAdminBearerToken(stored.username);
    res.json({ token, username: stored.username });
  });

  app.post('/api/admin/login/google', async (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkAdminLoginRateLimit(ip)) {
      res.status(429).json({
        error: 'Too many login attempts. Please wait a few minutes before trying again.',
      });
      return;
    }

    const authHeader = req.headers.authorization || '';
    const headerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const bodyToken =
      typeof (req.body as { idToken?: unknown } | undefined)?.idToken === 'string'
        ? ((req.body as { idToken: string }).idToken || '').trim()
        : '';
    const idToken = headerToken || bodyToken;

    if (!idToken) {
      res.status(400).json({ error: 'Google sign-in token is required.' });
      return;
    }

    let verifiedUser: AuthenticatedUser;
    try {
      verifiedUser = await verifyFirebaseIdToken(idToken);
    } catch {
      recordAdminLoginFailure(ip);
      res.status(401).json({ error: 'Invalid or expired Google sign-in session. Please try again.' });
      return;
    }

    const cleanEmail = (verifiedUser.email || '').trim().toLowerCase();
    if (!verifiedUser.emailVerified || !cleanEmail) {
      recordAdminLoginFailure(ip);
      res.status(403).json({ error: 'Please sign in with a verified Google account.' });
      return;
    }

    if (verifiedUser.authProvider !== 'Google') {
      recordAdminLoginFailure(ip);
      res.status(403).json({ error: 'Please use Google Sign-In for direct admin access.' });
      return;
    }

    let authorized = cleanEmail === 'pmcblissproduct@gmail.com';
    if (!authorized) {
      try {
        const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
        const adminDocUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
          firebaseConfig.projectId
        )}/databases/${encodeURIComponent(dbId)}/documents/admins/${encodeURIComponent(
          verifiedUser.uid
        )}?key=${encodeURIComponent(firebaseConfig.apiKey)}`;
        const adminResp = await fetch(adminDocUrl, {
          headers: { Authorization: `Bearer ${idToken}` },
        });
        authorized = adminResp.ok;
      } catch {
        authorized = false;
      }
    }

    if (!authorized) {
      recordAdminLoginFailure(ip);
      res.status(403).json({
        error: `Signed in as ${verifiedUser.email}, which is not authorized for Store Admin access. Please use an authorized Bliss admin Google account.`,
      });
      return;
    }

    clearAdminLoginFailures(ip);
    try {
      await withStoreLock((store) => {
        appendLoginAuditEvent(store, {
          accountType: 'Admin',
          eventType: 'Admin Login',
          userIdentifier: verifiedUser.uid,
          name: verifiedUser.name || 'Store Administrator',
          email: cleanEmail,
          phone: '',
          authMethod: 'Google',
          emailVerified: 'Verified',
          timestampIso: new Date().toISOString(),
        });
        saveStoreDataToDisk(store);
      });
    } catch {
      // Non-blocking audit write
    }

    const token = issueAdminBearerToken(cleanEmail);
    res.json({ token, username: cleanEmail, email: cleanEmail });
  });

  app.get('/api/admin/me', requireAdmin, (req: AdminRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ authenticated: true, username: req.adminUser!.username });
  });

  // Customer Sign-In & Profile Audit Sync (Token-authenticated; only Admin can read/export)
  app.post('/api/customers/sync', requireSignedIn, async (req: AuthenticatedRequest, res) => {
    try {
      const body = (req.body || {}) as {
        eventType?: unknown;
        displayName?: unknown;
        phone?: unknown;
        addressLine1?: unknown;
        city?: unknown;
        state?: unknown;
        postalCode?: unknown;
        country?: unknown;
      };

      const allowedEvents = new Set(['signup', 'login', 'profile_update', 'session']);
      const eventType =
        typeof body.eventType === 'string' && allowedEvents.has(body.eventType)
          ? (body.eventType as 'signup' | 'login' | 'profile_update' | 'session')
          : 'session';

      await withStoreLock((store) => {
        const cleanEmail = (req.user!.email || '').trim().toLowerCase();
        const isDistributorAccount = (store.distributors || []).some(
          (d) =>
            d.uid === req.user!.uid ||
            (cleanEmail.length > 0 && (d.email || '').trim().toLowerCase() === cleanEmail)
        );
        if (isDistributorAccount) {
          return;
        }
        upsertCustomerFromAuth(store, {
          uid: req.user!.uid,
          email: req.user!.email,
          emailVerified: req.user!.emailVerified,
          authProvider: req.user!.authProvider,
          displayName:
            typeof body.displayName === 'string' && body.displayName.trim()
              ? body.displayName
              : req.user!.name,
          phone: typeof body.phone === 'string' ? body.phone : '',
          addressLine1: typeof body.addressLine1 === 'string' ? body.addressLine1 : '',
          city: typeof body.city === 'string' ? body.city : '',
          state: typeof body.state === 'string' ? body.state : '',
          postalCode: typeof body.postalCode === 'string' ? body.postalCode : '',
          country: typeof body.country === 'string' ? body.country : '',
          eventType,
        });
        saveStoreDataToDisk(store);
      });
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Unable to sync customer sign-in record' });
    }
  });

  app.get('/api/admin/customers', requireAdmin, async (_req: AdminRequest, res) => {
    try {
      const store = await ensureStoreDataLoaded();
      const customers = enrichCustomersWithOrderStats(store);
      const loginEvents = [...(store.loginEvents || [])].sort(
        (a, b) => Date.parse(b.timestampIso || '') - Date.parse(a.timestampIso || '')
      );
      res.json({ customers, loginEvents });
    } catch {
      res.status(500).json({ error: 'Unable to load customer sign-in records' });
    }
  });

  app.post('/api/admin/payment-config', requireAdmin, async (req: AdminRequest, res) => {
    try {
      const normalized = normalizePaymentQrConfig(req.body as Partial<PaymentQrConfig>);
      normalized.updatedAt = new Date().toISOString();
      await withStoreLock((store) => {
        store.paymentQrConfig = normalized;
        saveStoreDataToDisk(store);
      });
      res.json({ paymentQr: normalized });
    } catch {
      res.status(500).json({ error: 'Unable to save payment QR configuration' });
    }
  });

  app.post('/api/admin/store-offers', requireAdmin, async (req: AdminRequest, res) => {
    try {
      const body = (req.body || {}) as { bogoActive?: unknown };
      if (typeof body.bogoActive !== 'boolean') {
        res.status(400).json({ error: 'bogoActive boolean flag is required.' });
        return;
      }
      const nextOffers: StoreOffersConfig = {
        bogoActive: body.bogoActive,
        updatedAt: new Date().toISOString(),
      };
      await withStoreLock((store) => {
        store.storeOffers = nextOffers;
        saveStoreDataToDisk(store);
      });
      res.json({ storeOffers: nextOffers });
    } catch {
      res.status(500).json({ error: 'Unable to update storewide offer settings.' });
    }
  });

  app.post(
    '/api/admin/customers/sync',
    express.json({ limit: '2mb' }),
    requireAdmin,
    async (req: AdminRequest, res) => {
    try {
      const { customers, loginEvents } = req.body as {
        customers?: CustomerAccountRecord[];
        loginEvents?: LoginAuditRecord[];
      };
      const result = await withStoreLock((store) => {
        if (!Array.isArray(store.customers)) store.customers = [];
        if (!Array.isArray(store.loginEvents)) store.loginEvents = [];
        let changed = false;

        if (Array.isArray(customers)) {
          for (const incomingCust of customers) {
            if (!incomingCust?.uid) continue;
            const idx = store.customers.findIndex((c) => c.uid === incomingCust.uid);
            if (idx < 0) {
              store.customers.push({
                ...incomingCust,
                id: incomingCust.id || incomingCust.uid,
                customerNumber:
                  incomingCust.customerNumber || getNextCustomerNumber(store.customers),
              });
              changed = true;
            } else {
              const cur = store.customers[idx];
              const mergedLastLogin =
                Date.parse(incomingCust.lastLoginAt || '') > Date.parse(cur.lastLoginAt || '')
                  ? incomingCust.lastLoginAt
                  : cur.lastLoginAt;
              const mergedReg =
                cur.registeredAt &&
                incomingCust.registeredAt &&
                Date.parse(incomingCust.registeredAt) < Date.parse(cur.registeredAt)
                  ? incomingCust.registeredAt
                  : cur.registeredAt || incomingCust.registeredAt;
              store.customers[idx] = {
                ...cur,
                displayName: incomingCust.displayName || cur.displayName,
                email: incomingCust.email || cur.email,
                phone: incomingCust.phone || cur.phone,
                addressLine1: incomingCust.addressLine1 || cur.addressLine1,
                city: incomingCust.city || cur.city,
                state: incomingCust.state || cur.state,
                postalCode: incomingCust.postalCode || cur.postalCode,
                country: incomingCust.country || cur.country,
                registeredAt: mergedReg,
                lastLoginAt: mergedLastLogin,
                loginCount: Math.max(cur.loginCount || 1, incomingCust.loginCount || 1),
              };
              changed = true;
            }
          }
        }

        if (Array.isArray(loginEvents)) {
          const seenIds = new Set(store.loginEvents.map((e) => e.id));
          for (const evt of loginEvents) {
            if (!evt?.id || seenIds.has(evt.id)) continue;
            seenIds.add(evt.id);
            store.loginEvents.push({
              ...evt,
              entryNumber: evt.entryNumber || getNextLoginEntryNumber(store.loginEvents),
            });
            changed = true;
          }
          store.loginEvents.sort(
            (a, b) => Date.parse(b.timestampIso || '') - Date.parse(a.timestampIso || '')
          );
          if (store.loginEvents.length > 2000) {
            store.loginEvents = store.loginEvents.slice(0, 2000);
          }
        }

        if (changed) {
          saveStoreDataToDisk(store);
        }
        return {
          customers: enrichCustomersWithOrderStats(store),
          loginEvents: store.loginEvents,
        };
      });
      res.json(result);
    } catch {
      res.status(500).json({ error: 'Unable to sync customer records' });
    }
  });

  // 6b. Distributor Signup (KYC), Approval Gate & RBAC Session Endpoints
  function parseDistributorCodeSeq(code?: string): number {
    if (typeof code !== 'string') return 0;
    const match = /(\d+)$/.exec(code.trim());
    return match ? Number.parseInt(match[1], 10) || 0 : 0;
  }

  function generateNextDistributorCode(store: StoredCatalogAndOrders): string {
    let maxSeq =
      typeof store.lastDistributorNumber === 'number' && Number.isFinite(store.lastDistributorNumber)
        ? Math.max(0, Math.floor(store.lastDistributorNumber))
        : 0;
    for (const d of store.distributors || []) {
      maxSeq = Math.max(maxSeq, parseDistributorCodeSeq(d.distributorCode));
    }
    const nextSeq = maxSeq + 1;
    store.lastDistributorNumber = nextSeq;
    return `BLISS-DIST-${String(nextSeq).padStart(4, '0')}`;
  }

  async function fetchFirestoreDistributorDoc(
    uid: string,
    userIdToken: string
  ): Promise<DistributorRecord | null> {
    try {
      const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
      const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        firebaseConfig.projectId
      )}/databases/${encodeURIComponent(dbId)}/documents/distributors/${encodeURIComponent(uid)}`;
      const resp = await fetch(url, {
        headers: { Authorization: `Bearer ${userIdToken}` },
      });
      if (!resp.ok) return null;
      const docJson = (await resp.json()) as {
        updateTime?: string;
        fields?: Record<string, FirestoreRestValue>;
      };
      if (!docJson?.fields) return null;
      const raw: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(docJson.fields)) {
        raw[k] = decodeFirestoreRestValue(v);
      }
      const statusRaw = String(raw.status || 'pending');
      const status: DistributorStatusType =
        statusRaw === 'approved' || statusRaw === 'rejected' || statusRaw === 'suspended'
          ? statusRaw
          : 'pending';
      return {
        uid: String(raw.uid || uid),
        distributorCode: String(raw.distributorCode || ''),
        fullName: String(raw.fullName || ''),
        businessName: String(raw.businessName || ''),
        email: String(raw.email || ''),
        phone: String(raw.phone || ''),
        addressLine1: String(raw.addressLine1 || ''),
        city: String(raw.city || ''),
        state: String(raw.state || ''),
        postalCode: String(raw.postalCode || ''),
        aadhaarNumber: String(raw.aadhaarNumber || ''),
        panNumber: String(raw.panNumber || ''),
        aadhaarFrontMediaId: String(raw.aadhaarFrontMediaId || ''),
        aadhaarBackMediaId: String(raw.aadhaarBackMediaId || ''),
        panCardMediaId: String(raw.panCardMediaId || ''),
        status,
        rejectionReason: String(raw.rejectionReason || ''),
        approvedBy: String(raw.approvedBy || ''),
        approvedAtIso: String(raw.approvedAtIso || ''),
        discountPercent: normalizeDistributorDiscountPercent(raw.discountPercent),
        ...(typeof docJson.updateTime === 'string' ? { updatedAt: docJson.updateTime } : {}),
      };
    } catch {
      return null;
    }
  }

  function issueDistributorBearerToken(dist: {
    uid: string;
    email: string;
    distributorCode: string;
  }): string {
    const nowSec = Math.floor(Date.now() / 1000);
    const payload = {
      sub: 'distributor',
      uid: dist.uid,
      email: dist.email,
      distributorCode: dist.distributorCode,
      iat: nowSec,
      exp: nowSec + 8 * 3600,
    };
    const payloadB64 = base64UrlEncode(JSON.stringify(payload));
    const sig = crypto.createHmac('sha256', SERVER_SIGNING_SECRET).update(payloadB64).digest();
    return `${payloadB64}.${base64UrlEncode(sig)}`;
  }

  function verifyDistributorBearerToken(token: string): {
    uid: string;
    email: string;
    distributorCode: string;
  } | null {
    try {
      const parts = token.split('.');
      if (parts.length !== 2) return null;
      const [payloadB64, sigB64] = parts;
      if (!payloadB64 || !sigB64) return null;
      const expectedSig = crypto
        .createHmac('sha256', SERVER_SIGNING_SECRET)
        .update(payloadB64)
        .digest();
      const providedSig = base64UrlDecode(sigB64);
      if (expectedSig.length !== providedSig.length) return null;
      if (!crypto.timingSafeEqual(expectedSig, providedSig)) return null;

      const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8')) as {
        sub?: string;
        uid?: string;
        email?: string;
        distributorCode?: string;
        exp?: number;
      };
      const nowSec = Math.floor(Date.now() / 1000);
      if (
        payload.sub !== 'distributor' ||
        !payload.uid ||
        !payload.email ||
        !payload.exp ||
        payload.exp <= nowSec
      ) {
        return null;
      }
      return {
        uid: payload.uid,
        email: payload.email,
        distributorCode: payload.distributorCode || '',
      };
    } catch {
      return null;
    }
  }

  interface DistributorRequest extends Request {
    distributorUser?: { uid: string; email: string; distributorCode: string };
  }

  async function requireApprovedDistributor(
    req: DistributorRequest,
    res: Response,
    next: NextFunction
  ) {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Distributor sign-in required' });
      return;
    }
    const token = authHeader.slice(7).trim();
    const session = token ? verifyDistributorBearerToken(token) : null;
    if (!session) {
      res.status(401).json({ error: 'Invalid or expired distributor session' });
      return;
    }
    const store = await ensureStoreDataLoaded();
    const localRec = (store.distributors || []).find((d) => d.uid === session.uid);
    if (localRec && localRec.status !== 'approved') {
      res.status(403).json({
        error: `Distributor access blocked: current account status is ${localRec.status}.`,
      });
      return;
    }
    req.distributorUser = session;
    next();
  }

  app.post(
    '/api/distributor/kyc-media',
    express.json({ limit: '650kb' }),
    requireSignedIn,
    async (req: AuthenticatedRequest, res) => {
      try {
        const body = (req.body || {}) as {
          mediaId?: unknown;
          docType?: unknown;
          mimeType?: unknown;
          dataBase64?: unknown;
          byteSize?: unknown;
        };
        const mediaId = typeof body.mediaId === 'string' ? body.mediaId.trim() : '';
        const docType = typeof body.docType === 'string' ? body.docType.trim() : '';
        const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim() : '';
        const dataBase64 = typeof body.dataBase64 === 'string' ? body.dataBase64.trim() : '';
        const byteSize = Number(body.byteSize) || 0;

        if (!/^[a-zA-Z0-9_-]{4,128}$/.test(mediaId)) {
          res.status(400).json({ error: 'Invalid KYC media identifier' });
          return;
        }
        if (!['aadhaar_front', 'aadhaar_back', 'pan_card'].includes(docType)) {
          res.status(400).json({ error: 'Invalid KYC document type' });
          return;
        }
        if (!['image/png', 'image/jpeg', 'image/webp'].includes(mimeType)) {
          res.status(400).json({ error: 'Invalid KYC image format' });
          return;
        }
        if (dataBase64.length < 16 || dataBase64.length > 400000 || byteSize <= 0 || byteSize > 300000) {
          res.status(400).json({ error: 'KYC image payload size out of bounds' });
          return;
        }

        if (!fs.existsSync(KYC_MEDIA_DIR)) {
          fs.mkdirSync(KYC_MEDIA_DIR, { recursive: true });
        }
        const destPath = path.resolve(KYC_MEDIA_DIR, `${mediaId}.json`);
        if (!destPath.startsWith(KYC_MEDIA_DIR + path.sep)) {
          res.status(400).json({ error: 'Invalid KYC storage path' });
          return;
        }
        writeJsonAtomic(destPath, {
          mediaId,
          ownerUid: req.user!.uid,
          docType,
          mimeType,
          dataBase64,
          byteSize,
          createdAt: new Date().toISOString(),
        });
        res.status(201).json({ ok: true, mediaId });
      } catch {
        res.status(500).json({ error: 'Unable to store KYC media backup' });
      }
    }
  );

  function checkEmailBlockedForDistributorSignup(
    store: StoredCatalogAndOrders,
    rawEmail: string
  ): { allowed: true } | { allowed: false; code: string; error: string } {
    const cleanEmail = (rawEmail || '').trim().toLowerCase();
    if (!cleanEmail) {
      return {
        allowed: false,
        code: 'INVALID_EMAIL',
        error: 'Please enter a valid email address.',
      };
    }
    if (cleanEmail === 'pmcblissproduct@gmail.com') {
      return {
        allowed: false,
        code: 'ADMIN_EMAIL_RESERVED',
        error:
          'This email belongs to the store administrator and cannot be used for Distributor Sign Up.',
      };
    }

    const existingDist = (store.distributors || []).find(
      (d) => (d.email || '').trim().toLowerCase() === cleanEmail
    );
    if (existingDist) {
      return {
        allowed: false,
        code: 'DISTRIBUTOR_EMAIL_EXISTS',
        error:
          existingDist.status === 'pending'
            ? 'A distributor application with this email is already pending admin approval.'
            : existingDist.status === 'approved'
              ? 'This email is already an approved distributor. Please use Distributor Login.'
              : `A distributor application for this email already exists (Status: ${existingDist.status}).`,
      };
    }

    const existingCustomer = (store.customers || []).some(
      (c) => (c.email || '').trim().toLowerCase() === cleanEmail
    );
    const existingCustomerLogin = (store.loginEvents || []).some(
      (evt) =>
        evt.accountType === 'Customer' && (evt.email || '').trim().toLowerCase() === cleanEmail
    );
    const existingCustomerOrder = (store.orders || []).some(
      (ord) =>
        Boolean(ord.userId) &&
        !ord.userId.startsWith('guest_') &&
        (ord.customerEmail || '').trim().toLowerCase() === cleanEmail
    );

    if (existingCustomer || existingCustomerLogin || existingCustomerOrder) {
      return {
        allowed: false,
        code: 'CUSTOMER_EMAIL_EXISTS',
        error:
          'This email is already registered or logged in as a customer account. Please use a different email address for Distributor Sign Up.',
      };
    }

    return { allowed: true };
  }

  app.post('/api/distributor/check-email', async (req, res) => {
    try {
      const body = (req.body || {}) as { email?: unknown };
      const cleanEmail =
        typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 160) : '';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        res.status(400).json({ allowed: false, error: 'Please enter a valid email address.' });
        return;
      }

      const store = await ensureStoreDataLoaded();
      const localCheck = checkEmailBlockedForDistributorSignup(store, cleanEmail);
      if (!localCheck.allowed) {
        res.status(409).json(localCheck);
        return;
      }

      // Check Firebase Auth directly when lookup succeeds without leaking password
      const authUri = await callIdentityToolkit('accounts:createAuthUri', {
        identifier: cleanEmail,
        continueUri: 'http://localhost',
      }).catch(() => null);
      if (authUri?.ok && authUri.data?.registered === true) {
        res.status(409).json({
          allowed: false,
          code: 'CUSTOMER_EMAIL_EXISTS',
          error:
            'This email is already registered or signed in as a customer account. Please use a different email address for Distributor Sign Up.',
        });
        return;
      }

      res.json({ allowed: true });
    } catch {
      res.status(500).json({ error: 'Unable to validate distributor email availability.' });
    }
  });

  app.post('/api/distributor/register', requireSignedIn, async (req: AuthenticatedRequest, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const fullName = typeof body.fullName === 'string' ? body.fullName.trim().slice(0, 100) : '';
      const businessName =
        typeof body.businessName === 'string' ? body.businessName.trim().slice(0, 120) : '';
      const phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 30) : '';
      const addressLine1 =
        typeof body.addressLine1 === 'string' ? body.addressLine1.trim().slice(0, 160) : '';
      const city = typeof body.city === 'string' ? body.city.trim().slice(0, 80) : '';
      const state = typeof body.state === 'string' ? body.state.trim().slice(0, 80) : '';
      const postalCode =
        typeof body.postalCode === 'string' ? body.postalCode.trim().slice(0, 24) : '';
      const aadhaarNumber =
        typeof body.aadhaarNumber === 'string' ? body.aadhaarNumber.replace(/\D/g, '') : '';
      const panNumber =
        typeof body.panNumber === 'string' ? body.panNumber.trim().toUpperCase() : '';
      const aadhaarFrontMediaId =
        typeof body.aadhaarFrontMediaId === 'string' ? body.aadhaarFrontMediaId.trim() : '';
      const aadhaarBackMediaId =
        typeof body.aadhaarBackMediaId === 'string' ? body.aadhaarBackMediaId.trim() : '';
      const panCardMediaId =
        typeof body.panCardMediaId === 'string' ? body.panCardMediaId.trim() : '';

      const phoneDigits = phone.replace(/\D/g, '');
      if (fullName.length < 2) {
        res.status(400).json({ error: 'Full name must be at least 2 characters.' });
        return;
      }
      if (phoneDigits.length < 10 || phoneDigits.length > 13) {
        res.status(400).json({ error: 'Please enter a valid 10-13 digit phone number.' });
        return;
      }
      if (addressLine1.length < 3 || city.length < 2 || state.length < 2 || postalCode.length < 4) {
        res.status(400).json({ error: 'Please enter a complete business/residential address.' });
        return;
      }
      if (!/^[0-9]{12}$/.test(aadhaarNumber)) {
        res.status(400).json({ error: 'Aadhaar number must be exactly 12 digits.' });
        return;
      }
      if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(panNumber)) {
        res.status(400).json({ error: 'Please enter a valid 10-character PAN number (e.g., ABCDE1234F).' });
        return;
      }
      if (
        !/^[a-zA-Z0-9_-]{4,128}$/.test(aadhaarFrontMediaId) ||
        !/^[a-zA-Z0-9_-]{4,128}$/.test(aadhaarBackMediaId) ||
        !/^[a-zA-Z0-9_-]{4,128}$/.test(panCardMediaId)
      ) {
        res.status(400).json({
          error: 'Please upload Aadhaar Front, Aadhaar Back, and PAN Card images.',
        });
        return;
      }

      const regResult = await withStoreLock((store) => {
        if (!Array.isArray(store.distributors)) store.distributors = [];
        const existingIdx = store.distributors.findIndex((d) => d.uid === req.user!.uid);
        const nowIso = new Date().toISOString();

        if (existingIdx >= 0) {
          const existing = store.distributors[existingIdx];
          return { existing: true as const, distributor: existing };
        }

        const emailCheck = checkEmailBlockedForDistributorSignup(store, req.user!.email);
        if (!emailCheck.allowed) {
          return { duplicateError: emailCheck.error };
        }

        const dupAadhaar = store.distributors.find((d) => d.aadhaarNumber === aadhaarNumber);
        if (dupAadhaar) {
          return {
            duplicateError: 'An application with this Aadhaar number is already registered.',
          };
        }
        const dupPan = store.distributors.find((d) => d.panNumber === panNumber);
        if (dupPan) {
          return {
            duplicateError: 'An application with this PAN number is already registered.',
          };
        }

        const created: DistributorRecord = {
          uid: req.user!.uid,
          distributorCode: '',
          fullName,
          businessName,
          email: req.user!.email,
          phone,
          addressLine1,
          city,
          state,
          postalCode,
          aadhaarNumber,
          panNumber,
          aadhaarFrontMediaId,
          aadhaarBackMediaId,
          panCardMediaId,
          status: 'pending',
          rejectionReason: '',
          approvedBy: '',
          approvedAtIso: '',
          discountPercent: 0,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        store.distributors.unshift(created);
        saveStoreDataToDisk(store);
        return { existing: false as const, distributor: created };
      });

      if ('duplicateError' in regResult) {
        res.status(409).json({ error: regResult.duplicateError });
        return;
      }

      res.status(regResult.existing ? 200 : 201).json({
        distributor: regResult.distributor,
        status: regResult.distributor.status,
      });
    } catch {
      res.status(500).json({ error: 'Unable to submit distributor application.' });
    }
  });

  app.post('/api/distributor/session', requireSignedIn, async (req: AuthenticatedRequest, res) => {
    try {
      const uid = req.user!.uid;
      const cloudDist = await fetchFirestoreDistributorDoc(uid, req.user!.rawToken);

      const resolved = await withStoreLock((store) => {
        if (!Array.isArray(store.distributors)) store.distributors = [];
        const localIdx = store.distributors.findIndex((d) => d.uid === uid);
        const localRec = localIdx >= 0 ? store.distributors[localIdx] : null;

        if (cloudDist) {
          const merged: DistributorRecord = {
            ...(localRec || {}),
            ...cloudDist,
            createdAt: localRec?.createdAt || new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };
          if (localIdx >= 0) {
            store.distributors[localIdx] = merged;
          } else {
            store.distributors.unshift(merged);
          }
          saveStoreDataToDisk(store);
          return merged;
        }
        return localRec;
      });

      if (!resolved) {
        res.status(403).json({
          code: 'NOT_DISTRIBUTOR',
          error:
            'No distributor application is registered for this email. Please complete Distributor Sign Up (KYC) first.',
        });
        return;
      }

      if (resolved.status === 'pending') {
        res.status(403).json({
          code: 'PENDING_APPROVAL',
          status: 'pending',
          error:
            'Your distributor application is currently pending admin approval. You can log in once an administrator approves your KYC details.',
        });
        return;
      }

      if (resolved.status === 'rejected') {
        res.status(403).json({
          code: 'REJECTED',
          status: 'rejected',
          rejectionReason: resolved.rejectionReason,
          error: resolved.rejectionReason
            ? `Your distributor application was rejected: ${resolved.rejectionReason}`
            : 'Your distributor application was rejected by the store administrator.',
        });
        return;
      }

      if (resolved.status === 'suspended') {
        res.status(403).json({
          code: 'SUSPENDED',
          status: 'suspended',
          rejectionReason: resolved.rejectionReason,
          error: resolved.rejectionReason
            ? `Your distributor account is currently suspended: ${resolved.rejectionReason}`
            : 'Your distributor account is currently suspended. Please contact Bliss support.',
        });
        return;
      }

      const token = issueDistributorBearerToken({
        uid: resolved.uid,
        email: resolved.email,
        distributorCode: resolved.distributorCode,
      });

      res.json({
        token,
        distributor: resolved,
      });
    } catch {
      res.status(500).json({ error: 'Unable to verify distributor session.' });
    }
  });

  async function callIdentityToolkit(
    endpoint: string,
    payload: Record<string, unknown>
  ): Promise<{
    ok: boolean;
    status: number;
    data: Record<string, unknown>;
    errorCode: string;
  }> {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/${endpoint}?key=${encodeURIComponent(
        firebaseConfig.apiKey
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    );
    const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
    const errObj = data?.error as { message?: string } | undefined;
    const rawCode = typeof errObj?.message === 'string' ? errObj.message.split(' ')[0].trim() : '';
    return {
      ok: resp.ok,
      status: resp.status,
      data,
      errorCode: rawCode,
    };
  }

  async function commitDistributorAndKycToFirestore(
    userIdToken: string,
    dist: DistributorRecord,
    mediaItems: Array<{
      mediaId: string;
      docType: string;
      mimeType: string;
      dataBase64: string;
      byteSize: number;
    }>
  ): Promise<{ ok: boolean; error?: string }> {
    try {
      const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
      const projectId = firebaseConfig.projectId;
      const docPrefix = `projects/${projectId}/databases/${dbId}/documents`;

      const writes = [
        ...mediaItems.map((m) => ({
          update: {
            name: `${docPrefix}/distributorKycMedia/${m.mediaId}`,
            fields: {
              ownerUid: { stringValue: dist.uid },
              docType: { stringValue: m.docType },
              mimeType: { stringValue: m.mimeType },
              dataBase64: { stringValue: m.dataBase64 },
              byteSize: { integerValue: String(Math.round(m.byteSize)) },
            },
          },
          updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
          currentDocument: { exists: false },
        })),
        {
          update: {
            name: `${docPrefix}/distributors/${dist.uid}`,
            fields: {
              uid: { stringValue: dist.uid },
              distributorCode: { stringValue: dist.distributorCode },
              fullName: { stringValue: dist.fullName },
              businessName: { stringValue: dist.businessName },
              email: { stringValue: dist.email },
              phone: { stringValue: dist.phone },
              addressLine1: { stringValue: dist.addressLine1 },
              city: { stringValue: dist.city },
              state: { stringValue: dist.state },
              postalCode: { stringValue: dist.postalCode },
              aadhaarNumber: { stringValue: dist.aadhaarNumber },
              panNumber: { stringValue: dist.panNumber },
              aadhaarFrontMediaId: { stringValue: dist.aadhaarFrontMediaId },
              aadhaarBackMediaId: { stringValue: dist.aadhaarBackMediaId },
              panCardMediaId: { stringValue: dist.panCardMediaId },
              status: { stringValue: dist.status },
              rejectionReason: { stringValue: dist.rejectionReason },
              approvedBy: { stringValue: dist.approvedBy },
              approvedAtIso: { stringValue: dist.approvedAtIso },
              discountPercent: { doubleValue: normalizeDistributorDiscountPercent(dist.discountPercent) },
            },
          },
          updateTransforms: [
            { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
          currentDocument: { exists: false },
        },
      ];

      const commitUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        projectId
      )}/databases/${encodeURIComponent(dbId)}/documents:commit`;
      const resp = await fetch(commitUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userIdToken}`,
        },
        body: JSON.stringify({ writes }),
      });
      if (!resp.ok) {
        const text = await resp.text().catch(() => '');
        return { ok: false, error: `Firestore sync HTTP ${resp.status}: ${text.slice(0, 200)}` };
      }
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to sync distributor record to Firestore.',
      };
    }
  }

  app.post(
    '/api/distributor/signup-fallback',
    express.json({ limit: '2.5mb' }),
    async (req, res) => {
      try {
        const body = (req.body || {}) as Record<string, unknown>;
        const fullName = typeof body.fullName === 'string' ? body.fullName.trim().slice(0, 100) : '';
        const businessName =
          typeof body.businessName === 'string' ? body.businessName.trim().slice(0, 120) : '';
        const cleanEmail =
          typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 160) : '';
        const password = typeof body.password === 'string' ? body.password : '';
        const phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 30) : '';
        const addressLine1 =
          typeof body.addressLine1 === 'string' ? body.addressLine1.trim().slice(0, 160) : '';
        const city = typeof body.city === 'string' ? body.city.trim().slice(0, 80) : '';
        const state = typeof body.state === 'string' ? body.state.trim().slice(0, 80) : '';
        const postalCode =
          typeof body.postalCode === 'string' ? body.postalCode.trim().slice(0, 24) : '';
        const aadhaarNumber =
          typeof body.aadhaarNumber === 'string' ? body.aadhaarNumber.replace(/\D/g, '') : '';
        const panNumber =
          typeof body.panNumber === 'string' ? body.panNumber.trim().toUpperCase() : '';

        if (fullName.length < 2) {
          res.status(400).json({ error: 'Full name must be at least 2 characters.' });
          return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
          res.status(400).json({ error: 'Please enter a valid email address.' });
          return;
        }
        if (password.length < 6) {
          res.status(400).json({ error: 'Password must be at least 6 characters long.' });
          return;
        }
        const phoneDigits = phone.replace(/\D/g, '');
        if (phoneDigits.length < 10 || phoneDigits.length > 13) {
          res.status(400).json({ error: 'Please enter a valid 10-13 digit mobile number.' });
          return;
        }
        if (addressLine1.length < 3 || city.length < 2 || state.length < 2 || postalCode.length < 4) {
          res.status(400).json({ error: 'Please complete your full residential or business address.' });
          return;
        }
        if (!/^[0-9]{12}$/.test(aadhaarNumber)) {
          res.status(400).json({ error: 'Aadhaar card number must be exactly 12 digits.' });
          return;
        }
        if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(panNumber)) {
          res.status(400).json({ error: 'PAN card number must match the format ABCDE1234F.' });
          return;
        }

        const rawMediaInputs = [
          { docType: 'aadhaar_front', raw: body.aadhaarFront },
          { docType: 'aadhaar_back', raw: body.aadhaarBack },
          { docType: 'pan_card', raw: body.panCard },
        ] as const;

        const validatedMedia: Array<{
          mediaId: string;
          docType: string;
          mimeType: string;
          dataBase64: string;
          byteSize: number;
        }> = [];

        for (const item of rawMediaInputs) {
          const obj = (item.raw || {}) as {
            mimeType?: unknown;
            dataBase64?: unknown;
            byteSize?: unknown;
          };
          const mimeType = typeof obj.mimeType === 'string' ? obj.mimeType.trim() : '';
          const dataBase64 = typeof obj.dataBase64 === 'string' ? obj.dataBase64.trim() : '';
          const byteSize = Number(obj.byteSize) || 0;
          if (!['image/png', 'image/jpeg', 'image/webp'].includes(mimeType)) {
            res.status(400).json({ error: 'All KYC documents must be PNG, JPG, or WebP images.' });
            return;
          }
          if (dataBase64.length < 16 || dataBase64.length > 400000 || byteSize <= 0 || byteSize > 300000) {
            res.status(400).json({ error: 'KYC image payload size out of bounds.' });
            return;
          }
          const rand = crypto.randomBytes(4).toString('hex');
          validatedMedia.push({
            mediaId: `kyc_${item.docType}_${Date.now().toString(36)}_${rand}`,
            docType: item.docType,
            mimeType,
            dataBase64,
            byteSize,
          });
        }

        const preCheck = await ensureStoreDataLoaded();
        const emailCheck = checkEmailBlockedForDistributorSignup(preCheck, cleanEmail);
        if (!emailCheck.allowed) {
          res.status(409).json({ error: emailCheck.error });
          return;
        }
        if ((preCheck.distributors || []).some((d) => d.aadhaarNumber === aadhaarNumber)) {
          res.status(409).json({
            error: 'An application with this Aadhaar number is already registered.',
          });
          return;
        }
        if ((preCheck.distributors || []).some((d) => d.panNumber === panNumber)) {
          res.status(409).json({
            error: 'An application with this PAN number is already registered.',
          });
          return;
        }

        const authResp = await callIdentityToolkit('accounts:signUp', {
          email: cleanEmail,
          password,
          returnSecureToken: true,
        });

        if (!authResp.ok) {
          const code = authResp.errorCode;
          if (code === 'EMAIL_EXISTS') {
            res.status(409).json({
              error:
                'This email is already registered or signed in as a customer account. Please use a different email address for Distributor Sign Up.',
            });
            return;
          }
          if (code === 'OPERATION_NOT_ALLOWED' || code === 'PASSWORD_LOGIN_DISABLED') {
            res.status(400).json({
              error:
                'Email/password sign-up is currently disabled in Firebase Console. Please enable Email/Password under Authentication > Sign-in method.',
            });
            return;
          }
          if (code === 'INVALID_EMAIL') {
            res.status(400).json({ error: 'Please enter a valid email address.' });
            return;
          }
          if (code === 'WEAK_PASSWORD') {
            res.status(400).json({ error: 'Password must be at least 6 characters long.' });
            return;
          }
          if (code === 'TOO_MANY_ATTEMPTS_TRY_LATER') {
            res.status(429).json({
              error: 'Too many signup attempts. Please wait a few minutes and try again.',
            });
            return;
          }
          res.status(400).json({
            error: authResp.errorCode
              ? `Authentication error (${authResp.errorCode}).`
              : 'Unable to register distributor account.',
          });
          return;
        }

        const uid = String(authResp.data.localId || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
        const idToken = String(authResp.data.idToken || '');
        const ownerEmail = String(authResp.data.email || cleanEmail).trim().toLowerCase().slice(0, 160);
        if (!uid || !idToken) {
          res.status(502).json({ error: 'Authentication service returned an incomplete session.' });
          return;
        }

        // Update display name silently
        void callIdentityToolkit('accounts:update', {
          idToken,
          displayName: fullName,
          returnSecureToken: false,
        }).catch(() => null);

        // Check existing distributor application in Firestore or local disk
        const existingCloud = await fetchFirestoreDistributorDoc(uid, idToken);
        if (existingCloud) {
          res.status(409).json({
            error:
              existingCloud.status === 'pending'
                ? 'A distributor application with this email is already pending admin approval.'
                : existingCloud.status === 'approved'
                  ? 'This email is already an approved distributor. Please use Distributor Login.'
                  : `A distributor application for this email already exists (Status: ${existingCloud.status}).`,
          });
          return;
        }

        const nowIso = new Date().toISOString();
        const created: DistributorRecord = {
          uid,
          distributorCode: '',
          fullName,
          businessName,
          email: ownerEmail,
          phone,
          addressLine1,
          city,
          state,
          postalCode,
          aadhaarNumber,
          panNumber,
          aadhaarFrontMediaId: validatedMedia[0].mediaId,
          aadhaarBackMediaId: validatedMedia[1].mediaId,
          panCardMediaId: validatedMedia[2].mediaId,
          status: 'pending',
          rejectionReason: '',
          approvedBy: '',
          approvedAtIso: '',
          discountPercent: 0,
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        // Persist KYC images locally
        if (!fs.existsSync(KYC_MEDIA_DIR)) {
          fs.mkdirSync(KYC_MEDIA_DIR, { recursive: true });
        }
        for (const m of validatedMedia) {
          const destPath = path.resolve(KYC_MEDIA_DIR, `${m.mediaId}.json`);
          if (destPath.startsWith(KYC_MEDIA_DIR + path.sep)) {
            writeJsonAtomic(destPath, {
              mediaId: m.mediaId,
              ownerUid: uid,
              docType: m.docType,
              mimeType: m.mimeType,
              dataBase64: m.dataBase64,
              byteSize: m.byteSize,
              createdAt: nowIso,
            });
          }
        }

        // Persist distributor record locally
        const regResult = await withStoreLock((store) => {
          if (!Array.isArray(store.distributors)) store.distributors = [];
          const existingLocal = store.distributors.find((d) => d.uid === uid);
          if (existingLocal) {
            return { existingLocal };
          }
          store.distributors.unshift(created);
          saveStoreDataToDisk(store);
          return { existingLocal: null };
        });

        if (regResult.existingLocal) {
          const ex = regResult.existingLocal;
          res.status(409).json({
            error:
              ex.status === 'pending'
                ? 'A distributor application with this email is already pending admin approval.'
                : ex.status === 'approved'
                  ? 'This email is already an approved distributor. Please use Distributor Login.'
                  : `A distributor application for this email already exists (Status: ${ex.status}).`,
          });
          return;
        }

        // Sync to Firestore so live/preview admin consoles stay synchronized
        const fsSync = await commitDistributorAndKycToFirestore(idToken, created, validatedMedia);
        if (!fsSync.ok) {
          console.warn('Firestore distributor fallback sync notice:', fsSync.error);
        }

        void callIdentityToolkit('accounts:sendOobCode', {
          requestType: 'VERIFY_EMAIL',
          idToken,
        }).catch(() => null);

        res.status(201).json({
          distributor: created,
          status: 'pending',
        });
      } catch (err) {
        console.error('Distributor signup fallback error:', err);
        res.status(500).json({ error: 'Unable to submit distributor application.' });
      }
    }
  );

  app.post('/api/distributor/login-fallback', async (req, res) => {
    try {
      const body = (req.body || {}) as { email?: unknown; password?: unknown };
      const cleanEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      if (!cleanEmail || !password) {
        res.status(400).json({ error: 'Please enter both your email address and password.' });
        return;
      }

      const authResp = await callIdentityToolkit('accounts:signInWithPassword', {
        email: cleanEmail,
        password,
        returnSecureToken: true,
      });

      if (!authResp.ok) {
        const code = authResp.errorCode;
        if (
          code === 'INVALID_LOGIN_CREDENTIALS' ||
          code === 'INVALID_PASSWORD' ||
          code === 'EMAIL_NOT_FOUND'
        ) {
          res.status(401).json({ error: 'Invalid distributor email or password.' });
          return;
        }
        if (code === 'TOO_MANY_ATTEMPTS_TRY_LATER') {
          res.status(429).json({ error: 'Too many failed attempts. Please wait a moment and try again.' });
          return;
        }
        res.status(401).json({ error: 'Unable to sign in right now.' });
        return;
      }

      const uid = String(authResp.data.localId || '');
      const idToken = String(authResp.data.idToken || '');
      if (!uid || !idToken) {
        res.status(502).json({ error: 'Authentication service returned an incomplete session.' });
        return;
      }

      const cloudDist = await fetchFirestoreDistributorDoc(uid, idToken);
      const resolved = await withStoreLock((store) => {
        if (!Array.isArray(store.distributors)) store.distributors = [];
        const localIdx = store.distributors.findIndex((d) => d.uid === uid);
        const localRec = localIdx >= 0 ? store.distributors[localIdx] : null;
        if (cloudDist) {
          const merged: DistributorRecord = {
            ...(localRec || {}),
            ...cloudDist,
            createdAt: localRec?.createdAt || new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };
          if (localIdx >= 0) {
            store.distributors[localIdx] = merged;
          } else {
            store.distributors.unshift(merged);
          }
          saveStoreDataToDisk(store);
          return merged;
        }
        return localRec;
      });

      if (!resolved) {
        res.status(403).json({
          code: 'NOT_DISTRIBUTOR',
          error:
            'No distributor application is registered for this email. Please complete Distributor Sign Up (KYC) first.',
        });
        return;
      }

      if (resolved.status === 'pending') {
        res.status(403).json({
          code: 'PENDING_APPROVAL',
          status: 'pending',
          error:
            'Your distributor application is currently pending admin approval. You can log in once an administrator approves your KYC details.',
        });
        return;
      }

      if (resolved.status === 'rejected') {
        res.status(403).json({
          code: 'REJECTED',
          status: 'rejected',
          rejectionReason: resolved.rejectionReason,
          error: resolved.rejectionReason
            ? `Your distributor application was rejected: ${resolved.rejectionReason}`
            : 'Your distributor application was rejected by the store administrator.',
        });
        return;
      }

      if (resolved.status === 'suspended') {
        res.status(403).json({
          code: 'SUSPENDED',
          status: 'suspended',
          rejectionReason: resolved.rejectionReason,
          error: resolved.rejectionReason
            ? `Your distributor account is currently suspended: ${resolved.rejectionReason}`
            : 'Your distributor account is currently suspended. Please contact Bliss support.',
        });
        return;
      }

      const token = issueDistributorBearerToken({
        uid: resolved.uid,
        email: resolved.email,
        distributorCode: resolved.distributorCode,
      });

      res.json({
        token,
        distributor: resolved,
      });
    } catch {
      res.status(500).json({ error: 'Unable to sign in right now.' });
    }
  });

  app.post('/api/auth/password-reset-fallback', async (req, res) => {
    try {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
      if (!email) {
        res.status(400).json({ error: 'Please enter your registered email address.' });
        return;
      }
      const resp = await callIdentityToolkit('accounts:sendOobCode', {
        requestType: 'PASSWORD_RESET',
        email,
      });
      if (!resp.ok) {
        const code = resp.errorCode;
        if (code === 'EMAIL_NOT_FOUND') {
          res.status(404).json({ error: 'No account was found with this email address.' });
          return;
        }
        if (code === 'INVALID_EMAIL') {
          res.status(400).json({ error: 'Please enter a valid email address.' });
          return;
        }
        if (code === 'OPERATION_NOT_ALLOWED') {
          res.status(400).json({
            error:
              'Email/Password sign-in is disabled in Firebase Console. Enable Email/Password under Authentication > Sign-in method.',
          });
          return;
        }
        res.status(400).json({ error: 'Unable to send password reset email right now.' });
        return;
      }
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Unable to send password reset email right now.' });
    }
  });

  app.get('/api/distributor/me', requireApprovedDistributor, async (req: DistributorRequest, res) => {
    try {
      const store = await ensureStoreDataLoaded();
      const rec = (store.distributors || []).find((d) => d.uid === req.distributorUser!.uid);
      if (!rec || rec.status !== 'approved') {
        res.status(403).json({ error: 'Distributor approval required.' });
        return;
      }
      res.json({ distributor: rec });
    } catch {
      res.status(500).json({ error: 'Unable to load distributor profile.' });
    }
  });

  app.get('/api/admin/distributors', requireAdmin, async (_req: AdminRequest, res) => {
    try {
      const store = await ensureStoreDataLoaded();
      const sorted = [...(store.distributors || [])].sort((a, b) => {
        if (a.status === 'pending' && b.status !== 'pending') return -1;
        if (b.status === 'pending' && a.status !== 'pending') return 1;
        return Date.parse(b.createdAt || '') - Date.parse(a.createdAt || '');
      });
      res.json({ distributors: sorted });
    } catch {
      res.status(500).json({ error: 'Unable to load distributors.' });
    }
  });

  app.post(
    '/api/admin/distributors/sync',
    express.json({ limit: '2mb' }),
    requireAdmin,
    async (req: AdminRequest, res) => {
    try {
      const { distributors } = req.body as { distributors?: DistributorRecord[] };
      if (!Array.isArray(distributors)) {
        res.status(400).json({ error: 'Distributors array required' });
        return;
      }
      const result = await withStoreLock((store) => {
        if (!Array.isArray(store.distributors)) store.distributors = [];
        let changed = false;

        for (const inc of distributors) {
          if (!inc?.uid) continue;
          const incDiscount = normalizeDistributorDiscountPercent(inc.discountPercent);
          const seq = parseDistributorCodeSeq(inc.distributorCode);
          if (seq > (store.lastDistributorNumber || 0)) {
            store.lastDistributorNumber = seq;
          }
          const idx = store.distributors.findIndex((d) => d.uid === inc.uid);
          if (idx < 0) {
            store.distributors.push({
              ...inc,
              discountPercent: incDiscount,
              createdAt: inc.createdAt || new Date().toISOString(),
              updatedAt: inc.updatedAt || new Date().toISOString(),
            });
            changed = true;
          } else {
            const cur = store.distributors[idx];
            const incMs = Date.parse(inc.updatedAt || '') || 0;
            const curMs = Date.parse(cur.updatedAt || '') || 0;
            if (
              incMs > curMs ||
              (cur.status === 'pending' && inc.status !== 'pending') ||
              (!cur.distributorCode && inc.distributorCode)
            ) {
              store.distributors[idx] = {
                ...cur,
                ...inc,
                discountPercent: incDiscount,
                createdAt: cur.createdAt || inc.createdAt,
                updatedAt: inc.updatedAt || cur.updatedAt,
              };
              changed = true;
            }
          }
        }

        if (changed) {
          store.distributors.sort((a, b) => {
            if (a.status === 'pending' && b.status !== 'pending') return -1;
            if (b.status === 'pending' && a.status !== 'pending') return 1;
            return Date.parse(b.createdAt || '') - Date.parse(a.createdAt || '');
          });
          saveStoreDataToDisk(store);
        }

        return { distributors: store.distributors };
      });
      res.json(result);
    } catch {
      res.status(500).json({ error: 'Unable to sync distributors' });
    }
  });

  app.patch('/api/admin/distributors/:uid', requireAdmin, async (req: AdminRequest, res) => {
    try {
      const uid = String(req.params.uid || '').trim();
      const { status, rejectionReason, discountPercent, distributorSnapshot } = req.body as {
        status?: DistributorStatusType;
        rejectionReason?: string;
        discountPercent?: unknown;
        distributorSnapshot?: DistributorRecord;
      };
      const allowedStatuses: DistributorStatusType[] = [
        'pending',
        'approved',
        'rejected',
        'suspended',
      ];
      if (status !== undefined && !allowedStatuses.includes(status)) {
        res.status(400).json({ error: 'Valid distributor status is required.' });
        return;
      }

      const hasDiscountUpdate = discountPercent !== undefined && discountPercent !== null && discountPercent !== '';
      let parsedDiscount = 0;
      if (hasDiscountUpdate) {
        const rawNum =
          typeof discountPercent === 'number' ? discountPercent : Number(String(discountPercent).trim());
        if (!Number.isFinite(rawNum) || rawNum < 0 || rawNum > MAX_DISTRIBUTOR_DISCOUNT_PERCENT) {
          res.status(400).json({
            error: `Discount percentage must be between 0% and ${MAX_DISTRIBUTOR_DISCOUNT_PERCENT}%.`,
          });
          return;
        }
        parsedDiscount = normalizeDistributorDiscountPercent(rawNum);
      }

      if (status === undefined && !hasDiscountUpdate) {
        res.status(400).json({ error: 'Provide a distributor status or discount percentage to update.' });
        return;
      }

      const patchResult = await withStoreLock((store) => {
        if (!Array.isArray(store.distributors)) store.distributors = [];
        let idx = store.distributors.findIndex((d) => d.uid === uid);
        if (idx < 0 && distributorSnapshot && distributorSnapshot.uid === uid) {
          store.distributors.unshift({
            ...distributorSnapshot,
            discountPercent: normalizeDistributorDiscountPercent(distributorSnapshot.discountPercent),
            createdAt: distributorSnapshot.createdAt || new Date().toISOString(),
            updatedAt: distributorSnapshot.updatedAt || new Date().toISOString(),
          });
          idx = 0;
        }
        if (idx < 0) {
          return { notFound: true as const };
        }

        const existing = store.distributors[idx];
        const resolvedStatus: DistributorStatusType = status ?? existing.status;
        const nowIso = new Date().toISOString();
        const nextCode =
          resolvedStatus === 'approved'
            ? existing.distributorCode || generateNextDistributorCode(store)
            : existing.distributorCode;

        const updated: DistributorRecord = {
          ...existing,
          status: resolvedStatus,
          distributorCode: nextCode,
          rejectionReason:
            resolvedStatus === 'rejected' || resolvedStatus === 'suspended'
              ? String(rejectionReason ?? existing.rejectionReason ?? '').trim().slice(0, 300)
              : '',
          approvedBy:
            resolvedStatus === 'approved'
              ? existing.approvedBy || req.adminUser!.username
              : existing.approvedBy,
          approvedAtIso:
            resolvedStatus === 'approved' ? existing.approvedAtIso || nowIso : existing.approvedAtIso,
          discountPercent: hasDiscountUpdate
            ? parsedDiscount
            : normalizeDistributorDiscountPercent(existing.discountPercent),
          updatedAt: nowIso,
        };

        store.distributors[idx] = updated;
        saveStoreDataToDisk(store);
        return { distributor: updated };
      });

      if ('notFound' in patchResult) {
        res.status(404).json({ error: 'Distributor record not found.' });
        return;
      }
      res.json({ distributor: patchResult.distributor });
    } catch {
      res.status(500).json({ error: 'Unable to update distributor status.' });
    }
  });

  // Public Coupon Validation Endpoint (Exact-code lookup only; never leaks full coupon list)
  app.post('/api/coupons/validate', async (req, res) => {
    try {
      const { code: rawCode, subtotal: rawSubtotal, items: rawItems } = req.body as {
        code?: unknown;
        subtotal?: unknown;
        items?: Array<{ productId?: unknown; quantity?: unknown; unitPrice?: unknown }>;
      };
      const code = normalizeCouponCode(rawCode);
      if (!isValidCouponCodeFormat(code)) {
        res.status(400).json({
          error: 'Enter a valid coupon code (2–32 letters, numbers, hyphens, or underscores).',
        });
        return;
      }

      const coupon = await fetchAuthoritativeCoupon(code);
      if (!coupon) {
        res.status(404).json({ error: `Coupon code "${code}" was not found.` });
        return;
      }
      if (!coupon.isActive) {
        res.status(400).json({ error: `Coupon code "${code}" is currently inactive.` });
        return;
      }

      const store = await ensureStoreDataLoaded();
      const resolvedItems: CouponLineItemInput[] = [];
      let authoritativeSubtotal = 0;

      if (Array.isArray(rawItems) && rawItems.length > 0) {
        for (const entry of rawItems.slice(0, 50)) {
          const qty = Math.max(0, Math.floor(Number(entry?.quantity) || 0));
          if (qty <= 0) continue;
          const productId = typeof entry?.productId === 'string' ? entry.productId.trim() : '';
          const catalogProd = productId
            ? store.products.find((p) => p.id === productId && p.isActive)
            : undefined;
          const unitPrice = catalogProd
            ? catalogProd.price
            : Math.max(0, roundTwo(Number(entry?.unitPrice) || 0));
          if (unitPrice > 0) {
            resolvedItems.push({ unitPrice, quantity: qty });
            authoritativeSubtotal = roundTwo(authoritativeSubtotal + roundTwo(unitPrice * qty));
          }
        }
      }

      const subtotal =
        authoritativeSubtotal > 0
          ? authoritativeSubtotal
          : typeof rawSubtotal === 'number' && Number.isFinite(rawSubtotal) && rawSubtotal >= 0
            ? roundTwo(rawSubtotal)
            : 0;

      if (coupon.discountType === 'bogo') {
        const totalUnits = countCouponEligibleUnits(resolvedItems);
        if (totalUnits < BOGO_MIN_ITEMS_REQUIRED) {
          res.status(400).json({
            error: `1+1 offer (${coupon.code}) requires buying at least ${BOGO_MIN_ITEMS_REQUIRED} products.`,
          });
          return;
        }
      }

      const discountAmount = calculateCouponDiscount(subtotal, coupon, undefined, resolvedItems);

      res.json({
        valid: true,
        coupon: {
          code: coupon.code,
          discountType: coupon.discountType,
          discountValue: coupon.discountValue,
          description: coupon.description || '',
          isActive: coupon.isActive,
        },
        discountAmount,
      });
    } catch {
      res.status(500).json({ error: 'Unable to validate coupon code right now.' });
    }
  });

  // Admin Coupon Management APIs
  app.get('/api/admin/coupons', requireAdmin, async (_req: AdminRequest, res) => {
    try {
      const store = await ensureStoreDataLoaded();
      const coupons = [...(store.coupons || [])].sort((a, b) =>
        (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '')
      );
      res.json({ coupons });
    } catch {
      res.status(500).json({ error: 'Unable to load coupon codes.' });
    }
  });

  app.post('/api/admin/coupons', requireAdmin, async (req: AdminRequest, res) => {
    try {
      const { code: rawCode, discountType: rawType, discountValue: rawValue, description: rawDesc, isActive } =
        req.body as {
          code?: unknown;
          discountType?: unknown;
          discountValue?: unknown;
          description?: unknown;
          isActive?: unknown;
        };

      const code = normalizeCouponCode(rawCode);
      if (!isValidCouponCodeFormat(code)) {
        res.status(400).json({
          error: 'Coupon code must be 2–32 characters using only letters, numbers, hyphens, or underscores.',
        });
        return;
      }
      if (rawType !== 'fixed' && rawType !== 'percent' && rawType !== 'bogo') {
        res.status(400).json({
          error: 'Select Fixed Price Discount, Percentage on Products, or 1+1 Offer.',
        });
        return;
      }

      let resolvedDiscountValue = 0;
      if (rawType !== 'bogo') {
        const parsedValue =
          typeof rawValue === 'number' ? rawValue : Number(String(rawValue ?? '').trim());
        const maxVal = rawType === 'percent' ? MAX_COUPON_PERCENT : MAX_COUPON_FIXED_AMOUNT;
        if (!Number.isFinite(parsedValue) || parsedValue <= 0 || parsedValue > maxVal) {
          res.status(400).json({
            error:
              rawType === 'percent'
                ? `Percentage discount must be between 0.01% and ${MAX_COUPON_PERCENT}%.`
                : `Price discount must be between ₹1 and ₹${MAX_COUPON_FIXED_AMOUNT.toLocaleString('en-IN')}.`,
          });
          return;
        }
        resolvedDiscountValue = roundTwo(parsedValue);
      }

      const description = typeof rawDesc === 'string' ? rawDesc.trim().slice(0, 120) : '';
      const activeFlag = isActive !== false;

      const result = await withStoreLock((store) => {
        if (!Array.isArray(store.coupons)) store.coupons = [];
        const duplicate = store.coupons.find((c) => c.code === code);
        if (duplicate) {
          return { duplicate: true as const };
        }
        const nowIso = new Date().toISOString();
        const coupon: CouponRecord = {
          code,
          discountType: rawType,
          discountValue: resolvedDiscountValue,
          description,
          isActive: activeFlag,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        store.coupons.unshift(coupon);
        saveStoreDataToDisk(store);
        return { duplicate: false as const, coupon };
      });

      if (result.duplicate) {
        res.status(409).json({ error: `Coupon code "${code}" already exists.` });
        return;
      }
      res.status(201).json({ coupon: result.coupon });
    } catch {
      res.status(500).json({ error: 'Unable to create coupon code.' });
    }
  });

  app.post('/api/admin/coupons/sync', requireAdmin, async (req: AdminRequest, res) => {
    try {
      const { coupons: incomingCoupons } = req.body as { coupons?: unknown };
      if (!Array.isArray(incomingCoupons)) {
        res.status(400).json({ error: 'Invalid coupons payload.' });
        return;
      }
      const merged = await withStoreLock((store) => {
        const byCode = new Map<string, CouponRecord>();
        for (const existing of store.coupons || []) {
          const norm = normalizeCouponRecord(existing);
          if (norm) byCode.set(norm.code, norm);
        }
        for (const rawItem of incomingCoupons.slice(0, 200)) {
          const norm = normalizeCouponRecord(rawItem);
          if (!norm) continue;
          const prev = byCode.get(norm.code);
          if (!prev) {
            byCode.set(norm.code, norm);
          } else {
            const prevMs = Date.parse(prev.updatedAt || '') || 0;
            const nextMs = Date.parse(norm.updatedAt || '') || 0;
            if (nextMs >= prevMs) {
              byCode.set(norm.code, norm);
            }
          }
        }
        store.coupons = Array.from(byCode.values()).sort((a, b) =>
          (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '')
        );
        saveStoreDataToDisk(store);
        return store.coupons;
      });
      res.json({ coupons: merged });
    } catch {
      res.status(500).json({ error: 'Unable to sync coupons.' });
    }
  });

  app.patch('/api/admin/coupons/:code', requireAdmin, async (req: AdminRequest, res) => {
    try {
      const code = normalizeCouponCode(req.params.code);
      if (!isValidCouponCodeFormat(code)) {
        res.status(400).json({ error: 'Invalid coupon code.' });
        return;
      }

      const { discountType: rawType, discountValue: rawValue, description: rawDesc, isActive, couponSnapshot } =
        req.body as {
          discountType?: unknown;
          discountValue?: unknown;
          description?: unknown;
          isActive?: unknown;
          couponSnapshot?: unknown;
        };

      const patchResult = await withStoreLock((store) => {
        if (!Array.isArray(store.coupons)) store.coupons = [];
        let idx = store.coupons.findIndex((c) => c.code === code);
        if (idx === -1 && couponSnapshot) {
          const normSnap = normalizeCouponRecord(couponSnapshot);
          if (normSnap && normSnap.code === code) {
            store.coupons.unshift(normSnap);
            idx = 0;
          }
        }
        if (idx === -1) return { error: 'notFound' as const };

        const existing = store.coupons[idx];
        const nextType: CouponDiscountType =
          rawType === 'fixed' || rawType === 'percent' || rawType === 'bogo'
            ? rawType
            : existing.discountType;

        let nextValue = nextType === 'bogo' ? 0 : existing.discountValue;
        if (nextType !== 'bogo') {
          if (rawValue !== undefined && rawValue !== null && rawValue !== '') {
            const parsed =
              typeof rawValue === 'number' ? rawValue : Number(String(rawValue).trim());
            const maxVal = nextType === 'percent' ? MAX_COUPON_PERCENT : MAX_COUPON_FIXED_AMOUNT;
            if (!Number.isFinite(parsed) || parsed <= 0 || parsed > maxVal) {
              return {
                error: 'invalidValue' as const,
                message:
                  nextType === 'percent'
                    ? `Percentage discount must be between 0.01% and ${MAX_COUPON_PERCENT}%.`
                    : `Price discount must be between ₹1 and ₹${MAX_COUPON_FIXED_AMOUNT.toLocaleString('en-IN')}.`,
              };
            }
            nextValue = roundTwo(parsed);
          } else if (nextValue <= 0) {
            return {
              error: 'invalidValue' as const,
              message:
                nextType === 'percent'
                  ? `Percentage discount must be between 0.01% and ${MAX_COUPON_PERCENT}%.`
                  : `Price discount must be between ₹1 and ₹${MAX_COUPON_FIXED_AMOUNT.toLocaleString('en-IN')}.`,
            };
          } else if (nextType === 'percent' && nextValue > MAX_COUPON_PERCENT) {
            return {
              error: 'invalidValue' as const,
              message: `Percentage discount cannot exceed ${MAX_COUPON_PERCENT}%.`,
            };
          }
        }

        const updated: CouponRecord = {
          ...existing,
          discountType: nextType,
          discountValue: nextValue,
          description:
            rawDesc !== undefined
              ? typeof rawDesc === 'string'
                ? rawDesc.trim().slice(0, 120)
                : existing.description
              : existing.description,
          isActive: typeof isActive === 'boolean' ? isActive : existing.isActive,
          updatedAt: new Date().toISOString(),
        };
        store.coupons[idx] = updated;
        saveStoreDataToDisk(store);
        return { error: null, coupon: updated };
      });

      if (patchResult.error === 'notFound') {
        res.status(404).json({ error: 'Coupon code not found.' });
        return;
      }
      if (patchResult.error === 'invalidValue') {
        res.status(400).json({ error: patchResult.message });
        return;
      }
      res.json({ coupon: patchResult.coupon });
    } catch {
      res.status(500).json({ error: 'Unable to update coupon code.' });
    }
  });

  app.delete('/api/admin/coupons/:code', requireAdmin, async (req: AdminRequest, res) => {
    try {
      const code = normalizeCouponCode(req.params.code);
      if (!isValidCouponCodeFormat(code)) {
        res.status(400).json({ error: 'Invalid coupon code.' });
        return;
      }
      await withStoreLock((store) => {
        store.coupons = (store.coupons || []).filter((c) => c.code !== code);
        saveStoreDataToDisk(store);
      });
      res.json({ ok: true, code });
    } catch {
      res.status(500).json({ error: 'Unable to delete coupon code.' });
    }
  });

  // --- Offline Store Employee Selling POS & Offline Inventory Endpoints ---

  app.post('/api/offline/login', async (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkOfflineLoginRateLimit(ip)) {
      res.status(429).json({
        error: 'Too many login attempts. Please wait a few minutes before trying again.',
      });
      return;
    }

    const { username, password } = (req.body || {}) as {
      username?: unknown;
      password?: unknown;
    };
    if (
      typeof username !== 'string' ||
      typeof password !== 'string' ||
      !username.trim() ||
      !password
    ) {
      res.status(400).json({ error: 'Please enter both username and password.' });
      return;
    }

    const cleanUsername = username.trim();

    if (isEnvOfflinePosConfigured()) {
      const envUser = process.env.OFFLINE_POS_USERNAME!.trim();
      const envPass = process.env.OFFLINE_POS_PASSWORD!;
      const userOk = timingSafeStringEqual(cleanUsername, envUser);
      const passOk =
        timingSafeStringEqual(password, envPass) ||
        (envPass.trim().length > 0 && timingSafeStringEqual(password, envPass.trim()));
      if (!userOk || !passOk) {
        recordOfflineLoginFailure(ip);
        res.status(401).json({ error: 'Invalid offline store username or password.' });
        return;
      }
      clearOfflineLoginFailures(ip);
      const token = issueOfflineCashierToken(envUser);
      res.json({ token, username: envUser });
      return;
    }

    const storedAuth = readOfflineAuthFile() || DEFAULT_OFFLINE_CASHIER_AUTH;
    const userOk = timingSafeStringEqual(cleanUsername, storedAuth.username);
    const passOk = verifyPasswordScrypt(password, storedAuth.salt, storedAuth.hash);
    if (!userOk || !passOk) {
      recordOfflineLoginFailure(ip);
      res.status(401).json({ error: 'Invalid offline store username or password.' });
      return;
    }

    clearOfflineLoginFailures(ip);
    const token = issueOfflineCashierToken(storedAuth.username);
    res.json({ token, username: storedAuth.username });
  });

  app.get('/api/offline/me', requireOfflineCashier, (req: OfflineCashierRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ authenticated: true, username: req.cashierUser!.username });
  });

  app.get('/api/offline/products', requireOfflineCashier, async (_req, res) => {
    try {
      const products = await withStoreLock((store) => {
        if (ensureMissingOnlineProductsInOffline(store)) {
          saveStoreDataToDisk(store);
        }
        return (store.offlineProducts || [])
          .filter((p) => p.isActive)
          .sort((a, b) => a.sku.localeCompare(b.sku) || a.name.localeCompare(b.name));
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ products });
    } catch {
      res.status(500).json({ error: 'Unable to load offline store products.' });
    }
  });

  const handleOfflineBarcodeLookup = async (rawCode: string, res: express.Response) => {
    const scanned = normalizeBarcode(rawCode);
    if (!scanned || scanned.length < 2) {
      res.status(400).json({ error: 'Invalid barcode or QR code.' });
      return;
    }
    const scannedLower = scanned.toLowerCase();
    const activeProducts = await withStoreLock((store) => {
      if (ensureMissingOnlineProductsInOffline(store)) {
        saveStoreDataToDisk(store);
      }
      return (store.offlineProducts || []).filter((p) => p.isActive);
    });
    const matched =
      activeProducts.find((p) => p.barcode && p.barcode.toLowerCase() === scannedLower) ||
      activeProducts.find((p) => p.sku.toLowerCase() === scannedLower) ||
      activeProducts.find((p) => p.id.toLowerCase() === scannedLower) ||
      null;
    if (!matched) {
      res.status(404).json({ error: `No offline product found for barcode or Product ID "${scanned}".` });
      return;
    }
    if (!isProductAvailable(matched)) {
      const matchedMode = getEffectiveStockStatus(matched);
      const label = matched.barcode || matched.sku;
      res.status(409).json({
        error:
          matchedMode === 'upcoming'
            ? `${matched.name} (${label}) is upcoming and not yet available for sale.`
            : `${matched.name} (${label}) is currently out of stock.`,
        product: matched,
      });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ product: matched });
  };

  app.get('/api/offline/products/barcode', requireOfflineCashier, async (req, res) => {
    try {
      const rawCode = typeof req.query.code === 'string' ? req.query.code : '';
      await handleOfflineBarcodeLookup(rawCode, res);
    } catch {
      res.status(500).json({ error: 'Unable to scan barcode right now.' });
    }
  });

  app.get('/api/offline/products/barcode/:code', requireOfflineCashier, async (req, res) => {
    try {
      let rawParam = '';
      try {
        rawParam = decodeURIComponent(String(req.params.code || ''));
      } catch {
        res.status(400).json({ error: 'Invalid barcode or QR code encoding.' });
        return;
      }
      await handleOfflineBarcodeLookup(rawParam, res);
    } catch {
      res.status(500).json({ error: 'Unable to scan barcode right now.' });
    }
  });

  app.post('/api/offline/coupons/validate', requireOfflineCashier, async (req, res) => {
    try {
      const body = (req.body || {}) as {
        code?: unknown;
        subtotal?: unknown;
        items?: Array<{ productId?: unknown; quantity?: unknown; unitPrice?: unknown }>;
      };
      const code = normalizeCouponCode(body.code);
      if (!isValidCouponCodeFormat(code)) {
        res.status(400).json({
          error: 'Enter a valid coupon code (2–32 letters, numbers, hyphens, or underscores).',
        });
        return;
      }
      const coupon = await fetchAuthoritativeCoupon(code);
      if (!coupon || !coupon.isActive) {
        res.status(404).json({ error: 'Coupon code is invalid or inactive.' });
        return;
      }

      const store = await ensureStoreDataLoaded();
      const offlineCatalog = store.offlineProducts || [];
      const resolvedItems: CouponLineItemInput[] = [];
      let authoritativeSubtotal = 0;

      if (Array.isArray(body.items) && body.items.length > 0) {
        for (const entry of body.items.slice(0, 50)) {
          const qty = Math.max(0, Math.floor(Number(entry?.quantity) || 0));
          if (qty <= 0) continue;
          const productId = typeof entry?.productId === 'string' ? entry.productId.trim() : '';
          const catalogProd = productId
            ? offlineCatalog.find((p) => p.id === productId && p.isActive)
            : undefined;
          const unitPrice = catalogProd
            ? catalogProd.price
            : Math.max(0, roundTwo(Number(entry?.unitPrice) || 0));
          if (unitPrice > 0) {
            resolvedItems.push({ unitPrice, quantity: qty });
            authoritativeSubtotal = roundTwo(authoritativeSubtotal + roundTwo(unitPrice * qty));
          }
        }
      }

      const subtotal =
        authoritativeSubtotal > 0
          ? authoritativeSubtotal
          : Math.max(0, roundTwo(Number(body.subtotal) || 0));

      if (coupon.discountType === 'bogo') {
        const totalUnits = countCouponEligibleUnits(resolvedItems);
        if (totalUnits < BOGO_MIN_ITEMS_REQUIRED) {
          res.status(400).json({
            error: `1+1 offer (${coupon.code}) requires buying at least ${BOGO_MIN_ITEMS_REQUIRED} products.`,
          });
          return;
        }
      }

      const maxDeduction = subtotal > 0 ? Math.max(0, roundTwo(subtotal - 1)) : undefined;
      const discountAmount = calculateCouponDiscount(subtotal, coupon, maxDeduction, resolvedItems);
      res.json({
        valid: true,
        coupon,
        discountAmount,
      });
    } catch {
      res.status(500).json({ error: 'Unable to validate coupon code right now.' });
    }
  });

  app.get('/api/offline/orders', requireOfflineCashier, async (_req, res) => {
    try {
      const store = await ensureStoreDataLoaded();
      const todayKey = getStoreDayKey();
      const offlineOrders = store.orders
        .filter(
          (o) =>
            o.salesChannel === 'offline' &&
            typeof o.createdAt === 'string' &&
            getStoreDayKey(o.createdAt) === todayKey
        )
        .sort((a, b) => {
          const tA = typeof a.createdAt === 'string' ? Date.parse(a.createdAt) : 0;
          const tB = typeof b.createdAt === 'string' ? Date.parse(b.createdAt) : 0;
          return tB - tA;
        });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ orders: offlineOrders, dayKey: todayKey });
    } catch {
      res.status(500).json({ error: 'Unable to load offline bills.' });
    }
  });

  app.get('/api/offline/orders/export', requireOfflineCashier, async (_req, res) => {
    try {
      const store = await ensureStoreDataLoaded();
      const todayKey = getStoreDayKey();
      const todayOfflineOrders = store.orders.filter(
        (o) =>
          o.salesChannel === 'offline' &&
          typeof o.createdAt === 'string' &&
          getStoreDayKey(o.createdAt) === todayKey
      );
      const buffer = await buildOfflineOrdersExcelWorkbookBuffer(
        todayOfflineOrders,
        `Today Bills (${todayKey})`
      );
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="blisskart-offline-store-bills-${todayKey}.xlsx"`
      );
      res.setHeader('Cache-Control', 'no-store');
      res.send(buffer);
    } catch {
      res.status(500).json({ error: 'Unable to export offline store bills.' });
    }
  });

  app.post('/api/offline/orders', requireOfflineCashier, async (req: OfflineCashierRequest, res) => {
    try {
      const body = (req.body || {}) as {
        items?: Array<{ productId?: unknown; quantity?: unknown }>;
        paymentMethod?: unknown;
        customerName?: unknown;
        customerPhone?: unknown;
        customerEmail?: unknown;
        couponCode?: unknown;
      };

      if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 25) {
        res.status(400).json({ error: 'Please scan or add at least one product (max 25 line items).' });
        return;
      }

      const rawMethod = typeof body.paymentMethod === 'string' ? body.paymentMethod.trim() : 'cash';
      if (rawMethod !== 'cash') {
        res.status(400).json({
          error: 'Direct billing supports Cash only. Online and Card payments must use Razorpay verification.',
        });
        return;
      }
      const paymentMethod: PaymentMethodType = 'cash';

      const requestedQtyById = new Map<string, number>();
      for (const entry of body.items) {
        const productId = typeof entry?.productId === 'string' ? entry.productId.trim() : '';
        const qty = Number(entry?.quantity);
        if (!/^[a-zA-Z0-9_-]{1,128}$/.test(productId) || !Number.isInteger(qty) || qty < 1 || qty > 100) {
          res.status(400).json({ error: 'Invalid item or quantity in bill.' });
          return;
        }
        const combined = (requestedQtyById.get(productId) || 0) + qty;
        if (combined > 100) {
          res.status(400).json({ error: 'Maximum 100 units per line item.' });
          return;
        }
        requestedQtyById.set(productId, combined);
      }

      const rawCouponCode = normalizeCouponCode(body.couponCode);
      let validatedCoupon: CouponRecord | null = null;
      if (rawCouponCode) {
        if (!isValidCouponCodeFormat(rawCouponCode)) {
          res.status(400).json({ error: 'Invalid coupon code format.' });
          return;
        }
        const candidate = await fetchAuthoritativeCoupon(rawCouponCode);
        if (!candidate || !candidate.isActive) {
          res.status(400).json({ error: `Coupon code "${rawCouponCode}" is invalid or inactive.` });
          return;
        }
        validatedCoupon = candidate;
      }

      const cleanName =
        (typeof body.customerName === 'string' ? body.customerName.trim().slice(0, 100) : '') ||
        'Walk-in Customer';
      const rawPhone =
        typeof body.customerPhone === 'string' ? body.customerPhone.trim().slice(0, 30) : '';
      const cleanPhone = rawPhone.length >= 5 ? rawPhone : '0000000000';
      const rawEmail =
        typeof body.customerEmail === 'string' ? body.customerEmail.trim().toLowerCase().slice(0, 160) : '';
      const cleanEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)
        ? rawEmail
        : 'walkin@offline.blisskart.in';

      const [cloudCounters, authoritativeOffers] = await Promise.all([
        fetchFirestoreStoreCounters(),
        fetchAuthoritativeStoreOffers(),
      ]);

      const txResult = await withStoreLock((store) => {
        mergeCloudCountersIntoStore(store, cloudCounters);

        const catalog = store.offlineProducts || [];
        const lineItems: OrderItem[] = [];
        let subtotal = 0;

        for (const [productId, quantity] of requestedQtyById.entries()) {
          const prod = catalog.find((p) => p.id === productId && p.isActive);
          if (!prod) {
            return { errorStatus: 400 as const, error: 'One or more scanned products are unavailable.' };
          }
          const stockStatus = getEffectiveStockStatus(prod);
          if (stockStatus === 'upcoming') {
            return {
              errorStatus: 409 as const,
              error: `${prod.name} is upcoming and not yet available for sale.`,
            };
          }
          if (stockStatus === 'out_of_stock') {
            return { errorStatus: 409 as const, error: `${prod.name} is currently out of stock.` };
          }
          if (stockStatus === 'in_stock' && quantity > prod.stock) {
            return {
              errorStatus: 409 as const,
              error: `Only ${prod.stock} unit(s) left in stock for ${prod.name}.`,
            };
          }
          const lineTotal = roundTwo(prod.price * quantity);
          subtotal = roundTwo(subtotal + lineTotal);
          lineItems.push({
            productId: prod.id,
            sku: prod.sku,
            name: prod.name,
            unitLabel: prod.unitLabel,
            unitPrice: prod.price,
            quantity,
            lineTotal,
          });
        }

        if (
          validatedCoupon?.discountType === 'bogo' &&
          countCouponEligibleUnits(lineItems) < BOGO_MIN_ITEMS_REQUIRED
        ) {
          return {
            errorStatus: 400 as const,
            error: `Coupon "${validatedCoupon.code}" is a 1+1 offer and requires buying at least ${BOGO_MIN_ITEMS_REQUIRED} products.`,
          };
        }

        const totals = computeOfflineOrderTotals(
          subtotal,
          validatedCoupon,
          lineItems,
          authoritativeOffers.bogoActive
        );
        const now = Date.now();
        const nowIso = new Date(now).toISOString();

        for (const [key, entry] of pendingOrderReservations.entries()) {
          if (entry.expiresAt <= now) {
            pendingOrderReservations.delete(key);
          }
        }

        let nextOrderSeq = getMaxCommittedOrderSequence(store) + 1;
        while (pendingOrderReservations.has(String(nextOrderSeq))) {
          nextOrderSeq += 1;
        }
        store.lastOrderNumber = nextOrderSeq;
        const orderNumber = String(nextOrderSeq).padStart(4, '0');
        const invoiceNumber = generateNextYearlyInvoiceNumber(store, nowIso);

        const gatewayLabel = 'Offline Counter Cash';
        const txRef = `POS-${orderNumber}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
        const cashierUsername = req.cashierUser?.username || 'offline-cashier';
        const verificationDigest = signPayload({
          orderNumber,
          uid: 'offline_store_pos',
          totalAmount: totals.totalAmount,
          transactionRef: txRef,
          gateway: gatewayLabel,
          verifiedAtIso: nowIso,
        });

        const order: OrderRecord = {
          id: `off_ord_${crypto.randomBytes(8).toString('hex')}`,
          orderNumber,
          invoiceNumber,
          userId: 'offline_store_pos',
          customerName: cleanName,
          customerEmail: cleanEmail,
          customerPhone: cleanPhone,
          shippingAddress: {
            line1: 'Bliss Offline Store Counter',
            city: 'Hyderabad',
            state: 'Telangana',
            postalCode: '500001',
            country: 'India',
          },
          items: lineItems,
          subtotal: totals.subtotal,
          taxAmount: totals.taxAmount,
          shippingFee: 0,
          discountPercent: 0,
          discountAmount: 0,
          ...(totals.couponCode && totals.couponDiscountAmount > 0
            ? {
                couponCode: totals.couponCode,
                couponDiscountType: totals.couponDiscountType,
                couponDiscountValue: totals.couponDiscountValue,
                couponDiscountAmount: totals.couponDiscountAmount,
              }
            : {}),
          totalAmount: totals.totalAmount,
          currency: 'INR',
          salesChannel: 'offline',
          offlineCashier: cashierUsername,
          paymentMethod,
          paymentStatus: 'verified',
          paymentVerification: {
            transactionRef: txRef,
            gateway: gatewayLabel,
            verifiedByServer: true,
            verificationDigest,
            verifiedAtIso: nowIso,
          },
          deliveryStatus: 'delivered',
          trackingNumber: '',
          carrier: 'Bliss Offline Store Counter',
          estimatedDelivery: '',
          trackingEvents: [
            {
              status: 'delivered',
              location: 'Bliss Offline Store Counter',
              note: `In-store counter bill completed (${gatewayLabel}) by ${cashierUsername}.`,
              timestampIso: nowIso,
            },
          ],
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        store.orders.unshift(order);
        adjustOfflineCatalogStockForOrder(store, order.items, 'decrement');
        saveStoreDataToDisk(store);

        return {
          order,
          products: (store.offlineProducts || []).filter((p) => p.isActive),
        };
      });

      if ('error' in txResult) {
        res.status(txResult.errorStatus || 400).json({ error: txResult.error });
        return;
      }

      broadcastCatalogUpdate();
      res.status(201).json(txResult);
    } catch {
      res.status(500).json({ error: 'Unable to complete offline store billing.' });
    }
  });

  app.post(
    '/api/offline/payments/create-razorpay-order',
    requireOfflineCashier,
    async (req: OfflineCashierRequest, res) => {
      try {
        if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
          res.status(400).json({
            error:
              'Razorpay account is not configured on the server. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Secrets, or bill with Cash.',
          });
          return;
        }

        const body = (req.body || {}) as {
          items?: Array<{ productId?: unknown; quantity?: unknown }>;
          customerName?: unknown;
          customerPhone?: unknown;
          customerEmail?: unknown;
          couponCode?: unknown;
        };

        if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 25) {
          res.status(400).json({
            error: 'Please scan or add at least one product (max 25 line items).',
          });
          return;
        }

        const requestedQtyById = new Map<string, number>();
        for (const entry of body.items) {
          const productId = typeof entry?.productId === 'string' ? entry.productId.trim() : '';
          const qty = Number(entry?.quantity);
          if (
            !/^[a-zA-Z0-9_-]{1,128}$/.test(productId) ||
            !Number.isInteger(qty) ||
            qty < 1 ||
            qty > 100
          ) {
            res.status(400).json({ error: 'Invalid item or quantity in bill.' });
            return;
          }
          const combined = (requestedQtyById.get(productId) || 0) + qty;
          if (combined > 100) {
            res.status(400).json({ error: 'Maximum 100 units per line item.' });
            return;
          }
          requestedQtyById.set(productId, combined);
        }

        const rawCouponCode = normalizeCouponCode(body.couponCode);
        let validatedCoupon: CouponRecord | null = null;
        if (rawCouponCode) {
          if (!isValidCouponCodeFormat(rawCouponCode)) {
            res.status(400).json({ error: 'Invalid coupon code format.' });
            return;
          }
          const candidate = await fetchAuthoritativeCoupon(rawCouponCode);
          if (!candidate || !candidate.isActive) {
            res.status(400).json({
              error: `Coupon code "${rawCouponCode}" is invalid or inactive.`,
            });
            return;
          }
          validatedCoupon = candidate;
        }

        const store = await ensureStoreDataLoaded();
        const catalog = store.offlineProducts || [];
        let subtotal = 0;
        const resolvedForTotals: CouponLineItemInput[] = [];

        for (const [productId, quantity] of requestedQtyById.entries()) {
          const prod = catalog.find((p) => p.id === productId && p.isActive);
          if (!prod) {
            res.status(400).json({ error: 'One or more scanned products are unavailable.' });
            return;
          }
          const stockStatus = getEffectiveStockStatus(prod);
          if (stockStatus === 'upcoming') {
            res.status(409).json({ error: `${prod.name} is upcoming and not yet available for sale.` });
            return;
          }
          if (stockStatus === 'out_of_stock') {
            res.status(409).json({ error: `${prod.name} is currently out of stock.` });
            return;
          }
          if (stockStatus === 'in_stock' && quantity > prod.stock) {
            res.status(409).json({
              error: `Only ${prod.stock} unit(s) left in stock for ${prod.name}.`,
            });
            return;
          }
          subtotal = roundTwo(subtotal + roundTwo(prod.price * quantity));
          resolvedForTotals.push({ unitPrice: prod.price, quantity });
        }

        if (
          validatedCoupon?.discountType === 'bogo' &&
          countCouponEligibleUnits(resolvedForTotals) < BOGO_MIN_ITEMS_REQUIRED
        ) {
          res.status(400).json({
            error: `Coupon "${validatedCoupon.code}" is a 1+1 offer and requires buying at least ${BOGO_MIN_ITEMS_REQUIRED} products.`,
          });
          return;
        }

        const authoritativeOffers = await fetchAuthoritativeStoreOffers();
        const totals = computeOfflineOrderTotals(
          subtotal,
          validatedCoupon,
          resolvedForTotals,
          authoritativeOffers.bogoActive
        );
        const amountPaise = Math.round(totals.totalAmount * 100);
        if (amountPaise < 100) {
          res.status(400).json({ error: 'Minimum Razorpay transaction amount is ₹1.00.' });
          return;
        }

        const cleanName =
          (typeof body.customerName === 'string' ? body.customerName.trim().slice(0, 100) : '') ||
          'Walk-in Customer';
        const rawPhone =
          typeof body.customerPhone === 'string' ? body.customerPhone.trim().slice(0, 30) : '';
        const cleanPhone = rawPhone.length >= 5 ? rawPhone : '0000000000';
        const rawEmail =
          typeof body.customerEmail === 'string'
            ? body.customerEmail.trim().toLowerCase().slice(0, 160)
            : '';
        const cleanEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)
          ? rawEmail
          : 'walkin@offline.blisskart.in';

        const cashierUsername = req.cashierUser?.username || 'offline-cashier';
        const sessionId = `offpay_${crypto.randomBytes(12).toString('hex')}`;
        const expiresAt = Date.now() + 30 * 60 * 1000;

        const rpAuth = Buffer.from(
          `${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`
        ).toString('base64');
        const rpResp = await fetch('https://api.razorpay.com/v1/orders', {
          method: 'POST',
          headers: {
            Authorization: `Basic ${rpAuth}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount: amountPaise,
            currency: 'INR',
            receipt: `POS-${sessionId.slice(7, 19).toUpperCase()}`,
            notes: {
              channel: 'offline',
              cashier: cashierUsername,
              customerName: cleanName,
            },
          }),
        });
        if (!rpResp.ok) {
          res.status(502).json({ error: 'Razorpay order initialization failed.' });
          return;
        }
        const rpOrder = (await rpResp.json()) as { id: string; amount: number };

        const sessionPayload = {
          sessionId,
          channel: 'offline' as const,
          cashierUsername,
          items: Array.from(requestedQtyById.entries()).map(([productId, quantity]) => ({
            productId,
            quantity,
          })),
          customerName: cleanName,
          customerPhone: cleanPhone,
          customerEmail: cleanEmail,
          couponCode: totals.couponCode || '',
          expectedTotalAmount: totals.totalAmount,
          razorpayOrderId: rpOrder.id,
          expiresAt,
        };

        res.json({
          razorpayOrderId: rpOrder.id,
          razorpayKeyId: process.env.RAZORPAY_KEY_ID,
          amountPaise: rpOrder.amount,
          sessionPayload,
          sessionSignature: signPayload(sessionPayload),
        });
      } catch {
        res.status(500).json({ error: 'Unable to initialize Razorpay payment for offline bill.' });
      }
    }
  );

  app.post(
    '/api/offline/payments/verify-razorpay',
    requireOfflineCashier,
    async (req: OfflineCashierRequest, res) => {
      try {
        if (!process.env.RAZORPAY_KEY_SECRET) {
          res.status(500).json({ error: 'Razorpay secret is not configured on the server.' });
          return;
        }

        const body = (req.body || {}) as {
          sessionPayload?: {
            sessionId: string;
            channel: string;
            cashierUsername: string;
            items: Array<{ productId: string; quantity: number }>;
            customerName: string;
            customerPhone: string;
            customerEmail: string;
            couponCode: string;
            expectedTotalAmount: number;
            razorpayOrderId: string;
            expiresAt: number;
          };
          sessionSignature?: string;
          razorpayPaymentId?: string;
          razorpayOrderId?: string;
          razorpaySignature?: string;
        };

        const {
          sessionPayload,
          sessionSignature,
          razorpayPaymentId,
          razorpayOrderId,
          razorpaySignature,
        } = body;

        if (!sessionPayload || typeof sessionSignature !== 'string') {
          res.status(400).json({ error: 'Missing offline Razorpay session proof.' });
          return;
        }
        if (!verifySignedPayload(sessionPayload, sessionSignature)) {
          res.status(403).json({ error: 'Offline Razorpay session signature failed.' });
          return;
        }
        const cashierUsername = req.cashierUser?.username || 'offline-cashier';
        if (
          sessionPayload.channel !== 'offline' ||
          sessionPayload.cashierUsername !== cashierUsername
        ) {
          res.status(403).json({ error: 'Payment session does not match active cashier.' });
          return;
        }
        if (Date.now() > sessionPayload.expiresAt) {
          res.status(400).json({ error: 'Payment session expired. Please retry checkout.' });
          return;
        }
        if (
          typeof razorpayPaymentId !== 'string' ||
          !/^pay_[a-zA-Z0-9]+$/.test(razorpayPaymentId) ||
          typeof razorpayOrderId !== 'string' ||
          !/^order_[a-zA-Z0-9]+$/.test(razorpayOrderId) ||
          typeof razorpaySignature !== 'string' ||
          !/^[a-f0-9]{64}$/i.test(razorpaySignature)
        ) {
          res.status(400).json({ error: 'Invalid Razorpay payment confirmation payload.' });
          return;
        }
        if (sessionPayload.razorpayOrderId !== razorpayOrderId) {
          res.status(403).json({ error: 'Razorpay order identifier mismatch.' });
          return;
        }

        const expectedSig = crypto
          .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
          .update(`${razorpayOrderId}|${razorpayPaymentId}`)
          .digest('hex');
        if (
          expectedSig.length !== razorpaySignature.length ||
          !crypto.timingSafeEqual(Buffer.from(expectedSig), Buffer.from(razorpaySignature))
        ) {
          res.status(403).json({ error: 'Razorpay payment signature mismatch.' });
          return;
        }

        let validatedCoupon: CouponRecord | null = null;
        if (sessionPayload.couponCode) {
          const candidate = await fetchAuthoritativeCoupon(sessionPayload.couponCode);
          if (candidate && candidate.isActive) {
            validatedCoupon = candidate;
          }
        }

        const [cloudCounters, authoritativeOffers] = await Promise.all([
          fetchFirestoreStoreCounters(),
          fetchAuthoritativeStoreOffers(),
        ]);

        const txResult = await withStoreLock((store) => {
          const existing = store.orders.find(
            (o) =>
              o.salesChannel === 'offline' &&
              o.paymentVerification?.transactionRef === razorpayPaymentId
          );
          if (existing) {
            return {
              order: existing,
              products: (store.offlineProducts || []).filter((p) => p.isActive),
            };
          }

          mergeCloudCountersIntoStore(store, cloudCounters);

          const catalog = store.offlineProducts || [];
          const lineItems: OrderItem[] = [];
          let subtotal = 0;

          for (const entry of sessionPayload.items) {
            const prod = catalog.find((p) => p.id === entry.productId && p.isActive);
            if (!prod) {
              return {
                errorStatus: 400 as const,
                error: 'One or more products in this Razorpay order are unavailable.',
              };
            }
            const stockStatus = getEffectiveStockStatus(prod);
            if (stockStatus === 'upcoming') {
              return {
                errorStatus: 409 as const,
                error: `${prod.name} is upcoming and not yet available for sale.`,
              };
            }
            if (stockStatus === 'out_of_stock') {
              return { errorStatus: 409 as const, error: `${prod.name} is currently out of stock.` };
            }
            if (stockStatus === 'in_stock' && entry.quantity > prod.stock) {
              return {
                errorStatus: 409 as const,
                error: `Only ${prod.stock} unit(s) left in stock for ${prod.name}.`,
              };
            }
            const lineTotal = roundTwo(prod.price * entry.quantity);
            subtotal = roundTwo(subtotal + lineTotal);
            lineItems.push({
              productId: prod.id,
              sku: prod.sku,
              name: prod.name,
              unitLabel: prod.unitLabel,
              unitPrice: prod.price,
              quantity: entry.quantity,
              lineTotal,
            });
          }

          const totals = computeOfflineOrderTotals(
            subtotal,
            validatedCoupon,
            lineItems,
            authoritativeOffers.bogoActive
          );
          const now = Date.now();
          const nowIso = new Date(now).toISOString();

          for (const [key, entry] of pendingOrderReservations.entries()) {
            if (entry.expiresAt <= now) {
              pendingOrderReservations.delete(key);
            }
          }

          let nextOrderSeq = getMaxCommittedOrderSequence(store) + 1;
          while (pendingOrderReservations.has(String(nextOrderSeq))) {
            nextOrderSeq += 1;
          }
          store.lastOrderNumber = nextOrderSeq;
          const orderNumber = String(nextOrderSeq).padStart(4, '0');
          const invoiceNumber = generateNextYearlyInvoiceNumber(store, nowIso);

          const gatewayLabel = 'Razorpay Verified (Offline POS)';
          const verificationDigest = signPayload({
            orderNumber,
            uid: 'offline_store_pos',
            totalAmount: totals.totalAmount,
            transactionRef: razorpayPaymentId,
            gateway: gatewayLabel,
            verifiedAtIso: nowIso,
          });

          const order: OrderRecord = {
            id: `off_ord_${crypto.randomBytes(8).toString('hex')}`,
            orderNumber,
            invoiceNumber,
            userId: 'offline_store_pos',
            customerName: sessionPayload.customerName || 'Walk-in Customer',
            customerEmail: sessionPayload.customerEmail || 'walkin@offline.blisskart.in',
            customerPhone: sessionPayload.customerPhone || '0000000000',
            shippingAddress: {
              line1: 'Bliss Offline Store Counter',
              city: 'Hyderabad',
              state: 'Telangana',
              postalCode: '500001',
              country: 'India',
            },
            items: lineItems,
            subtotal: totals.subtotal,
            taxAmount: totals.taxAmount,
            shippingFee: 0,
            discountPercent: 0,
            discountAmount: 0,
            ...(totals.couponCode && totals.couponDiscountAmount > 0
              ? {
                  couponCode: totals.couponCode,
                  couponDiscountType: totals.couponDiscountType,
                  couponDiscountValue: totals.couponDiscountValue,
                  couponDiscountAmount: totals.couponDiscountAmount,
                }
              : {}),
            totalAmount: totals.totalAmount,
            currency: 'INR',
            salesChannel: 'offline',
            offlineCashier: cashierUsername,
            paymentMethod: 'razorpay',
            paymentStatus: 'verified',
            paymentVerification: {
              transactionRef: razorpayPaymentId,
              gateway: gatewayLabel,
              verifiedByServer: true,
              verificationDigest,
              verifiedAtIso: nowIso,
            },
            deliveryStatus: 'delivered',
            trackingNumber: '',
            carrier: 'Bliss Offline Store Counter',
            estimatedDelivery: '',
            trackingEvents: [
              {
                status: 'delivered',
                location: 'Bliss Offline Store Counter',
                note: `In-store Razorpay payment verified (${razorpayPaymentId}) by ${cashierUsername}.`,
                timestampIso: nowIso,
              },
            ],
            createdAt: nowIso,
            updatedAt: nowIso,
          };

          store.orders.unshift(order);
          adjustOfflineCatalogStockForOrder(store, order.items, 'decrement');
          saveStoreDataToDisk(store);

          return {
            order,
            products: (store.offlineProducts || []).filter((p) => p.isActive),
          };
        });

        if ('error' in txResult) {
          res.status(txResult.errorStatus || 400).json({ error: txResult.error });
          return;
        }

        broadcastCatalogUpdate();
        res.status(201).json(txResult);
      } catch {
        res.status(500).json({ error: 'Unable to verify Razorpay payment for offline bill.' });
      }
    }
  );

  app.get('/api/admin/offline/products', requireAdmin, async (_req, res) => {
    try {
      const products = await withStoreLock((store) => {
        if (ensureMissingOnlineProductsInOffline(store)) {
          saveStoreDataToDisk(store);
        }
        return [...(store.offlineProducts || [])].sort(
          (a, b) => a.sku.localeCompare(b.sku) || a.name.localeCompare(b.name)
        );
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ products });
    } catch {
      res.status(500).json({ error: 'Unable to load offline store products.' });
    }
  });

  app.post('/api/admin/offline/products', requireAdmin, async (req: AdminRequest, res) => {
    try {
      const body = (req.body || {}) as Partial<OfflineProduct>;
      const id = typeof body.id === 'string' ? body.id.trim() : '';
      const sku =
        typeof body.sku === 'string'
          ? body.sku
              .toUpperCase()
              .replace(/[^A-Z0-9-]/g, '')
              .slice(0, 32)
          : '';
      const barcode = normalizeBarcode(body.barcode);
      const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : '';
      const category = normalizeTaxonomyLabel(body.category) || 'Offline Store';
      const unitLabel =
        typeof body.unitLabel === 'string' && body.unitLabel.trim().length > 0
          ? body.unitLabel.trim().slice(0, 40)
          : 'Standard Pack';
      const price = roundTwo(Number(body.price));
      const requestedStockStatus: StockStatusType = normalizeStockStatus(body.stockStatus);
      const parsedStock = Number.isFinite(Number(body.stock))
        ? Math.min(100000, Math.max(0, Math.round(Number(body.stock))))
        : 0;
      const stock =
        requestedStockStatus === 'out_of_stock' || requestedStockStatus === 'upcoming'
          ? 0
          : parsedStock;
      const stockStatus: StockStatusType =
        requestedStockStatus === 'in_stock' && stock <= 0 ? 'out_of_stock' : requestedStockStatus;
      const rawPrimaryImg = typeof body.imageUrl === 'string' ? body.imageUrl.trim() : '';
      const rawExtraImgs = Array.isArray(body.imageUrls) ? body.imageUrls : [];
      const candidateImageUrls = normalizeProductImageUrls(rawPrimaryImg, rawExtraImgs);
      const isActive = typeof body.isActive === 'boolean' ? body.isActive : true;

      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) {
        res.status(400).json({ error: 'Invalid offline product ID.' });
        return;
      }
      if (!sku || name.length < 2) {
        res.status(400).json({ error: 'Product ID and Name are required.' });
        return;
      }
      if (barcode && !isValidBarcodeFormat(barcode)) {
        res.status(400).json({
          error: 'Valid barcode is required (2–80 characters: letters, numbers, or . _ : / + -).',
        });
        return;
      }
      if (!Number.isFinite(price) || price <= 0 || price > 50000) {
        res.status(400).json({ error: 'Price must be between ₹1 and ₹50,000.' });
        return;
      }
      if (candidateImageUrls.some((u) => !isSafeImagePathOrUrl(u))) {
        res.status(400).json({ error: 'Invalid product image path or URL.' });
        return;
      }
      const imageUrl = candidateImageUrls[0] || '';

      const result = await withStoreLock((store) => {
        const list = store.offlineProducts || [];
        if (barcode) {
          const duplicateBarcode = list.find(
            (p) => p.id !== id && p.barcode && p.barcode.toLowerCase() === barcode.toLowerCase()
          );
          if (duplicateBarcode) {
            return {
              conflict: `Barcode "${barcode}" is already assigned to "${duplicateBarcode.name}".`,
            };
          }
        }
        const nowIso = new Date().toISOString();
        const idx = list.findIndex((p) => p.id === id);
        const existing = idx >= 0 ? list[idx] : null;
        const saved: OfflineProduct = {
          id,
          sku,
          barcode,
          name,
          category,
          unitLabel,
          price,
          stock,
          stockStatus,
          imageUrl,
          imageUrls: candidateImageUrls,
          isActive,
          createdAt: existing?.createdAt || nowIso,
          updatedAt: nowIso,
        };
        if (idx >= 0) {
          list[idx] = saved;
        } else {
          list.push(saved);
        }
        store.offlineProducts = list;
        // Keep Product ID identical on the matching online product too
        const onlineIdx = (store.products || []).findIndex((p) => p.id === id);
        if (onlineIdx >= 0 && store.products[onlineIdx].sku !== sku) {
          store.products[onlineIdx] = {
            ...store.products[onlineIdx],
            sku,
          };
        }
        saveStoreDataToDisk(store);
        return {
          product: saved,
          products: [...list].sort((a, b) => a.sku.localeCompare(b.sku) || a.name.localeCompare(b.name)),
        };
      });

      if ('conflict' in result) {
        res.status(409).json({ error: result.conflict });
        return;
      }
      res.json(result);
    } catch {
      res.status(500).json({ error: 'Failed to save offline store product.' });
    }
  });

  app.post('/api/admin/offline/products/sync', requireAdmin, async (req, res) => {
    try {
      const body = (req.body || {}) as { products?: unknown[] };
      const incoming = Array.isArray(body.products) ? body.products : [];
      const result = await withStoreLock((store) => {
        const byId = new Map<string, OfflineProduct>();
        for (const existing of store.offlineProducts || []) {
          byId.set(existing.id, existing);
        }
        let changed = false;
        for (const raw of incoming) {
          const norm = normalizeOfflineProductRecord(raw);
          if (!norm) continue;
          const prev = byId.get(norm.id);
          if (!prev) {
            byId.set(norm.id, norm);
            changed = true;
          } else {
            const incMs = Date.parse(norm.updatedAt || '') || 0;
            const prevMs = Date.parse(prev.updatedAt || '') || 0;
            if (incMs > prevMs) {
              byId.set(norm.id, norm);
              changed = true;
            }
          }
        }
        const merged = Array.from(byId.values()).sort(
          (a, b) => a.sku.localeCompare(b.sku) || a.name.localeCompare(b.name)
        );
        if (changed) {
          store.offlineProducts = merged;
          saveStoreDataToDisk(store);
        }
        return { products: merged };
      });
      res.json(result);
    } catch {
      res.status(500).json({ error: 'Unable to sync offline products.' });
    }
  });

  app.delete('/api/admin/offline/products/:id', requireAdmin, async (req, res) => {
    try {
      const id = String(req.params.id || '').trim();
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) {
        res.status(400).json({ error: 'Invalid offline product ID.' });
        return;
      }
      await withStoreLock((store) => {
        store.offlineProducts = (store.offlineProducts || []).filter((p) => p.id !== id);
        saveStoreDataToDisk(store);
      });
      res.json({ ok: true, id });
    } catch {
      res.status(500).json({ error: 'Failed to delete offline product.' });
    }
  });

  app.get('/api/admin/offline/auth', requireAdmin, (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (isEnvOfflinePosConfigured()) {
      res.json({
        username: process.env.OFFLINE_POS_USERNAME!.trim(),
        managedByEnv: true,
      });
      return;
    }
    const stored = readOfflineAuthFile() || DEFAULT_OFFLINE_CASHIER_AUTH;
    res.json({
      username: stored.username,
      managedByEnv: false,
    });
  });

  app.post('/api/admin/offline/auth', requireAdmin, (req, res) => {
    if (isEnvOfflinePosConfigured()) {
      res.status(403).json({
        error: 'Offline POS credentials are managed by environment variables on this server.',
      });
      return;
    }
    const { username, password } = (req.body || {}) as {
      username?: unknown;
      password?: unknown;
    };
    if (typeof username !== 'string' || username.trim().length < 4 || username.trim().length > 64) {
      res.status(400).json({ error: 'Employee username must be 4–64 characters.' });
      return;
    }
    if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'Employee password must be 8–128 characters.' });
      return;
    }
    const cleanUsername = username.trim();
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashPasswordScrypt(password, salt);
    writeJsonAtomic(OFFLINE_AUTH_FILE, {
      username: cleanUsername,
      salt,
      hash,
      createdAt: new Date().toISOString(),
    });
    res.json({ ok: true, username: cleanUsername });
  });

  app.get('/api/admin/distributors/:uid/kyc/:mediaId', requireAdmin, async (req: AdminRequest, res) => {
    try {
      const uid = String(req.params.uid || '').trim();
      const mediaId = String(req.params.mediaId || '').trim();
      if (!/^[a-zA-Z0-9_-]{4,128}$/.test(mediaId)) {
        res.status(400).json({ error: 'Invalid KYC media identifier.' });
        return;
      }
      const filePath = path.resolve(KYC_MEDIA_DIR, `${mediaId}.json`);
      if (!filePath.startsWith(KYC_MEDIA_DIR + path.sep) || !fs.existsSync(filePath)) {
        res.status(404).json({ error: 'Local KYC document backup not found.' });
        return;
      }
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as {
        ownerUid?: string;
        mimeType?: string;
        dataBase64?: string;
      };
      if (parsed.ownerUid && parsed.ownerUid !== uid) {
        res.status(403).json({ error: 'KYC document ownership mismatch.' });
        return;
      }
      if (!parsed.mimeType || !parsed.dataBase64) {
        res.status(404).json({ error: 'KYC image payload missing.' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        dataUrl: `data:${parsed.mimeType};base64,${parsed.dataBase64}`,
      });
    } catch {
      res.status(500).json({ error: 'Unable to load KYC document.' });
    }
  });

  // 7. Storefront & Admin Catalog Endpoints (with Real-Time SSE Stream)
  const catalogStreamClients = new Set<Response>();

  function broadcastCatalogUpdate() {
    const payload = `event: catalog\ndata: ${JSON.stringify({ updatedAt: Date.now() })}\n\n`;
    for (const client of catalogStreamClients) {
      try {
        client.write(payload);
      } catch {
        catalogStreamClients.delete(client);
      }
    }
  }

  app.get('/api/products/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
    catalogStreamClients.add(res);

    const keepAliveTimer = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(keepAliveTimer);
        catalogStreamClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAliveTimer);
      catalogStreamClients.delete(res);
    });
  });

  app.get('/api/products', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const store = await ensureStoreDataLoaded();
      const adminSession = extractAdminSession(req);
      if (!adminSession) {
        const cloudCatalog = await fetchFirestorePublicCatalog();
        if (cloudCatalog.hasCloudData) {
          res.json({
            products: cloudCatalog.products,
            categories: cloudCatalog.categories,
            subcategories: cloudCatalog.subcategories,
          });
          return;
        }
      }
      const list = adminSession
        ? store.products
        : store.products.filter((p) => p.isActive);
      const categories = mergeCategories(store.categories, store.products);
      const subcategories = mergeSubcategories(store.subcategories, categories, store.products);
      res.json({ products: list, categories, subcategories });
    } catch {
      res.status(500).json({ error: 'Unable to load store catalog' });
    }
  });

  function detectImageType(buf: Buffer): { ext: 'png' | 'jpg' | 'webp'; mime: string } | null {
    if (buf.length < 12) return null;
    // PNG magic bytes
    if (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    ) {
      return { ext: 'png', mime: 'image/png' };
    }
    // JPEG magic bytes
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      return { ext: 'jpg', mime: 'image/jpeg' };
    }
    // WebP magic bytes: RIFF....WEBP
    if (
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return { ext: 'webp', mime: 'image/webp' };
    }
    return null;
  }

  app.post(
    '/api/admin/upload-image',
    requireAdmin,
    (req: AdminRequest, res: Response, next: NextFunction) => {
      express.raw({
        type: ['image/png', 'image/jpeg', 'image/webp'],
        limit: MAX_PRODUCT_IMAGE_BYTES,
      })(req, res, (err: unknown) => {
        if (err) {
          const status =
            typeof err === 'object' && err !== null && 'status' in err
              ? Number((err as { status?: unknown }).status)
              : 400;
          if (status === 413) {
            res.status(413).json({ error: 'Image file is too large. Maximum allowed size is 2 MB.' });
            return;
          }
          res.status(400).json({ error: 'Invalid image upload payload.' });
          return;
        }
        next();
      });
    },
    (req: AdminRequest, res: Response) => {
      try {
        if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
          res.status(400).json({ error: 'Please select a PNG, JPG, or WebP image (max 2 MB).' });
          return;
        }
        if (req.body.length > MAX_PRODUCT_IMAGE_BYTES) {
          res.status(413).json({ error: 'Image file is too large. Maximum allowed size is 2 MB.' });
          return;
        }
        const detected = detectImageType(req.body);
        if (!detected) {
          res.status(400).json({
            error: 'Unsupported image format. Please upload a valid PNG, JPG, or WebP file.',
          });
          return;
        }

        if (!fs.existsSync(UPLOADS_DIR)) {
          fs.mkdirSync(UPLOADS_DIR, { recursive: true });
        }
        const filename = `prod-${crypto.randomBytes(12).toString('hex')}.${detected.ext}`;
        const destPath = path.resolve(UPLOADS_DIR, filename);
        if (!destPath.startsWith(UPLOADS_DIR + path.sep)) {
          res.status(400).json({ error: 'Invalid upload destination.' });
          return;
        }
        const tmpPath = `${destPath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
        fs.writeFileSync(tmpPath, req.body);
        fs.renameSync(tmpPath, destPath);

        const resolvePublicUploadUrl = (file: string): string => {
          const isEphemeralHost = (hostname: string): boolean => {
            const lower = hostname.toLowerCase();
            return (
              !lower ||
              lower === 'localhost' ||
              lower === '127.0.0.1' ||
              lower.endsWith('.run.app')
            );
          };
          const envAppUrl = process.env.APP_URL?.trim();
          if (envAppUrl) {
            try {
              const parsed = new URL(envAppUrl);
              if (
                (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
                !isEphemeralHost(parsed.hostname)
              ) {
                return `${parsed.origin}/api/uploads/${file}`;
              }
            } catch {
              // Fall back to request host
            }
          }
          const forwardedHost = String(req.headers['x-forwarded-host'] || '')
            .split(',')[0]
            .trim();
          const rawHost = forwardedHost || req.get('host') || '';
          const hostOnly = rawHost.split(':')[0].trim();
          if (rawHost && !isEphemeralHost(hostOnly)) {
            const proto =
              String(req.headers['x-forwarded-proto'] || '')
                .split(',')[0]
                .trim() || req.protocol || 'https';
            return `${proto}://${rawHost}/api/uploads/${file}`;
          }
          return `/api/uploads/${file}`;
        };

        res.status(201).json({ imageUrl: resolvePublicUploadUrl(filename) });
      } catch {
        res.status(500).json({ error: 'Failed to save uploaded product image.' });
      }
    }
  );

  app.get('/api/uploads/:filename', (req: Request, res: Response) => {
    const filename = String(req.params.filename || '').trim();
    if (!/^prod-[a-f0-9]{24}\.(png|jpg|webp)$/.test(filename)) {
      res.status(400).json({ error: 'Invalid image path' });
      return;
    }
    const resolvedPath = path.resolve(UPLOADS_DIR, filename);
    if (!resolvedPath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
      res.status(404).json({ error: 'Image not found' });
      return;
    }
    const mime = filename.endsWith('.png')
      ? 'image/png'
      : filename.endsWith('.webp')
        ? 'image/webp'
        : 'image/jpeg';
    res.setHeader('Content-Type', mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(resolvedPath);
  });

  app.get('/api/media/:mediaId', async (req: Request, res: Response) => {
    const mediaId = String(req.params.mediaId || '').trim();
    if (!/^[a-zA-Z0-9_-]{4,128}$/.test(mediaId)) {
      res.status(400).json({ error: 'Invalid media ID' });
      return;
    }

    const candidates: Array<{ ext: 'png' | 'jpg' | 'webp'; mime: string }> = [
      { ext: 'webp', mime: 'image/webp' },
      { ext: 'png', mime: 'image/png' },
      { ext: 'jpg', mime: 'image/jpeg' },
    ];
    for (const c of candidates) {
      const cachedPath = path.resolve(UPLOADS_DIR, `cloud-${mediaId}.${c.ext}`);
      if (cachedPath.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(cachedPath)) {
        res.setHeader('Content-Type', c.mime);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        res.sendFile(cachedPath);
        return;
      }
    }

    try {
      const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
      const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        firebaseConfig.projectId
      )}/databases/${encodeURIComponent(dbId)}/documents/productMedia/${encodeURIComponent(
        mediaId
      )}?key=${encodeURIComponent(firebaseConfig.apiKey)}`;
      const fsResp = await fetch(url);
      if (!fsResp.ok) {
        res.status(fsResp.status === 404 ? 404 : 502).json({ error: 'Media not found' });
        return;
      }
      const docJson = (await fsResp.json()) as {
        fields?: Record<string, FirestoreRestValue>;
      };
      const base64Val = decodeFirestoreRestValue(docJson.fields?.dataBase64);
      if (typeof base64Val !== 'string' || base64Val.length < 16) {
        res.status(404).json({ error: 'Media payload missing' });
        return;
      }
      const buf = Buffer.from(base64Val, 'base64');
      const detected = detectImageType(buf);
      if (!detected) {
        res.status(415).json({ error: 'Unsupported media binary format' });
        return;
      }

      try {
        if (!fs.existsSync(UPLOADS_DIR)) {
          fs.mkdirSync(UPLOADS_DIR, { recursive: true });
        }
        const destPath = path.resolve(UPLOADS_DIR, `cloud-${mediaId}.${detected.ext}`);
        if (destPath.startsWith(UPLOADS_DIR + path.sep)) {
          const tmpPath = `${destPath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
          fs.writeFileSync(tmpPath, buf);
          fs.renameSync(tmpPath, destPath);
        }
      } catch {
        // Non-blocking disk cache
      }

      res.setHeader('Content-Type', detected.mime);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.send(buf);
    } catch {
      res.status(500).json({ error: 'Unable to load product media' });
    }
  });

  app.post('/api/admin/products', requireAdmin, async (req: AdminRequest, res) => {
    try {
      const body = req.body as Partial<Product>;
      const id = typeof body.id === 'string' ? body.id.trim() : '';
      const sku = typeof body.sku === 'string' ? body.sku.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 32) : '';
      const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : '';
      const category = normalizeTaxonomyLabel(body.category);
      const subcategory = normalizeTaxonomyLabel(body.subcategory);
      const origin =
        typeof body.origin === 'string' && body.origin.trim().length >= 2
          ? body.origin.trim().slice(0, 80)
          : 'India';
      const rawDescription =
        typeof body.description === 'string' ? body.description.trim().slice(0, 1000) : '';
      const longDescription =
        typeof body.longDescription === 'string' ? body.longDescription.trim().slice(0, 4000) : '';
      const keyBenefits =
        typeof body.keyBenefits === 'string' ? body.keyBenefits.trim().slice(0, 2500) : '';
      const whyChoose =
        typeof body.whyChoose === 'string' ? body.whyChoose.trim().slice(0, 2500) : '';
      const howToUse =
        typeof body.howToUse === 'string' ? body.howToUse.trim().slice(0, 2500) : '';
      const productDetails =
        typeof body.productDetails === 'string' ? body.productDetails.trim().slice(0, 2500) : '';
      const description =
        rawDescription ||
        longDescription.slice(0, 220) ||
        keyBenefits.slice(0, 220) ||
        whyChoose.slice(0, 220) ||
        howToUse.slice(0, 220) ||
        productDetails.slice(0, 220);
      const unitLabel =
        typeof body.unitLabel === 'string' && body.unitLabel.trim().length >= 2
          ? body.unitLabel.trim().slice(0, 40)
          : 'Standard Pack';
      const certifications =
        typeof body.certifications === 'string' && body.certifications.trim().length >= 2
          ? body.certifications.trim().slice(0, 120)
          : '100% Natural';
      const price = Number(body.price);
      const requestedStockStatus: StockStatusType = normalizeStockStatus(body.stockStatus);
      const parsedStock = Number.isFinite(Number(body.stock))
        ? Math.max(0, Math.round(Number(body.stock)))
        : 0;
      const stock =
        requestedStockStatus === 'out_of_stock' || requestedStockStatus === 'upcoming'
          ? 0
          : parsedStock;
      const stockStatus: StockStatusType =
        requestedStockStatus === 'in_stock' && stock <= 0 ? 'out_of_stock' : requestedStockStatus;
      const rawPrimaryImg = typeof body.imageUrl === 'string' ? body.imageUrl.trim() : '';
      const rawExtraImgs = Array.isArray(body.imageUrls) ? body.imageUrls : [];
      const candidateImageUrls = normalizeProductImageUrls(rawPrimaryImg, rawExtraImgs);
      const isActive = typeof body.isActive === 'boolean' ? body.isActive : true;

      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) {
        res.status(400).json({ error: 'Invalid product ID' });
        return;
      }
      if (sku.length < 1 || name.length < 2 || category.length < 2) {
        res.status(400).json({ error: 'Valid Product Number, name, and category are required' });
        return;
      }
      if (description.length < 10) {
        res.status(400).json({
          error: 'Please enter at least 10 characters in Product Description',
        });
        return;
      }
      if (
        !Number.isFinite(price) ||
        price <= 0 ||
        price > 50000 ||
        !Number.isFinite(stock) ||
        stock > 100000
      ) {
        res.status(400).json({ error: 'Invalid price or stock value' });
        return;
      }
      if (candidateImageUrls.some((u) => !isSafeImagePathOrUrl(u))) {
        res.status(400).json({ error: 'Invalid product image path or URL' });
        return;
      }
      const imageUrl = candidateImageUrls[0] || '';

      const product: Product = {
        id,
        sku,
        name,
        category,
        ...(subcategory.length >= 2 ? { subcategory } : {}),
        origin,
        description,
        longDescription,
        keyBenefits,
        whyChoose,
        howToUse,
        productDetails,
        unitLabel,
        certifications,
        price: roundTwo(price),
        stock,
        stockStatus,
        imageUrl,
        imageUrls: candidateImageUrls,
        isActive,
      };

      const result = await withStoreLock((store) => {
        const idx = store.products.findIndex((p) => p.id === id);
        if (idx >= 0) {
          store.products[idx] = product;
        } else {
          store.products.push(product);
        }
        const offList = Array.isArray(store.offlineProducts) ? store.offlineProducts : [];
        const offIdx = offList.findIndex((op) => op.id === id);
        const existingOff = offIdx >= 0 ? offList[offIdx] : undefined;
        const usedBarcodes = new Set(
          offList
            .filter((op) => op.id !== id)
            .map((op) => normalizeBarcode(op.barcode).toLowerCase())
            .filter(Boolean)
        );
        const mirroredOffline = syncOnlineProductToOfflineProduct(
          product,
          existingOff,
          usedBarcodes
        );
        if (offIdx >= 0) {
          offList[offIdx] = mirroredOffline;
        } else {
          offList.push(mirroredOffline);
        }
        store.offlineProducts = offList;
        store.categories = mergeCategories(
          [...(store.categories || []), category],
          store.products
        );
        store.subcategories = mergeSubcategories(
          store.subcategories,
          store.categories,
          store.products
        );
        store.catalogInitialized = true;
        saveStoreDataToDisk(store);
        return {
          product,
          products: store.products,
          categories: store.categories,
          subcategories: store.subcategories,
          offlineProduct: mirroredOffline,
          offlineProducts: [...offList].sort(
            (a, b) => a.sku.localeCompare(b.sku) || a.name.localeCompare(b.name)
          ),
        };
      });
      broadcastCatalogUpdate();

      res.json(result);
    } catch {
      res.status(500).json({ error: 'Failed to save product' });
    }
  });

  app.post('/api/admin/categories', requireAdmin, async (req: AdminRequest, res) => {
    try {
      const cleanName = normalizeTaxonomyLabel(req.body?.name);
      if (cleanName.length < 2) {
        res.status(400).json({ error: 'Category name must be at least 2 characters.' });
        return;
      }
      const catResult = await withStoreLock((store) => {
        const existing = mergeCategories(store.categories, store.products);
        const match = existing.find((c) => c.toLowerCase() === cleanName.toLowerCase());
        if (match) {
          return { conflict: `Category "${match}" already exists.` };
        }
        store.categories = [...existing, cleanName];
        store.subcategories = mergeSubcategories(
          store.subcategories,
          store.categories,
          store.products
        );
        store.catalogInitialized = true;
        saveStoreDataToDisk(store);
        return {
          category: cleanName,
          categories: store.categories,
          subcategories: store.subcategories,
        };
      });
      if ('conflict' in catResult) {
        res.status(409).json({ error: catResult.conflict });
        return;
      }
      broadcastCatalogUpdate();
      res.status(201).json(catResult);
    } catch {
      res.status(500).json({ error: 'Failed to add category' });
    }
  });

  app.delete('/api/admin/categories/:name', requireAdmin, async (req: AdminRequest, res) => {
    try {
      const targetName = normalizeTaxonomyLabel(req.params.name);
      if (!targetName) {
        res.status(400).json({ error: 'Category name is required' });
        return;
      }
      const delCatResult = await withStoreLock((store) => {
        const inUse = store.products.some(
          (p) => p.category.toLowerCase() === targetName.toLowerCase()
        );
        if (inUse) {
          return { conflict: 'Cannot delete a category that is still assigned to products.' };
        }
        const remainingCategories = mergeCategories(store.categories, store.products).filter(
          (c) => c.toLowerCase() !== targetName.toLowerCase()
        );
        store.categories = remainingCategories;
        store.subcategories = mergeSubcategories(
          store.subcategories,
          remainingCategories,
          store.products
        );
        store.catalogInitialized = true;
        saveStoreDataToDisk(store);
        return {
          deleted: true,
          categories: store.categories,
          subcategories: store.subcategories,
        };
      });
      if ('conflict' in delCatResult) {
        res.status(409).json({ error: delCatResult.conflict });
        return;
      }
      broadcastCatalogUpdate();
      res.json(delCatResult);
    } catch {
      res.status(500).json({ error: 'Failed to delete category' });
    }
  });

  app.post('/api/admin/subcategories', requireAdmin, async (req: AdminRequest, res) => {
    try {
      const cleanCategory = normalizeTaxonomyLabel(req.body?.category);
      const cleanName = normalizeTaxonomyLabel(req.body?.name);
      if (cleanCategory.length < 2) {
        res.status(400).json({ error: 'Please select a valid parent category.' });
        return;
      }
      if (cleanName.length < 2) {
        res.status(400).json({ error: 'Subcategory name must be at least 2 characters.' });
        return;
      }

      const subResult = await withStoreLock((store) => {
        let categories = mergeCategories(store.categories, store.products);
        let canonicalCat = categories.find(
          (c) => c.toLowerCase() === cleanCategory.toLowerCase()
        );
        if (!canonicalCat) {
          canonicalCat = cleanCategory;
          categories = [...categories, canonicalCat];
        }

        const currentSubs = mergeSubcategories(store.subcategories, categories, store.products);
        const existingList = currentSubs[canonicalCat] || [];
        const duplicate = existingList.find((s) => s.toLowerCase() === cleanName.toLowerCase());
        if (duplicate) {
          return {
            conflict: `Subcategory "${duplicate}" already exists under ${canonicalCat}.`,
          };
        }

        store.categories = categories;
        store.subcategories = {
          ...currentSubs,
          [canonicalCat]: [...existingList, cleanName],
        };
        store.catalogInitialized = true;
        saveStoreDataToDisk(store);
        return {
          category: canonicalCat,
          subcategory: cleanName,
          categories: store.categories,
          subcategories: store.subcategories,
        };
      });

      if ('notFound' in subResult) {
        res.status(404).json({ error: subResult.notFound });
        return;
      }
      if ('conflict' in subResult) {
        res.status(409).json({ error: subResult.conflict });
        return;
      }
      broadcastCatalogUpdate();

      res.status(201).json(subResult);
    } catch {
      res.status(500).json({ error: 'Failed to add subcategory' });
    }
  });

  app.delete('/api/admin/subcategories', requireAdmin, async (req: AdminRequest, res) => {
    try {
      const targetCategory = normalizeTaxonomyLabel(req.query.category || req.body?.category);
      const targetName = normalizeTaxonomyLabel(req.query.name || req.body?.name);
      if (!targetCategory || !targetName) {
        res.status(400).json({ error: 'Category and subcategory names are required.' });
        return;
      }

      const delSubResult = await withStoreLock((store) => {
        const inUse = store.products.some(
          (p) =>
            p.category.toLowerCase() === targetCategory.toLowerCase() &&
            (p.subcategory || '').toLowerCase() === targetName.toLowerCase()
        );
        if (inUse) {
          return {
            conflict: 'Cannot delete a subcategory that is still assigned to products.',
          };
        }

        const categories = mergeCategories(store.categories, store.products);
        const currentSubs = mergeSubcategories(store.subcategories, categories, store.products);
        const canonicalCat = categories.find(
          (c) => c.toLowerCase() === targetCategory.toLowerCase()
        );
        if (canonicalCat && currentSubs[canonicalCat]) {
          currentSubs[canonicalCat] = currentSubs[canonicalCat].filter(
            (s) => s.toLowerCase() !== targetName.toLowerCase()
          );
          if (currentSubs[canonicalCat].length === 0) {
            delete currentSubs[canonicalCat];
          }
        }

        store.categories = categories;
        store.subcategories = currentSubs;
        store.catalogInitialized = true;
        saveStoreDataToDisk(store);
        return {
          deleted: true,
          categories: store.categories,
          subcategories: store.subcategories,
        };
      });

      if ('conflict' in delSubResult) {
        res.status(409).json({ error: delSubResult.conflict });
        return;
      }
      broadcastCatalogUpdate();

      res.json(delSubResult);
    } catch {
      res.status(500).json({ error: 'Failed to delete subcategory' });
    }
  });

  app.delete('/api/admin/products/:id', requireAdmin, async (req: AdminRequest, res) => {
    try {
      const id = String(req.params.id || '').trim();
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) {
        res.status(400).json({ error: 'Invalid product ID' });
        return;
      }
      const delResult = await withStoreLock((store) => {
        store.products = store.products.filter((p) => p.id !== id);
        if (Array.isArray(store.offlineProducts)) {
          store.offlineProducts = store.offlineProducts.filter((op) => op.id !== id);
        }
        store.categories = mergeCategories(store.categories, store.products);
        store.subcategories = mergeSubcategories(
          store.subcategories,
          store.categories,
          store.products
        );
        store.catalogInitialized = true;
        saveStoreDataToDisk(store);
        return {
          deleted: true,
          id,
          products: store.products,
          categories: store.categories,
          subcategories: store.subcategories,
          offlineProducts: [...(store.offlineProducts || [])].sort(
            (a, b) => a.sku.localeCompare(b.sku) || a.name.localeCompare(b.name)
          ),
        };
      });
      broadcastCatalogUpdate();
      res.json(delResult);
    } catch {
      res.status(500).json({ error: 'Failed to delete product' });
    }
  });

  app.post('/api/admin/products/clear', requireAdmin, async (_req: AdminRequest, res) => {
    try {
      const clearResult = await withStoreLock((store) => {
        const clearedIds = new Set(store.products.map((p) => p.id));
        store.products = [];
        if (Array.isArray(store.offlineProducts)) {
          store.offlineProducts = store.offlineProducts.filter((op) => !clearedIds.has(op.id));
        }
        store.categories = mergeCategories(store.categories, store.products);
        store.subcategories = mergeSubcategories(
          store.subcategories,
          store.categories,
          store.products
        );
        store.catalogInitialized = true;
        saveStoreDataToDisk(store);
        return {
          cleared: true,
          products: store.products,
          categories: store.categories,
          subcategories: store.subcategories,
          offlineProducts: [...(store.offlineProducts || [])].sort(
            (a, b) => a.sku.localeCompare(b.sku) || a.name.localeCompare(b.name)
          ),
        };
      });
      broadcastCatalogUpdate();
      res.json(clearResult);
    } catch {
      res.status(500).json({ error: 'Failed to clear catalog' });
    }
  });

  // 8. Customer Order Sync & Admin Order Management
  app.post('/api/orders/sync', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { order } = req.body as { order?: OrderRecord };
      if (
        !order ||
        typeof order.id !== 'string' ||
        typeof order.orderNumber !== 'string' ||
        typeof order.invoiceNumber !== 'string' ||
        order.userId !== req.user!.uid ||
        !order.paymentVerification?.verificationDigest
      ) {
        res.status(400).json({ error: 'Invalid order payload' });
        return;
      }

      // Verify authenticity via signed receipt digest or live Firestore ownership check
      const digestMatches = verifySignedPayload(
        {
          orderNumber: order.orderNumber,
          uid: order.userId,
          totalAmount: order.totalAmount,
          transactionRef: order.paymentVerification.transactionRef,
          gateway: order.paymentVerification.gateway,
          verifiedAtIso: order.paymentVerification.verifiedAtIso,
        },
        order.paymentVerification.verificationDigest
      );

      if (!digestMatches) {
        const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
        const fsUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
          firebaseConfig.projectId
        )}/databases/${encodeURIComponent(dbId)}/documents/orders/${encodeURIComponent(
          order.id
        )}`;
        const fsResp = await fetch(fsUrl, {
          headers: { Authorization: `Bearer ${req.user!.rawToken}` },
        });
        if (!fsResp.ok) {
          res.status(403).json({ error: 'Unable to verify order ownership' });
          return;
        }
        const fsDoc = (await fsResp.json()) as {
          fields?: { userId?: { stringValue?: string } };
        };
        if (fsDoc.fields?.userId?.stringValue !== req.user!.uid) {
          res.status(403).json({ error: 'Order ownership mismatch' });
          return;
        }
      }

      const syncResult = await withStoreLock((store) => {
        const existingIdx = store.orders.findIndex((o) => o.id === order.id);
        if (existingIdx >= 0) {
          // Keep authoritative admin updates already recorded on server
          return { existing: true, order: store.orders[existingIdx] };
        }

        const isPaidOrder = order.paymentStatus === 'verified';
        let resolvedInvoiceNumber = '';
        if (isPaidOrder) {
          const trimmedInv = order.invoiceNumber.trim();
          if (isYearlyInvoiceFormat(trimmedInv)) {
            resolvedInvoiceNumber = trimmedInv;
            const parts = parseYearlyInvoiceParts(trimmedInv);
            if (parts) {
              store.invoiceSequenceByYear = {
                ...(store.invoiceSequenceByYear || {}),
                [parts.year]: Math.max(store.invoiceSequenceByYear?.[parts.year] || 0, parts.seq),
              };
            }
          } else {
            resolvedInvoiceNumber = generateNextYearlyInvoiceNumber(
              store,
              order.paymentVerification?.verifiedAtIso ||
                (typeof order.createdAt === 'string' ? order.createdAt : undefined)
            );
          }
        }

        const normalizedOrder: OrderRecord = {
          ...order,
          discountPercent: normalizeDistributorDiscountPercent(order.discountPercent),
          discountAmount: Math.max(0, roundTwo(Number(order.discountAmount) || 0)),
          ...(order.couponCode && (Number(order.couponDiscountAmount) || 0) > 0
            ? {
                couponCode: normalizeCouponCode(order.couponCode),
                couponDiscountType: normalizeCouponDiscountType(order.couponDiscountType),
                couponDiscountValue: normalizeCouponDiscountValue(
                  normalizeCouponDiscountType(order.couponDiscountType),
                  order.couponDiscountValue
                ),
                couponDiscountAmount: Math.max(0, roundTwo(Number(order.couponDiscountAmount) || 0)),
              }
            : {}),
          invoiceNumber: resolvedInvoiceNumber,
          createdAt: order.createdAt || new Date().toISOString(),
          updatedAt: order.updatedAt || new Date().toISOString(),
        };
        const cleanOrdNum = (normalizedOrder.orderNumber || '').trim();
        if (/^\d+$/.test(cleanOrdNum)) {
          const parsedSeq = Number.parseInt(cleanOrdNum, 10);
          pendingOrderReservations.delete(String(parsedSeq));
          store.lastOrderNumber = Math.max(store.lastOrderNumber || 0, parsedSeq);
        }
        store.orders.unshift(normalizedOrder);
        adjustCatalogStockForOrder(store, normalizedOrder.items, 'decrement');
        if (normalizedOrder.userId) {
          upsertCustomerFromAuth(store, {
            uid: normalizedOrder.userId,
            email: normalizedOrder.customerEmail || req.user!.email,
            emailVerified: req.user!.emailVerified,
            authProvider: req.user!.authProvider,
            displayName: normalizedOrder.customerName,
            phone: normalizedOrder.customerPhone,
            addressLine1: normalizedOrder.shippingAddress?.line1,
            city: normalizedOrder.shippingAddress?.city,
            state: normalizedOrder.shippingAddress?.state,
            postalCode: normalizedOrder.shippingAddress?.postalCode,
            country: normalizedOrder.shippingAddress?.country,
            eventType: 'profile_update',
          });
        }
        saveStoreDataToDisk(store);
        return { existing: false, order: normalizedOrder };
      });
      if (syncResult.existing) {
        res.json({ order: syncResult.order });
        return;
      }
      broadcastCatalogUpdate();
      res.status(201).json({ order: syncResult.order });
    } catch {
      res.status(500).json({ error: 'Failed to sync order' });
    }
  });

  app.get('/api/orders/my', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const store = await ensureStoreDataLoaded();
      const verifiedEmail =
        req.user!.emailVerified && req.user!.email ? req.user!.email.toLowerCase() : '';
      const myOrders = store.orders.filter(
        (o) =>
          o.userId === req.user!.uid ||
          (verifiedEmail !== '' && (o.customerEmail || '').toLowerCase() === verifiedEmail)
      );
      res.json({ orders: myOrders });
    } catch {
      res.status(500).json({ error: 'Unable to load orders' });
    }
  });

  app.post('/api/orders/guest/status', async (req, res) => {
    try {
      const { proofs } = req.body as {
        proofs?: Array<{
          orderId?: string;
          orderNumber?: string;
          userId?: string;
          totalAmount?: number;
          paymentVerification?: OrderRecord['paymentVerification'];
        }>;
      };
      if (!Array.isArray(proofs) || proofs.length === 0) {
        res.json({ orders: [] });
        return;
      }
      const store = await ensureStoreDataLoaded();
      const matched: OrderRecord[] = [];
      for (const p of proofs.slice(0, 30)) {
        if (
          !p?.orderId ||
          !p?.orderNumber ||
          !p?.userId?.startsWith('guest_') ||
          typeof p.totalAmount !== 'number' ||
          !p.paymentVerification?.verificationDigest
        ) {
          continue;
        }
        const authentic = verifySignedPayload(
          {
            orderNumber: p.orderNumber,
            uid: p.userId,
            totalAmount: p.totalAmount,
            transactionRef: p.paymentVerification.transactionRef,
            gateway: p.paymentVerification.gateway,
            verifiedAtIso: p.paymentVerification.verifiedAtIso,
          },
          p.paymentVerification.verificationDigest
        );
        if (!authentic) continue;
        const found = store.orders.find((o) => o.id === p.orderId && o.userId === p.userId);
        if (found) matched.push(found);
      }
      res.json({ orders: matched });
    } catch {
      res.status(500).json({ error: 'Unable to load guest order status' });
    }
  });

  app.post('/api/orders/guest', async (req, res) => {
    try {
      const {
        sessionPayload,
        sessionSignature,
        paymentVerification,
        invoiceNumber,
        customerName,
        customerEmail,
        customerPhone,
        shippingAddress,
      } = req.body as {
        sessionPayload?: {
          sessionId: string;
          uid: string;
          orderNumber: string;
          invoiceNumber: string;
          trackingNumber: string;
          items: OrderItem[];
          subtotal: number;
          taxAmount: number;
          shippingFee: number;
          discountPercent?: number;
          discountAmount?: number;
          couponCode?: string;
          couponDiscountType?: CouponDiscountType;
          couponDiscountValue?: number;
          couponDiscountAmount?: number;
          totalAmount: number;
          currency: 'INR';
          paymentMethod: PaymentMethodType;
          expiresAt: number;
        };
        sessionSignature?: string;
        paymentVerification?: OrderRecord['paymentVerification'];
        invoiceNumber?: string;
        customerName?: string;
        customerEmail?: string;
        customerPhone?: string;
        shippingAddress?: OrderRecord['shippingAddress'];
      };

      if (
        !sessionPayload ||
        !sessionSignature ||
        !paymentVerification?.verificationDigest ||
        !sessionPayload.uid?.startsWith('guest_')
      ) {
        res.status(400).json({ error: 'Invalid guest checkout verification proof' });
        return;
      }

      if (!verifySignedPayload(sessionPayload, sessionSignature)) {
        res.status(403).json({ error: 'Payment session signature mismatch' });
        return;
      }
      if (Date.now() > sessionPayload.expiresAt) {
        res.status(400).json({ error: 'Payment session expired' });
        return;
      }

      const digestValid = verifySignedPayload(
        {
          orderNumber: sessionPayload.orderNumber,
          uid: sessionPayload.uid,
          totalAmount: sessionPayload.totalAmount,
          transactionRef: paymentVerification.transactionRef,
          gateway: paymentVerification.gateway,
          verifiedAtIso: paymentVerification.verifiedAtIso,
        },
        paymentVerification.verificationDigest
      );
      if (!digestValid) {
        res.status(403).json({ error: 'Payment receipt verification mismatch' });
        return;
      }

      const cleanName = String(customerName || '').trim().slice(0, 100);
      const cleanEmail = String(customerEmail || '').trim().toLowerCase().slice(0, 160);
      const cleanPhone = String(customerPhone || '').trim().slice(0, 30);
      const cleanAddr = {
        line1: String(shippingAddress?.line1 || '').trim().slice(0, 160),
        city: String(shippingAddress?.city || '').trim().slice(0, 80),
        state: String(shippingAddress?.state || '').trim().slice(0, 80),
        postalCode: String(shippingAddress?.postalCode || '').trim().slice(0, 24),
        country: String(shippingAddress?.country || 'India').trim().slice(0, 80) || 'India',
      };

      if (
        cleanName.length < 1 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) ||
        cleanPhone.length < 5 ||
        cleanAddr.line1.length < 3 ||
        cleanAddr.city.length < 1 ||
        cleanAddr.state.length < 1 ||
        cleanAddr.postalCode.length < 2
      ) {
        res.status(400).json({ error: 'Please provide valid delivery and contact details.' });
        return;
      }

      const guestOrderResult = await withStoreLock((store) => {
        const existingOrder = store.orders.find(
          (o) =>
            o.orderNumber === sessionPayload.orderNumber &&
            o.userId === sessionPayload.uid
        );
        if (existingOrder) {
          return { existing: true, order: existingOrder };
        }

        const nowIso = new Date().toISOString();
        const isManualQr = sessionPayload.paymentMethod === 'upi_qr';
        const isVerifiedPayment = !isManualQr && Boolean(paymentVerification.verifiedByServer);
        let resolvedGuestInvoice = '';
        if (isVerifiedPayment) {
          const candidateInv = typeof invoiceNumber === 'string' ? invoiceNumber.trim() : '';
          if (isYearlyInvoiceFormat(candidateInv)) {
            resolvedGuestInvoice = candidateInv;
            const parts = parseYearlyInvoiceParts(candidateInv);
            if (parts) {
              store.invoiceSequenceByYear = {
                ...(store.invoiceSequenceByYear || {}),
                [parts.year]: Math.max(store.invoiceSequenceByYear?.[parts.year] || 0, parts.seq),
              };
            }
          } else {
            resolvedGuestInvoice = generateNextYearlyInvoiceNumber(
              store,
              paymentVerification.verifiedAtIso || nowIso
            );
          }
        }

        const createdOrder: OrderRecord = {
          id: `guest_ord_${crypto.randomBytes(8).toString('hex')}`,
          orderNumber: sessionPayload.orderNumber,
          invoiceNumber: resolvedGuestInvoice,
          userId: sessionPayload.uid,
          customerName: cleanName,
          customerEmail: cleanEmail,
          customerPhone: cleanPhone,
          shippingAddress: cleanAddr,
          items: sessionPayload.items,
          subtotal: sessionPayload.subtotal,
          taxAmount: sessionPayload.taxAmount,
          shippingFee: sessionPayload.shippingFee,
          discountPercent: normalizeDistributorDiscountPercent(sessionPayload.discountPercent),
          discountAmount: Math.max(0, roundTwo(Number(sessionPayload.discountAmount) || 0)),
          ...(sessionPayload.couponCode && (Number(sessionPayload.couponDiscountAmount) || 0) > 0
            ? {
                couponCode: normalizeCouponCode(sessionPayload.couponCode),
                couponDiscountType: normalizeCouponDiscountType(sessionPayload.couponDiscountType),
                couponDiscountValue: normalizeCouponDiscountValue(
                  normalizeCouponDiscountType(sessionPayload.couponDiscountType),
                  sessionPayload.couponDiscountValue
                ),
                couponDiscountAmount: Math.max(
                  0,
                  roundTwo(Number(sessionPayload.couponDiscountAmount) || 0)
                ),
              }
            : {}),
          totalAmount: sessionPayload.totalAmount,
          currency: sessionPayload.currency,
          paymentMethod: sessionPayload.paymentMethod,
          paymentStatus: isVerifiedPayment ? 'verified' : 'pending_verification',
          paymentVerification,
          deliveryStatus: 'order_placed',
          trackingNumber: sessionPayload.trackingNumber || '',
          carrier: 'Bliss Express Delivery',
          estimatedDelivery: '',
          trackingEvents: [
            {
              status: 'order_placed',
              location: 'Bliss Fulfillment Center',
              note: isVerifiedPayment
                ? `Online payment verified (${paymentVerification.transactionRef}). Preparing your order.`
                : `UPI QR payment reference submitted (${paymentVerification.transactionRef}). Awaiting manual payment verification.`,
              timestampIso: paymentVerification.verifiedAtIso || nowIso,
            },
          ],
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        const cleanOrdNum = (createdOrder.orderNumber || '').trim();
        if (/^\d+$/.test(cleanOrdNum)) {
          const parsedSeq = Number.parseInt(cleanOrdNum, 10);
          pendingOrderReservations.delete(String(parsedSeq));
          store.lastOrderNumber = Math.max(store.lastOrderNumber || 0, parsedSeq);
        }
        store.orders.unshift(createdOrder);
        adjustCatalogStockForOrder(store, createdOrder.items, 'decrement');
        saveStoreDataToDisk(store);
        return { existing: false, order: createdOrder };
      });
      if (guestOrderResult.existing) {
        res.json({ order: guestOrderResult.order });
        return;
      }
      broadcastCatalogUpdate();
      res.status(201).json({ order: guestOrderResult.order });
    } catch {
      res.status(500).json({ error: 'Failed to record guest order' });
    }
  });

  app.post('/api/orders/guest/cancel', async (req, res) => {
    try {
      const { orderId, orderNumber, userId, totalAmount, paymentVerification } = req.body as {
        orderId?: string;
        orderNumber?: string;
        userId?: string;
        totalAmount?: number;
        paymentVerification?: OrderRecord['paymentVerification'];
      };
      if (
        !orderId ||
        !orderNumber ||
        !userId?.startsWith('guest_') ||
        typeof totalAmount !== 'number' ||
        !paymentVerification?.verificationDigest
      ) {
        res.status(400).json({ error: 'Invalid guest order cancellation proof' });
        return;
      }
      const authentic = verifySignedPayload(
        {
          orderNumber,
          uid: userId,
          totalAmount,
          transactionRef: paymentVerification.transactionRef,
          gateway: paymentVerification.gateway,
          verifiedAtIso: paymentVerification.verifiedAtIso,
        },
        paymentVerification.verificationDigest
      );
      if (!authentic) {
        res.status(403).json({ error: 'Order proof verification failed' });
        return;
      }

      const guestCancelResult = await withStoreLock((store) => {
        const idx = store.orders.findIndex((o) => o.id === orderId && o.userId === userId);
        if (idx < 0) {
          return { notFound: true as const };
        }
        const existing = store.orders[idx];
        if (existing.deliveryStatus !== 'order_placed') {
          return { badState: true as const };
        }
        const nextEvent: TrackingEvent = {
          status: 'cancelled',
          location: 'Customer Portal',
          note: 'Order cancelled by customer prior to packing.',
          timestampIso: new Date().toISOString(),
        };
        store.orders[idx] = {
          ...existing,
          deliveryStatus: 'cancelled',
          trackingEvents: [...existing.trackingEvents, nextEvent].slice(-10),
          updatedAt: new Date().toISOString(),
        };
        adjustCatalogStockForOrder(store, existing.items, 'restore');
        saveStoreDataToDisk(store);
        return { order: store.orders[idx] };
      });
      if ('notFound' in guestCancelResult) {
        res.status(404).json({ error: 'Order not found' });
        return;
      }
      if ('badState' in guestCancelResult) {
        res.status(400).json({ error: 'Order can only be cancelled before packing' });
        return;
      }
      broadcastCatalogUpdate();
      res.json({ order: guestCancelResult.order });
    } catch {
      res.status(500).json({ error: 'Unable to cancel order' });
    }
  });

  app.post('/api/orders/:id/cancel', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.id || '').trim();
      const cancelResult = await withStoreLock((store) => {
        const idx = store.orders.findIndex((o) => o.id === id && o.userId === req.user!.uid);
        if (idx < 0) {
          return { missing: true as const };
        }
        const existing = store.orders[idx];
        if (existing.deliveryStatus !== 'order_placed') {
          return { badState: true as const };
        }
        const nextEvent: TrackingEvent = {
          status: 'cancelled',
          location: 'Customer Portal',
          note: 'Order cancelled by customer prior to packing.',
          timestampIso: new Date().toISOString(),
        };
        store.orders[idx] = {
          ...existing,
          deliveryStatus: 'cancelled',
          trackingEvents: [...existing.trackingEvents, nextEvent].slice(-10),
          updatedAt: new Date().toISOString(),
        };
        adjustCatalogStockForOrder(store, existing.items, 'restore');
        saveStoreDataToDisk(store);
        return { order: store.orders[idx] };
      });
      if ('missing' in cancelResult) {
        res.json({ ok: true });
        return;
      }
      if ('badState' in cancelResult) {
        res.status(400).json({ error: 'Order can only be cancelled before packing' });
        return;
      }
      broadcastCatalogUpdate();
      res.json({ order: cancelResult.order });
    } catch {
      res.status(500).json({ error: 'Unable to cancel order' });
    }
  });

  app.get('/api/admin/orders', requireAdmin, async (_req: AdminRequest, res) => {
    try {
      const store = await ensureStoreDataLoaded();
      const sorted = [...store.orders].sort((a, b) => {
        const tA = typeof a.createdAt === 'string' ? Date.parse(a.createdAt) : 0;
        const tB = typeof b.createdAt === 'string' ? Date.parse(b.createdAt) : 0;
        return tB - tA;
      });
      res.json({ orders: sorted });
    } catch {
      res.status(500).json({ error: 'Unable to load admin orders' });
    }
  });

  app.post(
    '/api/admin/orders/sync',
    express.json({ limit: '2mb' }),
    requireAdmin,
    async (req: AdminRequest, res) => {
    try {
      const { orders: incomingOrders } = req.body as { orders?: OrderRecord[] };
      if (!Array.isArray(incomingOrders)) {
        res.status(400).json({ error: 'Orders array required' });
        return;
      }
      const cloudCounters = await fetchFirestoreStoreCounters();
      const result = await withStoreLock((store) => {
        mergeCloudCountersIntoStore(store, cloudCounters);
        let changed = false;

        for (const inc of incomingOrders) {
          if (!inc?.id || !inc?.orderNumber) continue;
          const cleanOrdNum = (inc.orderNumber || '').trim();
          if (/^\d+$/.test(cleanOrdNum)) {
            store.lastOrderNumber = Math.max(
              store.lastOrderNumber || 0,
              Number.parseInt(cleanOrdNum, 10)
            );
          }
          const invParts = parseYearlyInvoiceParts(inc.invoiceNumber);
          if (invParts) {
            store.invoiceSequenceByYear = {
              ...(store.invoiceSequenceByYear || {}),
              [invParts.year]: Math.max(
                store.invoiceSequenceByYear?.[invParts.year] || 0,
                invParts.seq
              ),
            };
          }

          const existingIdx = store.orders.findIndex((o) => o.id === inc.id);
          if (existingIdx < 0) {
            store.orders.push({
              ...inc,
              createdAt: typeof inc.createdAt === 'string' ? inc.createdAt : new Date().toISOString(),
              updatedAt: typeof inc.updatedAt === 'string' ? inc.updatedAt : new Date().toISOString(),
            });
            changed = true;
          } else {
            const cur = store.orders[existingIdx];
            const incMs = typeof inc.updatedAt === 'string' ? Date.parse(inc.updatedAt) || 0 : 0;
            const curMs = typeof cur.updatedAt === 'string' ? Date.parse(cur.updatedAt) || 0 : 0;
            if (incMs > curMs || (!cur.invoiceNumber && inc.invoiceNumber)) {
              store.orders[existingIdx] = {
                ...cur,
                ...inc,
                createdAt:
                  typeof cur.createdAt === 'string' && cur.createdAt
                    ? cur.createdAt
                    : inc.createdAt,
                updatedAt:
                  typeof inc.updatedAt === 'string' && inc.updatedAt
                    ? inc.updatedAt
                    : cur.updatedAt,
              };
              changed = true;
            }
          }
        }

        if (changed) {
          store.orders.sort((a, b) => {
            const tA = typeof a.createdAt === 'string' ? Date.parse(a.createdAt) : 0;
            const tB = typeof b.createdAt === 'string' ? Date.parse(b.createdAt) : 0;
            return tB - tA;
          });
          saveStoreDataToDisk(store);
        }

        return {
          orders: store.orders,
          lastOrderNumber: getMaxCommittedOrderSequence(store),
          invoiceSequenceByYear: store.invoiceSequenceByYear || {},
        };
      });
      res.json(result);
    } catch {
      res.status(500).json({ error: 'Unable to sync admin orders' });
    }
  });

  async function createExcelBufferFromSheets(
    sheets: Array<{
      name: string;
      rows: Array<Record<string, string | number>>;
      fallbackHeaders: string[];
      colWidths: number[];
    }>
  ): Promise<Buffer> {
    const mod = (await import('exceljs')) as unknown as {
      Workbook?: typeof import('exceljs').Workbook;
      default?: { Workbook?: typeof import('exceljs').Workbook };
    };
    const WorkbookCtor = mod.Workbook || mod.default?.Workbook;
    if (!WorkbookCtor) {
      throw new Error('Unable to initialize Excel workbook generator.');
    }
    const workbook = new WorkbookCtor();
    workbook.creator = 'Bliss Organic Foods';
    workbook.created = new Date();

    for (const def of sheets) {
      const sheet = workbook.addWorksheet(def.name);
      const headers =
        def.rows.length > 0 ? Object.keys(def.rows[0]) : def.fallbackHeaders;
      sheet.columns = headers.map((header, idx) => ({
        header,
        key: header,
        width: def.colWidths[idx] ?? 18,
      }));
      if (def.rows.length > 0) {
        sheet.addRows(def.rows);
      }
    }

    const arrayBuffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(arrayBuffer);
  }

  async function buildAdminExcelWorkbookBuffer(
    store: StoredCatalogAndOrders,
    focus: 'orders' | 'customers' = 'orders'
  ): Promise<Buffer> {
    const ordered = [...store.orders].sort((a, b) => {
      const numA = /^\d+$/.test((a.orderNumber || '').trim())
        ? Number.parseInt(a.orderNumber.trim(), 10)
        : Number.POSITIVE_INFINITY;
      const numB = /^\d+$/.test((b.orderNumber || '').trim())
        ? Number.parseInt(b.orderNumber.trim(), 10)
        : Number.POSITIVE_INFINITY;
      if (numA !== numB) return numA - numB;
      const tA = typeof a.createdAt === 'string' ? Date.parse(a.createdAt) : 0;
      const tB = typeof b.createdAt === 'string' ? Date.parse(b.createdAt) : 0;
      return tA - tB;
    });

    const formatReadableDate = (val: unknown): string => {
      if (typeof val !== 'string' || !val) return '';
      const ms = Date.parse(val);
      if (Number.isNaN(ms)) return val;
      return new Date(ms).toLocaleString('en-IN', {
        year: 'numeric',
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });
    };

    const formatFullAddress = (addr?: {
      line1?: string;
      city?: string;
      state?: string;
      postalCode?: string;
      country?: string;
    }): string => {
      if (!addr) return '';
      return [addr.line1, addr.city, addr.state, addr.postalCode, addr.country]
        .map((part) => (part || '').trim())
        .filter(Boolean)
        .join(', ');
    };

    const summaryRows = ordered.map((order) => {
      const items = Array.isArray(order.items) ? order.items : [];
      const totalQty = items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
      const productsSummary = items
        .map(
          (item) =>
            `${item.sku ? `#${item.sku} ` : ''}${item.name} (${item.unitLabel}) x ${item.quantity} = ${order.currency} ${item.lineTotal}`
        )
        .join('; ');
      return {
        'Order ID': order.orderNumber,
        'Sales Channel': order.salesChannel === 'offline' ? 'Offline Store' : 'Website',
        'Order Date': formatReadableDate(order.createdAt),
        'Customer Name': order.customerName,
        'Phone Number': order.customerPhone,
        Email: order.customerEmail,
        'Address Line': order.shippingAddress?.line1 || '',
        City: order.shippingAddress?.city || '',
        State: order.shippingAddress?.state || '',
        'Postal Code': order.shippingAddress?.postalCode || '',
        Country: order.shippingAddress?.country || '',
        'Full Delivery Address': formatFullAddress(order.shippingAddress),
        'Products Ordered': productsSummary,
        'Total Quantity': totalQty,
        'Subtotal (INR)': order.subtotal,
        'GST (INR)': order.taxAmount,
        'Shipping Fee (INR)': order.shippingFee,
        'Distributor Discount (%)': normalizeDistributorDiscountPercent(order.discountPercent),
        'Distributor Discount (INR)': Math.max(0, roundTwo(Number(order.discountAmount) || 0)),
        'Coupon Code': order.couponCode || '',
        'Coupon Discount (INR)': Math.max(0, roundTwo(Number(order.couponDiscountAmount) || 0)),
        'Total Amount (INR)': order.totalAmount,
        'Payment Method': order.paymentMethod,
        'Payment Status': order.paymentStatus,
        'Transaction Ref': order.paymentVerification?.transactionRef || '',
        'Delivery Status': order.deliveryStatus.replace(/_/g, ' '),
        'Tracking Number': order.trackingNumber,
        'Courier Partner': order.carrier,
        'Estimated Delivery': order.estimatedDelivery,
        'Invoice Number':
          order.paymentStatus === 'verified' && order.invoiceNumber
            ? order.invoiceNumber
            : 'Pending Payment',
      };
    });

    const lineItemRows: Array<Record<string, string | number>> = [];
    for (const order of ordered) {
      const items = Array.isArray(order.items) ? order.items : [];
      const orderDate = formatReadableDate(order.createdAt);
      const fullAddr = formatFullAddress(order.shippingAddress);
      const channelLabel = order.salesChannel === 'offline' ? 'Offline Store' : 'Website';
      for (const item of items) {
        lineItemRows.push({
          'Order ID': order.orderNumber,
          'Sales Channel': channelLabel,
          'Order Date': orderDate,
          'Customer Name': order.customerName,
          'Phone Number': order.customerPhone,
          Email: order.customerEmail,
          'Full Delivery Address': fullAddr,
          'Product Number': item.sku,
          'Product Name': item.name,
          'Unit / Pack Size': item.unitLabel,
          Quantity: item.quantity,
          'Unit Price (INR)': item.unitPrice,
          'Line Total (INR)': item.lineTotal,
          'Order Total (INR)': order.totalAmount,
          'Payment Status': order.paymentStatus,
          'Delivery Status': order.deliveryStatus.replace(/_/g, ' '),
        });
      }
    }

    const customerRecords = enrichCustomersWithOrderStats(store).sort((a, b) => {
      const numA = /^\d+$/.test(a.customerNumber)
        ? Number.parseInt(a.customerNumber, 10)
        : Number.POSITIVE_INFINITY;
      const numB = /^\d+$/.test(b.customerNumber)
        ? Number.parseInt(b.customerNumber, 10)
        : Number.POSITIVE_INFINITY;
      return numA - numB;
    });

    const customerRows = customerRecords.map((c) => ({
      'Customer ID': c.customerNumber,
      'Customer Name': c.displayName,
      Email: c.email,
      'Phone Number': c.phone,
      'Sign-In Method': c.authProvider,
      'Email Verified': c.emailVerified ? 'Yes' : 'No',
      'Address Line': c.addressLine1,
      City: c.city,
      State: c.state,
      'Postal Code': c.postalCode,
      Country: c.country,
      'Full Address': formatFullAddress({
        line1: c.addressLine1,
        city: c.city,
        state: c.state,
        postalCode: c.postalCode,
        country: c.country,
      }),
      'Total Orders': c.totalOrders ?? 0,
      'Total Spent (INR)': c.totalSpent ?? 0,
      'Total Logins': c.loginCount,
      'Signed Up Date': formatReadableDate(c.registeredAt),
      'Last Login Date': formatReadableDate(c.lastLoginAt),
      'Account UID': c.uid,
    }));

    const loginEventsOrdered = [...(store.loginEvents || [])].sort(
      (a, b) => Date.parse(b.timestampIso || '') - Date.parse(a.timestampIso || '')
    );

    const loginEventRows = loginEventsOrdered.map((evt) => ({
      'Log #': evt.entryNumber,
      'Date & Time': formatReadableDate(evt.timestampIso),
      Role: evt.accountType,
      Activity: evt.eventType,
      Name: evt.name,
      'Email / Username': evt.email,
      'Phone Number': evt.phone,
      'Sign-In Method': evt.authMethod,
      'Email Verified': evt.emailVerified,
      Identifier: evt.userIdentifier,
    }));

    const summarySheetDef = {
      name: 'Customer Orders',
      rows: summaryRows,
      fallbackHeaders: [
        'Order ID',
        'Sales Channel',
        'Order Date',
        'Customer Name',
        'Phone Number',
        'Email',
        'Address Line',
        'City',
        'State',
        'Postal Code',
        'Country',
        'Full Delivery Address',
        'Products Ordered',
        'Total Quantity',
        'Subtotal (INR)',
        'GST (INR)',
        'Shipping Fee (INR)',
        'Distributor Discount (%)',
        'Distributor Discount (INR)',
        'Coupon Code',
        'Coupon Discount (INR)',
        'Total Amount (INR)',
        'Payment Method',
        'Payment Status',
        'Transaction Ref',
        'Delivery Status',
        'Tracking Number',
        'Courier Partner',
        'Estimated Delivery',
        'Invoice Number',
      ],
      colWidths: [
        10, 14, 22, 22, 16, 26, 28, 16, 16, 12, 12, 42, 52, 14, 14, 12, 16, 18, 18, 16, 18,
        16, 16, 16, 22, 18, 18, 26, 16, 18,
      ],
    };

    const itemsSheetDef = {
      name: 'Order Line Items',
      rows: lineItemRows,
      fallbackHeaders: [
        'Order ID',
        'Sales Channel',
        'Order Date',
        'Customer Name',
        'Phone Number',
        'Email',
        'Full Delivery Address',
        'Product Number',
        'Product Name',
        'Unit / Pack Size',
        'Quantity',
        'Unit Price (INR)',
        'Line Total (INR)',
        'Order Total (INR)',
        'Payment Status',
        'Delivery Status',
      ],
      colWidths: [10, 14, 22, 22, 16, 26, 42, 14, 28, 18, 10, 16, 16, 16, 16, 18],
    };

    const customersSheetDef = {
      name: 'Customers & Sign-In Details',
      rows: customerRows,
      fallbackHeaders: [
        'Customer ID',
        'Customer Name',
        'Email',
        'Phone Number',
        'Sign-In Method',
        'Email Verified',
        'Address Line',
        'City',
        'State',
        'Postal Code',
        'Country',
        'Full Address',
        'Total Orders',
        'Total Spent (INR)',
        'Total Logins',
        'Signed Up Date',
        'Last Login Date',
        'Account UID',
      ],
      colWidths: [12, 24, 28, 16, 18, 14, 28, 16, 16, 12, 12, 42, 13, 16, 12, 22, 22, 28],
    };

    const loginSheetDef = {
      name: 'Login & Sign-In History',
      rows: loginEventRows,
      fallbackHeaders: [
        'Log #',
        'Date & Time',
        'Role',
        'Activity',
        'Name',
        'Email / Username',
        'Phone Number',
        'Sign-In Method',
        'Email Verified',
        'Identifier',
      ],
      colWidths: [10, 22, 12, 16, 24, 28, 16, 24, 14, 28],
    };

    const orderedSheets =
      focus === 'customers'
        ? [customersSheetDef, loginSheetDef, summarySheetDef, itemsSheetDef]
        : [summarySheetDef, itemsSheetDef, customersSheetDef, loginSheetDef];

    return createExcelBufferFromSheets(orderedSheets);
  }

  async function buildOfflineOrdersExcelWorkbookBuffer(
    offlineOrdersList: OrderRecord[],
    _sheetSubtitle = 'Offline Store'
  ): Promise<Buffer> {
    const ordered = [...offlineOrdersList].sort((a, b) => {
      const numA = /^\d+$/.test((a.orderNumber || '').trim())
        ? Number.parseInt(a.orderNumber.trim(), 10)
        : Number.POSITIVE_INFINITY;
      const numB = /^\d+$/.test((b.orderNumber || '').trim())
        ? Number.parseInt(b.orderNumber.trim(), 10)
        : Number.POSITIVE_INFINITY;
      if (numA !== numB) return numA - numB;
      const tA = typeof a.createdAt === 'string' ? Date.parse(a.createdAt) : 0;
      const tB = typeof b.createdAt === 'string' ? Date.parse(b.createdAt) : 0;
      return tA - tB;
    });

    const formatReadableDate = (val: unknown): string => {
      if (typeof val !== 'string' || !val) return '';
      const ms = Date.parse(val);
      if (Number.isNaN(ms)) return val;
      return new Date(ms).toLocaleString('en-IN', {
        year: 'numeric',
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });
    };

    const offlineSummaryRows = ordered.map((order) => {
      const items = Array.isArray(order.items) ? order.items : [];
      const totalQty = items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
      const productsSummary = items
        .map(
          (item) =>
            `${item.sku ? `#${item.sku} ` : ''}${item.name} (${item.unitLabel}) x ${item.quantity} = ${order.currency} ${item.lineTotal}`
        )
        .join('; ');
      const offerTypeLabel = isStorewideBogoCode(order.couponCode)
        ? '1+1 Offer (Storewide)'
        : order.couponCode
          ? formatCouponOfferLabel(order.couponDiscountType, order.couponDiscountValue)
          : '';
      return {
        'Order ID': order.orderNumber,
        'Invoice Number':
          order.paymentStatus === 'verified' && order.invoiceNumber
            ? order.invoiceNumber
            : 'Pending Payment',
        'Bill Date': formatReadableDate(order.createdAt),
        Cashier: order.offlineCashier || 'offline-cashier',
        'Customer Name': order.customerName,
        'Phone Number': order.customerPhone,
        'Products Purchased': productsSummary,
        'Total Quantity': totalQty,
        'Subtotal (INR)': order.subtotal,
        'Coupon Code': isStorewideBogoCode(order.couponCode) ? '1+1 STOREWIDE' : order.couponCode || '',
        'Offer / Discount Type': offerTypeLabel,
        'Coupon Discount (INR)': Math.max(0, roundTwo(Number(order.couponDiscountAmount) || 0)),
        'Total Amount (INR)': order.totalAmount,
        'Payment Method': order.paymentMethod === 'cash' ? 'Cash' : 'Online / Card (Razorpay)',
        'Payment Gateway': order.paymentVerification?.gateway || '',
        'Payment Status': order.paymentStatus,
        'Transaction Ref': order.paymentVerification?.transactionRef || '',
        'Tracking Number': order.trackingNumber || '',
        'Bill Status': order.deliveryStatus.replace(/_/g, ' '),
      };
    });

    const offlineItemRows: Array<Record<string, string | number>> = [];
    for (const order of ordered) {
      const items = Array.isArray(order.items) ? order.items : [];
      const billDate = formatReadableDate(order.createdAt);
      const cashier = order.offlineCashier || 'offline-cashier';
      for (const item of items) {
        offlineItemRows.push({
          'Order ID': order.orderNumber,
          'Invoice Number':
            order.paymentStatus === 'verified' && order.invoiceNumber ? order.invoiceNumber : '',
          'Bill Date': billDate,
          Cashier: cashier,
          'Customer Name': order.customerName,
          'Phone Number': order.customerPhone,
          SKU: item.sku,
          'Product Name': item.name,
          'Unit / Pack Size': item.unitLabel,
          Quantity: item.quantity,
          'Unit Price (INR)': item.unitPrice,
          'Line Total (INR)': item.lineTotal,
          'Order Total (INR)': order.totalAmount,
          'Payment Method': order.paymentMethod === 'cash' ? 'Cash' : 'Online / Card (Razorpay)',
          'Payment Status': order.paymentStatus,
        });
      }
    }

    const dailyMap = new Map<
      string,
      {
        date: string;
        totalBills: number;
        totalItemsSold: number;
        cashSales: number;
        onlineSales: number;
        totalDiscounts: number;
        subtotal: number;
        netRevenue: number;
      }
    >();
    for (const order of ordered) {
      if (order.paymentStatus !== 'verified') continue;
      const dayKey = getStoreDayKey(typeof order.createdAt === 'string' ? order.createdAt : undefined);
      const existing = dailyMap.get(dayKey) || {
        date: dayKey,
        totalBills: 0,
        totalItemsSold: 0,
        cashSales: 0,
        onlineSales: 0,
        totalDiscounts: 0,
        subtotal: 0,
        netRevenue: 0,
      };
      const items = Array.isArray(order.items) ? order.items : [];
      const qty = items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
      const discount = Math.max(0, Number(order.couponDiscountAmount) || 0) + Math.max(0, Number(order.discountAmount) || 0);
      existing.totalBills += 1;
      existing.totalItemsSold += qty;
      if (order.paymentMethod === 'cash') {
        existing.cashSales = roundTwo(existing.cashSales + (Number(order.totalAmount) || 0));
      } else {
        existing.onlineSales = roundTwo(existing.onlineSales + (Number(order.totalAmount) || 0));
      }
      existing.totalDiscounts = roundTwo(existing.totalDiscounts + discount);
      existing.subtotal = roundTwo(existing.subtotal + (Number(order.subtotal) || 0));
      existing.netRevenue = roundTwo(existing.netRevenue + (Number(order.totalAmount) || 0));
      dailyMap.set(dayKey, existing);
    }

    const dailySummaryRows = [...dailyMap.values()]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((d) => ({
        Date: d.date,
        'Total Verified Bills': d.totalBills,
        'Total Items Sold': d.totalItemsSold,
        'Cash Sales (INR)': d.cashSales,
        'Online / Card Sales (INR)': d.onlineSales,
        'Gross Subtotal (INR)': d.subtotal,
        'Total Discounts (INR)': d.totalDiscounts,
        'Net Sales Revenue (INR)': d.netRevenue,
      }));

    return createExcelBufferFromSheets([
      {
        name: 'Offline Store Orders',
        rows: offlineSummaryRows,
        fallbackHeaders: [
          'Order ID',
          'Invoice Number',
          'Bill Date',
          'Cashier',
          'Customer Name',
          'Phone Number',
          'Products Purchased',
          'Total Quantity',
          'Subtotal (INR)',
          'Coupon Code',
          'Offer / Discount Type',
          'Coupon Discount (INR)',
          'Total Amount (INR)',
          'Payment Method',
          'Payment Gateway',
          'Payment Status',
          'Transaction Ref',
          'Tracking Number',
          'Bill Status',
        ],
        colWidths: [12, 18, 22, 18, 22, 16, 52, 14, 15, 16, 24, 18, 16, 24, 26, 16, 24, 18, 14],
      },
      {
        name: 'Offline Order Line Items',
        rows: offlineItemRows,
        fallbackHeaders: [
          'Order ID',
          'Invoice Number',
          'Bill Date',
          'Cashier',
          'Customer Name',
          'Phone Number',
          'SKU',
          'Product Name',
          'Unit / Pack Size',
          'Quantity',
          'Unit Price (INR)',
          'Line Total (INR)',
          'Order Total (INR)',
          'Payment Method',
          'Payment Status',
        ],
        colWidths: [12, 18, 22, 18, 22, 16, 14, 28, 18, 10, 16, 16, 16, 24, 16],
      },
      {
        name: 'Daily Sales Summary',
        rows: dailySummaryRows,
        fallbackHeaders: [
          'Date',
          'Total Verified Bills',
          'Total Items Sold',
          'Cash Sales (INR)',
          'Online / Card Sales (INR)',
          'Gross Subtotal (INR)',
          'Total Discounts (INR)',
          'Net Sales Revenue (INR)',
        ],
        colWidths: [14, 18, 16, 18, 22, 18, 18, 22],
      },
    ]);
  }

  app.get('/api/admin/orders/export', requireAdmin, async (req: AdminRequest, res) => {
    try {
      const store = await ensureStoreDataLoaded();
      const dateStamp = new Date().toISOString().slice(0, 10);
      const requestedChannel =
        typeof req.query?.channel === 'string' ? req.query.channel.trim().toLowerCase() : 'all';

      if (requestedChannel === 'offline') {
        const offlineList = store.orders.filter((o) => o.salesChannel === 'offline');
        const buffer = await buildOfflineOrdersExcelWorkbookBuffer(
          offlineList,
          'Offline Store Orders'
        );
        res.setHeader(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        );
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="blisskart-offline-store-orders-${dateStamp}.xlsx"`
        );
        res.setHeader('Cache-Control', 'no-store');
        res.send(buffer);
        return;
      }

      const buffer = await buildAdminExcelWorkbookBuffer(store, 'orders');
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="blisskart-orders-and-logins-${dateStamp}.xlsx"`
      );
      res.setHeader('Cache-Control', 'no-store');
      res.send(buffer);
    } catch {
      res.status(500).json({ error: 'Unable to export orders to Excel' });
    }
  });

  app.get('/api/admin/customers/export', requireAdmin, async (_req: AdminRequest, res) => {
    try {
      const store = await ensureStoreDataLoaded();
      const buffer = await buildAdminExcelWorkbookBuffer(store, 'customers');
      const dateStamp = new Date().toISOString().slice(0, 10);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="blisskart-signin-login-data-${dateStamp}.xlsx"`
      );
      res.setHeader('Cache-Control', 'no-store');
      res.send(buffer);
    } catch {
      res.status(500).json({ error: 'Unable to export customer login data to Excel' });
    }
  });

  app.patch('/api/admin/orders/:id', requireAdmin, async (req: AdminRequest, res) => {
    try {
      const id = String(req.params.id || '').trim();
      const {
        paymentStatus,
        deliveryStatus,
        trackingNumber,
        carrier,
        estimatedDelivery,
        trackingLocation,
        trackingNote,
        orderSnapshot,
        cloudInvoiceSequenceByYear,
      } = req.body as {
        paymentStatus?: PaymentStatusType;
        deliveryStatus?: DeliveryStatusType;
        trackingNumber?: string;
        carrier?: string;
        estimatedDelivery?: string;
        trackingLocation?: string;
        trackingNote?: string;
        orderSnapshot?: OrderRecord;
        cloudInvoiceSequenceByYear?: Record<string, number>;
      };

      const allowedPayment: PaymentStatusType[] = [
        'verified',
        'pending_verification',
        'failed',
        'refunded',
      ];
      const allowedDelivery: DeliveryStatusType[] = [
        'order_placed',
        'packed',
        'shipped',
        'out_for_delivery',
        'delivered',
        'cancelled',
      ];

      if (paymentStatus && !allowedPayment.includes(paymentStatus)) {
        res.status(400).json({ error: 'Invalid payment status' });
        return;
      }
      if (deliveryStatus && !allowedDelivery.includes(deliveryStatus)) {
        res.status(400).json({ error: 'Invalid delivery status' });
        return;
      }

      const cloudCounters = await fetchFirestoreStoreCounters();
      const patchResult = await withStoreLock((store) => {
        mergeCloudCountersIntoStore(store, cloudCounters);
        if (cloudInvoiceSequenceByYear && typeof cloudInvoiceSequenceByYear === 'object') {
          for (const [yr, seq] of Object.entries(cloudInvoiceSequenceByYear)) {
            if (/^\d{4}$/.test(yr) && typeof seq === 'number' && Number.isFinite(seq) && seq >= 0) {
              store.invoiceSequenceByYear = {
                ...(store.invoiceSequenceByYear || {}),
                [yr]: Math.max(store.invoiceSequenceByYear?.[yr] || 0, Math.floor(seq)),
              };
            }
          }
        }

        let idx = store.orders.findIndex((o) => o.id === id);
        if (idx < 0 && orderSnapshot && orderSnapshot.id === id) {
          store.orders.unshift({
            ...orderSnapshot,
            createdAt:
              typeof orderSnapshot.createdAt === 'string'
                ? orderSnapshot.createdAt
                : new Date().toISOString(),
            updatedAt:
              typeof orderSnapshot.updatedAt === 'string'
                ? orderSnapshot.updatedAt
                : new Date().toISOString(),
          });
          idx = 0;
        }
        if (idx < 0) {
          return { notFound: true as const };
        }

        const existing = store.orders[idx];
        const nextStatus = deliveryStatus || existing.deliveryStatus;
        const nextTrackingNumber = (
          typeof trackingNumber === 'string' ? trackingNumber : existing.trackingNumber
        )
          .toUpperCase()
          .replace(/[^A-Z0-9-]/g, '')
          .slice(0, 48);
        const trackingChanged =
          typeof trackingNumber === 'string' && nextTrackingNumber !== existing.trackingNumber;
        const nextPaymentStatus = paymentStatus || existing.paymentStatus;
        const paymentChanged = Boolean(paymentStatus && paymentStatus !== existing.paymentStatus);

        let nextEvents = [...existing.trackingEvents];
        if (
          deliveryStatus ||
          (typeof trackingNote === 'string' && trackingNote.trim().length > 0) ||
          trackingChanged ||
          paymentChanged
        ) {
          const paymentNote =
            nextPaymentStatus === 'verified'
              ? 'Payment verified manually by store admin.'
              : nextPaymentStatus === 'failed'
                ? 'Payment marked failed by store admin.'
                : nextPaymentStatus === 'refunded'
                  ? 'Payment marked refunded by store admin.'
                  : 'Payment status set to pending verification.';

          const defaultNote = trackingChanged
            ? nextTrackingNumber
              ? `Tracking number updated to ${nextTrackingNumber}.`
              : 'Tracking number cleared.'
            : paymentChanged && !deliveryStatus
              ? paymentNote
              : `Shipment status updated to ${nextStatus.replace(/_/g, ' ')}.`;
          const evt: TrackingEvent = {
            status: nextStatus,
            location: (trackingLocation || 'Bliss Fulfillment Center').trim().slice(0, 80),
            note: (trackingNote?.trim() || defaultNote).slice(0, 200),
            timestampIso: new Date().toISOString(),
          };
          nextEvents = [...nextEvents, evt].slice(-10);
        }

        const nextPaymentVerification =
          paymentChanged
            ? {
                ...existing.paymentVerification,
                verifiedByServer:
                  nextPaymentStatus === 'verified'
                    ? true
                    : nextPaymentStatus === 'failed'
                      ? false
                      : existing.paymentVerification.verifiedByServer,
              }
            : existing.paymentVerification;

        const nextInvoiceNumber =
          nextPaymentStatus === 'verified'
            ? isYearlyInvoiceFormat(existing.invoiceNumber)
              ? existing.invoiceNumber
              : generateNextYearlyInvoiceNumber(
                  store,
                  existing.paymentVerification?.verifiedAtIso || new Date().toISOString()
                )
            : nextPaymentStatus === 'pending_verification' || nextPaymentStatus === 'failed'
              ? ''
              : existing.invoiceNumber;

        const updated: OrderRecord = {
          ...existing,
          invoiceNumber: nextInvoiceNumber,
          paymentStatus: nextPaymentStatus,
          paymentVerification: nextPaymentVerification,
          deliveryStatus: nextStatus,
          trackingNumber: nextTrackingNumber,
          carrier: (typeof carrier === 'string' && carrier.trim()
            ? carrier
            : existing.carrier
          )
            .trim()
            .slice(0, 80),
          estimatedDelivery: (typeof estimatedDelivery === 'string'
            ? estimatedDelivery
            : existing.estimatedDelivery
          )
            .trim()
            .slice(0, 40),
          trackingEvents: nextEvents,
          updatedAt: new Date().toISOString(),
        };

        let stockChanged = false;
        if (existing.deliveryStatus !== 'cancelled' && nextStatus === 'cancelled') {
          if (existing.salesChannel === 'offline') {
            adjustOfflineCatalogStockForOrder(store, existing.items, 'restore');
          } else {
            adjustCatalogStockForOrder(store, existing.items, 'restore');
          }
          stockChanged = true;
        } else if (existing.deliveryStatus === 'cancelled' && nextStatus !== 'cancelled') {
          if (existing.salesChannel === 'offline') {
            adjustOfflineCatalogStockForOrder(store, existing.items, 'decrement');
          } else {
            adjustCatalogStockForOrder(store, existing.items, 'decrement');
          }
          stockChanged = true;
        }

        store.orders[idx] = updated;
        saveStoreDataToDisk(store);
        return { order: updated, stockChanged };
      });

      if ('notFound' in patchResult) {
        res.status(404).json({ error: 'Order not found' });
        return;
      }
      if (patchResult.stockChanged) {
        broadcastCatalogUpdate();
      }
      res.json({ order: patchResult.order });
    } catch {
      res.status(500).json({ error: 'Unable to update order' });
    }
  });

  app.post('/api/admin/orders/clear', requireAdmin, async (_req: AdminRequest, res) => {
    try {
      const clearedCount = await withStoreLock((store) => {
        const prevCount = store.orders.length;
        store.orders = [];
        store.lastOrderNumber = 0;
        store.orderSequenceByYear = {};
        store.invoiceSequenceByYear = {};
        pendingOrderReservations.clear();
        saveStoreDataToDisk(store);
        return prevCount;
      });
      res.json({ clearedCount, orders: [] });
    } catch {
      res.status(500).json({ error: 'Unable to clear orders and invoices right now.' });
    }
  });

  // Fallback JSON 404 for unknown API endpoints
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  // Clean JSON error handler for body-parser PayloadTooLargeError / malformed JSON
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/api')) {
      next(err);
      return;
    }
    const errObj = (err && typeof err === 'object' ? err : {}) as {
      type?: unknown;
      status?: unknown;
      statusCode?: unknown;
    };
    const status = Number(errObj.status || errObj.statusCode || 500);
    if (errObj.type === 'entity.too.large' || status === 413) {
      res.status(413).json({
        error: 'Uploaded data is too large. Please resize or compress your images and try again.',
      });
      return;
    }
    if (errObj.type === 'entity.parse.failed' || (err instanceof SyntaxError && status === 400)) {
      res.status(400).json({ error: 'Invalid JSON request payload.' });
      return;
    }
    res.status(500).json({ error: 'Internal server error' });
  });

  // Vite dev middleware or production static build
  const distDir = path.resolve(__dirname, 'dist');
  const distIndex = path.join(distDir, 'index.html');
  const runningUnderTsx = process.execArgv.some((arg) => arg.includes('tsx'));
  const isProduction =
    process.env.NODE_ENV === 'production' ||
    process.env.npm_lifecycle_event === 'start' ||
    (!runningUnderTsx && fs.existsSync(distIndex));

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    if (!fs.existsSync(distIndex)) {
      console.warn('Warning: dist/index.html not found. Run "npm run build" before starting in production.');
    }
    app.use(express.static(distDir, { maxAge: '7d', index: false }));
    app.get('*', (_req, res) => {
      if (!fs.existsSync(distIndex)) {
        res.status(503).send('Application build missing. Please run npm run build.');
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(distIndex);
    });
  }

  const rawPort = process.env.PORT?.trim();
  const listenTarget: number | string =
    rawPort && !/^\d+$/.test(rawPort) ? rawPort : Number(rawPort) || 3000;

  const adminAuthMode = isEnvAdminConfigured()
    ? 'environment variables (ADMIN_USERNAME/ADMIN_PASSWORD)'
    : readAdminAuthFile()
      ? 'saved local credential file (.bliss-data/admin-auth.json)'
      : 'first-run setup pending';

  if (typeof listenTarget === 'string') {
    app.listen(listenTarget, () => {
      console.log(
        `Bliss server listening on socket ${listenTarget} (${isProduction ? 'production' : 'development'}) | Admin auth: ${adminAuthMode}`
      );
    });
  } else {
    app.listen(listenTarget, () => {
      console.log(
        `Bliss server listening on port ${listenTarget} (${isProduction ? 'production' : 'development'}) | Admin auth: ${adminAuthMode}`
      );
    });
  }
}

startServer();
