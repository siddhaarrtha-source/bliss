import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  applyActionCode,
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  verifyPasswordResetCode,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  isEmailPasswordProviderEnabled,
  OperationType,
  testConnection,
} from '../lib/firebase';
import {
  fetchDistributorKycMediaDataUrl,
  prepareCompactProductMedia,
  uploadDistributorKycMedia,
  uploadProductMediaToCloud,
} from '../lib/productMedia';
import {
  getMaxAddableQuantity,
  isProductAvailable,
  isValidBarcodeFormat,
  isValidCouponCodeFormat,
  MAX_BAG_QUANTITY,
  normalizeBarcode,
  normalizeCouponCode,
  normalizeCouponDiscountType,
  normalizeCouponDiscountValue,
  normalizeDistributorDiscountPercent,
  normalizeProductImageUrls,
  normalizeStockStatus,
  normalizeStoreOffersConfig,
  PRODUCT_CATEGORIES,
  roundCurrencyTwo,
  syncOnlineProductToOfflineProduct,
  type CouponDiscountType,
  type CouponRecord,
  type CustomerAccountRecord,
  type DeliveryStatusType,
  type DistributorRecord,
  type DistributorStatusType,
  type LoginAuditRecord,
  type OfflineProduct,
  type OrderRecord,
  type PaymentQrConfig,
  type PaymentStatusType,
  type Product,
  type StoreOffersConfig,
  type SubcategoryMap,
  type TrackingEvent,
  type UserProfile,
} from '../shared/catalog';

export interface CartItem {
  product: Product;
  quantity: number;
}

interface StoreContextValue {
  authReady: boolean;
  user: User | null;
  isAdmin: boolean;
  isCloudAdmin: boolean;
  cloudAdminEmail: string | null;
  cloudCatalogActive: boolean;
  cloudSyncBusy: boolean;
  connectCloudAdmin: () => Promise<void>;
  syncLocalCatalogToCloud: () => Promise<{
    syncedProducts: number;
    syncedCategories: number;
    syncedOrders: number;
    syncedCustomers: number;
    serverOrdersCount: number;
    cloudOrdersCount: number;
    orderSyncFailedCount: number;
    orderSyncErrorMessage: string;
  }>;
  adminSavePaymentConfig: (config: PaymentQrConfig) => Promise<void>;
  adminUsername: string | null;
  adminSetupRequired: boolean;
  adminEnvConfigured: boolean;
  adminBackendUnavailable: boolean;
  adminStatusLoading: boolean;
  adminOrders: OrderRecord[];
  adminOrdersLoading: boolean;
  adminCustomers: CustomerAccountRecord[];
  adminLoginEvents: LoginAuditRecord[];
  adminCustomersLoading: boolean;
  userProfile: UserProfile | null;
  categories: string[];
  subcategories: SubcategoryMap;
  products: Product[];
  productsLoading: boolean;
  cart: CartItem[];
  cartCount: number;
  cartSubtotal: number;
  orders: OrderRecord[];
  ordersLoading: boolean;
  authError: string | null;
  clearAuthError: () => void;
  signInWithGoogle: () => Promise<User | null>;
  loginWithEmail: (email: string, password: string) => Promise<User | null>;
  registerWithEmail: (name: string, email: string, password: string) => Promise<User | null>;
  requestPasswordReset: (email: string) => Promise<void>;
  verifyResetCode: (oobCode: string) => Promise<string>;
  confirmResetPassword: (oobCode: string, newPassword: string) => Promise<void>;
  verifyEmailActionCode: (oobCode: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  logout: () => Promise<void>;
  refreshAdminStatus: () => Promise<void>;
  setupAdminCredentials: (username: string, password: string) => Promise<void>;
  loginAdmin: (username: string, password: string) => Promise<void>;
  loginAdminWithGoogle: () => Promise<void>;
  logoutAdmin: () => void;
  refreshAdminOrders: () => Promise<void>;
  refreshAdminCustomers: () => Promise<void>;
  addToCart: (product: Product, quantity?: number) => void;
  updateCartQuantity: (productId: string, quantity: number) => void;
  removeFromCart: (productId: string) => void;
  clearCart: () => void;
  saveUserProfile: (profile: Omit<UserProfile, 'uid'>) => Promise<void>;
  refreshOrders: () => Promise<void>;
  createOrderInFirestore: (order: Omit<OrderRecord, 'id' | 'createdAt' | 'updatedAt'>) => Promise<OrderRecord>;
  createGuestOrder: (payload: {
    sessionPayload: unknown;
    sessionSignature: string;
    paymentVerification: OrderRecord['paymentVerification'];
    invoiceNumber?: string;
    customerName: string;
    customerEmail: string;
    customerPhone: string;
    shippingAddress: OrderRecord['shippingAddress'];
  }) => Promise<OrderRecord>;
  cancelCustomerOrder: (order: OrderRecord) => Promise<void>;
  adminUpsertProduct: (product: Product) => Promise<void>;
  adminUploadProductImage: (file: File) => Promise<string>;
  adminDeleteProduct: (productId: string) => Promise<void>;
  adminClearAllProducts: () => Promise<void>;
  adminAddCategory: (name: string) => Promise<string>;
  adminDeleteCategory: (name: string) => Promise<void>;
  adminAddSubcategory: (category: string, name: string) => Promise<{ category: string; subcategory: string }>;
  adminDeleteSubcategory: (category: string, name: string) => Promise<void>;
  adminUpdateOrder: (
    order: OrderRecord,
    updates: {
      paymentStatus?: PaymentStatusType;
      deliveryStatus?: DeliveryStatusType;
      trackingNumber?: string;
      carrier?: string;
      estimatedDelivery?: string;
      trackingNote?: string;
      trackingLocation?: string;
    }
  ) => Promise<void>;
  adminClearAllOrders: () => Promise<void>;
  adminDownloadOrdersExcel: () => Promise<void>;
  adminDownloadOfflineOrdersExcel: () => Promise<void>;
  adminDownloadCustomersExcel: () => Promise<void>;
  paymentQrConfig: PaymentQrConfig;
  storeOffers: StoreOffersConfig;
  adminSetStoreOffers: (bogoActive: boolean) => Promise<StoreOffersConfig>;
  paymentGatewayConfig: {
    razorpayConfigured: boolean;
    stripeConfigured: boolean;
    sandboxEnabled: boolean;
  };
  refreshPaymentConfig: () => Promise<void>;
  distributorProfile: DistributorRecord | null;
  distributorToken: string | null;
  isDistributor: boolean;
  adminDistributors: DistributorRecord[];
  adminDistributorsLoading: boolean;
  refreshAdminDistributors: () => Promise<void>;
  distributorSignUpWithKyc: (input: {
    fullName: string;
    businessName: string;
    email: string;
    password: string;
    phone: string;
    addressLine1: string;
    city: string;
    state: string;
    postalCode: string;
    aadhaarNumber: string;
    panNumber: string;
    aadhaarFrontFile: File;
    aadhaarBackFile: File;
    panCardFile: File;
  }) => Promise<DistributorRecord>;
  distributorLogin: (email: string, password: string) => Promise<DistributorRecord>;
  distributorLogout: () => Promise<void>;
  refreshDistributorProfile: () => Promise<void>;
  adminUpdateDistributorStatus: (
    distributor: DistributorRecord,
    updates: {
      status?: DistributorStatusType;
      rejectionReason?: string;
      discountPercent?: number;
    }
  ) => Promise<void>;
  adminFetchDistributorKycImages: (distributor: DistributorRecord) => Promise<{
    aadhaarFront: string | null;
    aadhaarBack: string | null;
    panCard: string | null;
  }>;
  adminCoupons: CouponRecord[];
  adminCouponsLoading: boolean;
  refreshAdminCoupons: () => Promise<void>;
  adminCreateCoupon: (input: {
    code: string;
    discountType: CouponDiscountType;
    discountValue: number;
    description?: string;
    isActive: boolean;
  }) => Promise<CouponRecord>;
  adminUpdateCoupon: (
    coupon: CouponRecord,
    updates: {
      discountType?: CouponDiscountType;
      discountValue?: number;
      description?: string;
      isActive?: boolean;
    }
  ) => Promise<CouponRecord>;
  adminDeleteCoupon: (code: string) => Promise<void>;
  validateCouponCode: (
    code: string,
    subtotal: number,
    items?: Array<{ productId: string; quantity: number; unitPrice?: number }>
  ) => Promise<{ coupon: CouponRecord; discountAmount: number }>;
  adminOfflineProducts: OfflineProduct[];
  adminOfflineProductsLoading: boolean;
  refreshAdminOfflineProducts: () => Promise<void>;
  adminUpsertOfflineProduct: (product: OfflineProduct) => Promise<OfflineProduct>;
  adminDeleteOfflineProduct: (productId: string) => Promise<void>;
  offlinePosAdminUsername: string | null;
  offlinePosManagedByEnv: boolean;
  refreshAdminOfflineAuth: () => Promise<void>;
  adminUpdateOfflineAuth: (username: string, password: string) => Promise<string>;
  offlinePosToken: string | null;
  offlinePosUsername: string | null;
  isOfflineCashier: boolean;
  loginOfflineCashier: (username: string, password: string) => Promise<string>;
  logoutOfflineCashier: () => void;
  fetchOfflinePosProducts: () => Promise<OfflineProduct[]>;
  lookupOfflineProductByBarcode: (barcode: string) => Promise<OfflineProduct>;
  validateOfflineCouponCode: (
    code: string,
    subtotal: number,
    items?: Array<{ productId: string; quantity: number; unitPrice?: number }>
  ) => Promise<{ coupon: CouponRecord; discountAmount: number }>;
  fetchOfflinePosOrders: () => Promise<OrderRecord[]>;
  downloadOfflinePosOrdersExcel: () => Promise<void>;
  createOfflinePosOrder: (input: {
    items: Array<{ productId: string; quantity: number }>;
    paymentMethod: 'cash';
    customerName?: string;
    customerPhone?: string;
    customerEmail?: string;
    couponCode?: string;
  }) => Promise<{ order: OrderRecord; products: OfflineProduct[] }>;
  createOfflineRazorpaySession: (input: {
    items: Array<{ productId: string; quantity: number }>;
    customerName?: string;
    customerPhone?: string;
    customerEmail?: string;
    couponCode?: string;
  }) => Promise<{
    razorpayOrderId: string;
    razorpayKeyId: string;
    amountPaise: number;
    sessionPayload: Record<string, unknown>;
    sessionSignature: string;
  }>;
  verifyOfflineRazorpayPayment: (input: {
    sessionPayload: Record<string, unknown>;
    sessionSignature: string;
    razorpayPaymentId: string;
    razorpayOrderId: string;
    razorpaySignature: string;
  }) => Promise<{ order: OrderRecord; products: OfflineProduct[] }>;
}

const StoreContext = createContext<StoreContextValue | null>(null);

const CART_STORAGE_KEY = 'terraleaf_cart_v1';
const GUEST_ORDERS_STORAGE_KEY = 'bliss_guest_orders_v1';
const PRE_LAUNCH_TEST_CUTOFF_MS = Date.parse('2026-12-19T09:40:00.000Z');

function readGuestOrdersFromStorage(): OrderRecord[] {
  try {
    const raw = localStorage.getItem(GUEST_ORDERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as OrderRecord[];
    return Array.isArray(parsed)
      ? parsed
          .filter((o) => o && timestampMillis(o.createdAt) >= PRE_LAUNCH_TEST_CUTOFF_MS)
          .map((o) => (o.paymentStatus !== 'verified' ? { ...o, invoiceNumber: '' } : o))
      : [];
  } catch {
    return [];
  }
}

function writeGuestOrdersToStorage(list: OrderRecord[]) {
  try {
    localStorage.setItem(GUEST_ORDERS_STORAGE_KEY, JSON.stringify(list.slice(0, 30)));
  } catch {
    // Ignore storage quota issues
  }
}

function timestampMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts) {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

function serializeTimestampToIso(ts: unknown, fallbackIso?: string): string {
  if (typeof ts === 'string' && ts.trim()) return ts.trim();
  if (ts && typeof ts === 'object' && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    try {
      return (ts as { toDate: () => Date }).toDate().toISOString();
    } catch {
      // ignore
    }
  }
  return fallbackIso || new Date().toISOString();
}

function parseInvoiceYearSeq(inv?: string): { year: string; seq: number } | null {
  if (typeof inv !== 'string') return null;
  const clean = inv.trim().toUpperCase();
  const compact = /^INV(\d{4})(\d{2})(\d{3,})$/.exec(clean);
  if (compact) {
    const seq = Number.parseInt(compact[3], 10);
    return Number.isFinite(seq) && seq >= 1 ? { year: compact[1], seq } : null;
  }
  const legacy = /^INV-(\d{4})-(\d{2})-(\d+)$/.exec(clean);
  if (legacy) {
    const seq = Number.parseInt(legacy[3], 10);
    return Number.isFinite(seq) && seq >= 1 ? { year: legacy[1], seq } : null;
  }
  return null;
}

function computeOrderSequenceCounters(ordersList: OrderRecord[]): {
  lastOrderNumber: number;
  invoiceSequenceByYear: Record<string, number>;
} {
  let lastOrderNumber = 0;
  const invoiceSequenceByYear: Record<string, number> = {};
  for (const ord of ordersList) {
    const numStr = (ord.orderNumber || '').trim();
    if (/^\d+$/.test(numStr)) {
      lastOrderNumber = Math.max(lastOrderNumber, Number.parseInt(numStr, 10));
    }
    const parsedInv = parseInvoiceYearSeq(ord.invoiceNumber);
    if (parsedInv) {
      invoiceSequenceByYear[parsedInv.year] = Math.max(
        invoiceSequenceByYear[parsedInv.year] || 0,
        parsedInv.seq
      );
    }
  }
  return { lastOrderNumber, invoiceSequenceByYear };
}

function buildFirestoreOrderPayloadForSync(order: OrderRecord) {
  const cleanOrderNum =
    (order.orderNumber || '')
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, '')
      .slice(0, 32) || '0001';
  const rawInv = (order.invoiceNumber || '')
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 32);
  const paymentStatus =
    order.paymentStatus === 'verified' ||
    order.paymentStatus === 'refunded' ||
    order.paymentStatus === 'failed'
      ? order.paymentStatus
      : 'pending_verification';
  const invoiceNumber =
    paymentStatus === 'verified'
      ? rawInv.length >= 4
        ? rawInv
        : `INV${cleanOrderNum}`.slice(0, 32)
      : paymentStatus === 'refunded'
        ? rawInv.length >= 4
          ? rawInv
          : ''
        : '';

  const safeUserId =
    (order.userId || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128) || 'guest_order';
  const safeTracking = (order.trackingNumber || '')
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 48);

  const rawItems = (Array.isArray(order.items) ? order.items : []).slice(0, 25).map((item) => ({
    productId: String(item.productId || 'item').slice(0, 128) || 'item',
    sku: String(item.sku || '01').slice(0, 32) || '01',
    name: String(item.name || 'Bliss Product').slice(0, 120) || 'Bliss Product',
    unitLabel: String(item.unitLabel || 'Standard Pack').slice(0, 40) || 'Standard Pack',
    unitPrice: Math.min(500000, Math.max(0.01, Number(item.unitPrice) || 1)),
    quantity: Math.min(100, Math.max(1, Math.round(Number(item.quantity) || 1))),
    lineTotal: Math.min(500000, Math.max(0.01, Number(item.lineTotal) || 1)),
  }));
  const safeItems =
    rawItems.length > 0
      ? rawItems
      : [
          {
            productId: 'item',
            sku: '01',
            name: 'Bliss Product',
            unitLabel: 'Standard Pack',
            unitPrice: Math.min(500000, Math.max(0.01, Number(order.totalAmount) || 1)),
            quantity: 1,
            lineTotal: Math.min(500000, Math.max(0.01, Number(order.totalAmount) || 1)),
          },
        ];

  const safeEvents = (
    Array.isArray(order.trackingEvents) && order.trackingEvents.length > 0
      ? order.trackingEvents
      : [
          {
            status: order.deliveryStatus || 'order_placed',
            location: 'Bliss Fulfillment Center',
            note: 'Order recorded.',
            timestampIso: serializeTimestampToIso(order.createdAt),
          },
        ]
  )
    .slice(-10)
    .map((evt) => ({
      status: String(evt.status || 'order_placed').slice(0, 40),
      location: String(evt.location || 'Bliss Fulfillment Center').slice(0, 80),
      note: String(evt.note || 'Order update.').slice(0, 200),
      timestampIso: serializeTimestampToIso(evt.timestampIso),
    }));

  const trimmedEmail = String(order.customerEmail || '').trim().slice(0, 160);
  const safeCustomerEmail = trimmedEmail.length >= 3 ? trimmedEmail : 'customer@blisskart.in';
  const normalizedCoupon = order.couponCode ? normalizeCouponCode(order.couponCode) : '';
  const safeCouponDiscountAmount = Math.min(
    500000,
    Math.max(0, roundCurrencyTwo(Number(order.couponDiscountAmount) || 0))
  );
  const includeCouponFields =
    isValidCouponCodeFormat(normalizedCoupon) && safeCouponDiscountAmount > 0;

  return {
    orderNumber: cleanOrderNum.length >= 2 ? cleanOrderNum : cleanOrderNum.padStart(2, '0'),
    invoiceNumber,
    userId: safeUserId,
    customerName: String(order.customerName || 'Customer').trim().slice(0, 100) || 'Customer',
    customerEmail: safeCustomerEmail,
    customerPhone:
      (String(order.customerPhone || '').trim() || '0000000000').padEnd(5, '0').slice(0, 30),
    shippingAddress: {
      line1:
        (String(order.shippingAddress?.line1 || '').trim() || 'Address').padEnd(3, '.').slice(0, 160),
      city: String(order.shippingAddress?.city || 'City').trim().slice(0, 80) || 'City',
      state: String(order.shippingAddress?.state || 'State').trim().slice(0, 80) || 'State',
      postalCode:
        (String(order.shippingAddress?.postalCode || '').trim() || '000000').padEnd(2, '0').slice(0, 24),
      country:
        (String(order.shippingAddress?.country || '').trim() || 'India').padEnd(2, 'N').slice(0, 80),
    },
    items: safeItems,
    subtotal: Math.min(500000, Math.max(0, Number(order.subtotal) || 0)),
    taxAmount: Math.min(100000, Math.max(0, Number(order.taxAmount) || 0)),
    shippingFee: Math.min(5000, Math.max(0, Number(order.shippingFee) || 0)),
    discountPercent: normalizeDistributorDiscountPercent(order.discountPercent),
    discountAmount: Math.min(500000, Math.max(0, roundCurrencyTwo(Number(order.discountAmount) || 0))),
    ...(includeCouponFields
      ? {
          couponCode: normalizedCoupon,
          couponDiscountType: normalizeCouponDiscountType(order.couponDiscountType),
          couponDiscountValue: normalizeCouponDiscountValue(
            normalizeCouponDiscountType(order.couponDiscountType),
            order.couponDiscountValue
          ),
          couponDiscountAmount: safeCouponDiscountAmount,
        }
      : {}),
    totalAmount: Math.min(600000, Math.max(0.01, Number(order.totalAmount) || 1)),
    currency: order.currency === 'USD' ? ('USD' as const) : ('INR' as const),
    ...(order.salesChannel === 'offline' || order.salesChannel === 'website'
      ? { salesChannel: order.salesChannel }
      : {}),
    ...(order.offlineCashier
      ? { offlineCashier: String(order.offlineCashier).trim().slice(0, 80) }
      : {}),
    paymentMethod:
      order.paymentMethod === 'stripe' ||
      order.paymentMethod === 'razorpay' ||
      order.paymentMethod === 'sandbox_card' ||
      order.paymentMethod === 'sandbox_upi' ||
      order.paymentMethod === 'upi_qr' ||
      order.paymentMethod === 'cash' ||
      order.paymentMethod === 'card'
        ? order.paymentMethod
        : ('sandbox_upi' as const),
    paymentStatus,
    paymentVerification: {
      transactionRef:
        (String(order.paymentVerification?.transactionRef || '').trim() || 'REF-SYNC')
          .padEnd(4, '0')
          .slice(0, 100),
      gateway:
        (String(order.paymentVerification?.gateway || '').trim() || 'Bliss Checkout')
          .padEnd(2, '-')
          .slice(0, 40),
      verifiedByServer: Boolean(order.paymentVerification?.verifiedByServer),
      verificationDigest:
        (String(order.paymentVerification?.verificationDigest || '').trim() || '0000000000000000')
          .padEnd(16, '0')
          .slice(0, 128),
      verifiedAtIso:
        (String(order.paymentVerification?.verifiedAtIso || '').trim() || serializeTimestampToIso(order.createdAt))
          .padEnd(10, '0')
          .slice(0, 40),
    },
    deliveryStatus: order.deliveryStatus || 'order_placed',
    trackingNumber: safeTracking,
    carrier: (String(order.carrier || '').trim() || 'Bliss Express Delivery').padEnd(2, '-').slice(0, 80),
    estimatedDelivery: String(order.estimatedDelivery || '').trim().slice(0, 40),
    trackingEvents: safeEvents,
  };
}

function mergeOrderCollections(primary: OrderRecord[], secondary: OrderRecord[]): OrderRecord[] {
  const byId = new Map<string, OrderRecord>();
  const ingest = (ord: OrderRecord) => {
    const normalized: OrderRecord = {
      ...ord,
      createdAt: serializeTimestampToIso(ord.createdAt),
      updatedAt: serializeTimestampToIso(ord.updatedAt),
    };
    const existing = byId.get(normalized.id);
    if (!existing) {
      byId.set(normalized.id, normalized);
      return;
    }
    const nextMs = timestampMillis(normalized.updatedAt);
    const curMs = timestampMillis(existing.updatedAt);
    if (
      nextMs > curMs ||
      (!existing.invoiceNumber && normalized.invoiceNumber) ||
      (existing.paymentStatus === 'pending_verification' &&
        normalized.paymentStatus !== 'pending_verification')
    ) {
      byId.set(normalized.id, {
        ...existing,
        ...normalized,
        createdAt: existing.createdAt || normalized.createdAt,
      });
    }
  };
  for (const ord of secondary) ingest(ord);
  for (const ord of primary) ingest(ord);
  const merged = Array.from(byId.values());
  merged.sort((a, b) => timestampMillis(b.createdAt) - timestampMillis(a.createdAt));
  return merged;
}

const BOOTSTRAPPED_ADMIN_EMAIL = 'pmcblissproduct@gmail.com';

function normalizeTaxonomyName(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ').slice(0, 80) : '';
}

function mergeTaxonomyCategories(
  explicitCategories: string[] | undefined,
  productList: Product[]
): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const raw of [...(explicitCategories || []), ...productList.map((p) => p.category)]) {
    const clean = normalizeTaxonomyName(raw);
    if (clean.length < 2) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      ordered.push(clean);
    }
  }
  return ordered;
}

function mergeTaxonomySubcategories(
  explicitSubs: SubcategoryMap | undefined,
  categoriesList: string[],
  productList: Product[]
): SubcategoryMap {
  const canonicalByLower = new Map(categoriesList.map((c) => [c.toLowerCase(), c]));
  const result: SubcategoryMap = {};
  const seenPerCat = new Map<string, Set<string>>();

  const addSub = (catRaw: string, subRaw: string) => {
    const cleanCat = canonicalByLower.get(normalizeTaxonomyName(catRaw).toLowerCase());
    const cleanSub = normalizeTaxonomyName(subRaw);
    if (!cleanCat || cleanSub.length < 2) return;
    if (!result[cleanCat]) {
      result[cleanCat] = [];
      seenPerCat.set(cleanCat, new Set());
    }
    const seen = seenPerCat.get(cleanCat)!;
    const subKey = cleanSub.toLowerCase();
    if (!seen.has(subKey)) {
      seen.add(subKey);
      result[cleanCat].push(cleanSub);
    }
  };

  if (explicitSubs && typeof explicitSubs === 'object') {
    for (const [cat, list] of Object.entries(explicitSubs)) {
      if (Array.isArray(list)) {
        for (const sub of list) {
          addSub(cat, sub);
        }
      }
    }
  }
  for (const prod of productList) {
    if (prod.subcategory) {
      addSub(prod.category, prod.subcategory);
    }
  }
  return result;
}

function buildFirestoreProductPayload(product: Product) {
  const cleanSku =
    (product.sku || '01')
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, '')
      .slice(0, 32) || '01';
  const cleanName = product.name.trim().slice(0, 120);
  const cleanCategory = normalizeTaxonomyName(product.category);
  const cleanSubcategory = normalizeTaxonomyName(product.subcategory || '');
  const cleanOrigin = (product.origin || 'India').trim().slice(0, 80) || 'India';
  const cleanLongDesc = (product.longDescription || '').trim().slice(0, 4000);
  const cleanBenefits = (product.keyBenefits || '').trim().slice(0, 2500);
  const cleanWhy = (product.whyChoose || '').trim().slice(0, 2500);
  const cleanHow = (product.howToUse || '').trim().slice(0, 2500);
  const cleanDetails = (product.productDetails || '').trim().slice(0, 2500);
  const rawDesc = (product.description || '').trim().slice(0, 1000);
  const fallbackDesc =
    rawDesc ||
    cleanLongDesc.slice(0, 220) ||
    cleanBenefits.slice(0, 220) ||
    cleanWhy.slice(0, 220) ||
    cleanHow.slice(0, 220) ||
    cleanDetails.slice(0, 220) ||
    `${cleanName} wellness product.`;
  const cleanDesc =
    fallbackDesc.length >= 10
      ? fallbackDesc.slice(0, 1000)
      : `${fallbackDesc} — Natural Bliss wellness product.`.slice(0, 1000);
  const cleanUnit = (product.unitLabel || 'Standard Pack').trim().slice(0, 40) || 'Standard Pack';
  const cleanCerts = (product.certifications || '100% Natural').trim().slice(0, 120) || '100% Natural';
  const stockStatus = normalizeStockStatus(product.stockStatus);
  const stock =
    stockStatus === 'out_of_stock' || stockStatus === 'upcoming'
      ? 0
      : Math.min(100000, Math.max(0, Math.round(Number(product.stock) || 0)));

  return {
    sku: cleanSku,
    name: cleanName,
    category: cleanCategory,
    subcategory: cleanSubcategory,
    origin: cleanOrigin,
    description: cleanDesc,
    longDescription: cleanLongDesc,
    keyBenefits: cleanBenefits,
    whyChoose: cleanWhy,
    howToUse: cleanHow,
    productDetails: cleanDetails,
    unitLabel: cleanUnit,
    certifications: cleanCerts,
    price: Math.min(50000, Math.max(1, Math.round(Number(product.price) * 100) / 100)),
    stock,
    stockStatus,
    imageUrl: normalizeProductImageUrls(product.imageUrl, product.imageUrls)[0] || '',
    imageUrls: normalizeProductImageUrls(product.imageUrl, product.imageUrls),
    isActive: Boolean(product.isActive),
  };
}

function mapFirestoreProductDoc(id: string, raw: Record<string, unknown>): Product {
  const stockStatus: Product['stockStatus'] = normalizeStockStatus(raw.stockStatus);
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
    imageUrl: normalizeProductImageUrls(raw.imageUrl, raw.imageUrls)[0] || '',
    imageUrls: normalizeProductImageUrls(raw.imageUrl, raw.imageUrls),
    isActive: typeof raw.isActive === 'boolean' ? raw.isActive : true,
  };
}

function mapFirestoreDistributorDoc(id: string, raw: Record<string, unknown>): DistributorRecord {
  const statusRaw = raw.status;
  const status: DistributorStatusType =
    statusRaw === 'approved' || statusRaw === 'rejected' || statusRaw === 'suspended'
      ? statusRaw
      : 'pending';
  return {
    uid: typeof raw.uid === 'string' && raw.uid ? raw.uid : id,
    distributorCode: typeof raw.distributorCode === 'string' ? raw.distributorCode : '',
    fullName: typeof raw.fullName === 'string' ? raw.fullName : 'Distributor',
    businessName: typeof raw.businessName === 'string' ? raw.businessName : '',
    email: typeof raw.email === 'string' ? raw.email : '',
    phone: typeof raw.phone === 'string' ? raw.phone : '',
    addressLine1: typeof raw.addressLine1 === 'string' ? raw.addressLine1 : '',
    city: typeof raw.city === 'string' ? raw.city : '',
    state: typeof raw.state === 'string' ? raw.state : '',
    postalCode: typeof raw.postalCode === 'string' ? raw.postalCode : '',
    aadhaarNumber: typeof raw.aadhaarNumber === 'string' ? raw.aadhaarNumber : '',
    panNumber: typeof raw.panNumber === 'string' ? raw.panNumber : '',
    aadhaarFrontMediaId:
      typeof raw.aadhaarFrontMediaId === 'string' ? raw.aadhaarFrontMediaId : '',
    aadhaarBackMediaId:
      typeof raw.aadhaarBackMediaId === 'string' ? raw.aadhaarBackMediaId : '',
    panCardMediaId: typeof raw.panCardMediaId === 'string' ? raw.panCardMediaId : '',
    status,
    rejectionReason: typeof raw.rejectionReason === 'string' ? raw.rejectionReason : '',
    approvedBy: typeof raw.approvedBy === 'string' ? raw.approvedBy : '',
    approvedAtIso: typeof raw.approvedAtIso === 'string' ? raw.approvedAtIso : '',
    discountPercent: normalizeDistributorDiscountPercent(raw.discountPercent),
    createdAt: serializeTimestampToIso(raw.createdAt),
    updatedAt: serializeTimestampToIso(raw.updatedAt),
  };
}

function mapFirestoreCouponDoc(id: string, raw: Record<string, unknown>): CouponRecord | null {
  const code = normalizeCouponCode(typeof raw.code === 'string' ? raw.code : id);
  if (!isValidCouponCodeFormat(code)) return null;
  const discountType = normalizeCouponDiscountType(raw.discountType);
  const discountValue = normalizeCouponDiscountValue(discountType, raw.discountValue);
  if (discountType !== 'bogo' && discountValue <= 0) return null;
  return {
    code,
    discountType,
    discountValue,
    description: typeof raw.description === 'string' ? raw.description.trim().slice(0, 120) : '',
    isActive: Boolean(raw.isActive),
    createdAt: serializeTimestampToIso(raw.createdAt),
    updatedAt: serializeTimestampToIso(raw.updatedAt),
  };
}

function mergeCouponCollections(listA: CouponRecord[], listB: CouponRecord[]): CouponRecord[] {
  const byCode = new Map<string, CouponRecord>();
  for (const raw of [...listB, ...listA]) {
    const code = normalizeCouponCode(raw.code);
    if (!isValidCouponCodeFormat(code)) continue;
    const prev = byCode.get(code);
    if (!prev) {
      byCode.set(code, { ...raw, code });
    } else {
      const prevMs = timestampMillis(prev.updatedAt || prev.createdAt);
      const nextMs = timestampMillis(raw.updatedAt || raw.createdAt);
      byCode.set(code, nextMs >= prevMs ? { ...raw, code } : prev);
    }
  }
  return Array.from(byCode.values()).sort((a, b) =>
    (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '')
  );
}

function buildFirestoreOfflineProductPayload(product: OfflineProduct) {
  const cleanSku =
    (product.sku || '01')
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, '')
      .slice(0, 32) || '01';
  const cleanBarcode = normalizeBarcode(product.barcode);
  const cleanName = product.name.trim().slice(0, 120);
  const cleanCategory =
    normalizeTaxonomyName(product.category).length >= 2
      ? normalizeTaxonomyName(product.category)
      : 'Offline Store';
  const cleanUnit = (product.unitLabel || 'Standard Pack').trim().slice(0, 40) || 'Standard Pack';
  const stockStatus = normalizeStockStatus(product.stockStatus);
  const stock =
    stockStatus === 'out_of_stock' || stockStatus === 'upcoming'
      ? 0
      : Math.min(100000, Math.max(0, Math.round(Number(product.stock) || 0)));

  return {
    sku: cleanSku,
    barcode: cleanBarcode,
    name: cleanName,
    category: cleanCategory,
    unitLabel: cleanUnit,
    price: Math.min(50000, Math.max(1, Math.round(Number(product.price) * 100) / 100)),
    stock,
    stockStatus,
    imageUrl: normalizeProductImageUrls(product.imageUrl, product.imageUrls)[0] || '',
    imageUrls: normalizeProductImageUrls(product.imageUrl, product.imageUrls),
    isActive: Boolean(product.isActive),
  };
}

function mapFirestoreOfflineProductDoc(
  id: string,
  raw: Record<string, unknown>
): OfflineProduct | null {
  const barcode = normalizeBarcode(raw.barcode);
  if (barcode !== '' && !isValidBarcodeFormat(barcode)) return null;
  const stockStatus: OfflineProduct['stockStatus'] = normalizeStockStatus(raw.stockStatus);
  return {
    id,
    sku: typeof raw.sku === 'string' && raw.sku ? raw.sku : '01',
    barcode,
    name: typeof raw.name === 'string' ? raw.name : 'Unnamed Offline Product',
    category: typeof raw.category === 'string' && raw.category ? raw.category : 'Offline Store',
    unitLabel: typeof raw.unitLabel === 'string' && raw.unitLabel ? raw.unitLabel : 'Standard Pack',
    price: typeof raw.price === 'number' ? raw.price : 0,
    stock: typeof raw.stock === 'number' ? raw.stock : 0,
    stockStatus,
    imageUrl: normalizeProductImageUrls(raw.imageUrl, raw.imageUrls)[0] || '',
    imageUrls: normalizeProductImageUrls(raw.imageUrl, raw.imageUrls),
    isActive: typeof raw.isActive === 'boolean' ? raw.isActive : true,
    createdAt: serializeTimestampToIso(raw.createdAt),
    updatedAt: serializeTimestampToIso(raw.updatedAt),
  };
}

function mergeOfflineProductCollections(
  primary: OfflineProduct[],
  secondary: OfflineProduct[]
): OfflineProduct[] {
  const byId = new Map<string, OfflineProduct>();
  const ingest = (prod: OfflineProduct) => {
    if (!prod?.id || (prod.barcode && !isValidBarcodeFormat(prod.barcode))) return;
    const normalized: OfflineProduct = {
      ...prod,
      barcode: normalizeBarcode(prod.barcode),
      createdAt: serializeTimestampToIso(prod.createdAt),
      updatedAt: serializeTimestampToIso(prod.updatedAt),
    };
    const prev = byId.get(normalized.id);
    if (!prev) {
      byId.set(normalized.id, normalized);
      return;
    }
    const nextMs = timestampMillis(normalized.updatedAt || normalized.createdAt);
    const curMs = timestampMillis(prev.updatedAt || prev.createdAt);
    byId.set(normalized.id, nextMs >= curMs ? { ...prev, ...normalized } : prev);
  };
  for (const p of secondary) ingest(p);
  for (const p of primary) ingest(p);
  return Array.from(byId.values()).sort(
    (a, b) => a.sku.localeCompare(b.sku) || a.name.localeCompare(b.name)
  );
}

function buildFirestoreDistributorPayloadForSync(dist: DistributorRecord) {
  const cleanPhone = String(dist.phone || '').trim().slice(0, 30);
  const safePhone = cleanPhone.length >= 10 ? cleanPhone : cleanPhone.padEnd(10, '0');
  const cleanAddr = String(dist.addressLine1 || '').trim().slice(0, 160);
  const cleanCity = String(dist.city || '').trim().slice(0, 80);
  const cleanState = String(dist.state || '').trim().slice(0, 80);
  const cleanPostal = String(dist.postalCode || '').trim().slice(0, 24);
  const cleanAadhaar = String(dist.aadhaarNumber || '').replace(/\D/g, '').slice(0, 12).padEnd(12, '0');
  const cleanPan = String(dist.panNumber || '').trim().toUpperCase().slice(0, 10);
  const safePan = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(cleanPan) ? cleanPan : 'AAAAA0000A';
  const cleanCode = String(dist.distributorCode || '')
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 32);

  return {
    uid: dist.uid.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128),
    distributorCode: cleanCode,
    fullName: (dist.fullName.trim() || 'Distributor').slice(0, 100),
    businessName: (dist.businessName || '').trim().slice(0, 120),
    email: (dist.email || '').trim().toLowerCase().slice(0, 160),
    phone: safePhone,
    addressLine1: cleanAddr.length >= 3 ? cleanAddr : cleanAddr.padEnd(3, '.'),
    city: cleanCity.length >= 2 ? cleanCity : 'City',
    state: cleanState.length >= 2 ? cleanState : 'State',
    postalCode: cleanPostal.length >= 4 ? cleanPostal : cleanPostal.padEnd(4, '0'),
    aadhaarNumber: cleanAadhaar,
    panNumber: safePan,
    aadhaarFrontMediaId: dist.aadhaarFrontMediaId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128),
    aadhaarBackMediaId: dist.aadhaarBackMediaId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128),
    panCardMediaId: dist.panCardMediaId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128),
    status: dist.status,
    rejectionReason: (dist.rejectionReason || '').trim().slice(0, 300),
    approvedBy: (dist.approvedBy || '').trim().slice(0, 160),
    approvedAtIso: (dist.approvedAtIso || '').trim().slice(0, 40),
    discountPercent: normalizeDistributorDiscountPercent(dist.discountPercent),
  };
}

function mergeDistributorCollections(
  primary: DistributorRecord[],
  secondary: DistributorRecord[]
): DistributorRecord[] {
  const byUid = new Map<string, DistributorRecord>();
  const ingest = (dist: DistributorRecord) => {
    if (!dist?.uid) return;
    const normalized: DistributorRecord = {
      ...dist,
      createdAt: serializeTimestampToIso(dist.createdAt),
      updatedAt: serializeTimestampToIso(dist.updatedAt),
    };
    const existing = byUid.get(normalized.uid);
    if (!existing) {
      byUid.set(normalized.uid, normalized);
      return;
    }
    const nextMs = timestampMillis(normalized.updatedAt);
    const curMs = timestampMillis(existing.updatedAt);
    if (
      nextMs > curMs ||
      (existing.status === 'pending' && normalized.status !== 'pending') ||
      (!existing.distributorCode && normalized.distributorCode)
    ) {
      byUid.set(normalized.uid, {
        ...existing,
        ...normalized,
        createdAt: existing.createdAt || normalized.createdAt,
      });
    }
  };
  for (const d of secondary) ingest(d);
  for (const d of primary) ingest(d);
  const merged = Array.from(byUid.values());
  merged.sort((a, b) => {
    if (a.status === 'pending' && b.status !== 'pending') return -1;
    if (b.status === 'pending' && a.status !== 'pending') return 1;
    return timestampMillis(b.createdAt) - timestampMillis(a.createdAt);
  });
  return merged;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);

  // Store Admin Session (strictly in React memory; never stored in localStorage/sessionStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminUsername, setAdminUsername] = useState<string | null>(null);
  const [adminSetupRequired, setAdminSetupRequired] = useState(false);
  const [adminEnvConfigured, setAdminEnvConfigured] = useState(false);
  const [adminBackendUnavailable, setAdminBackendUnavailable] = useState(false);
  const [adminStatusLoading, setAdminStatusLoading] = useState(true);
  const [adminOrders, setAdminOrders] = useState<OrderRecord[]>([]);
  const [adminOrdersLoading, setAdminOrdersLoading] = useState(false);
  const [adminCustomers, setAdminCustomers] = useState<CustomerAccountRecord[]>([]);
  const [adminLoginEvents, setAdminLoginEvents] = useState<LoginAuditRecord[]>([]);
  const [adminCustomersLoading, setAdminCustomersLoading] = useState(false);

  const [distributorToken, setDistributorToken] = useState<string | null>(null);
  const [distributorProfile, setDistributorProfile] = useState<DistributorRecord | null>(null);
  const isDistributor = Boolean(distributorToken && distributorProfile?.status === 'approved');
  const suppressCustomerSessionSyncRef = useRef(false);
  const [adminDistributors, setAdminDistributors] = useState<DistributorRecord[]>([]);
  const [adminDistributorsLoading, setAdminDistributorsLoading] = useState(false);
  const [adminCoupons, setAdminCoupons] = useState<CouponRecord[]>([]);
  const [adminCouponsLoading, setAdminCouponsLoading] = useState(false);
  const serverCouponsRef = useRef<CouponRecord[]>([]);
  const cloudCouponsRef = useRef<CouponRecord[]>([]);

  // Offline Store Inventory & Separate Employee POS Session (token strictly in React memory)
  const [adminOfflineProducts, setAdminOfflineProducts] = useState<OfflineProduct[]>([]);
  const [adminOfflineProductsLoading, setAdminOfflineProductsLoading] = useState(false);
  const serverOfflineProductsRef = useRef<OfflineProduct[]>([]);
  const cloudOfflineProductsRef = useRef<OfflineProduct[]>([]);
  const pushedLocalOfflineProductIdsRef = useRef<Set<string>>(new Set());
  const syncedServerOfflineProductVerRef = useRef<Map<string, string>>(new Map());
  const [offlinePosAdminUsername, setOfflinePosAdminUsername] = useState<string | null>(null);
  const [offlinePosManagedByEnv, setOfflinePosManagedByEnv] = useState(false);

  const [offlinePosToken, setOfflinePosToken] = useState<string | null>(null);
  const [offlinePosUsername, setOfflinePosUsername] = useState<string | null>(null);
  const isOfflineCashier = Boolean(offlinePosToken);

  const isAdmin = Boolean(adminToken);
  const [adminRoleUid, setAdminRoleUid] = useState<string | null>(null);
  const [cloudCatalogActive, setCloudCatalogActive] = useState(false);
  const [cloudSyncBusy, setCloudSyncBusy] = useState(false);

  const isCloudAdmin = Boolean(
    user &&
      user.emailVerified &&
      (user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL || adminRoleUid === user.uid)
  );
  const cloudAdminEmail = isCloudAdmin ? user?.email || BOOTSTRAPPED_ADMIN_EMAIL : null;

  const [categories, setCategories] = useState<string[]>(PRODUCT_CATEGORIES);
  const [subcategories, setSubcategories] = useState<SubcategoryMap>({});
  const [products, setProducts] = useState<Product[]>([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const hasLoadedCatalogRef = useRef(false);
  const hasCloudTaxonomyRef = useRef(false);
  const cloudProductsIdsRef = useRef<Set<string>>(new Set());
  const cloudProductsRef = useRef<Product[]>([]);
  const cloudTaxonomyRef = useRef<{ categories: string[]; subcategories: SubcategoryMap } | null>(
    null
  );

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [paymentQrConfig, setPaymentQrConfig] = useState<PaymentQrConfig>({
    enabled: false,
    qrImageUrl: '',
    upiId: '',
    merchantName: 'Bliss',
    instructions:
      'Scan this PhonePe / UPI QR code using PhonePe, Google Pay, or Paytm, pay the exact total amount, and enter your 12-digit UTR / Transaction ID below. Your order will be verified manually by our team.',
  });
  const [storeOffers, setStoreOffers] = useState<StoreOffersConfig>({
    bogoActive: false,
  });
  const [paymentGatewayConfig, setPaymentGatewayConfig] = useState({
    razorpayConfigured: false,
    stripeConfigured: false,
    sandboxEnabled: true,
  });
  const [authError, setAuthError] = useState<string | null>(null);
  const clearAuthError = useCallback(() => setAuthError(null), []);

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as CartItem[];
      if (Array.isArray(parsed)) {
        return parsed
          .filter(
            (item) =>
              item &&
              item.product &&
              typeof item.product.id === 'string' &&
              typeof item.quantity === 'number' &&
              item.quantity >= 1
          )
          .map((item) => ({
            ...item,
            quantity: Math.min(MAX_BAG_QUANTITY, item.quantity),
          }));
      }
      return [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignore storage quota issues
    }
  }, [cart]);

  const syncCustomerAuthToServer = useCallback(
    async (
      firebaseUser: User,
      eventType: 'signup' | 'login' | 'profile_update' | 'session',
      profileOverrides?: Partial<Omit<UserProfile, 'uid'>>
    ) => {
      try {
        const idToken = await firebaseUser.getIdToken();
        await fetch('/api/customers/sync', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            eventType,
            displayName:
              profileOverrides?.displayName ?? firebaseUser.displayName ?? undefined,
            phone: profileOverrides?.phone,
            addressLine1: profileOverrides?.addressLine1,
            city: profileOverrides?.city,
            state: profileOverrides?.state,
            postalCode: profileOverrides?.postalCode,
            country: profileOverrides?.country,
          }),
        });

        if (eventType !== 'session' && firebaseUser.email) {
          const providerId = firebaseUser.providerData?.[0]?.providerId || '';
          const authProvider =
            providerId === 'google.com'
              ? 'google'
              : providerId === 'password'
                ? 'password'
                : 'unknown';
          const mappedEventType =
            eventType === 'signup'
              ? 'register'
              : eventType === 'profile_update'
                ? 'profile_update'
                : 'login';
          const evtId = `evt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
          const nowIso = new Date().toISOString();
          await setDoc(doc(db, 'loginEvents', evtId), {
            entryNumber: Math.floor(Date.now() / 1000),
            uid: firebaseUser.uid.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128),
            email: firebaseUser.email.trim().slice(0, 160),
            displayName: (
              profileOverrides?.displayName ||
              firebaseUser.displayName ||
              firebaseUser.email.split('@')[0] ||
              'Bliss Customer'
            )
              .trim()
              .slice(0, 100),
            authProvider,
            eventType: mappedEventType,
            timestampIso: nowIso.slice(0, 40),
            createdAt: serverTimestamp(),
          }).catch(() => null);
        }
      } catch {
        // Non-blocking audit sync
      }
    },
    []
  );

  // Boot connectivity check & Customer Auth state subscription
  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Verify if signed-in Firebase user has a registered /admins/{uid} role doc
  useEffect(() => {
    let active = true;
    async function checkAdminDoc() {
      if (!authReady || !user || !user.emailVerified) {
        if (active) setAdminRoleUid(null);
        return;
      }
      if (user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL) {
        if (active) setAdminRoleUid(user.uid);
        return;
      }
      try {
        const snap = await getDoc(doc(db, 'admins', user.uid));
        if (active) setAdminRoleUid(snap.exists() ? user.uid : null);
      } catch {
        if (active) setAdminRoleUid(null);
      }
    }
    void checkAdminDoc();
    return () => {
      active = false;
    };
  }, [authReady, user]);

  // Load customer profile when customer signs in
  useEffect(() => {
    let active = true;
    async function loadCustomerProfile() {
      if (!authReady || !user) {
        setUserProfile(null);
        return;
      }
      if (suppressCustomerSessionSyncRef.current || distributorToken) {
        return;
      }
      try {
        const profileSnap = await getDoc(doc(db, 'users', user.uid));
        if (active) {
          if (profileSnap.exists()) {
            const loaded = profileSnap.data() as UserProfile;
            setUserProfile(loaded);
            if (!suppressCustomerSessionSyncRef.current && !distributorToken) {
              syncCustomerAuthToServer(user, 'session', loaded);
            }
          } else {
            setUserProfile(null);
            if (!suppressCustomerSessionSyncRef.current && !distributorToken) {
              syncCustomerAuthToServer(user, 'session');
            }
          }
        }
      } catch (err) {
        if (!suppressCustomerSessionSyncRef.current && !distributorToken) {
          syncCustomerAuthToServer(user, 'session');
        }
        handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
      }
    }
    loadCustomerProfile();
    return () => {
      active = false;
    };
  }, [authReady, distributorToken, syncCustomerAuthToServer, user]);

  // Check Store Admin configuration status
  const refreshAdminStatus = useCallback(async () => {
    setAdminStatusLoading(true);
    try {
      const resp = await fetch(`/api/admin/status?t=${Date.now()}`, { cache: 'no-store' });
      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        setAdminBackendUnavailable(true);
        return;
      }
      if (resp.ok) {
        const data = (await resp.json()) as {
          envConfigured?: boolean;
          setupRequired?: boolean;
        };
        setAdminBackendUnavailable(false);
        setAdminEnvConfigured(Boolean(data.envConfigured));
        setAdminSetupRequired(Boolean(data.setupRequired));
      }
    } catch {
      // Non-fatal; login form remains available
    } finally {
      setAdminStatusLoading(false);
    }
  }, []);

  const refreshPaymentConfig = useCallback(async () => {
    try {
      const resp = await fetch('/api/payments/config');
      if (!resp.ok) return;
      const data = (await resp.json()) as {
        razorpayConfigured?: boolean;
        stripeConfigured?: boolean;
        sandboxEnabled?: boolean;
        paymentQr?: PaymentQrConfig;
        storeOffers?: StoreOffersConfig;
      };
      setPaymentGatewayConfig({
        razorpayConfigured: Boolean(data.razorpayConfigured),
        stripeConfigured: Boolean(data.stripeConfigured),
        sandboxEnabled: data.sandboxEnabled !== false,
      });
      if (data.paymentQr) {
        setPaymentQrConfig(data.paymentQr);
      }
      if (data.storeOffers) {
        setStoreOffers(normalizeStoreOffersConfig(data.storeOffers));
      }
    } catch {
      // Non-blocking fallback
    }
  }, []);

  useEffect(() => {
    refreshAdminStatus();
    void refreshPaymentConfig();
  }, [refreshAdminStatus, refreshPaymentConfig]);

  // Live Firestore subscription for Storefront Payment QR Config
  useEffect(() => {
    const paymentRef = doc(db, 'catalogConfig', 'payment');
    const unsubscribe = onSnapshot(
      paymentRef,
      (snap) => {
        if (!snap.exists()) return;
        const d = snap.data() as Partial<PaymentQrConfig> & { updatedAt?: unknown };
        setPaymentQrConfig((prev) => ({
          enabled: false,
          qrImageUrl: typeof d.qrImageUrl === 'string' ? d.qrImageUrl : prev.qrImageUrl,
          upiId: typeof d.upiId === 'string' ? d.upiId : prev.upiId,
          merchantName:
            typeof d.merchantName === 'string' && d.merchantName.trim()
              ? d.merchantName
              : prev.merchantName,
          instructions:
            typeof d.instructions === 'string' && d.instructions.trim()
              ? d.instructions
              : prev.instructions,
          updatedAt: serializeTimestampToIso(d.updatedAt),
        }));
      },
      () => {
        // Ignore missing payment config until configured by admin
      }
    );
    return unsubscribe;
  }, []);

  // Live Firestore subscription for Storewide Offers Config (Website & Offline Store)
  useEffect(() => {
    const offersRef = doc(db, 'catalogConfig', 'offers');
    const unsubscribe = onSnapshot(
      offersRef,
      (snap) => {
        if (!snap.exists()) return;
        const d = snap.data() as { bogoActive?: unknown; updatedAt?: unknown };
        setStoreOffers({
          bogoActive: Boolean(d.bogoActive),
          updatedAt: serializeTimestampToIso(d.updatedAt),
        });
      },
      () => {
        // Non-blocking fallback
      }
    );
    return unsubscribe;
  }, []);

  const applyCatalogSnapshot = useCallback(
    (payload: {
      products?: Product[];
      categories?: string[];
      subcategories?: SubcategoryMap;
    }) => {
      if (Array.isArray(payload.categories)) {
        setCategories(payload.categories);
      }
      if (payload.subcategories && typeof payload.subcategories === 'object') {
        setSubcategories(payload.subcategories);
      }
      if (Array.isArray(payload.products)) {
        setProducts(payload.products);
        const byId = new Map(
          payload.products
            .filter((p) => p.isActive && isProductAvailable(p))
            .map((p) => [p.id, p])
        );
        setCart((prev) =>
          prev
            .map((item) => {
              const latest = byId.get(item.product.id);
              if (!latest) return null;
              const cap = getMaxAddableQuantity(latest);
              if (cap <= 0) return null;
              return {
                product: latest,
                quantity: Math.min(cap, item.quantity),
              };
            })
            .filter((entry): entry is CartItem => entry !== null)
        );
      }
    },
    []
  );

  // Load products catalog from authoritative server endpoint (fallback & local sync)
  const loadProducts = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!options?.silent) {
        setProductsLoading(true);
      }
      try {
        const headers: HeadersInit = adminToken
          ? { Authorization: `Bearer ${adminToken}` }
          : {};
        const resp = await fetch(`/api/products?t=${Date.now()}`, {
          headers,
          cache: 'no-store',
        });
        if (resp.ok) {
          const data = (await resp.json()) as {
            products?: Product[];
            categories?: string[];
            subcategories?: SubcategoryMap;
          };
          const cloudOwnsCatalog =
            hasCloudTaxonomyRef.current || cloudProductsIdsRef.current.size > 0;
          if (!cloudOwnsCatalog && (Array.isArray(data.products) || Array.isArray(data.categories))) {
            hasLoadedCatalogRef.current = true;
            applyCatalogSnapshot(data);
            return;
          }
        }
        if (!options?.silent && !hasLoadedCatalogRef.current) {
          setProducts([]);
        }
      } catch {
        if (!options?.silent && !hasLoadedCatalogRef.current) {
          setProducts([]);
        }
      } finally {
        if (!options?.silent) {
          setProductsLoading(false);
        }
      }
    },
    [adminToken, applyCatalogSnapshot]
  );

  const loadProductsRef = useRef(loadProducts);
  useEffect(() => {
    loadProductsRef.current = loadProducts;
  }, [loadProducts]);

  const notifyLocalCatalogTabs = useCallback(() => {
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        const channel = new BroadcastChannel('bliss-catalog-sync');
        channel.postMessage({ type: 'catalog_updated', at: Date.now() });
        channel.close();
      }
    } catch {
      // Ignore if BroadcastChannel is unavailable
    }
  }, []);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  // Real-time storefront catalog updates across all open tabs and visitors
  useEffect(() => {
    let source: EventSource | null = null;
    let channel: BroadcastChannel | null = null;

    if (typeof EventSource !== 'undefined') {
      source = new EventSource('/api/products/stream');
      source.addEventListener('catalog', () => {
        void loadProductsRef.current({ silent: true });
      });
    }

    try {
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel('bliss-catalog-sync');
        channel.onmessage = () => {
          void loadProductsRef.current({ silent: true });
        };
      }
    } catch {
      // Ignore unsupported BroadcastChannel
    }

    const handleFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void loadProductsRef.current({ silent: true });
      }
    };
    window.addEventListener('focus', handleFocusOrVisible);
    document.addEventListener('visibilitychange', handleFocusOrVisible);

    const fallbackTimer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadProductsRef.current({ silent: true });
      }
    }, 30000);

    return () => {
      source?.close();
      channel?.close();
      window.removeEventListener('focus', handleFocusOrVisible);
      document.removeEventListener('visibilitychange', handleFocusOrVisible);
      clearInterval(fallbackTimer);
    };
  }, []);

  // Live Firestore catalog + taxonomy subscription (syncs Preview, Hostinger & all deployments)
  useEffect(() => {
    if (!authReady) return;

    const taxonomyRef = doc(db, 'catalogConfig', 'taxonomy');
    const productsQuery = isCloudAdmin
      ? query(collection(db, 'products'), limit(200))
      : query(collection(db, 'products'), where('isActive', '==', true), limit(200));

    const applyCloudState = () => {
      const tax = cloudTaxonomyRef.current;
      const prods = cloudProductsRef.current;
      const cloudOwns = hasCloudTaxonomyRef.current || prods.length > 0;
      if (!cloudOwns) {
        setCloudCatalogActive(false);
        return;
      }
      setCloudCatalogActive(true);
      const mergedCategories = mergeTaxonomyCategories(tax?.categories, prods);
      const mergedSubcategories = mergeTaxonomySubcategories(
        tax?.subcategories,
        mergedCategories,
        prods
      );
      hasLoadedCatalogRef.current = true;
      applyCatalogSnapshot({
        products: prods,
        categories: mergedCategories,
        subcategories: mergedSubcategories,
      });
      setProductsLoading(false);
    };

    const unsubTaxonomy = onSnapshot(
      taxonomyRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as {
            categories?: unknown;
            subcategories?: unknown;
          };
          hasCloudTaxonomyRef.current = true;
          cloudTaxonomyRef.current = {
            categories: Array.isArray(data.categories)
              ? data.categories.map((c) => normalizeTaxonomyName(c)).filter((c) => c.length >= 2)
              : [],
            subcategories:
              data.subcategories && typeof data.subcategories === 'object'
                ? (data.subcategories as SubcategoryMap)
                : {},
          };
        } else {
          hasCloudTaxonomyRef.current = false;
          cloudTaxonomyRef.current = null;
        }
        applyCloudState();
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, 'catalogConfig/taxonomy');
      }
    );

    const unsubProducts = onSnapshot(
      productsQuery,
      (snapshot) => {
        const list = snapshot.docs.map((d) =>
          mapFirestoreProductDoc(d.id, d.data() as Record<string, unknown>)
        );
        list.sort((a, b) => a.sku.localeCompare(b.sku) || a.name.localeCompare(b.name));
        cloudProductsIdsRef.current = new Set(list.map((p) => p.id));
        cloudProductsRef.current = list;
        applyCloudState();
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'products');
      }
    );

    return () => {
      unsubTaxonomy();
      unsubProducts();
    };
  }, [applyCatalogSnapshot, authReady, isCloudAdmin]);

  const serverOrdersRef = useRef<OrderRecord[]>([]);
  const cloudOrdersRef = useRef<OrderRecord[]>([]);
  const pushedLocalOrderIdsRef = useRef<Set<string>>(new Set());
  const syncedServerOrderVerRef = useRef<Map<string, string>>(new Map());
  const cloudUsersRef = useRef<CustomerAccountRecord[]>([]);
  const cloudLoginEventsRef = useRef<LoginAuditRecord[]>([]);
  const serverCustomersRef = useRef<CustomerAccountRecord[]>([]);
  const serverLoginEventsRef = useRef<LoginAuditRecord[]>([]);
  const serverDistributorsRef = useRef<DistributorRecord[]>([]);
  const cloudDistributorsRef = useRef<DistributorRecord[]>([]);
  const pushedLocalDistributorIdsRef = useRef<Set<string>>(new Set());
  const syncedServerDistributorVerRef = useRef<Map<string, string>>(new Map());

  const syncCountersToFirestore = useCallback(
    async (ordersList: OrderRecord[]) => {
      if (!isCloudAdmin || ordersList.length === 0) return;
      const counters = computeOrderSequenceCounters(ordersList);
      try {
        await setDoc(doc(db, 'appSettings', 'counters'), {
          lastOrderNumber: counters.lastOrderNumber,
          invoiceSequenceByYear: counters.invoiceSequenceByYear,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-blocking counter watermark update
      }
    },
    [isCloudAdmin]
  );

  const enrichAndPublishAdminCustomers = useCallback(
    (ordersList: OrderRecord[]) => {
      const mergedMap = new Map<string, CustomerAccountRecord>();
      for (const sc of serverCustomersRef.current) {
        mergedMap.set(sc.uid, sc);
      }
      for (const cc of cloudUsersRef.current) {
        const cur = mergedMap.get(cc.uid);
        if (!cur) {
          mergedMap.set(cc.uid, cc);
        } else {
          mergedMap.set(cc.uid, {
            ...cur,
            displayName: cc.displayName || cur.displayName,
            email: cc.email || cur.email,
            phone: cc.phone || cur.phone,
            addressLine1: cc.addressLine1 || cur.addressLine1,
            city: cc.city || cur.city,
            state: cc.state || cur.state,
            postalCode: cc.postalCode || cur.postalCode,
            country: cc.country || cur.country,
            registeredAt:
              cur.registeredAt &&
              cc.registeredAt &&
              Date.parse(cc.registeredAt) < Date.parse(cur.registeredAt)
                ? cc.registeredAt
                : cur.registeredAt || cc.registeredAt,
            lastLoginAt:
              Date.parse(cc.lastLoginAt || '') > Date.parse(cur.lastLoginAt || '')
                ? cc.lastLoginAt
                : cur.lastLoginAt,
          });
        }
      }

      const orderStats = new Map<string, { count: number; spent: number }>();
      for (const ord of ordersList) {
        if (!ord.userId || ord.deliveryStatus === 'cancelled') continue;
        const prev = orderStats.get(ord.userId) || { count: 0, spent: 0 };
        prev.count += 1;
        prev.spent = Math.round((prev.spent + (Number(ord.totalAmount) || 0)) * 100) / 100;
        orderStats.set(ord.userId, prev);
      }

      const list = Array.from(mergedMap.values()).map((c, idx) => {
        const stats = orderStats.get(c.uid);
        return {
          ...c,
          customerNumber: c.customerNumber || String(idx + 1).padStart(2, '0'),
          totalOrders: Math.max(c.totalOrders || 0, stats?.count || 0),
          totalSpent: Math.max(c.totalSpent || 0, stats?.spent || 0),
        };
      });
      list.sort((a, b) => Date.parse(b.lastLoginAt || '') - Date.parse(a.lastLoginAt || ''));
      setAdminCustomers(list);

      const evtMap = new Map<string, LoginAuditRecord>();
      for (const se of serverLoginEventsRef.current) evtMap.set(se.id, se);
      for (const ce of cloudLoginEventsRef.current) {
        if (!evtMap.has(ce.id)) evtMap.set(ce.id, ce);
      }
      const eventsList = Array.from(evtMap.values()).sort(
        (a, b) => Date.parse(b.timestampIso || '') - Date.parse(a.timestampIso || '')
      );
      setAdminLoginEvents(eventsList);
    },
    []
  );

  // Load all customer orders for authenticated Store Admin (Local Server + Cloud Firestore)
  const refreshAdminOrders = useCallback(async () => {
    if (!adminToken) {
      serverOrdersRef.current = [];
      cloudOrdersRef.current = [];
      setAdminOrders([]);
      setAdminOrdersLoading(false);
      return;
    }
    setAdminOrdersLoading(true);
    try {
      const resp = await fetch('/api/admin/orders', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (resp.status === 401) {
        setAdminToken(null);
        setAdminUsername(null);
        setAdminOrders([]);
        setAdminCustomers([]);
        setAdminLoginEvents([]);
        return;
      }
      if (resp.ok) {
        const data = (await resp.json()) as { orders?: OrderRecord[] };
        if (Array.isArray(data.orders)) {
          serverOrdersRef.current = data.orders;
        }
      }
      if (isCloudAdmin) {
        try {
          const snap = await getDocs(query(collection(db, 'orders'), limit(250)));
          const cloudList: OrderRecord[] = snap.docs.map((d) => {
            const raw = d.data() as Omit<OrderRecord, 'id'>;
            return {
              ...raw,
              id: d.id,
              createdAt: serializeTimestampToIso(raw.createdAt),
              updatedAt: serializeTimestampToIso(raw.updatedAt),
            };
          });
          cloudOrdersRef.current = cloudList;

          // Push any local-only server orders (e.g., offline POS bills) up to Firestore
          const cloudById = new Set(cloudList.map((o) => o.id));
          const localOnlyOrders = serverOrdersRef.current.filter(
            (lo) => lo?.id && !cloudById.has(lo.id) && !pushedLocalOrderIdsRef.current.has(lo.id)
          );
          if (localOnlyOrders.length > 0) {
            const pushed: OrderRecord[] = [];
            for (const lo of localOnlyOrders) {
              pushedLocalOrderIdsRef.current.add(lo.id);
              const payload = buildFirestoreOrderPayloadForSync(lo);
              try {
                await setDoc(doc(db, 'orders', lo.id), {
                  ...payload,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
                pushed.push(lo);
              } catch (pushErr) {
                pushedLocalOrderIdsRef.current.delete(lo.id);
                console.error('[Bliss Sync] Failed to push local order to Firestore:', lo.id, pushErr);
              }
            }
            if (pushed.length > 0) {
              const updatedCloud = mergeOrderCollections(pushed, cloudOrdersRef.current);
              cloudOrdersRef.current = updatedCloud;
              await syncCountersToFirestore(
                mergeOrderCollections(updatedCloud, serverOrdersRef.current)
              );
            }
          }
        } catch (cloudErr) {
          console.error('[Bliss Sync] Failed to load orders from Firestore:', cloudErr);
        }
      }
      const merged = mergeOrderCollections(cloudOrdersRef.current, serverOrdersRef.current);
      setAdminOrders(merged);
      enrichAndPublishAdminCustomers(merged);
    } catch {
      // Keep existing list on transient error
    } finally {
      setAdminOrdersLoading(false);
    }
  }, [adminToken, enrichAndPublishAdminCustomers, isCloudAdmin, syncCountersToFirestore]);

  const refreshAdminCustomers = useCallback(async () => {
    if (!adminToken) {
      serverCustomersRef.current = [];
      serverLoginEventsRef.current = [];
      cloudUsersRef.current = [];
      cloudLoginEventsRef.current = [];
      setAdminCustomers([]);
      setAdminLoginEvents([]);
      setAdminCustomersLoading(false);
      return;
    }
    setAdminCustomersLoading(true);
    try {
      const resp = await fetch('/api/admin/customers', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (resp.status === 401) {
        setAdminToken(null);
        setAdminUsername(null);
        setAdminOrders([]);
        setAdminCustomers([]);
        setAdminLoginEvents([]);
        return;
      }
      if (resp.ok) {
        const data = (await resp.json()) as {
          customers?: CustomerAccountRecord[];
          loginEvents?: LoginAuditRecord[];
        };
        if (Array.isArray(data.customers)) {
          serverCustomersRef.current = data.customers;
        }
        if (Array.isArray(data.loginEvents)) {
          serverLoginEventsRef.current = data.loginEvents;
        }
      }
      if (isCloudAdmin) {
        try {
          const [usersSnap, loginSnap] = await Promise.all([
            getDocs(query(collection(db, 'users'), limit(250))),
            getDocs(query(collection(db, 'loginEvents'), limit(300))),
          ]);
          cloudUsersRef.current = usersSnap.docs.map((d, idx) => {
            const u = d.data() as Partial<UserProfile> & { createdAt?: unknown; updatedAt?: unknown };
            const createdIso = serializeTimestampToIso(u.createdAt);
            const updatedIso = serializeTimestampToIso(u.updatedAt, createdIso);
            return {
              id: d.id,
              customerNumber: String(idx + 1).padStart(2, '0'),
              uid: u.uid || d.id,
              displayName: u.displayName || (u.email ? u.email.split('@')[0] : 'Customer'),
              email: u.email || '',
              phone: u.phone || '',
              addressLine1: u.addressLine1 || '',
              city: u.city || '',
              state: u.state || '',
              postalCode: u.postalCode || '',
              country: u.country || 'India',
              authProvider: 'cloud',
              emailVerified: true,
              registeredAt: createdIso,
              lastLoginAt: updatedIso,
              loginCount: 1,
            };
          });
          cloudLoginEventsRef.current = loginSnap.docs.map((d) => {
            const e = d.data() as {
              entryNumber?: number;
              uid?: string;
              email?: string;
              displayName?: string;
              authProvider?: string;
              eventType?: string;
              timestampIso?: string;
            };
            return {
              id: d.id,
              entryNumber: String(e.entryNumber || 1).padStart(2, '0'),
              accountType: 'Customer',
              eventType:
                e.eventType === 'register'
                  ? 'Sign Up'
                  : e.eventType === 'profile_update'
                    ? 'Profile Updated'
                    : 'Login',
              userIdentifier: e.uid || '',
              name: e.displayName || 'Customer',
              email: e.email || '',
              phone: '',
              authMethod: e.authProvider === 'google' ? 'Google' : 'Email / Password',
              emailVerified: 'Yes',
              timestampIso: e.timestampIso || new Date().toISOString(),
            };
          });
        } catch {
          // Keep existing cloud customer records on transient error
        }
      }
      const currentOrders = mergeOrderCollections(cloudOrdersRef.current, serverOrdersRef.current);
      enrichAndPublishAdminCustomers(currentOrders);
    } catch {
      // Keep existing list on transient error
    } finally {
      setAdminCustomersLoading(false);
    }
  }, [adminToken, enrichAndPublishAdminCustomers, isCloudAdmin]);

  const refreshAdminDistributors = useCallback(async () => {
    if (!adminToken) {
      serverDistributorsRef.current = [];
      cloudDistributorsRef.current = [];
      setAdminDistributors([]);
      setAdminDistributorsLoading(false);
      return;
    }
    setAdminDistributorsLoading(true);
    try {
      const resp = await fetch('/api/admin/distributors', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (resp.status === 401) {
        setAdminToken(null);
        setAdminUsername(null);
        setAdminOrders([]);
        setAdminCustomers([]);
        setAdminLoginEvents([]);
        setAdminDistributors([]);
        return;
      }
      if (resp.ok) {
        const data = (await resp.json()) as { distributors?: DistributorRecord[] };
        if (Array.isArray(data.distributors)) {
          serverDistributorsRef.current = data.distributors;
        }
      }
      if (isCloudAdmin) {
        try {
          const snap = await getDocs(query(collection(db, 'distributors'), limit(250)));
          cloudDistributorsRef.current = snap.docs.map((d) =>
            mapFirestoreDistributorDoc(d.id, d.data() as Record<string, unknown>)
          );
        } catch {
          // Keep existing cloud distributor list on transient error
        }
      }
      const merged = mergeDistributorCollections(
        cloudDistributorsRef.current,
        serverDistributorsRef.current
      );
      setAdminDistributors(merged);
    } catch {
      // Keep existing list on transient error
    } finally {
      setAdminDistributorsLoading(false);
    }
  }, [adminToken, isCloudAdmin]);

  const refreshAdminCoupons = useCallback(async () => {
    if (!adminToken) {
      serverCouponsRef.current = [];
      cloudCouponsRef.current = [];
      setAdminCoupons([]);
      setAdminCouponsLoading(false);
      return;
    }
    setAdminCouponsLoading(true);
    try {
      const resp = await fetch('/api/admin/coupons', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (resp.status === 401) {
        setAdminToken(null);
        setAdminUsername(null);
        setAdminCoupons([]);
        return;
      }
      if (resp.ok) {
        const data = (await resp.json()) as { coupons?: CouponRecord[] };
        if (Array.isArray(data.coupons)) {
          serverCouponsRef.current = data.coupons;
        }
      }
      if (isCloudAdmin) {
        try {
          const snap = await getDocs(query(collection(db, 'coupons'), limit(200)));
          cloudCouponsRef.current = snap.docs
            .map((d) => mapFirestoreCouponDoc(d.id, d.data() as Record<string, unknown>))
            .filter((c): c is CouponRecord => c !== null);
        } catch {
          // Keep existing cloud coupon list on transient error
        }
      }
      setAdminCoupons(mergeCouponCollections(cloudCouponsRef.current, serverCouponsRef.current));
    } catch {
      // Keep existing list on transient error
    } finally {
      setAdminCouponsLoading(false);
    }
  }, [adminToken, isCloudAdmin]);

  const refreshAdminOfflineProducts = useCallback(async () => {
    if (!adminToken) {
      serverOfflineProductsRef.current = [];
      cloudOfflineProductsRef.current = [];
      setAdminOfflineProducts([]);
      setAdminOfflineProductsLoading(false);
      return;
    }
    setAdminOfflineProductsLoading(true);
    try {
      const resp = await fetch('/api/admin/offline/products', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (resp.status === 401) {
        setAdminToken(null);
        setAdminUsername(null);
        setAdminOfflineProducts([]);
        return;
      }
      if (resp.ok) {
        const data = (await resp.json()) as { products?: OfflineProduct[] };
        if (Array.isArray(data.products)) {
          serverOfflineProductsRef.current = data.products;
        }
      }
      if (isCloudAdmin) {
        try {
          const snap = await getDocs(query(collection(db, 'offlineProducts'), limit(400)));
          cloudOfflineProductsRef.current = snap.docs
            .map((d) => mapFirestoreOfflineProductDoc(d.id, d.data() as Record<string, unknown>))
            .filter((p): p is OfflineProduct => p !== null);
        } catch {
          // Keep existing cloud list on transient error
        }
      }
      setAdminOfflineProducts(
        mergeOfflineProductCollections(
          cloudOfflineProductsRef.current,
          serverOfflineProductsRef.current
        )
      );
    } catch {
      // Keep existing list on transient error
    } finally {
      setAdminOfflineProductsLoading(false);
    }
  }, [adminToken, isCloudAdmin]);

  const refreshAdminOfflineAuth = useCallback(async () => {
    if (!adminToken) {
      setOfflinePosAdminUsername(null);
      setOfflinePosManagedByEnv(false);
      return;
    }
    try {
      const resp = await fetch('/api/admin/offline/auth', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!resp.ok) return;
      const data = (await resp.json()) as { username?: string; managedByEnv?: boolean };
      setOfflinePosAdminUsername(data.username || null);
      setOfflinePosManagedByEnv(Boolean(data.managedByEnv));
    } catch {
      // Non-blocking
    }
  }, [adminToken]);

  useEffect(() => {
    refreshAdminOrders();
    refreshAdminCustomers();
    refreshAdminDistributors();
    refreshAdminCoupons();
    refreshAdminOfflineProducts();
    refreshAdminOfflineAuth();
  }, [
    refreshAdminCoupons,
    refreshAdminCustomers,
    refreshAdminDistributors,
    refreshAdminOfflineAuth,
    refreshAdminOfflineProducts,
    refreshAdminOrders,
  ]);

  // Real-time Firestore Admin Sync for Orders, Invoices, Customers, Distributors & Login Audit
  useEffect(() => {
    if (!adminToken || !isCloudAdmin) return;
    let active = true;

    const unsubOrders = onSnapshot(
      query(collection(db, 'orders'), limit(250)),
      async (snapshot) => {
        if (!active) return;
        const confirmed = snapshot.docs.filter((d) => !d.metadata.hasPendingWrites);
        const preLaunchRefs: typeof confirmed = [];
        const cloudList: OrderRecord[] = [];
        for (const d of confirmed) {
          const raw = d.data() as Omit<OrderRecord, 'id'>;
          const createdIso = serializeTimestampToIso(raw.createdAt);
          if (timestampMillis(createdIso) < PRE_LAUNCH_TEST_CUTOFF_MS) {
            preLaunchRefs.push(d);
            continue;
          }
          cloudList.push({
            ...raw,
            id: d.id,
            createdAt: createdIso,
            updatedAt: serializeTimestampToIso(raw.updatedAt),
          });
        }

        if (preLaunchRefs.length > 0) {
          try {
            const batch = writeBatch(db);
            for (const refDoc of preLaunchRefs.slice(0, 400)) {
              batch.delete(refDoc.ref);
            }
            await batch.commit();
            if (cloudList.length === 0) {
              await setDoc(doc(db, 'appSettings', 'counters'), {
                lastOrderNumber: 0,
                invoiceSequenceByYear: {},
                updatedAt: serverTimestamp(),
              }).catch(() => null);
              await fetch('/api/admin/orders/clear', {
                method: 'POST',
                headers: { Authorization: `Bearer ${adminToken}` },
              }).catch(() => null);
              serverOrdersRef.current = [];
            }
          } catch {
            // Non-blocking cleanup; Admin can also clear via Dashboard button
          }
        }

        cloudOrdersRef.current = cloudList;
        const cloudById = new Map(cloudList.map((o) => [o.id, o]));

        // Push cloud orders missing/newer to local server so Excel export & sequences stay identical
        const toSyncToServer = cloudList.filter((co) => {
          const verKey = `${co.updatedAt || ''}|${co.invoiceNumber || ''}|${co.paymentStatus}`;
          if (syncedServerOrderVerRef.current.get(co.id) === verKey) return false;
          const localMatch = serverOrdersRef.current.find((lo) => lo.id === co.id);
          if (!localMatch) return true;
          return (
            timestampMillis(co.updatedAt) > timestampMillis(localMatch.updatedAt) ||
            (!localMatch.invoiceNumber && Boolean(co.invoiceNumber))
          );
        });

        if (toSyncToServer.length > 0) {
          try {
            const syncResp = await fetch('/api/admin/orders/sync', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${adminToken}`,
              },
              body: JSON.stringify({ orders: toSyncToServer }),
            });
            if (syncResp.ok) {
              for (const co of toSyncToServer) {
                syncedServerOrderVerRef.current.set(
                  co.id,
                  `${co.updatedAt || ''}|${co.invoiceNumber || ''}|${co.paymentStatus}`
                );
              }
              const syncData = (await syncResp.json()) as { orders?: OrderRecord[] };
              if (Array.isArray(syncData.orders)) {
                serverOrdersRef.current = syncData.orders;
              }
            }
          } catch (syncErr) {
            console.error('[Bliss Sync] Failed to mirror cloud orders to local server:', syncErr);
          }
        }

        // Push local-only orders (e.g., offline POS or guest checkout orders) up to Firestore once
        const localOnlyOrders = serverOrdersRef.current.filter(
          (lo) => !cloudById.has(lo.id) && !pushedLocalOrderIdsRef.current.has(lo.id)
        );
        if (localOnlyOrders.length > 0) {
          for (const lo of localOnlyOrders) {
            pushedLocalOrderIdsRef.current.add(lo.id);
            const payload = buildFirestoreOrderPayloadForSync(lo);
            setDoc(doc(db, 'orders', lo.id), {
              ...payload,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }).catch((pushErr) => {
              pushedLocalOrderIdsRef.current.delete(lo.id);
              console.error('[Bliss Sync] Failed to push order to Firestore:', lo.id, pushErr);
            });
          }
        }

        if (!active) return;
        const merged = mergeOrderCollections(cloudList, serverOrdersRef.current);
        if (localOnlyOrders.length > 0) {
          void syncCountersToFirestore(merged);
        }
        setAdminOrders(merged);
        enrichAndPublishAdminCustomers(merged);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'orders');
      }
    );

    const unsubUsers = onSnapshot(
      query(collection(db, 'users'), limit(250)),
      async (snapshot) => {
        if (!active) return;
        const cloudUsers: CustomerAccountRecord[] = snapshot.docs.map((d, idx) => {
          const u = d.data() as Partial<UserProfile> & { createdAt?: unknown; updatedAt?: unknown };
          const createdIso = serializeTimestampToIso(u.createdAt);
          const updatedIso = serializeTimestampToIso(u.updatedAt, createdIso);
          return {
            id: d.id,
            customerNumber: String(idx + 1).padStart(2, '0'),
            uid: u.uid || d.id,
            displayName: u.displayName || (u.email ? u.email.split('@')[0] : 'Customer'),
            email: u.email || '',
            phone: u.phone || '',
            addressLine1: u.addressLine1 || '',
            city: u.city || '',
            state: u.state || '',
            postalCode: u.postalCode || '',
            country: u.country || 'India',
            authProvider: 'cloud',
            emailVerified: true,
            registeredAt: createdIso,
            lastLoginAt: updatedIso,
            loginCount: 1,
          };
        });
        cloudUsersRef.current = cloudUsers;
        if (cloudUsers.length > 0) {
          fetch('/api/admin/customers/sync', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${adminToken}`,
            },
            body: JSON.stringify({ customers: cloudUsers }),
          }).catch(() => null);
        }
        const mergedOrders = mergeOrderCollections(cloudOrdersRef.current, serverOrdersRef.current);
        enrichAndPublishAdminCustomers(mergedOrders);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'users');
      }
    );

    const unsubLogins = onSnapshot(
      query(collection(db, 'loginEvents'), limit(300)),
      async (snapshot) => {
        if (!active) return;
        const cloudEvents: LoginAuditRecord[] = snapshot.docs.map((d) => {
          const e = d.data() as {
            entryNumber?: number;
            uid?: string;
            email?: string;
            displayName?: string;
            authProvider?: string;
            eventType?: string;
            timestampIso?: string;
          };
          return {
            id: d.id,
            entryNumber: String(e.entryNumber || 1).padStart(2, '0'),
            accountType: 'Customer',
            eventType:
              e.eventType === 'register'
                ? 'Sign Up'
                : e.eventType === 'profile_update'
                  ? 'Profile Updated'
                  : 'Login',
            userIdentifier: e.uid || '',
            name: e.displayName || 'Customer',
            email: e.email || '',
            phone: '',
            authMethod: e.authProvider === 'google' ? 'Google' : 'Email / Password',
            emailVerified: 'Yes',
            timestampIso: e.timestampIso || new Date().toISOString(),
          };
        });
        cloudLoginEventsRef.current = cloudEvents;
        if (cloudEvents.length > 0) {
          fetch('/api/admin/customers/sync', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${adminToken}`,
            },
            body: JSON.stringify({ loginEvents: cloudEvents }),
          }).catch(() => null);
        }
        const mergedOrders = mergeOrderCollections(cloudOrdersRef.current, serverOrdersRef.current);
        enrichAndPublishAdminCustomers(mergedOrders);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'loginEvents');
      }
    );

    const unsubDistributors = onSnapshot(
      query(collection(db, 'distributors'), limit(250)),
      async (snapshot) => {
        if (!active) return;
        const confirmed = snapshot.docs.filter((d) => !d.metadata.hasPendingWrites);
        const cloudList = confirmed.map((d) =>
          mapFirestoreDistributorDoc(d.id, d.data() as Record<string, unknown>)
        );
        cloudDistributorsRef.current = cloudList;
        const cloudByUid = new Map(cloudList.map((dist) => [dist.uid, dist]));

        const toSyncToServer = cloudList.filter((cd) => {
          const verKey = `${cd.updatedAt || ''}|${cd.status}|${cd.distributorCode}`;
          if (syncedServerDistributorVerRef.current.get(cd.uid) === verKey) return false;
          const localMatch = serverDistributorsRef.current.find((ld) => ld.uid === cd.uid);
          if (!localMatch) return true;
          return (
            timestampMillis(cd.updatedAt) > timestampMillis(localMatch.updatedAt) ||
            (localMatch.status === 'pending' && cd.status !== 'pending') ||
            (!localMatch.distributorCode && Boolean(cd.distributorCode))
          );
        });

        if (toSyncToServer.length > 0) {
          try {
            const syncResp = await fetch('/api/admin/distributors/sync', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${adminToken}`,
              },
              body: JSON.stringify({ distributors: toSyncToServer }),
            });
            if (syncResp.ok) {
              for (const cd of toSyncToServer) {
                syncedServerDistributorVerRef.current.set(
                  cd.uid,
                  `${cd.updatedAt || ''}|${cd.status}|${cd.distributorCode}`
                );
              }
              const syncData = (await syncResp.json()) as { distributors?: DistributorRecord[] };
              if (Array.isArray(syncData.distributors)) {
                serverDistributorsRef.current = syncData.distributors;
              }
            }
          } catch {
            // Non-blocking server mirror
          }
        }

        const localOnlyDistributors = serverDistributorsRef.current.filter(
          (ld) => !cloudByUid.has(ld.uid) && !pushedLocalDistributorIdsRef.current.has(ld.uid)
        );
        if (localOnlyDistributors.length > 0) {
          for (const ld of localOnlyDistributors) {
            pushedLocalDistributorIdsRef.current.add(ld.uid);
            const payload = buildFirestoreDistributorPayloadForSync(ld);
            setDoc(doc(db, 'distributors', ld.uid), {
              ...payload,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }).catch(() => {
              pushedLocalDistributorIdsRef.current.delete(ld.uid);
            });
          }
        }

        if (!active) return;
        const merged = mergeDistributorCollections(cloudList, serverDistributorsRef.current);
        setAdminDistributors(merged);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'distributors');
      }
    );

    const unsubOfflineProducts = onSnapshot(
      query(collection(db, 'offlineProducts'), limit(400)),
      async (snapshot) => {
        if (!active) return;
        const confirmed = snapshot.docs.filter((d) => !d.metadata.hasPendingWrites);
        const cloudList = confirmed
          .map((d) => mapFirestoreOfflineProductDoc(d.id, d.data() as Record<string, unknown>))
          .filter((p): p is OfflineProduct => p !== null);
        cloudOfflineProductsRef.current = cloudList;
        const cloudById = new Map(cloudList.map((p) => [p.id, p]));

        const toSyncToServer = cloudList.filter((cp) => {
          const verKey = `${cp.updatedAt || ''}|${cp.stock}|${cp.price}|${cp.barcode}`;
          if (syncedServerOfflineProductVerRef.current.get(cp.id) === verKey) return false;
          const localMatch = serverOfflineProductsRef.current.find((lp) => lp.id === cp.id);
          if (!localMatch) return true;
          return timestampMillis(cp.updatedAt) > timestampMillis(localMatch.updatedAt);
        });

        if (toSyncToServer.length > 0) {
          try {
            const syncResp = await fetch('/api/admin/offline/products/sync', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${adminToken}`,
              },
              body: JSON.stringify({ products: toSyncToServer }),
            });
            if (syncResp.ok) {
              for (const cp of toSyncToServer) {
                syncedServerOfflineProductVerRef.current.set(
                  cp.id,
                  `${cp.updatedAt || ''}|${cp.stock}|${cp.price}|${cp.barcode}`
                );
              }
              const syncData = (await syncResp.json()) as { products?: OfflineProduct[] };
              if (Array.isArray(syncData.products)) {
                serverOfflineProductsRef.current = syncData.products;
              }
            }
          } catch {
            // Non-blocking mirror
          }
        }

        const localOnlyOffline = serverOfflineProductsRef.current.filter(
          (lp) => !cloudById.has(lp.id) && !pushedLocalOfflineProductIdsRef.current.has(lp.id)
        );
        if (localOnlyOffline.length > 0) {
          for (const lp of localOnlyOffline) {
            pushedLocalOfflineProductIdsRef.current.add(lp.id);
            const payload = buildFirestoreOfflineProductPayload(lp);
            setDoc(doc(db, 'offlineProducts', lp.id), {
              ...payload,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }).catch(() => {
              pushedLocalOfflineProductIdsRef.current.delete(lp.id);
            });
          }
        }

        const serverOffById = new Set(serverOfflineProductsRef.current.map((p) => p.id));
        const usedOfflineBarcodes = new Set(
          [...cloudList, ...serverOfflineProductsRef.current]
            .map((p) => normalizeBarcode(p.barcode).toLowerCase())
            .filter(Boolean)
        );
        const missingFromOffline = cloudProductsRef.current.filter(
          (online) =>
            online?.id &&
            /^[a-zA-Z0-9_-]{1,128}$/.test(online.id) &&
            Number(online.price) > 0 &&
            !cloudById.has(online.id) &&
            !serverOffById.has(online.id) &&
            !pushedLocalOfflineProductIdsRef.current.has(online.id)
        );
        if (missingFromOffline.length > 0) {
          for (const online of missingFromOffline) {
            pushedLocalOfflineProductIdsRef.current.add(online.id);
            const mirrored = syncOnlineProductToOfflineProduct(
              online,
              undefined,
              usedOfflineBarcodes
            );
            const payload = buildFirestoreOfflineProductPayload(mirrored);
            setDoc(doc(db, 'offlineProducts', mirrored.id), {
              ...payload,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }).catch(() => {
              pushedLocalOfflineProductIdsRef.current.delete(online.id);
            });
          }
        }

        if (!active) return;
        setAdminOfflineProducts(
          mergeOfflineProductCollections(cloudList, serverOfflineProductsRef.current)
        );
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'offlineProducts');
      }
    );

    return () => {
      active = false;
      unsubOrders();
      unsubUsers();
      unsubLogins();
      unsubDistributors();
      unsubOfflineProducts();
    };
  }, [adminToken, enrichAndPublishAdminCustomers, isCloudAdmin, syncCountersToFirestore]);

  const setupAdminCredentials = useCallback(async (username: string, password: string) => {
    const resp = await fetch('/api/admin/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: username.trim(), password }),
    });
    const contentType = resp.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      setAdminBackendUnavailable(true);
      throw new Error(
        'The Express backend server is not running on this host (API requests are returning HTML instead of JSON). In Hostinger Deployments settings, set Framework Preset to Express (not Vite) and Entry File to server.js, then Redeploy.'
      );
    }
    const data = (await resp.json().catch(() => ({}))) as {
      token?: string;
      username?: string;
      error?: string;
    };
    if (!resp.ok || !data.token) {
      throw new Error(data.error || 'Unable to set up store admin credentials.');
    }
    setAdminBackendUnavailable(false);
    setAdminToken(data.token);
    setAdminUsername(data.username || username.trim());
    setAdminSetupRequired(false);
  }, []);

  const loginAdmin = useCallback(async (username: string, password: string) => {
    const resp = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: username.trim(), password }),
    });
    const contentType = resp.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      setAdminBackendUnavailable(true);
      throw new Error(
        'The Express backend server is not running on this host (API requests are returning HTML instead of JSON). In Hostinger Deployments settings, set Framework Preset to Express (not Vite) and Entry File to server.js, then Redeploy.'
      );
    }
    const data = (await resp.json().catch(() => ({}))) as {
      token?: string;
      username?: string;
      error?: string;
    };
    if (!resp.ok || !data.token) {
      throw new Error(
        data.error || `Unable to sign in right now (server responded with HTTP ${resp.status}).`
      );
    }
    setAdminBackendUnavailable(false);
    setAdminToken(data.token);
    setAdminUsername(data.username || username.trim());
    setAdminSetupRequired(false);
  }, []);

  const loginAdminWithGoogle = useCallback(async () => {
    setCloudSyncBusy(true);
    try {
      let targetUser = auth.currentUser;
      const isAlreadyGoogleAdmin =
        Boolean(targetUser) &&
        Boolean(targetUser?.emailVerified) &&
        (targetUser?.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL &&
        Boolean(
          targetUser?.providerData?.some((p) => p.providerId === 'google.com')
        );

      if (!isAlreadyGoogleAdmin) {
        const result = await signInWithPopup(auth, googleProvider);
        targetUser = result.user;
      }

      if (!targetUser) {
        throw new Error('Unable to complete Google sign-in. Please try again.');
      }
      if (!targetUser.emailVerified) {
        throw new Error('Please use a verified Google account.');
      }

      const idToken = await targetUser.getIdToken(true);
      const resp = await fetch('/api/admin/login/google', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ idToken }),
      });

      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        setAdminBackendUnavailable(true);
        throw new Error(
          'The Express backend server is not running on this host (API requests are returning HTML instead of JSON). In Hostinger Deployments settings, set Framework Preset to Express (not Vite) and Entry File to server.js, then Redeploy.'
        );
      }

      const data = (await resp.json().catch(() => ({}))) as {
        token?: string;
        username?: string;
        error?: string;
      };
      if (!resp.ok || !data.token) {
        throw new Error(
          data.error || `Unable to sign in with Google (server responded with HTTP ${resp.status}).`
        );
      }

      setAdminBackendUnavailable(false);
      setAdminToken(data.token);
      setAdminUsername(data.username || targetUser.email || BOOTSTRAPPED_ADMIN_EMAIL);
      setAdminSetupRequired(false);
    } finally {
      setCloudSyncBusy(false);
    }
  }, []);

  const logoutAdmin = useCallback(() => {
    setAdminToken(null);
    setAdminUsername(null);
    setAdminOrders([]);
    setAdminCustomers([]);
    setAdminLoginEvents([]);
    setAdminDistributors([]);
    setAdminOfflineProducts([]);
    setOfflinePosAdminUsername(null);
    setOfflinePosManagedByEnv(false);
  }, []);

  const fsOrderIdsRef = useRef<Set<string>>(new Set());

  const refreshOrders = useCallback(async () => {
    const currentUser = auth.currentUser;
    if (currentUser) {
      try {
        const idToken = await currentUser.getIdToken();
        const resp = await fetch('/api/orders/my', {
          headers: { Authorization: `Bearer ${idToken}` },
        });
        if (!resp.ok) return;
        const payload = (await resp.json()) as { orders?: OrderRecord[] };
        if (!Array.isArray(payload.orders)) return;
        const serverOrders = payload.orders;
        const serverById = new Map(serverOrders.map((o) => [o.id, o]));
        setOrders((prev) => {
          const mergedMap = new Map<string, OrderRecord>();
          for (const existingOrder of prev) {
            const srv = serverById.get(existingOrder.id);
            if (srv) {
              mergedMap.set(existingOrder.id, {
                ...existingOrder,
                invoiceNumber:
                  srv.paymentStatus === 'verified'
                    ? srv.invoiceNumber || existingOrder.invoiceNumber
                    : '',
                paymentStatus: srv.paymentStatus,
                paymentVerification: srv.paymentVerification,
                deliveryStatus: srv.deliveryStatus,
                trackingNumber: srv.trackingNumber,
                carrier: srv.carrier,
                estimatedDelivery: srv.estimatedDelivery,
                trackingEvents: srv.trackingEvents,
                updatedAt: srv.updatedAt || existingOrder.updatedAt,
              });
            } else {
              mergedMap.set(existingOrder.id, existingOrder);
            }
          }
          for (const srvOrder of serverOrders) {
            if (!mergedMap.has(srvOrder.id)) {
              mergedMap.set(srvOrder.id, srvOrder);
            }
          }
          const list = Array.from(mergedMap.values());
          list.sort((a, b) => timestampMillis(b.createdAt) - timestampMillis(a.createdAt));
          return list;
        });
      } catch {
        // Non-blocking refresh
      }
      return;
    }

    const storedGuest = readGuestOrdersFromStorage();
    if (storedGuest.length === 0) return;
    try {
      const resp = await fetch('/api/orders/guest/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          proofs: storedGuest.map((o) => ({
            orderId: o.id,
            orderNumber: o.orderNumber,
            userId: o.userId,
            totalAmount: o.totalAmount,
            paymentVerification: o.paymentVerification,
          })),
        }),
      });
      if (!resp.ok) return;
      const payload = (await resp.json()) as { orders?: OrderRecord[] };
      if (!Array.isArray(payload.orders)) return;
      const serverById = new Map(payload.orders.map((o) => [o.id, o]));
      const next = storedGuest.map((o) => serverById.get(o.id) || o);
      next.sort((a, b) => timestampMillis(b.createdAt) - timestampMillis(a.createdAt));
      writeGuestOrdersToStorage(next);
      setOrders(next);
    } catch {
      // Non-blocking refresh
    }
  }, []);

  // Subscribe to live customer orders and merge server-side admin tracking/status updates
  const uid = user?.uid;
  useEffect(() => {
    if (!authReady || !uid) {
      fsOrderIdsRef.current = new Set();
      const guestList = readGuestOrdersFromStorage();
      setOrders(guestList);
      setOrdersLoading(false);
      if (authReady && guestList.length > 0) {
        void refreshOrders();
      }
      return;
    }

    let cancelled = false;
    setOrdersLoading(true);
    const ordersQuery = query(
      collection(db, 'orders'),
      where('userId', '==', uid),
      limit(50)
    );

    const unsubscribe = onSnapshot(
      ordersQuery,
      async (snapshot) => {
        const confirmedDocs = snapshot.docs.filter((d) => !d.metadata.hasPendingWrites);
        const fsList: OrderRecord[] = confirmedDocs
          .map((d) => ({
            ...(d.data() as Omit<OrderRecord, 'id'>),
            id: d.id,
          }))
          .filter((o) => timestampMillis(o.createdAt) >= PRE_LAUNCH_TEST_CUTOFF_MS);
        fsOrderIdsRef.current = new Set(fsList.map((o) => o.id));

        let serverOrders: OrderRecord[] = [];
        try {
          const idToken = await auth.currentUser?.getIdToken();
          if (idToken) {
            const resp = await fetch('/api/orders/my', {
              headers: { Authorization: `Bearer ${idToken}` },
            });
            if (resp.ok) {
              const payload = (await resp.json()) as { orders?: OrderRecord[] };
              if (Array.isArray(payload.orders)) {
                serverOrders = payload.orders;
              }
            }
            const serverIds = new Set(serverOrders.map((o) => o.id));
            const missingOnServer = fsList.filter((o) => !serverIds.has(o.id));
            if (missingOnServer.length > 0) {
              await Promise.all(
                missingOnServer.map((order) =>
                  fetch('/api/orders/sync', {
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      Authorization: `Bearer ${idToken}`,
                    },
                    body: JSON.stringify({ order }),
                  }).catch(() => null)
                )
              );
            }
          }
        } catch {
          // Non-blocking sync; Firestore list remains visible
        }

        if (cancelled) return;

        const serverById = new Map(serverOrders.map((o) => [o.id, o]));
        const mergedMap = new Map<string, OrderRecord>();

        for (const fsOrder of fsList) {
          const srv = serverById.get(fsOrder.id);
          if (srv) {
            mergedMap.set(fsOrder.id, {
              ...fsOrder,
              invoiceNumber:
                srv.paymentStatus === 'verified'
                  ? srv.invoiceNumber || fsOrder.invoiceNumber
                  : '',
              paymentStatus: srv.paymentStatus,
              paymentVerification: srv.paymentVerification,
              deliveryStatus: srv.deliveryStatus,
              trackingNumber: srv.trackingNumber,
              carrier: srv.carrier,
              estimatedDelivery: srv.estimatedDelivery,
              trackingEvents: srv.trackingEvents,
              updatedAt: srv.updatedAt || fsOrder.updatedAt,
            });
          } else {
            mergedMap.set(
              fsOrder.id,
              fsOrder.paymentStatus === 'verified' ? fsOrder : { ...fsOrder, invoiceNumber: '' }
            );
          }
        }

        for (const srvOrder of serverOrders) {
          if (!mergedMap.has(srvOrder.id)) {
            mergedMap.set(srvOrder.id, srvOrder);
          }
        }

        const list = Array.from(mergedMap.values());
        list.sort((a, b) => timestampMillis(b.createdAt) - timestampMillis(a.createdAt));
        setOrders(list);
        setOrdersLoading(false);
      },
      (err) => {
        setOrdersLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'orders');
      }
    );

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [authReady, refreshOrders, uid]);

  const ensureCustomerRecord = useCallback(async (firebaseUser: User, explicitName?: string) => {
    const email = (firebaseUser.email || '').trim().slice(0, 160);
    if (!email) return;
    const ref = doc(db, 'users', firebaseUser.uid);
    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        const displayName = (
          explicitName ||
          firebaseUser.displayName ||
          email.split('@')[0] ||
          'Bliss Customer'
        )
          .trim()
          .slice(0, 100);
        await setDoc(ref, {
          uid: firebaseUser.uid,
          displayName,
          email,
          phone: '',
          addressLine1: '',
          city: '',
          state: '',
          postalCode: '',
          country: 'India',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setUserProfile({
          uid: firebaseUser.uid,
          displayName,
          email,
          phone: '',
          addressLine1: '',
          city: '',
          state: '',
          postalCode: '',
          country: 'India',
        });
      }
    } catch {
      // Profile sync is non-blocking here; MyAccountPage allows manual retry
    }
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<User | null> => {
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      await ensureCustomerRecord(cred.user);
      await syncCustomerAuthToServer(cred.user, 'login');
      return cred.user;
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return null;
      }
      if (code === 'auth/popup-blocked') {
        setAuthError(
          'Sign-in popup was blocked by your browser. Please allow popups for this site and try again.'
        );
        return null;
      }
      setAuthError(err instanceof Error ? err.message : 'Unable to complete Google sign-in.');
      return null;
    }
  }, [ensureCustomerRecord, syncCustomerAuthToServer]);

  const loginWithEmail = useCallback(
    async (email: string, password: string): Promise<User | null> => {
      setAuthError(null);
      try {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        await ensureCustomerRecord(cred.user);
        await syncCustomerAuthToServer(cred.user, 'login');
        return cred.user;
      } catch (err: unknown) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';
        if (
          code === 'auth/invalid-credential' ||
          code === 'auth/wrong-password' ||
          code === 'auth/user-not-found'
        ) {
          throw new Error('Invalid email or password.');
        }
        if (code === 'auth/invalid-email') {
          throw new Error('Please enter a valid email address.');
        }
        if (code === 'auth/too-many-requests') {
          throw new Error(
            'Too many failed login attempts. Please wait a moment or use Forgot Password.'
          );
        }
        if (code === 'auth/operation-not-allowed') {
          throw new Error(
            'Email/password login is currently disabled in Firebase Console. Please enable Email/Password under Authentication > Sign-in method or Continue with Google.'
          );
        }
        if (code === 'auth/network-request-failed') {
          throw new Error(
            'Unable to reach Google authentication servers from this browser. Please check your internet connection or disable any ad-blocker/VPN blocking googleapis.com and try again.'
          );
        }
        throw new Error(err instanceof Error ? err.message : 'Unable to log in right now.');
      }
    },
    [ensureCustomerRecord, syncCustomerAuthToServer]
  );

  const registerWithEmail = useCallback(
    async (name: string, email: string, password: string): Promise<User | null> => {
      setAuthError(null);
      try {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (name.trim()) {
          await updateProfile(cred.user, { displayName: name.trim().slice(0, 100) });
        }
        await ensureCustomerRecord(cred.user, name.trim());
        await syncCustomerAuthToServer(cred.user, 'signup', {
          displayName: name.trim() || undefined,
        });
        try {
          await sendEmailVerification(cred.user);
        } catch {
          // Verification email delivery may fail silently in local sandbox
        }
        setUser({ ...cred.user });
        return cred.user;
      } catch (err: unknown) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';
        if (code === 'auth/email-already-in-use') {
          throw new Error('An account with this email already exists. Please use Customer Login.');
        }
        if (code === 'auth/invalid-email') {
          throw new Error('Please enter a valid email address.');
        }
        if (code === 'auth/weak-password') {
          throw new Error('Password must be at least 6 characters long.');
        }
        if (code === 'auth/operation-not-allowed') {
          throw new Error(
            'Email/password sign-up is currently disabled in Firebase Console. Please enable Email/Password under Authentication > Sign-in method or Continue with Google.'
          );
        }
        if (code === 'auth/network-request-failed') {
          throw new Error(
            'Unable to reach Google authentication servers from this browser. Please check your internet connection or disable any ad-blocker/VPN blocking googleapis.com and try again.'
          );
        }
        throw new Error(err instanceof Error ? err.message : 'Unable to create customer account.');
      }
    },
    [ensureCustomerRecord, syncCustomerAuthToServer]
  );

  const requestPasswordReset = useCallback(async (email: string) => {
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      throw new Error('Please enter your registered email address.');
    }
    const providerEnabled = await isEmailPasswordProviderEnabled();
    if (!providerEnabled) {
      throw new Error(
        'Email/Password sign-in is currently disabled. Please enable Email/Password sign-in in Firebase Console or sign in with Google.'
      );
    }
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      const msg = err instanceof Error ? err.message : '';
      if (code === 'auth/network-request-failed' || msg.includes('network-request-failed')) {
        const fbResp = await fetch('/api/auth/password-reset-fallback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: cleanEmail }),
        });
        const fbData = (await fbResp.json().catch(() => ({}))) as { error?: string };
        if (!fbResp.ok) {
          throw new Error(fbData.error || 'Unable to send password reset email right now.');
        }
        return;
      }
      if (code === 'auth/invalid-email') {
        throw new Error('Please enter a valid email address.');
      }
      if (code === 'auth/user-not-found') {
        throw new Error('No customer account was found with this email address.');
      }
      if (code === 'auth/too-many-requests') {
        throw new Error('Too many reset requests. Please wait a few minutes before trying again.');
      }
      if (code === 'auth/operation-not-allowed') {
        throw new Error(
          'Email/Password sign-in is disabled in Firebase Console. Enable Email/Password under Authentication > Sign-in method to send reset links.'
        );
      }
      throw new Error(
        err instanceof Error ? err.message : 'Unable to send password reset email right now.'
      );
    }
  }, []);

  const verifyResetCode = useCallback(async (oobCode: string): Promise<string> => {
    try {
      return await verifyPasswordResetCode(auth, oobCode);
    } catch {
      throw new Error('This password reset link is invalid or has expired. Please request a new one.');
    }
  }, []);

  const confirmResetPassword = useCallback(async (oobCode: string, newPassword: string) => {
    try {
      await confirmPasswordReset(auth, oobCode, newPassword);
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/weak-password') {
        throw new Error('New password must be at least 6 characters long.');
      }
      if (code === 'auth/expired-action-code' || code === 'auth/invalid-action-code') {
        throw new Error('This password reset link has expired or was already used. Request a new link.');
      }
      throw new Error(err instanceof Error ? err.message : 'Unable to update your password.');
    }
  }, []);

  const verifyEmailActionCode = useCallback(
    async (oobCode: string) => {
      try {
        await applyActionCode(auth, oobCode);
        if (auth.currentUser) {
          await auth.currentUser.reload();
          setUser({ ...auth.currentUser });
          await syncCustomerAuthToServer(auth.currentUser, 'session');
        }
      } catch {
        throw new Error('This verification link is invalid or has already been used.');
      }
    },
    [syncCustomerAuthToServer]
  );

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) throw new Error('No signed-in customer account found.');
    await sendEmailVerification(auth.currentUser);
  }, []);

  const logout = useCallback(async () => {
    setDistributorToken(null);
    setDistributorProfile(null);
    await signOut(auth);
  }, []);

  const distributorSignUpWithKyc = useCallback(
    async (input: {
      fullName: string;
      businessName: string;
      email: string;
      password: string;
      phone: string;
      addressLine1: string;
      city: string;
      state: string;
      postalCode: string;
      aadhaarNumber: string;
      panNumber: string;
      aadhaarFrontFile: File;
      aadhaarBackFile: File;
      panCardFile: File;
    }): Promise<DistributorRecord> => {
      const cleanName = input.fullName.trim().slice(0, 100);
      const cleanBusiness = input.businessName.trim().slice(0, 120);
      const cleanEmail = input.email.trim().toLowerCase().slice(0, 160);
      const cleanPhone = input.phone.trim().slice(0, 30);
      const cleanAddr = input.addressLine1.trim().slice(0, 160);
      const cleanCity = input.city.trim().slice(0, 80);
      const cleanState = input.state.trim().slice(0, 80);
      const cleanPostal = input.postalCode.trim().slice(0, 24);
      const cleanAadhaar = input.aadhaarNumber.replace(/\D/g, '');
      const cleanPan = input.panNumber.trim().toUpperCase();

      if (cleanName.length < 2) {
        throw new Error('Full name must be at least 2 characters.');
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        throw new Error('Please enter a valid email address.');
      }
      if (input.password.length < 6) {
        throw new Error('Password must be at least 6 characters long.');
      }
      const phoneDigits = cleanPhone.replace(/\D/g, '');
      if (phoneDigits.length < 10 || phoneDigits.length > 13) {
        throw new Error('Please enter a valid 10-13 digit mobile number.');
      }
      if (
        cleanAddr.length < 3 ||
        cleanCity.length < 2 ||
        cleanState.length < 2 ||
        cleanPostal.length < 4
      ) {
        throw new Error('Please complete your full residential or business address.');
      }
      if (!/^[0-9]{12}$/.test(cleanAadhaar)) {
        throw new Error('Aadhaar card number must be exactly 12 digits.');
      }
      if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(cleanPan)) {
        throw new Error('PAN card number must match the format ABCDE1234F.');
      }

      const allowedMime = ['image/png', 'image/jpeg', 'image/webp'];
      for (const [label, f] of [
        ['Aadhaar Front', input.aadhaarFrontFile],
        ['Aadhaar Back', input.aadhaarBackFile],
        ['PAN Card', input.panCardFile],
      ] as const) {
        if (!f || !allowedMime.includes(f.type)) {
          throw new Error(`${label} must be a PNG, JPG, or WebP image.`);
        }
        if (f.size > 5 * 1024 * 1024) {
          throw new Error(`${label} image exceeds the 5 MB file size limit.`);
        }
      }

      if (cleanEmail === BOOTSTRAPPED_ADMIN_EMAIL) {
        throw new Error(
          'This email belongs to the store administrator and cannot be used for Distributor Sign Up.'
        );
      }
      if (user && (user.email || '').trim().toLowerCase() === cleanEmail) {
        throw new Error(
          'This email is currently signed in as a customer account. Please use a different email address for Distributor Sign Up.'
        );
      }

      // Pre-check server records & Firebase Auth before creating credentials
      let preCheckBlockedMessage = '';
      try {
        const checkResp = await fetch('/api/distributor/check-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: cleanEmail }),
        });
        const checkData = (await checkResp.json().catch(() => ({}))) as {
          allowed?: boolean;
          error?: string;
        };
        if (checkResp.status === 409 || checkResp.status === 400 || checkData.allowed === false) {
          preCheckBlockedMessage =
            checkData.error ||
            'This email is already registered or logged in as a customer account. Please use a different email address for Distributor Sign Up.';
        }
      } catch {
        // Offline or network hiccup — server/auth checks below will still enforce the restriction
      }
      if (preCheckBlockedMessage) {
        throw new Error(preCheckBlockedMessage);
      }

      const isNetworkFailure = (err: unknown): boolean => {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';
        const msg = err instanceof Error ? err.message.toLowerCase() : String(err || '').toLowerCase();
        return (
          code === 'auth/network-request-failed' ||
          msg.includes('network-request-failed') ||
          msg.includes('failed to fetch') ||
          msg.includes('client is offline') ||
          msg.includes('code=unavailable') ||
          msg.includes('network error')
        );
      };

      const submitViaServerFallback = async (): Promise<DistributorRecord> => {
        const [frontPrepared, backPrepared, panPrepared] = await Promise.all([
          prepareCompactProductMedia(input.aadhaarFrontFile),
          prepareCompactProductMedia(input.aadhaarBackFile),
          prepareCompactProductMedia(input.panCardFile),
        ]);

        const fbResp = await fetch('/api/distributor/signup-fallback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fullName: cleanName,
            businessName: cleanBusiness,
            email: cleanEmail,
            password: input.password,
            phone: cleanPhone,
            addressLine1: cleanAddr,
            city: cleanCity,
            state: cleanState,
            postalCode: cleanPostal,
            aadhaarNumber: cleanAadhaar,
            panNumber: cleanPan,
            aadhaarFront: frontPrepared,
            aadhaarBack: backPrepared,
            panCard: panPrepared,
          }),
        });
        const fbData = (await fbResp.json().catch(() => ({}))) as {
          distributor?: DistributorRecord;
          error?: string;
        };
        if (!fbResp.ok || !fbData.distributor) {
          throw new Error(fbData.error || 'Unable to submit distributor application.');
        }
        return fbData.distributor;
      };

      let firebaseUser: User | null = null;
      let shouldUseServerFallback = false;
      suppressCustomerSessionSyncRef.current = true;

      try {
        try {
          const cred = await createUserWithEmailAndPassword(auth, cleanEmail, input.password);
          if (cleanName) {
            await updateProfile(cred.user, { displayName: cleanName }).catch(() => null);
          }
          firebaseUser = cred.user;
        } catch (err: unknown) {
          if (isNetworkFailure(err)) {
            shouldUseServerFallback = true;
          } else {
            const code =
              typeof err === 'object' && err !== null && 'code' in err
                ? String((err as { code?: unknown }).code)
                : '';
            if (code === 'auth/email-already-in-use') {
              throw new Error(
                'This email is already registered or signed in as a customer account. Please use a different email address for Distributor Sign Up.'
              );
            } else if (code === 'auth/invalid-email') {
              throw new Error('Please enter a valid email address.');
            } else if (code === 'auth/weak-password') {
              throw new Error('Password must be at least 6 characters long.');
            } else if (code === 'auth/operation-not-allowed') {
              throw new Error(
                'Email/password sign-up is currently disabled in Firebase Console. Please enable Email/Password under Authentication > Sign-in method.'
              );
            } else {
              throw new Error(
                err instanceof Error ? err.message : 'Unable to create distributor account.'
              );
            }
          }
        }

        if (shouldUseServerFallback || !firebaseUser) {
          return await submitViaServerFallback();
        }

        try {
          const idToken = await firebaseUser.getIdToken(true);
          const ownerEmail = (firebaseUser.email || cleanEmail).trim().toLowerCase();

          const [frontMedia, backMedia, panMedia] = await Promise.all([
            uploadDistributorKycMedia(input.aadhaarFrontFile, firebaseUser.uid, 'aadhaar_front'),
            uploadDistributorKycMedia(input.aadhaarBackFile, firebaseUser.uid, 'aadhaar_back'),
            uploadDistributorKycMedia(input.panCardFile, firebaseUser.uid, 'pan_card'),
          ]);

          // Backup KYC media securely on server as well so Admin works even when offline from Firestore
          await Promise.all(
            [
              { docType: 'aadhaar_front', media: frontMedia },
              { docType: 'aadhaar_back', media: backMedia },
              { docType: 'pan_card', media: panMedia },
            ].map(({ docType, media }) =>
              fetch('/api/distributor/kyc-media', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${idToken}`,
                },
                body: JSON.stringify({
                  mediaId: media.mediaId,
                  docType,
                  mimeType: media.mimeType,
                  dataBase64: media.dataBase64,
                  byteSize: media.byteSize,
                }),
              })
            )
          );

          const distPayload = {
            uid: firebaseUser.uid,
            distributorCode: '',
            fullName: cleanName,
            businessName: cleanBusiness,
            email: ownerEmail,
            phone: cleanPhone,
            addressLine1: cleanAddr,
            city: cleanCity,
            state: cleanState,
            postalCode: cleanPostal,
            aadhaarNumber: cleanAadhaar,
            panNumber: cleanPan,
            aadhaarFrontMediaId: frontMedia.mediaId,
            aadhaarBackMediaId: backMedia.mediaId,
            panCardMediaId: panMedia.mediaId,
            status: 'pending' as const,
            rejectionReason: '',
            approvedBy: '',
            approvedAtIso: '',
            discountPercent: 0,
          };

          await setDoc(doc(db, 'distributors', firebaseUser.uid), {
            ...distPayload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          const regResp = await fetch('/api/distributor/register', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify(distPayload),
          });
          const regData = (await regResp.json().catch(() => ({}))) as {
            distributor?: DistributorRecord;
            error?: string;
          };
          if (!regResp.ok || !regData.distributor) {
            throw new Error(regData.error || 'Unable to submit distributor application.');
          }

          // Send verification email silently if supported, then immediately sign out pending admin approval
          await sendEmailVerification(firebaseUser).catch(() => null);
          return regData.distributor;
        } catch (err: unknown) {
          if (isNetworkFailure(err)) {
            return await submitViaServerFallback();
          }
          throw err instanceof Error
            ? err
            : new Error('Unable to submit distributor application.');
        }
      } finally {
        setDistributorToken(null);
        setDistributorProfile(null);
        await signOut(auth).catch(() => null);
        suppressCustomerSessionSyncRef.current = false;
      }
    },
    [user]
  );

  const distributorLogin = useCallback(
    async (email: string, password: string): Promise<DistributorRecord> => {
      const cleanEmail = email.trim().toLowerCase();
      if (!cleanEmail || !password) {
        throw new Error('Please enter both your email address and password.');
      }

      const isNetworkFailure = (err: unknown): boolean => {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';
        const msg = err instanceof Error ? err.message.toLowerCase() : String(err || '').toLowerCase();
        return (
          code === 'auth/network-request-failed' ||
          msg.includes('network-request-failed') ||
          msg.includes('failed to fetch')
        );
      };

      const loginViaServerFallback = async (): Promise<DistributorRecord> => {
        const fbResp = await fetch('/api/distributor/login-fallback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: cleanEmail, password }),
        });
        const fbData = (await fbResp.json().catch(() => ({}))) as {
          token?: string;
          distributor?: DistributorRecord;
          error?: string;
        };
        if (!fbResp.ok || !fbData.token || !fbData.distributor || fbData.distributor.status !== 'approved') {
          setDistributorToken(null);
          setDistributorProfile(null);
          throw new Error(
            fbData.error ||
              'Your distributor account is pending admin approval. Please wait until an administrator approves your application.'
          );
        }
        setDistributorToken(fbData.token);
        setDistributorProfile(fbData.distributor);
        return fbData.distributor;
      };

      let firebaseUser: User | null = null;
      let useServerFallback = false;
      suppressCustomerSessionSyncRef.current = true;

      try {
        try {
          const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
          firebaseUser = cred.user;
        } catch (err: unknown) {
          if (isNetworkFailure(err)) {
            useServerFallback = true;
          } else {
            const code =
              typeof err === 'object' && err !== null && 'code' in err
                ? String((err as { code?: unknown }).code)
                : '';
            if (
              code === 'auth/invalid-credential' ||
              code === 'auth/wrong-password' ||
              code === 'auth/user-not-found'
            ) {
              throw new Error('Invalid distributor email or password.');
            }
            if (code === 'auth/invalid-email') {
              throw new Error('Please enter a valid email address.');
            }
            if (code === 'auth/too-many-requests') {
              throw new Error('Too many failed attempts. Please wait a moment and try again.');
            }
            throw new Error(err instanceof Error ? err.message : 'Unable to sign in right now.');
          }
        }

        if (useServerFallback || !firebaseUser) {
          return await loginViaServerFallback();
        }

        try {
          const idToken = await firebaseUser.getIdToken(true);
          const resp = await fetch('/api/distributor/session', {
            method: 'POST',
            headers: { Authorization: `Bearer ${idToken}` },
          });
          const data = (await resp.json().catch(() => ({}))) as {
            token?: string;
            distributor?: DistributorRecord;
            code?: string;
            error?: string;
          };
          if (!resp.ok || !data.token || !data.distributor || data.distributor.status !== 'approved') {
            setDistributorToken(null);
            setDistributorProfile(null);
            await signOut(auth).catch(() => null);
            throw new Error(
              data.error ||
                'Your distributor account is pending admin approval. Please wait until an administrator approves your application.'
            );
          }

          setDistributorToken(data.token);
          setDistributorProfile(data.distributor);
          return data.distributor;
        } catch (err) {
          if (isNetworkFailure(err)) {
            return await loginViaServerFallback();
          }
          setDistributorToken(null);
          setDistributorProfile(null);
          await signOut(auth).catch(() => null);
          throw err instanceof Error
            ? err
            : new Error('Distributor login could not be verified.');
        }
      } finally {
        suppressCustomerSessionSyncRef.current = false;
      }
    },
    []
  );

  const distributorLogout = useCallback(async () => {
    setDistributorToken(null);
    setDistributorProfile(null);
    await signOut(auth);
  }, []);

  const refreshDistributorProfile = useCallback(async () => {
    if (!distributorToken) return;
    try {
      const resp = await fetch('/api/distributor/me', {
        headers: { Authorization: `Bearer ${distributorToken}` },
        cache: 'no-store',
      });
      if (resp.ok) {
        const data = (await resp.json()) as { distributor?: DistributorRecord };
        if (data.distributor && data.distributor.status === 'approved') {
          setDistributorProfile((prev) =>
            prev ? { ...prev, ...data.distributor } : data.distributor || null
          );
        } else if (data.distributor && data.distributor.status !== 'approved') {
          setDistributorToken(null);
          setDistributorProfile(null);
        }
      }
    } catch {
      // Ignore transient network errors; keep cached session profile
    }
  }, [distributorToken]);

  useEffect(() => {
    if (!distributorToken || !distributorProfile?.uid) return;
    const unsub = onSnapshot(
      doc(db, 'distributors', distributorProfile.uid),
      (snap) => {
        if (!snap.exists()) return;
        const mapped = mapFirestoreDistributorDoc(
          snap.id,
          snap.data() as Record<string, unknown>
        );
        if (mapped.status !== 'approved') {
          setDistributorToken(null);
          setDistributorProfile(null);
          return;
        }
        setDistributorProfile((prev) => (prev ? { ...prev, ...mapped } : mapped));
      },
      () => {
        // Fallback silently if offline
      }
    );
    return unsub;
  }, [distributorProfile?.uid, distributorToken]);

  const addToCart = useCallback((product: Product, quantity = 1) => {
    const cap = getMaxAddableQuantity(product);
    if (cap <= 0) return;
    setCart((prev) => {
      const existing = prev.find((c) => c.product.id === product.id);
      if (existing) {
        return prev.map((c) =>
          c.product.id === product.id
            ? { ...c, product, quantity: Math.min(cap, c.quantity + quantity) }
            : c
        );
      }
      return [...prev, { product, quantity: Math.min(cap, Math.max(1, quantity)) }];
    });
  }, []);

  const updateCartQuantity = useCallback((productId: string, quantity: number) => {
    if (quantity <= 0) {
      setCart((prev) => prev.filter((c) => c.product.id !== productId));
      return;
    }
    setCart((prev) =>
      prev.map((c) => {
        if (c.product.id !== productId) return c;
        const cap = getMaxAddableQuantity(c.product);
        if (cap <= 0) return c;
        return { ...c, quantity: Math.min(cap, quantity) };
      })
    );
  }, []);

  const removeFromCart = useCallback((productId: string) => {
    setCart((prev) => prev.filter((c) => c.product.id !== productId));
  }, []);

  const clearCart = useCallback(() => {
    setCart([]);
  }, []);

  const saveUserProfile = useCallback(
    async (profile: Omit<UserProfile, 'uid'>) => {
      if (!user) throw new Error('Must be signed in to save profile');
      const ref = doc(db, 'users', user.uid);
      try {
        const snap = await getDoc(ref);
        if (snap.exists()) {
          await updateDoc(ref, {
            displayName: profile.displayName.slice(0, 100),
            email: profile.email.slice(0, 160),
            phone: profile.phone.slice(0, 30),
            addressLine1: profile.addressLine1.slice(0, 160),
            city: profile.city.slice(0, 80),
            state: profile.state.slice(0, 80),
            postalCode: profile.postalCode.slice(0, 24),
            country: profile.country.slice(0, 80),
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ref, {
            uid: user.uid,
            displayName: profile.displayName.slice(0, 100),
            email: profile.email.slice(0, 160),
            phone: profile.phone.slice(0, 30),
            addressLine1: profile.addressLine1.slice(0, 160),
            city: profile.city.slice(0, 80),
            state: profile.state.slice(0, 80),
            postalCode: profile.postalCode.slice(0, 24),
            country: profile.country.slice(0, 80),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        setUserProfile({ uid: user.uid, ...profile });
        await syncCustomerAuthToServer(user, 'profile_update', profile);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
      }
    },
    [syncCustomerAuthToServer, user]
  );

  const createOrderInFirestore = useCallback(
    async (orderInput: Omit<OrderRecord, 'id' | 'createdAt' | 'updatedAt'>): Promise<OrderRecord> => {
      const activeUser = auth.currentUser || user;
      if (!activeUser) throw new Error('Sign in required to create order');
      let forceTokenRefresh = false;
      if (!activeUser.emailVerified) {
        await activeUser.reload().catch(() => {});
        forceTokenRefresh = true;
      }
      const idToken = await activeUser.getIdToken(forceTokenRefresh);
      const ref = doc(collection(db, 'orders'));
      const docId = ref.id;
      const nowIso = new Date().toISOString();
      const cleanOrderNumber = (orderInput.orderNumber || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9-]/g, '')
        .slice(0, 32);
      const cleanInvoiceNumber = (orderInput.invoiceNumber || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9-]/g, '')
        .slice(0, 32);
      const cleanTrackingNumber = (orderInput.trackingNumber || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9-]/g, '')
        .slice(0, 48);
      const cleanCarrier = (orderInput.carrier || 'Bliss Express Delivery').trim().slice(0, 80);
      const cleanEstimatedDelivery = (orderInput.estimatedDelivery || '').trim().slice(0, 40);
      const cleanItems = (orderInput.items || []).slice(0, 25).map((item) => {
        const rawName = String(item.name || 'Ayurvedic Product').trim().slice(0, 120);
        const rawUnit = String(item.unitLabel || '1 Pack').trim().slice(0, 40);
        const unitPrice = Math.max(0.01, Number(item.unitPrice) || 0.01);
        const quantity = Math.min(100, Math.max(1, Math.round(Number(item.quantity) || 1)));
        const lineTotal = Math.max(0.01, Number(item.lineTotal) || Math.round(unitPrice * quantity * 100) / 100);
        return {
          productId: String(item.productId || '').trim().slice(0, 64) || 'custom',
          sku: String(item.sku || '01').trim().slice(0, 32) || '01',
          name: rawName.length >= 2 ? rawName : `${rawName} Item`.trim(),
          unitLabel: rawUnit.length >= 2 ? rawUnit : '1 Pack',
          unitPrice,
          quantity,
          lineTotal,
        };
      });
      const rawTxRef = String(orderInput.paymentVerification?.transactionRef || '').trim().slice(0, 100);
      const rawGateway = String(orderInput.paymentVerification?.gateway || 'Verified Gateway').trim().slice(0, 40);
      const rawDigest = String(orderInput.paymentVerification?.verificationDigest || '').trim().slice(0, 128);
      const rawVerifiedAt = String(orderInput.paymentVerification?.verifiedAtIso || nowIso).trim().slice(0, 40);
      const cleanPaymentVerification = {
        transactionRef: rawTxRef.length >= 4 ? rawTxRef : rawTxRef.padEnd(4, '0'),
        gateway: rawGateway.length >= 2 ? rawGateway : 'Gateway',
        verifiedByServer: Boolean(orderInput.paymentVerification?.verifiedByServer),
        verificationDigest: rawDigest.length >= 16 ? rawDigest : rawDigest.padEnd(16, '0'),
        verifiedAtIso: rawVerifiedAt.length >= 10 ? rawVerifiedAt : nowIso,
      };
      const rawEvents = Array.isArray(orderInput.trackingEvents) && orderInput.trackingEvents.length > 0
        ? orderInput.trackingEvents.slice(-10)
        : [
            {
              status: 'order_placed',
              location: 'Bliss Fulfillment Center',
              note: 'Order confirmed and awaiting dispatch.',
              timestampIso: nowIso,
            },
          ];
      const cleanTrackingEvents = rawEvents.map((evt) => {
        const s = String(evt.status || 'order_placed').trim().slice(0, 40);
        const loc = String(evt.location || 'Bliss Fulfillment Center').trim().slice(0, 80);
        const note = String(evt.note || 'Order recorded').trim().slice(0, 200);
        const ts = String(evt.timestampIso || nowIso).trim().slice(0, 40);
        return {
          status: s.length >= 2 ? s : 'order_placed',
          location: loc.length >= 2 ? loc : 'Bliss Fulfillment Center',
          note: note.length >= 2 ? note : 'Order recorded',
          timestampIso: ts.length >= 10 ? ts : nowIso,
        };
      });

      const istParts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
      }).formatToParts(new Date());
      const invYear = istParts.find((p) => p.type === 'year')?.value || String(new Date().getFullYear());
      const invMonth =
        istParts.find((p) => p.type === 'month')?.value ||
        String(new Date().getMonth() + 1).padStart(2, '0');
      const fallbackSeq = cleanOrderNumber.replace(/\D/g, '').padStart(3, '0').slice(-3);

      const sanitizedOrderInput: Omit<OrderRecord, 'id' | 'createdAt' | 'updatedAt'> = {
        orderNumber: cleanOrderNumber.length >= 2 ? cleanOrderNumber : '0001',
        invoiceNumber:
          orderInput.paymentStatus === 'verified'
            ? cleanInvoiceNumber.length >= 4
              ? cleanInvoiceNumber
              : `INV${invYear}${invMonth}${fallbackSeq}`
            : '',
        userId: activeUser.uid,
        customerName: (orderInput.customerName.trim() || 'Bliss Customer').slice(0, 100),
        customerEmail: (orderInput.customerEmail.trim() || activeUser.email || '').slice(0, 160),
        customerPhone: orderInput.customerPhone.trim().slice(0, 30),
        shippingAddress: {
          line1: orderInput.shippingAddress.line1.trim().slice(0, 160),
          city: orderInput.shippingAddress.city.trim().slice(0, 80),
          state: orderInput.shippingAddress.state.trim().slice(0, 80),
          postalCode: orderInput.shippingAddress.postalCode.trim().slice(0, 24),
          country: (orderInput.shippingAddress.country.trim() || 'India').slice(0, 80),
        },
        items: cleanItems,
        subtotal: Math.max(0, Number(orderInput.subtotal) || 0),
        taxAmount: Math.max(0, Number(orderInput.taxAmount) || 0),
        shippingFee: Math.max(0, Number(orderInput.shippingFee) || 0),
        discountPercent: normalizeDistributorDiscountPercent(orderInput.discountPercent),
        discountAmount: Math.max(0, roundCurrencyTwo(Number(orderInput.discountAmount) || 0)),
        ...(orderInput.couponCode && (Number(orderInput.couponDiscountAmount) || 0) > 0
          ? {
              couponCode: normalizeCouponCode(orderInput.couponCode),
              couponDiscountType: normalizeCouponDiscountType(orderInput.couponDiscountType),
              couponDiscountValue: normalizeCouponDiscountValue(
                normalizeCouponDiscountType(orderInput.couponDiscountType),
                orderInput.couponDiscountValue
              ),
              couponDiscountAmount: Math.max(
                0,
                roundCurrencyTwo(Number(orderInput.couponDiscountAmount) || 0)
              ),
            }
          : {}),
        totalAmount: Math.max(0.01, Number(orderInput.totalAmount) || 0.01),
        currency: orderInput.currency === 'USD' ? 'USD' : 'INR',
        paymentMethod: orderInput.paymentMethod,
        paymentStatus: orderInput.paymentStatus,
        paymentVerification: cleanPaymentVerification,
        deliveryStatus: 'order_placed',
        trackingNumber: cleanTrackingNumber,
        carrier: cleanCarrier.length >= 2 ? cleanCarrier : 'Bliss Express Delivery',
        estimatedDelivery: cleanEstimatedDelivery,
        trackingEvents: cleanTrackingEvents,
      };
      const payload = {
        ...sanitizedOrderInput,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const finishCreatedOrder = async (): Promise<OrderRecord> => {
        fsOrderIdsRef.current.add(docId);
        const created: OrderRecord = {
          ...sanitizedOrderInput,
          id: docId,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        try {
          await fetch('/api/orders/sync', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({ order: created }),
          });
          await loadProducts();
        } catch {
          // Non-blocking sync; customer snapshot sync will retry
        }
        if (isCloudAdmin) {
          void syncCountersToFirestore([created, ...adminOrders]);
        }
        return created;
      };

      try {
        await setDoc(ref, payload);
        return await finishCreatedOrder();
      } catch (err) {
        // Attempt Firestore REST commit with the verified Bearer token (still strictly enforced by firestore.rules)
        // in case WebChannel SDK token state lagged behind multi-provider / forced-refresh auth state.
        try {
          const toFsValue = (val: unknown): Record<string, unknown> => {
            if (typeof val === 'string') return { stringValue: val };
            if (typeof val === 'boolean') return { booleanValue: val };
            if (typeof val === 'number') {
              return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
            }
            if (Array.isArray(val)) {
              return { arrayValue: { values: val.map((v) => toFsValue(v)) } };
            }
            if (val && typeof val === 'object') {
              const fields: Record<string, unknown> = {};
              for (const [k, v] of Object.entries(val)) {
                fields[k] = toFsValue(v);
              }
              return { mapValue: { fields } };
            }
            return { nullValue: null };
          };

          const docPath = `projects/${firebaseConfig.projectId}/databases/${
            firebaseConfig.firestoreDatabaseId || '(default)'
          }/documents/orders/${docId}`;
          const fsFields: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(sanitizedOrderInput)) {
            fsFields[k] = toFsValue(v);
          }

          const commitUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
            firebaseConfig.projectId
          )}/databases/${encodeURIComponent(
            firebaseConfig.firestoreDatabaseId || '(default)'
          )}/documents:commit`;

          const restResp = await fetch(commitUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              writes: [
                {
                  currentDocument: { exists: false },
                  update: {
                    name: docPath,
                    fields: fsFields,
                  },
                  updateTransforms: [
                    { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
                    { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
                  ],
                },
              ],
            }),
          });
          if (restResp.ok) {
            return await finishCreatedOrder();
          }
        } catch {
          // Fall through to structured FirestoreErrorInfo handler
        }

        handleFirestoreError(err, OperationType.CREATE, `orders/${docId}`);
      }
    },
    [loadProducts, user]
  );

  const createGuestOrder = useCallback(
    async (payload: {
      sessionPayload: unknown;
      sessionSignature: string;
      paymentVerification: OrderRecord['paymentVerification'];
      invoiceNumber?: string;
      customerName: string;
      customerEmail: string;
      customerPhone: string;
      shippingAddress: OrderRecord['shippingAddress'];
    }): Promise<OrderRecord> => {
      const resp = await fetch('/api/orders/guest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        order?: OrderRecord;
        error?: string;
      };
      if (!resp.ok || !data.order) {
        throw new Error(data.error || 'Could not record order.');
      }
      const created = data.order;
      const nextGuestOrders = [created, ...readGuestOrdersFromStorage().filter((o) => o.id !== created.id)];
      writeGuestOrdersToStorage(nextGuestOrders);
      setOrders(nextGuestOrders);
      await loadProducts();
      return created;
    },
    [loadProducts]
  );

  const cancelCustomerOrder = useCallback(
    async (order: OrderRecord) => {
      if (!user) {
        const resp = await fetch('/api/orders/guest/cancel', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderId: order.id,
            orderNumber: order.orderNumber,
            userId: order.userId,
            totalAmount: order.totalAmount,
            paymentVerification: order.paymentVerification,
          }),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          order?: OrderRecord;
          error?: string;
        };
        if (!resp.ok || !data.order) {
          throw new Error(data.error || 'Unable to cancel order.');
        }
        const updated = data.order;
        setOrders((prev) => {
          const next = prev.map((o) => (o.id === updated.id ? updated : o));
          writeGuestOrdersToStorage(next);
          return next;
        });
        await loadProducts();
        return;
      }
      const ref = doc(db, 'orders', order.id);
      const nextEvent: TrackingEvent = {
        status: 'cancelled',
        location: 'Customer Portal',
        note: 'Order cancelled by customer prior to packing.',
        timestampIso: new Date().toISOString(),
      };
      const normalizedExistingEvents = (order.trackingEvents || []).map((evt) => ({
        status: String(evt.status || 'order_placed').slice(0, 40),
        location: String(evt.location || 'Bliss Fulfillment Center').slice(0, 80),
        note: String(evt.note || 'Order status recorded').slice(0, 200),
        timestampIso: String(evt.timestampIso || new Date().toISOString()).slice(0, 40),
      }));
      const nextEvents = [...normalizedExistingEvents, nextEvent].slice(-10);

      let snapExists = fsOrderIdsRef.current.has(order.id);
      if (snapExists) {
        try {
          const snap = await getDoc(ref);
          snapExists = snap.exists();
          if (snapExists) {
            const existingData = snap.data() as Partial<OrderRecord>;
            if (existingData.userId && existingData.userId !== user.uid) {
              throw new Error('You can only cancel orders belonging to your account.');
            }
            if (existingData.deliveryStatus && existingData.deliveryStatus !== 'order_placed') {
              if (existingData.deliveryStatus === 'cancelled') {
                setOrders((prev) =>
                  prev.map((o) =>
                    o.id === order.id ? { ...o, deliveryStatus: 'cancelled' } : o
                  )
                );
                return;
              }
              throw new Error(
                'This order can no longer be cancelled because it has already been packed or dispatched.'
              );
            }
            await user.getIdToken(true);
            await updateDoc(ref, {
              deliveryStatus: 'cancelled',
              trackingEvents: nextEvents,
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          if (
            err instanceof Error &&
            (err.message.includes('can only cancel') || err.message.includes('no longer be cancelled'))
          ) {
            throw err;
          }
          handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
        }
      }

      try {
        const idToken = await user.getIdToken();
        const cancelResp = await fetch(`/api/orders/${encodeURIComponent(order.id)}/cancel`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${idToken}` },
        });
        if (!snapExists && !cancelResp.ok) {
          const data = (await cancelResp.json().catch(() => ({}))) as { error?: string };
          throw new Error(data.error || 'Unable to cancel order.');
        }
        setOrders((prev) =>
          prev.map((o) =>
            o.id === order.id
              ? {
                  ...o,
                  deliveryStatus: 'cancelled',
                  trackingEvents: nextEvents,
                  updatedAt: new Date().toISOString(),
                }
              : o
          )
        );
        await loadProducts();
      } catch (err) {
        if (!snapExists) {
          throw err instanceof Error ? err : new Error('Unable to cancel order.');
        }
      }
    },
    [loadProducts, user]
  );

  const writeTaxonomyToFirestore = useCallback(
    async (nextCategories: string[], nextSubcategories: SubcategoryMap) => {
      const cleanCategories = nextCategories
        .map((c) => normalizeTaxonomyName(c))
        .filter((c) => c.length >= 2)
        .slice(0, 100);
      const cleanSubs: SubcategoryMap = {};
      for (const cat of cleanCategories) {
        const list = (nextSubcategories[cat] || [])
          .map((s) => normalizeTaxonomyName(s))
          .filter((s) => s.length >= 2);
        if (list.length > 0) {
          cleanSubs[cat] = list;
        }
      }
      try {
        await setDoc(doc(db, 'catalogConfig', 'taxonomy'), {
          categories: cleanCategories,
          subcategories: cleanSubs,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'catalogConfig/taxonomy');
      }
    },
    []
  );

  const connectCloudAdmin = useCallback(async () => {
    setCloudSyncBusy(true);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const email = (result.user.email || '').toLowerCase();
      if (!result.user.emailVerified) {
        throw new Error('Please use a verified Google account.');
      }
      if (email !== BOOTSTRAPPED_ADMIN_EMAIL) {
        const adminSnap = await getDoc(doc(db, 'admins', result.user.uid));
        if (!adminSnap.exists()) {
          throw new Error(
            `Signed in as ${result.user.email || 'unknown account'}. Please sign in with an authorized Bliss admin Google account to enable Cloud Catalog Sync.`
          );
        }
      }
    } finally {
      setCloudSyncBusy(false);
    }
  }, []);

  const syncLocalCatalogToCloud = useCallback(async () => {
    if (!isCloudAdmin) {
      throw new Error('Please connect Cloud Sync with an authorized Google admin account first.');
    }
    setCloudSyncBusy(true);
    try {
      const headers: HeadersInit = adminToken
        ? { Authorization: `Bearer ${adminToken}` }
        : {};
      const resp = await fetch(`/api/products?t=${Date.now()}`, {
        headers,
        cache: 'no-store',
      });
      const localData = (resp.ok ? await resp.json() : {}) as {
        products?: Product[];
        categories?: string[];
        subcategories?: SubcategoryMap;
      };
      const localProducts = Array.isArray(localData.products) ? localData.products : [];
      const localCategories = Array.isArray(localData.categories) ? localData.categories : [];
      const localSubcategories =
        localData.subcategories && typeof localData.subcategories === 'object'
          ? localData.subcategories
          : {};

      const combinedProducts = [...cloudProductsRef.current];
      const existingCloudById = new Map(combinedProducts.map((p) => [p.id, p]));
      let syncedProducts = 0;

      for (const lp of localProducts) {
        const prodRef = doc(db, 'products', lp.id);
        let nextImageUrl = lp.imageUrl;
        if (nextImageUrl && nextImageUrl.startsWith('/api/uploads/')) {
          try {
            const imgResp = await fetch(nextImageUrl);
            const cType = imgResp.headers.get('content-type') || '';
            if (imgResp.ok && cType.startsWith('image/')) {
              nextImageUrl = await uploadProductMediaToCloud(await imgResp.blob());
            }
          } catch {
            // Keep existing URL if unreachable on this server
          }
        }
        const payload = buildFirestoreProductPayload({ ...lp, imageUrl: nextImageUrl });
        const existingCloud = existingCloudById.get(lp.id);
        try {
          if (!existingCloud) {
            await setDoc(prodRef, {
              ...payload,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            const createdProd = { ...lp, imageUrl: nextImageUrl };
            combinedProducts.push(createdProd);
            existingCloudById.set(lp.id, createdProd);
            syncedProducts += 1;
          } else if (
            (!existingCloud.imageUrl || existingCloud.imageUrl.startsWith('/api/uploads/')) &&
            payload.imageUrl &&
            payload.imageUrl.startsWith('/api/media/')
          ) {
            await updateDoc(prodRef, {
              imageUrl: payload.imageUrl,
              updatedAt: serverTimestamp(),
            });
            existingCloud.imageUrl = payload.imageUrl;
            syncedProducts += 1;
          } else if (!existingCloud.imageUrl && payload.imageUrl) {
            await updateDoc(prodRef, {
              imageUrl: payload.imageUrl,
              updatedAt: serverTimestamp(),
            });
            existingCloud.imageUrl = payload.imageUrl;
            syncedProducts += 1;
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `products/${lp.id}`);
        }
      }

      for (const cp of combinedProducts) {
        if (!cp.imageUrl || !cp.imageUrl.startsWith('/api/uploads/')) continue;
        try {
          const imgResp = await fetch(cp.imageUrl);
          const cType = imgResp.headers.get('content-type') || '';
          if (imgResp.ok && cType.startsWith('image/')) {
            const mediaUrl = await uploadProductMediaToCloud(await imgResp.blob());
            await updateDoc(doc(db, 'products', cp.id), {
              imageUrl: mediaUrl,
              updatedAt: serverTimestamp(),
            });
            cp.imageUrl = mediaUrl;
            syncedProducts += 1;
          }
        } catch {
          // Ignore unreachable local upload paths from the other server
        }
      }

      const mergedCategories = mergeTaxonomyCategories(
        [...(cloudTaxonomyRef.current?.categories || []), ...categories, ...localCategories],
        combinedProducts
      );
      const mergedSubcategories = mergeTaxonomySubcategories(
        {
          ...(cloudTaxonomyRef.current?.subcategories || {}),
          ...subcategories,
          ...localSubcategories,
        },
        mergedCategories,
        combinedProducts
      );

      await writeTaxonomyToFirestore(mergedCategories, mergedSubcategories);
      cloudProductsRef.current = combinedProducts;
      cloudProductsIdsRef.current = new Set(combinedProducts.map((p) => p.id));
      applyCatalogSnapshot({
        products: combinedProducts,
        categories: mergedCategories,
        subcategories: mergedSubcategories,
      });

      // Also sync Orders, Invoices, Counters, Customers, and Payment Config two-way
      let syncedOrders = 0;
      let syncedCustomers = 0;
      let serverOrdersCount = 0;
      let cloudOrdersCount = 0;
      let orderSyncFailedCount = 0;
      let orderSyncErrorMessage = '';
      if (adminToken) {
        try {
          const [srvOrdersResp, srvCustResp, fsOrdersSnap] = await Promise.all([
            fetch('/api/admin/orders', { headers: { Authorization: `Bearer ${adminToken}` } }),
            fetch('/api/admin/customers', { headers: { Authorization: `Bearer ${adminToken}` } }),
            getDocs(query(collection(db, 'orders'), limit(250))),
          ]);

          const srvOrders = srvOrdersResp.ok
            ? (((await srvOrdersResp.json()) as { orders?: OrderRecord[] }).orders || [])
            : [];
          const fsOrders: OrderRecord[] = fsOrdersSnap.docs.map((d) => {
            const raw = d.data() as Omit<OrderRecord, 'id'>;
            return {
              ...raw,
              id: d.id,
              createdAt: serializeTimestampToIso(raw.createdAt),
              updatedAt: serializeTimestampToIso(raw.updatedAt),
            };
          });
          serverOrdersCount = srvOrders.length;
          cloudOrdersCount = fsOrders.length;
          const fsOrdersById = new Map(fsOrders.map((o) => [o.id, o]));
          const pushedCloudOrders: OrderRecord[] = [];

          for (const lo of srvOrders) {
            const existingCloud = fsOrdersById.get(lo.id);
            const payload = buildFirestoreOrderPayloadForSync(lo);
            if (!existingCloud) {
              try {
                await setDoc(doc(db, 'orders', lo.id), {
                  ...payload,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
                syncedOrders += 1;
                cloudOrdersCount += 1;
                pushedCloudOrders.push(lo);
              } catch (pushErr) {
                orderSyncFailedCount += 1;
                const detail = pushErr instanceof Error ? pushErr.message : String(pushErr);
                if (!orderSyncErrorMessage) {
                  orderSyncErrorMessage = `Order #${lo.orderNumber || lo.id}: ${detail}`;
                }
                console.error('[Bliss Sync] Failed to upload order to Firestore:', lo.id, pushErr);
              }
            } else if (
              timestampMillis(lo.updatedAt) > timestampMillis(existingCloud.updatedAt) ||
              (!existingCloud.invoiceNumber && Boolean(payload.invoiceNumber)) ||
              (!existingCloud.salesChannel && Boolean(payload.salesChannel))
            ) {
              try {
                await updateDoc(doc(db, 'orders', lo.id), {
                  invoiceNumber: payload.invoiceNumber,
                  paymentStatus: payload.paymentStatus,
                  paymentVerification: payload.paymentVerification,
                  deliveryStatus: payload.deliveryStatus,
                  trackingNumber: payload.trackingNumber,
                  carrier: payload.carrier,
                  estimatedDelivery: payload.estimatedDelivery,
                  trackingEvents: payload.trackingEvents,
                  ...(payload.salesChannel ? { salesChannel: payload.salesChannel } : {}),
                  ...(payload.offlineCashier ? { offlineCashier: payload.offlineCashier } : {}),
                  updatedAt: serverTimestamp(),
                });
                syncedOrders += 1;
                pushedCloudOrders.push(lo);
              } catch (pushErr) {
                orderSyncFailedCount += 1;
                const detail = pushErr instanceof Error ? pushErr.message : String(pushErr);
                if (!orderSyncErrorMessage) {
                  orderSyncErrorMessage = `Order #${lo.orderNumber || lo.id}: ${detail}`;
                }
                console.error('[Bliss Sync] Failed to update order in Firestore:', lo.id, pushErr);
              }
            }
          }
          if (orderSyncFailedCount > 0) {
            console.warn(
              `[Bliss Sync] ${orderSyncFailedCount} order(s) could not sync to Firestore:`,
              orderSyncErrorMessage
            );
          }

          const updatedCloudOrders =
            pushedCloudOrders.length > 0
              ? mergeOrderCollections(pushedCloudOrders, fsOrders)
              : fsOrders;
          const mergedAllOrders = mergeOrderCollections(updatedCloudOrders, srvOrders);
          if (mergedAllOrders.length > 0) {
            await fetch('/api/admin/orders/sync', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${adminToken}`,
              },
              body: JSON.stringify({ orders: mergedAllOrders }),
            }).catch(() => null);
            await syncCountersToFirestore(mergedAllOrders);
            cloudOrdersRef.current = updatedCloudOrders;
            serverOrdersRef.current = mergedAllOrders;
            setAdminOrders(mergedAllOrders);
          }

          if (srvCustResp.ok) {
            const custJson = (await srvCustResp.json()) as {
              customers?: CustomerAccountRecord[];
            };
            if (Array.isArray(custJson.customers)) {
              syncedCustomers = custJson.customers.length;
            }
          }

          // Sync Payment QR & Storewide Offers config if enabled locally and missing in cloud
          const [paymentSnap, offersSnap] = await Promise.all([
            getDoc(doc(db, 'catalogConfig', 'payment')),
            getDoc(doc(db, 'catalogConfig', 'offers')),
          ]);
          if (!paymentSnap.exists() && paymentQrConfig.enabled) {
            await setDoc(doc(db, 'catalogConfig', 'payment'), {
              enabled: Boolean(paymentQrConfig.enabled),
              qrImageUrl: (paymentQrConfig.qrImageUrl || '').slice(0, 1500),
              upiId: (paymentQrConfig.upiId || '').slice(0, 100),
              merchantName: (paymentQrConfig.merchantName || 'Bliss').slice(0, 80),
              instructions: (paymentQrConfig.instructions || '').slice(0, 400),
              updatedAt: serverTimestamp(),
            }).catch(() => null);
          }
          if (!offersSnap.exists() && storeOffers.bogoActive) {
            await setDoc(doc(db, 'catalogConfig', 'offers'), {
              bogoActive: Boolean(storeOffers.bogoActive),
              updatedAt: serverTimestamp(),
            }).catch(() => null);
          }
          // Also sync Distributors two-way
          const [srvDistResp, fsDistSnap] = await Promise.all([
            fetch('/api/admin/distributors', { headers: { Authorization: `Bearer ${adminToken}` } }),
            getDocs(query(collection(db, 'distributors'), limit(250))),
          ]);
          const srvDists = srvDistResp.ok
            ? (((await srvDistResp.json()) as { distributors?: DistributorRecord[] }).distributors || [])
            : [];
          const fsDists = fsDistSnap.docs.map((d) =>
            mapFirestoreDistributorDoc(d.id, d.data() as Record<string, unknown>)
          );
          const fsDistByUid = new Map(fsDists.map((d) => [d.uid, d]));
          for (const ld of srvDists) {
            const existingCloud = fsDistByUid.get(ld.uid);
            const payload = buildFirestoreDistributorPayloadForSync(ld);
            if (!existingCloud) {
              await setDoc(doc(db, 'distributors', ld.uid), {
                ...payload,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              }).catch(() => null);
            } else if (
              timestampMillis(ld.updatedAt) > timestampMillis(existingCloud.updatedAt) ||
              (existingCloud.status === 'pending' && ld.status !== 'pending') ||
              (!existingCloud.distributorCode && Boolean(payload.distributorCode))
            ) {
              await updateDoc(doc(db, 'distributors', ld.uid), {
                distributorCode: payload.distributorCode,
                status: payload.status,
                rejectionReason: payload.rejectionReason,
                approvedBy: payload.approvedBy,
                approvedAtIso: payload.approvedAtIso,
                fullName: payload.fullName,
                businessName: payload.businessName,
                phone: payload.phone,
                addressLine1: payload.addressLine1,
                city: payload.city,
                state: payload.state,
                postalCode: payload.postalCode,
                updatedAt: serverTimestamp(),
              }).catch(() => null);
            }
          }
          const mergedDists = mergeDistributorCollections(fsDists, srvDists);
          if (mergedDists.length > 0) {
            await fetch('/api/admin/distributors/sync', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${adminToken}`,
              },
              body: JSON.stringify({ distributors: mergedDists }),
            }).catch(() => null);
            cloudDistributorsRef.current = fsDists;
            serverDistributorsRef.current = mergedDists;
            setAdminDistributors(mergedDists);
          }

          // Sync Offline Store inventory two-way
          const [srvOffResp, fsOffSnap] = await Promise.all([
            fetch('/api/admin/offline/products', {
              headers: { Authorization: `Bearer ${adminToken}` },
            }),
            getDocs(query(collection(db, 'offlineProducts'), limit(400))),
          ]);
          const srvOffList = srvOffResp.ok
            ? (((await srvOffResp.json()) as { products?: OfflineProduct[] }).products || [])
            : [];
          const fsOffList = fsOffSnap.docs
            .map((d) => mapFirestoreOfflineProductDoc(d.id, d.data() as Record<string, unknown>))
            .filter((p): p is OfflineProduct => p !== null);
          const fsOffById = new Map(fsOffList.map((p) => [p.id, p]));
          for (const lp of srvOffList) {
            const existingCloud = fsOffById.get(lp.id);
            const payload = buildFirestoreOfflineProductPayload(lp);
            if (!existingCloud) {
              await setDoc(doc(db, 'offlineProducts', lp.id), {
                ...payload,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              }).catch(() => null);
            } else if (timestampMillis(lp.updatedAt) > timestampMillis(existingCloud.updatedAt)) {
              await updateDoc(doc(db, 'offlineProducts', lp.id), {
                ...payload,
                updatedAt: serverTimestamp(),
              }).catch(() => null);
            }
          }
          const mergedOff = mergeOfflineProductCollections(fsOffList, srvOffList);
          if (mergedOff.length > 0) {
            await fetch('/api/admin/offline/products/sync', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${adminToken}`,
              },
              body: JSON.stringify({ products: mergedOff }),
            }).catch(() => null);
            cloudOfflineProductsRef.current = fsOffList;
            serverOfflineProductsRef.current = mergedOff;
            setAdminOfflineProducts(mergedOff);
          }
        } catch (syncErr) {
          console.error('[Bliss Sync] Error syncing orders/customers/distributors/offline:', syncErr);
          if (orderSyncFailedCount === 0) {
            orderSyncFailedCount = 1;
            orderSyncErrorMessage =
              syncErr instanceof Error ? syncErr.message : String(syncErr);
          }
        }
      }

      return {
        syncedProducts,
        syncedCategories: mergedCategories.length,
        syncedOrders,
        syncedCustomers,
        serverOrdersCount,
        cloudOrdersCount,
        orderSyncFailedCount,
        orderSyncErrorMessage,
      };
    } finally {
      setCloudSyncBusy(false);
    }
  }, [
    adminToken,
    applyCatalogSnapshot,
    categories,
    isCloudAdmin,
    paymentQrConfig,
    subcategories,
    syncCountersToFirestore,
    writeTaxonomyToFirestore,
  ]);

  const adminUpsertProduct = useCallback(
    async (product: Product) => {
      if (!adminToken) throw new Error('Store admin login required');
      if (cloudCatalogActive && !isCloudAdmin) {
        throw new Error(
          'Cloud Sync is disconnected. Connect Cloud Sync with your authorized Google admin account first so product changes and images sync with your live store.'
        );
      }
      const resp = await fetch('/api/admin/products', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(product),
      });
      if (resp.status === 401) {
        logoutAdmin();
        throw new Error('Admin session expired. Please sign in again.');
      }
      const data = (await resp.json().catch(() => ({}))) as {
        product?: Product;
        products?: Product[];
        categories?: string[];
        subcategories?: SubcategoryMap;
        offlineProduct?: OfflineProduct;
        offlineProducts?: OfflineProduct[];
        error?: string;
      };
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to save product.');
      }

      const savedProduct = data.product || product;
      const existingOffline =
        cloudOfflineProductsRef.current.find((p) => p.id === savedProduct.id) ||
        serverOfflineProductsRef.current.find((p) => p.id === savedProduct.id);
      const usedOfflineBarcodes = new Set(
        [...cloudOfflineProductsRef.current, ...serverOfflineProductsRef.current]
          .filter((p) => p.id !== savedProduct.id)
          .map((p) => normalizeBarcode(p.barcode).toLowerCase())
          .filter(Boolean)
      );
      const mirroredOffline = existingOffline
        ? syncOnlineProductToOfflineProduct(savedProduct, existingOffline, usedOfflineBarcodes)
        : data.offlineProduct ||
          syncOnlineProductToOfflineProduct(savedProduct, undefined, usedOfflineBarcodes);

      if (isCloudAdmin) {
        const prodRef = doc(db, 'products', savedProduct.id);
        const fsPayload = buildFirestoreProductPayload(savedProduct);
        try {
          const existingSnap = await getDoc(prodRef);
          if (existingSnap.exists()) {
            await updateDoc(prodRef, {
              ...fsPayload,
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(prodRef, {
              ...fsPayload,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `products/${savedProduct.id}`);
        }

        const offRef = doc(db, 'offlineProducts', mirroredOffline.id);
        const offFsPayload = buildFirestoreOfflineProductPayload(mirroredOffline);
        try {
          const existingOffSnap = await getDoc(offRef);
          if (existingOffSnap.exists()) {
            const existingOffData = existingOffSnap.data() as Record<string, unknown>;
            const cloudBarcode = normalizeBarcode(existingOffData.barcode);
            const preservedBarcode =
              cloudBarcode && isValidBarcodeFormat(cloudBarcode)
                ? cloudBarcode
                : offFsPayload.barcode;
            await updateDoc(offRef, {
              ...offFsPayload,
              barcode: preservedBarcode,
              updatedAt: serverTimestamp(),
            });
            mirroredOffline.barcode = preservedBarcode;
          } else {
            await setDoc(offRef, {
              ...offFsPayload,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `offlineProducts/${mirroredOffline.id}`);
        }

        const nextProductsList = cloudProductsRef.current.some((p) => p.id === savedProduct.id)
          ? cloudProductsRef.current.map((p) => (p.id === savedProduct.id ? savedProduct : p))
          : [...cloudProductsRef.current, savedProduct];
        nextProductsList.sort((a, b) => a.sku.localeCompare(b.sku) || a.name.localeCompare(b.name));
        const nextCategories = mergeTaxonomyCategories(
          [...categories, savedProduct.category],
          nextProductsList
        );
        const nextSubcategories = mergeTaxonomySubcategories(
          subcategories,
          nextCategories,
          nextProductsList
        );
        await writeTaxonomyToFirestore(nextCategories, nextSubcategories);
        cloudProductsRef.current = nextProductsList;
        cloudProductsIdsRef.current = new Set(nextProductsList.map((p) => p.id));
        cloudOfflineProductsRef.current = mergeOfflineProductCollections(
          [mirroredOffline],
          cloudOfflineProductsRef.current
        );
        serverOfflineProductsRef.current = Array.isArray(data.offlineProducts)
          ? data.offlineProducts
          : mergeOfflineProductCollections([mirroredOffline], serverOfflineProductsRef.current);
        setAdminOfflineProducts(
          mergeOfflineProductCollections(
            cloudOfflineProductsRef.current,
            serverOfflineProductsRef.current
          )
        );
        applyCatalogSnapshot({
          products: nextProductsList,
          categories: nextCategories,
          subcategories: nextSubcategories,
        });
      } else {
        applyCatalogSnapshot(data);
        serverOfflineProductsRef.current = Array.isArray(data.offlineProducts)
          ? data.offlineProducts
          : mergeOfflineProductCollections([mirroredOffline], serverOfflineProductsRef.current);
        setAdminOfflineProducts(
          mergeOfflineProductCollections(
            cloudOfflineProductsRef.current,
            serverOfflineProductsRef.current
          )
        );
        await loadProducts({ silent: true });
      }
      notifyLocalCatalogTabs();
    },
    [
      adminToken,
      applyCatalogSnapshot,
      categories,
      cloudCatalogActive,
      isCloudAdmin,
      loadProducts,
      logoutAdmin,
      notifyLocalCatalogTabs,
      subcategories,
      writeTaxonomyToFirestore,
    ]
  );

  const autoMigratedMediaIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!isCloudAdmin || !adminToken || products.length === 0) return;
    const candidates = products.filter(
      (p) =>
        p.imageUrl &&
        p.imageUrl.startsWith('/api/uploads/') &&
        !autoMigratedMediaIdsRef.current.has(`${p.id}:${p.imageUrl}`)
    );
    if (candidates.length === 0) return;

    let cancelled = false;
    void (async () => {
      let changed = false;
      const updatedMap = new Map<string, string>();
      for (const prod of candidates) {
        if (cancelled) return;
        const key = `${prod.id}:${prod.imageUrl}`;
        autoMigratedMediaIdsRef.current.add(key);
        try {
          const resp = await fetch(prod.imageUrl);
          const cType = resp.headers.get('content-type') || '';
          if (!resp.ok || !cType.startsWith('image/')) continue;
          const mediaUrl = await uploadProductMediaToCloud(await resp.blob());
          if (cancelled) return;
          await updateDoc(doc(db, 'products', prod.id), {
            imageUrl: mediaUrl,
            updatedAt: serverTimestamp(),
          });
          await fetch('/api/admin/products', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${adminToken}`,
            },
            body: JSON.stringify({ ...prod, imageUrl: mediaUrl }),
          }).catch(() => null);
          updatedMap.set(prod.id, mediaUrl);
          changed = true;
        } catch {
          // Ignore unreachable local upload paths from another deployment
        }
      }
      if (!cancelled && changed) {
        const nextProducts = cloudProductsRef.current.map((p) =>
          updatedMap.has(p.id) ? { ...p, imageUrl: updatedMap.get(p.id)! } : p
        );
        cloudProductsRef.current = nextProducts;
        applyCatalogSnapshot({ products: nextProducts, categories, subcategories });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [adminToken, applyCatalogSnapshot, categories, isCloudAdmin, products, subcategories]);

  const adminUploadProductImage = useCallback(
    async (file: File): Promise<string> => {
      if (!adminToken) throw new Error('Store admin login required');
      const allowedTypes = ['image/png', 'image/jpeg', 'image/webp'];
      if (!allowedTypes.includes(file.type)) {
        throw new Error('Only PNG, JPG, or WebP images are supported.');
      }
      const maxBytes = 5 * 1024 * 1024;
      if (file.size > maxBytes) {
        throw new Error('Image size exceeds the 5 MB limit.');
      }

      if (cloudCatalogActive && !isCloudAdmin) {
        throw new Error(
          'Cloud Sync is disconnected. Connect Cloud Sync with your authorized Google admin account first so uploaded images sync with your live store.'
        );
      }

      if (isCloudAdmin && auth.currentUser) {
        return uploadProductMediaToCloud(file);
      }

      const resp = await fetch('/api/admin/upload-image', {
        method: 'POST',
        headers: {
          'Content-Type': file.type,
          Authorization: `Bearer ${adminToken}`,
        },
        body: file,
      });
      if (resp.status === 401) {
        logoutAdmin();
        throw new Error('Admin session expired. Please sign in again.');
      }
      const data = (await resp.json().catch(() => ({}))) as {
        imageUrl?: string;
        error?: string;
      };
      if (!resp.ok || !data.imageUrl) {
        throw new Error(data.error || 'Failed to upload product image.');
      }
      return data.imageUrl;
    },
    [adminToken, cloudCatalogActive, isCloudAdmin, logoutAdmin]
  );

  const requireCloudSyncIfActive = useCallback(() => {
    if (cloudCatalogActive && !isCloudAdmin) {
      throw new Error(
        'Cloud Sync is disconnected. Connect Cloud Sync with your authorized Google admin account first so changes sync with your live store.'
      );
    }
  }, [cloudCatalogActive, isCloudAdmin]);

  const adminDeleteProduct = useCallback(
    async (productId: string) => {
      if (!adminToken) throw new Error('Store admin login required');
      requireCloudSyncIfActive();
      const resp = await fetch(`/api/admin/products/${encodeURIComponent(productId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (resp.status === 401) {
        logoutAdmin();
        throw new Error('Admin session expired. Please sign in again.');
      }
      const data = (await resp.json().catch(() => ({}))) as {
        products?: Product[];
        categories?: string[];
        subcategories?: SubcategoryMap;
        offlineProducts?: OfflineProduct[];
        error?: string;
      };
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to delete product.');
      }
      const hadMirroredOffline =
        cloudOfflineProductsRef.current.some((p) => p.id === productId) ||
        serverOfflineProductsRef.current.some((p) => p.id === productId);
      if (isCloudAdmin) {
        try {
          await deleteDoc(doc(db, 'products', productId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `products/${productId}`);
        }
        if (hadMirroredOffline) {
          try {
            await deleteDoc(doc(db, 'offlineProducts', productId));
          } catch (err) {
            handleFirestoreError(err, OperationType.DELETE, `offlineProducts/${productId}`);
          }
        }
        const nextProducts = cloudProductsRef.current.filter((p) => p.id !== productId);
        cloudProductsRef.current = nextProducts;
        cloudProductsIdsRef.current = new Set(nextProducts.map((p) => p.id));
        cloudOfflineProductsRef.current = cloudOfflineProductsRef.current.filter(
          (p) => p.id !== productId
        );
        serverOfflineProductsRef.current = serverOfflineProductsRef.current.filter(
          (p) => p.id !== productId
        );
        setAdminOfflineProducts(
          mergeOfflineProductCollections(
            cloudOfflineProductsRef.current,
            serverOfflineProductsRef.current
          )
        );
        applyCatalogSnapshot({
          products: nextProducts,
          categories,
          subcategories,
        });
      } else {
        applyCatalogSnapshot(data);
        serverOfflineProductsRef.current = Array.isArray(data.offlineProducts)
          ? data.offlineProducts
          : serverOfflineProductsRef.current.filter((p) => p.id !== productId);
        setAdminOfflineProducts(
          mergeOfflineProductCollections(
            cloudOfflineProductsRef.current,
            serverOfflineProductsRef.current
          )
        );
        await loadProducts({ silent: true });
      }
      setCart((prev) => prev.filter((item) => item.product.id !== productId));
      notifyLocalCatalogTabs();
    },
    [
      adminToken,
      applyCatalogSnapshot,
      categories,
      isCloudAdmin,
      loadProducts,
      logoutAdmin,
      notifyLocalCatalogTabs,
      requireCloudSyncIfActive,
      subcategories,
    ]
  );

  const adminAddCategory = useCallback(
    async (name: string): Promise<string> => {
      if (!adminToken) throw new Error('Store admin login required');
      requireCloudSyncIfActive();
      const resp = await fetch('/api/admin/categories', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ name }),
      });
      if (resp.status === 401) {
        logoutAdmin();
        throw new Error('Admin session expired. Please sign in again.');
      }
      const data = (await resp.json().catch(() => ({}))) as {
        category?: string;
        categories?: string[];
        subcategories?: SubcategoryMap;
        error?: string;
      };
      if (!resp.ok || !data.category) {
        if (!isCloudAdmin || resp.status !== 409) {
          throw new Error(data.error || 'Failed to add category.');
        }
      }
      const addedName = data.category || normalizeTaxonomyName(name);
      if (isCloudAdmin) {
        const nextCategories = mergeTaxonomyCategories([...categories, addedName], products);
        const nextSubcategories = mergeTaxonomySubcategories(
          subcategories,
          nextCategories,
          products
        );
        await writeTaxonomyToFirestore(nextCategories, nextSubcategories);
      } else {
        applyCatalogSnapshot(data);
      }
      notifyLocalCatalogTabs();
      return addedName;
    },
    [
      adminToken,
      applyCatalogSnapshot,
      categories,
      isCloudAdmin,
      logoutAdmin,
      notifyLocalCatalogTabs,
      products,
      requireCloudSyncIfActive,
      subcategories,
      writeTaxonomyToFirestore,
    ]
  );

  const adminDeleteCategory = useCallback(
    async (name: string): Promise<void> => {
      if (!adminToken) throw new Error('Store admin login required');
      requireCloudSyncIfActive();
      const cleanName = normalizeTaxonomyName(name);
      if (
        isCloudAdmin &&
        products.some((p) => p.category.toLowerCase() === cleanName.toLowerCase())
      ) {
        throw new Error('Cannot delete a category that is still assigned to products.');
      }
      const resp = await fetch(`/api/admin/categories/${encodeURIComponent(name)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (resp.status === 401) {
        logoutAdmin();
        throw new Error('Admin session expired. Please sign in again.');
      }
      const data = (await resp.json().catch(() => ({}))) as {
        categories?: string[];
        subcategories?: SubcategoryMap;
        error?: string;
      };
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to delete category.');
      }
      if (isCloudAdmin) {
        const nextCategories = categories.filter(
          (c) => c.toLowerCase() !== cleanName.toLowerCase()
        );
        const nextSubcategories = mergeTaxonomySubcategories(
          subcategories,
          nextCategories,
          products
        );
        await writeTaxonomyToFirestore(nextCategories, nextSubcategories);
      } else {
        applyCatalogSnapshot(data);
      }
      notifyLocalCatalogTabs();
    },
    [
      adminToken,
      applyCatalogSnapshot,
      categories,
      isCloudAdmin,
      logoutAdmin,
      notifyLocalCatalogTabs,
      products,
      requireCloudSyncIfActive,
      subcategories,
      writeTaxonomyToFirestore,
    ]
  );

  const adminAddSubcategory = useCallback(
    async (
      category: string,
      name: string
    ): Promise<{ category: string; subcategory: string }> => {
      if (!adminToken) throw new Error('Store admin login required');
      requireCloudSyncIfActive();
      const resp = await fetch('/api/admin/subcategories', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ category, name }),
      });
      if (resp.status === 401) {
        logoutAdmin();
        throw new Error('Admin session expired. Please sign in again.');
      }
      const data = (await resp.json().catch(() => ({}))) as {
        category?: string;
        subcategory?: string;
        categories?: string[];
        subcategories?: SubcategoryMap;
        error?: string;
      };
      if (!resp.ok || !data.category || !data.subcategory) {
        throw new Error(data.error || 'Failed to add subcategory.');
      }
      if (isCloudAdmin) {
        const nextCategories = mergeTaxonomyCategories([...categories, data.category], products);
        const existingSubs = subcategories[data.category] || [];
        const nextSubcategories = mergeTaxonomySubcategories(
          {
            ...subcategories,
            [data.category]: [...existingSubs, data.subcategory],
          },
          nextCategories,
          products
        );
        await writeTaxonomyToFirestore(nextCategories, nextSubcategories);
      } else {
        applyCatalogSnapshot(data);
      }
      notifyLocalCatalogTabs();
      return { category: data.category, subcategory: data.subcategory };
    },
    [
      adminToken,
      applyCatalogSnapshot,
      categories,
      isCloudAdmin,
      logoutAdmin,
      notifyLocalCatalogTabs,
      products,
      requireCloudSyncIfActive,
      subcategories,
      writeTaxonomyToFirestore,
    ]
  );

  const adminDeleteSubcategory = useCallback(
    async (category: string, name: string): Promise<void> => {
      if (!adminToken) throw new Error('Store admin login required');
      requireCloudSyncIfActive();
      const cleanCat = normalizeTaxonomyName(category);
      const cleanSub = normalizeTaxonomyName(name);
      if (
        isCloudAdmin &&
        products.some(
          (p) =>
            p.category.toLowerCase() === cleanCat.toLowerCase() &&
            (p.subcategory || '').toLowerCase() === cleanSub.toLowerCase()
        )
      ) {
        throw new Error('Cannot delete a subcategory that is still assigned to products.');
      }
      const params = new URLSearchParams({ category, name });
      const resp = await fetch(`/api/admin/subcategories?${params.toString()}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (resp.status === 401) {
        logoutAdmin();
        throw new Error('Admin session expired. Please sign in again.');
      }
      const data = (await resp.json().catch(() => ({}))) as {
        categories?: string[];
        subcategories?: SubcategoryMap;
        error?: string;
      };
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to delete subcategory.');
      }
      if (isCloudAdmin) {
        const canonicalCat =
          categories.find((c) => c.toLowerCase() === cleanCat.toLowerCase()) || cleanCat;
        const nextSubsForCat = (subcategories[canonicalCat] || []).filter(
          (s) => s.toLowerCase() !== cleanSub.toLowerCase()
        );
        const nextSubcategories = { ...subcategories };
        if (nextSubsForCat.length > 0) {
          nextSubcategories[canonicalCat] = nextSubsForCat;
        } else {
          delete nextSubcategories[canonicalCat];
        }
        await writeTaxonomyToFirestore(categories, nextSubcategories);
      } else {
        applyCatalogSnapshot(data);
      }
      notifyLocalCatalogTabs();
    },
    [
      adminToken,
      applyCatalogSnapshot,
      categories,
      isCloudAdmin,
      logoutAdmin,
      notifyLocalCatalogTabs,
      products,
      requireCloudSyncIfActive,
      subcategories,
      writeTaxonomyToFirestore,
    ]
  );

  const adminClearAllProducts = useCallback(async () => {
    if (!adminToken) throw new Error('Store admin login required');
    requireCloudSyncIfActive();
    const resp = await fetch('/api/admin/products/clear', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (resp.status === 401) {
      logoutAdmin();
      throw new Error('Admin session expired. Please sign in again.');
    }
    const data = (await resp.json().catch(() => ({}))) as {
      products?: Product[];
      categories?: string[];
      subcategories?: SubcategoryMap;
      error?: string;
    };
    if (!resp.ok) {
      throw new Error(data.error || 'Failed to clear catalog.');
    }
    if (isCloudAdmin) {
      try {
        const snap = await getDocs(query(collection(db, 'products'), limit(200)));
        const batch = writeBatch(db);
        for (const d of snap.docs) {
          batch.delete(d.ref);
        }
        await batch.commit();
        await writeTaxonomyToFirestore(categories, subcategories);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, 'products');
      }
      cloudProductsRef.current = [];
      cloudProductsIdsRef.current = new Set();
      applyCatalogSnapshot({
        products: [],
        categories,
        subcategories,
      });
    } else {
      applyCatalogSnapshot(data);
      await loadProducts({ silent: true });
    }
    setCart([]);
    notifyLocalCatalogTabs();
  }, [
    adminToken,
    applyCatalogSnapshot,
    categories,
    isCloudAdmin,
    loadProducts,
    logoutAdmin,
    notifyLocalCatalogTabs,
    requireCloudSyncIfActive,
    subcategories,
    writeTaxonomyToFirestore,
  ]);

  const adminUpdateOrder = useCallback(
    async (
      order: OrderRecord,
      updates: {
        paymentStatus?: PaymentStatusType;
        deliveryStatus?: DeliveryStatusType;
        trackingNumber?: string;
        carrier?: string;
        estimatedDelivery?: string;
        trackingNote?: string;
        trackingLocation?: string;
      }
    ) => {
      if (!adminToken) throw new Error('Store admin login required');
      requireCloudSyncIfActive();

      const allKnownOrders = mergeOrderCollections(cloudOrdersRef.current, serverOrdersRef.current);
      const counters = computeOrderSequenceCounters(allKnownOrders);

      const resp = await fetch(`/api/admin/orders/${encodeURIComponent(order.id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          ...updates,
          orderSnapshot: {
            ...order,
            createdAt: serializeTimestampToIso(order.createdAt),
            updatedAt: serializeTimestampToIso(order.updatedAt),
          },
          cloudInvoiceSequenceByYear: counters.invoiceSequenceByYear,
        }),
      });
      if (resp.status === 401) {
        logoutAdmin();
        throw new Error('Admin session expired. Please sign in again.');
      }
      const data = (await resp.json().catch(() => ({}))) as {
        order?: OrderRecord;
        error?: string;
      };
      if (!resp.ok || !data.order) {
        throw new Error(data.error || 'Order update failed.');
      }

      const updatedOrder = data.order;
      if (isCloudAdmin) {
        const orderRef = doc(db, 'orders', updatedOrder.id);
        const fsPayload = buildFirestoreOrderPayloadForSync(updatedOrder);
        const freshIdToken = auth.currentUser
          ? await auth.currentUser.getIdToken(true).catch(() => null)
          : null;

        const commitOrderViaRest = async (
          docExists: boolean,
          fieldsSource: Record<string, unknown>
        ): Promise<boolean> => {
          if (!freshIdToken) return false;
          const toFsValue = (val: unknown): Record<string, unknown> => {
            if (typeof val === 'string') return { stringValue: val };
            if (typeof val === 'boolean') return { booleanValue: val };
            if (typeof val === 'number') {
              return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
            }
            if (Array.isArray(val)) {
              return { arrayValue: { values: val.map((v) => toFsValue(v)) } };
            }
            if (val && typeof val === 'object') {
              const nestedFields: Record<string, unknown> = {};
              for (const [k, v] of Object.entries(val)) {
                if (v !== undefined) nestedFields[k] = toFsValue(v);
              }
              return { mapValue: { fields: nestedFields } };
            }
            return { nullValue: null };
          };

          const docPath = `projects/${firebaseConfig.projectId}/databases/${
            firebaseConfig.firestoreDatabaseId || '(default)'
          }/documents/orders/${updatedOrder.id}`;
          const fsFields: Record<string, unknown> = {};
          const fieldPaths: string[] = [];
          for (const [k, v] of Object.entries(fieldsSource)) {
            if (v !== undefined) {
              fsFields[k] = toFsValue(v);
              fieldPaths.push(k);
            }
          }

          const commitUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
            firebaseConfig.projectId
          )}/databases/${encodeURIComponent(
            firebaseConfig.firestoreDatabaseId || '(default)'
          )}/documents:commit`;

          const writeOp: Record<string, unknown> = {
            currentDocument: { exists: docExists },
            update: {
              name: docPath,
              fields: fsFields,
            },
            updateTransforms: docExists
              ? [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }]
              : [
                  { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
                  { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
                ],
          };
          if (docExists) {
            writeOp.updateMask = { fieldPaths };
          }

          const restResp = await fetch(commitUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${freshIdToken}`,
            },
            body: JSON.stringify({ writes: [writeOp] }),
          });
          return restResp.ok;
        };

        try {
          const existingSnap = await getDoc(orderRef);
          if (existingSnap.exists()) {
            const targetedUpdates = {
              invoiceNumber: fsPayload.invoiceNumber,
              paymentStatus: fsPayload.paymentStatus,
              paymentVerification: fsPayload.paymentVerification,
              deliveryStatus: fsPayload.deliveryStatus,
              trackingNumber: fsPayload.trackingNumber,
              carrier: fsPayload.carrier,
              estimatedDelivery: fsPayload.estimatedDelivery,
              trackingEvents: fsPayload.trackingEvents,
            };
            try {
              await updateDoc(orderRef, {
                ...targetedUpdates,
                updatedAt: serverTimestamp(),
              });
            } catch (primaryErr) {
              // If the existing doc has legacy un-normalized mutable fields (e.g. short phone or empty address),
              // normalize all mutable fields while keeping immutable userId, orderNumber, and createdAt untouched.
              const { userId: _dropUid, orderNumber: _dropOrd, ...mutableFsFields } = fsPayload;
              try {
                await updateDoc(orderRef, {
                  ...mutableFsFields,
                  updatedAt: serverTimestamp(),
                });
              } catch {
                const restOk = await commitOrderViaRest(true, mutableFsFields).catch(() => false);
                if (!restOk) throw primaryErr;
              }
            }
          } else {
            try {
              await setDoc(orderRef, {
                ...fsPayload,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            } catch (createErr) {
              const restOk = await commitOrderViaRest(false, fsPayload).catch(() => false);
              if (!restOk) throw createErr;
            }
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `orders/${updatedOrder.id}`);
        }
        const nextMerged = mergeOrderCollections([updatedOrder], allKnownOrders);
        cloudOrdersRef.current = nextMerged;
        serverOrdersRef.current = nextMerged;
        setAdminOrders(nextMerged);
        await syncCountersToFirestore(nextMerged);
      }

      await Promise.all([refreshAdminOrders(), loadProducts(), refreshOrders()]);
    },
    [
      adminToken,
      isCloudAdmin,
      loadProducts,
      logoutAdmin,
      refreshAdminOrders,
      refreshOrders,
      requireCloudSyncIfActive,
      syncCountersToFirestore,
    ]
  );

  const adminClearAllOrders = useCallback(async () => {
    if (!adminToken) throw new Error('Store admin login required');
    requireCloudSyncIfActive();

    const resp = await fetch('/api/admin/orders/clear', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (resp.status === 401) {
      logoutAdmin();
      throw new Error('Admin session expired. Please sign in again.');
    }
    const data = (await resp.json().catch(() => ({}))) as { error?: string };
    if (!resp.ok) {
      throw new Error(data.error || 'Failed to clear orders and revenue.');
    }

    if (isCloudAdmin) {
      try {
        while (true) {
          const snap = await getDocs(query(collection(db, 'orders'), limit(250)));
          if (snap.empty) break;
          const batch = writeBatch(db);
          for (const d of snap.docs) {
            batch.delete(d.ref);
          }
          await batch.commit();
          if (snap.docs.length < 250) break;
        }
        await setDoc(doc(db, 'appSettings', 'counters'), {
          lastOrderNumber: 0,
          invoiceSequenceByYear: {},
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, 'orders');
      }
    }

    writeGuestOrdersToStorage([]);
    cloudOrdersRef.current = [];
    serverOrdersRef.current = [];
    pushedLocalOrderIdsRef.current.clear();
    syncedServerOrderVerRef.current.clear();
    fsOrderIdsRef.current.clear();
    setAdminOrders([]);
    setOrders([]);
    enrichAndPublishAdminCustomers([]);
    await Promise.all([refreshAdminOrders(), refreshOrders()]);
  }, [
    adminToken,
    enrichAndPublishAdminCustomers,
    isCloudAdmin,
    logoutAdmin,
    refreshAdminOrders,
    refreshOrders,
    requireCloudSyncIfActive,
  ]);

  const adminSavePaymentConfig = useCallback(
    async (config: PaymentQrConfig) => {
      if (!adminToken) throw new Error('Store admin login required');
      requireCloudSyncIfActive();

      const resp = await fetch('/api/admin/payment-config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(config),
      });
      if (resp.status === 401) {
        logoutAdmin();
        throw new Error('Admin session expired. Please sign in again.');
      }
      const data = (await resp.json().catch(() => ({}))) as {
        paymentQr?: PaymentQrConfig;
        error?: string;
      };
      if (!resp.ok || !data.paymentQr) {
        throw new Error(data.error || 'Unable to save payment configuration.');
      }

      const saved = data.paymentQr;
      if (isCloudAdmin) {
        try {
          await setDoc(doc(db, 'catalogConfig', 'payment'), {
            enabled: Boolean(saved.enabled),
            qrImageUrl: (saved.qrImageUrl || '').slice(0, 1500),
            upiId: (saved.upiId || '').slice(0, 100),
            merchantName: (saved.merchantName || 'Bliss').slice(0, 80),
            instructions: (saved.instructions || '').slice(0, 400),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, 'catalogConfig/payment');
        }
      }
      setPaymentQrConfig(saved);
    },
    [adminToken, isCloudAdmin, logoutAdmin, requireCloudSyncIfActive]
  );

  const adminSetStoreOffers = useCallback(
    async (bogoActive: boolean): Promise<StoreOffersConfig> => {
      if (!adminToken) throw new Error('Store admin login required');
      requireCloudSyncIfActive();

      const resp = await fetch('/api/admin/store-offers', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ bogoActive: Boolean(bogoActive) }),
      });
      if (resp.status === 401) {
        logoutAdmin();
        throw new Error('Admin session expired. Please sign in again.');
      }
      const data = (await resp.json().catch(() => ({}))) as {
        storeOffers?: StoreOffersConfig;
        error?: string;
      };
      if (!resp.ok || !data.storeOffers) {
        throw new Error(data.error || 'Unable to update storewide offer status.');
      }

      const saved = normalizeStoreOffersConfig(data.storeOffers);
      if (isCloudAdmin) {
        try {
          await setDoc(doc(db, 'catalogConfig', 'offers'), {
            bogoActive: saved.bogoActive,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, 'catalogConfig/offers');
        }
      }
      setStoreOffers(saved);
      return saved;
    },
    [adminToken, isCloudAdmin, logoutAdmin, requireCloudSyncIfActive]
  );

  const downloadAdminExcelFromPath = useCallback(
    async (endpoint: string, fallbackFilename: string) => {
      if (!adminToken) throw new Error('Store admin login required');
      const resp = await fetch(endpoint, {
        method: 'GET',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (resp.status === 401) {
        logoutAdmin();
        throw new Error('Admin session expired. Please sign in again.');
      }
      if (!resp.ok) {
        const data = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || 'Failed to download Excel file.');
      }
      const blob = await resp.blob();
      const contentDisposition = resp.headers.get('content-disposition') || '';
      const filenameMatch = /filename="([^"]+)"/i.exec(contentDisposition);
      const filename = filenameMatch?.[1] || fallbackFilename;

      const blobUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = blobUrl;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 2500);
    },
    [adminToken, logoutAdmin]
  );

  const adminDownloadOrdersExcel = useCallback(async () => {
    const dateStamp = new Date().toISOString().slice(0, 10);
    await downloadAdminExcelFromPath(
      '/api/admin/orders/export',
      `blisskart-orders-and-logins-${dateStamp}.xlsx`
    );
  }, [downloadAdminExcelFromPath]);

  const adminDownloadOfflineOrdersExcel = useCallback(async () => {
    const dateStamp = new Date().toISOString().slice(0, 10);
    await downloadAdminExcelFromPath(
      '/api/admin/orders/export?channel=offline',
      `blisskart-offline-store-orders-${dateStamp}.xlsx`
    );
  }, [downloadAdminExcelFromPath]);

  const adminDownloadCustomersExcel = useCallback(async () => {
    const dateStamp = new Date().toISOString().slice(0, 10);
    await downloadAdminExcelFromPath(
      '/api/admin/customers/export',
      `blisskart-signin-login-data-${dateStamp}.xlsx`
    );
  }, [downloadAdminExcelFromPath]);

  const adminUpdateDistributorStatus = useCallback(
    async (
      distributor: DistributorRecord,
      updates: { status?: DistributorStatusType; rejectionReason?: string; discountPercent?: number }
    ) => {
      if (!adminToken) throw new Error('Store admin login required');
      const patchPayload: Record<string, unknown> = {
        distributorSnapshot: distributor,
      };
      if (updates.status !== undefined) {
        patchPayload.status = updates.status;
      }
      if (updates.rejectionReason !== undefined) {
        patchPayload.rejectionReason = updates.rejectionReason;
      }
      if (updates.discountPercent !== undefined) {
        patchPayload.discountPercent = updates.discountPercent;
      }
      const resp = await fetch(`/api/admin/distributors/${encodeURIComponent(distributor.uid)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(patchPayload),
      });
      if (resp.status === 401) {
        logoutAdmin();
        throw new Error('Admin session expired. Please sign in again.');
      }
      const data = (await resp.json().catch(() => ({}))) as {
        distributor?: DistributorRecord;
        error?: string;
      };
      if (!resp.ok || !data.distributor) {
        throw new Error(data.error || 'Failed to update distributor record.');
      }

      const updatedDist = data.distributor;
      if (isCloudAdmin) {
        const distRef = doc(db, 'distributors', updatedDist.uid);
        const fsPayload = buildFirestoreDistributorPayloadForSync(updatedDist);
        try {
          const existingSnap = await getDoc(distRef);
          if (existingSnap.exists()) {
            await updateDoc(distRef, {
              distributorCode: fsPayload.distributorCode,
              status: fsPayload.status,
              rejectionReason: fsPayload.rejectionReason,
              approvedBy: fsPayload.approvedBy,
              approvedAtIso: fsPayload.approvedAtIso,
              discountPercent: fsPayload.discountPercent,
              fullName: fsPayload.fullName,
              businessName: fsPayload.businessName,
              phone: fsPayload.phone,
              addressLine1: fsPayload.addressLine1,
              city: fsPayload.city,
              state: fsPayload.state,
              postalCode: fsPayload.postalCode,
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(distRef, {
              ...fsPayload,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `distributors/${updatedDist.uid}`);
        }
      }

      const nextMerged = mergeDistributorCollections(
        [updatedDist],
        mergeDistributorCollections(cloudDistributorsRef.current, serverDistributorsRef.current)
      );
      serverDistributorsRef.current = nextMerged;
      if (isCloudAdmin) {
        cloudDistributorsRef.current = nextMerged;
      }
      setAdminDistributors(nextMerged);
      setDistributorProfile((prev) =>
        prev && prev.uid === updatedDist.uid ? { ...prev, ...updatedDist } : prev
      );
      await refreshAdminDistributors();
    },
    [adminToken, isCloudAdmin, logoutAdmin, refreshAdminDistributors]
  );

  const adminFetchDistributorKycImages = useCallback(
    async (distributor: DistributorRecord) => {
      if (!adminToken) throw new Error('Store admin login required');

      const fetchOne = async (mediaId: string): Promise<string | null> => {
        if (!mediaId) return null;
        if (isCloudAdmin) {
          const cloudUri = await fetchDistributorKycMediaDataUrl(mediaId);
          if (cloudUri) return cloudUri;
        }
        try {
          const resp = await fetch(
            `/api/admin/distributors/${encodeURIComponent(distributor.uid)}/kyc/${encodeURIComponent(mediaId)}`,
            { headers: { Authorization: `Bearer ${adminToken}` } }
          );
          if (!resp.ok) return null;
          const payload = (await resp.json()) as { dataUrl?: string };
          return typeof payload.dataUrl === 'string' ? payload.dataUrl : null;
        } catch {
          return null;
        }
      };

      const [aadhaarFront, aadhaarBack, panCard] = await Promise.all([
        fetchOne(distributor.aadhaarFrontMediaId),
        fetchOne(distributor.aadhaarBackMediaId),
        fetchOne(distributor.panCardMediaId),
      ]);

      return { aadhaarFront, aadhaarBack, panCard };
    },
    [adminToken, isCloudAdmin]
  );

  const adminCreateCoupon = useCallback(
    async (input: {
      code: string;
      discountType: CouponDiscountType;
      discountValue: number;
      description?: string;
      isActive: boolean;
    }): Promise<CouponRecord> => {
      if (!adminToken) throw new Error('Store admin login required');
      const code = normalizeCouponCode(input.code);
      const resp = await fetch('/api/admin/coupons', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          code,
          discountType: input.discountType,
          discountValue: input.discountValue,
          description: (input.description || '').trim().slice(0, 120),
          isActive: Boolean(input.isActive),
        }),
      });
      if (resp.status === 401) {
        logoutAdmin();
        throw new Error('Admin session expired. Please sign in again.');
      }
      const data = (await resp.json().catch(() => ({}))) as {
        coupon?: CouponRecord;
        error?: string;
      };
      if (!resp.ok || !data.coupon) {
        throw new Error(data.error || 'Failed to create coupon code.');
      }
      const created = data.coupon;
      if (isCloudAdmin) {
        try {
          await setDoc(doc(db, 'coupons', created.code), {
            code: created.code,
            discountType: created.discountType,
            discountValue: created.discountValue,
            description: (created.description || '').slice(0, 120),
            isActive: created.isActive,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `coupons/${created.code}`);
        }
      }
      serverCouponsRef.current = mergeCouponCollections([created], serverCouponsRef.current);
      if (isCloudAdmin) {
        cloudCouponsRef.current = mergeCouponCollections([created], cloudCouponsRef.current);
      }
      setAdminCoupons(mergeCouponCollections(cloudCouponsRef.current, serverCouponsRef.current));
      return created;
    },
    [adminToken, isCloudAdmin, logoutAdmin]
  );

  const adminUpdateCoupon = useCallback(
    async (
      coupon: CouponRecord,
      updates: {
        discountType?: CouponDiscountType;
        discountValue?: number;
        description?: string;
        isActive?: boolean;
      }
    ): Promise<CouponRecord> => {
      if (!adminToken) throw new Error('Store admin login required');
      const code = normalizeCouponCode(coupon.code);
      const resp = await fetch(`/api/admin/coupons/${encodeURIComponent(code)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          ...updates,
          couponSnapshot: coupon,
        }),
      });
      if (resp.status === 401) {
        logoutAdmin();
        throw new Error('Admin session expired. Please sign in again.');
      }
      const data = (await resp.json().catch(() => ({}))) as {
        coupon?: CouponRecord;
        error?: string;
      };
      if (!resp.ok || !data.coupon) {
        throw new Error(data.error || 'Failed to update coupon code.');
      }
      const updated = data.coupon;
      if (isCloudAdmin) {
        const couponRef = doc(db, 'coupons', updated.code);
        try {
          const snap = await getDoc(couponRef);
          if (snap.exists()) {
            await updateDoc(couponRef, {
              discountType: updated.discountType,
              discountValue: updated.discountValue,
              description: (updated.description || '').slice(0, 120),
              isActive: updated.isActive,
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(couponRef, {
              code: updated.code,
              discountType: updated.discountType,
              discountValue: updated.discountValue,
              description: (updated.description || '').slice(0, 120),
              isActive: updated.isActive,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `coupons/${updated.code}`);
        }
      }
      serverCouponsRef.current = mergeCouponCollections([updated], serverCouponsRef.current);
      if (isCloudAdmin) {
        cloudCouponsRef.current = mergeCouponCollections([updated], cloudCouponsRef.current);
      }
      setAdminCoupons(mergeCouponCollections(cloudCouponsRef.current, serverCouponsRef.current));
      return updated;
    },
    [adminToken, isCloudAdmin, logoutAdmin]
  );

  const adminDeleteCoupon = useCallback(
    async (rawCode: string): Promise<void> => {
      if (!adminToken) throw new Error('Store admin login required');
      const code = normalizeCouponCode(rawCode);
      const resp = await fetch(`/api/admin/coupons/${encodeURIComponent(code)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (resp.status === 401) {
        logoutAdmin();
        throw new Error('Admin session expired. Please sign in again.');
      }
      if (!resp.ok) {
        const data = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || 'Failed to delete coupon code.');
      }
      if (isCloudAdmin) {
        try {
          await deleteDoc(doc(db, 'coupons', code));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `coupons/${code}`);
        }
      }
      serverCouponsRef.current = serverCouponsRef.current.filter((c) => c.code !== code);
      cloudCouponsRef.current = cloudCouponsRef.current.filter((c) => c.code !== code);
      setAdminCoupons((prev) => prev.filter((c) => c.code !== code));
    },
    [adminToken, isCloudAdmin, logoutAdmin]
  );

  const validateCouponCode = useCallback(
    async (
      rawCode: string,
      subtotal: number,
      items?: Array<{ productId: string; quantity: number; unitPrice?: number }>
    ): Promise<{ coupon: CouponRecord; discountAmount: number }> => {
      const code = normalizeCouponCode(rawCode);
      if (!isValidCouponCodeFormat(code)) {
        throw new Error('Enter a valid coupon code (2–32 letters, numbers, hyphens, or underscores).');
      }
      const resp = await fetch('/api/coupons/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, subtotal, items }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        valid?: boolean;
        coupon?: CouponRecord;
        discountAmount?: number;
        error?: string;
      };
      if (!resp.ok || !data.valid || !data.coupon) {
        throw new Error(data.error || 'Invalid or inactive coupon code.');
      }
      return {
        coupon: data.coupon,
        discountAmount: Math.max(0, roundCurrencyTwo(Number(data.discountAmount) || 0)),
      };
    },
    []
  );

  // --- Admin Offline Store Products & Credential Management ---

  const adminUpsertOfflineProduct = useCallback(
    async (product: OfflineProduct): Promise<OfflineProduct> => {
      if (!adminToken) throw new Error('Store admin login required');
      const resp = await fetch('/api/admin/offline/products', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(product),
      });
      if (resp.status === 401) {
        logoutAdmin();
        throw new Error('Admin session expired. Please sign in again.');
      }
      const data = (await resp.json().catch(() => ({}))) as {
        product?: OfflineProduct;
        products?: OfflineProduct[];
        error?: string;
      };
      if (!resp.ok || !data.product) {
        throw new Error(data.error || 'Failed to save offline store product.');
      }
      const saved = data.product;
      if (isCloudAdmin) {
        const ref = doc(db, 'offlineProducts', saved.id);
        const fsPayload = buildFirestoreOfflineProductPayload(saved);
        try {
          const existingSnap = await getDoc(ref);
          if (existingSnap.exists()) {
            await updateDoc(ref, {
              ...fsPayload,
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(ref, {
              ...fsPayload,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `offlineProducts/${saved.id}`);
        }

        // Keep Product ID identical on the matching online product in Firestore too
        const matchingOnline = cloudProductsRef.current.find((p) => p.id === saved.id);
        if (matchingOnline && matchingOnline.sku !== saved.sku) {
          try {
            await updateDoc(doc(db, 'products', saved.id), {
              sku: saved.sku,
              updatedAt: serverTimestamp(),
            });
            const nextOnlineList = cloudProductsRef.current.map((p) =>
              p.id === saved.id ? { ...p, sku: saved.sku } : p
            );
            cloudProductsRef.current = nextOnlineList;
            setProducts(nextOnlineList);
          } catch (err) {
            handleFirestoreError(err, OperationType.UPDATE, `products/${saved.id}`);
          }
        }
      }
      serverOfflineProductsRef.current = Array.isArray(data.products)
        ? data.products
        : mergeOfflineProductCollections([saved], serverOfflineProductsRef.current);
      if (isCloudAdmin) {
        cloudOfflineProductsRef.current = mergeOfflineProductCollections(
          [saved],
          cloudOfflineProductsRef.current
        );
      }
      setAdminOfflineProducts(
        mergeOfflineProductCollections(
          cloudOfflineProductsRef.current,
          serverOfflineProductsRef.current
        )
      );
      return saved;
    },
    [adminToken, isCloudAdmin, logoutAdmin]
  );

  const adminDeleteOfflineProduct = useCallback(
    async (productId: string): Promise<void> => {
      if (!adminToken) throw new Error('Store admin login required');
      const resp = await fetch(`/api/admin/offline/products/${encodeURIComponent(productId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (resp.status === 401) {
        logoutAdmin();
        throw new Error('Admin session expired. Please sign in again.');
      }
      if (!resp.ok) {
        const data = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || 'Failed to delete offline store product.');
      }
      if (isCloudAdmin) {
        try {
          await deleteDoc(doc(db, 'offlineProducts', productId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `offlineProducts/${productId}`);
        }
      }
      serverOfflineProductsRef.current = serverOfflineProductsRef.current.filter(
        (p) => p.id !== productId
      );
      cloudOfflineProductsRef.current = cloudOfflineProductsRef.current.filter(
        (p) => p.id !== productId
      );
      setAdminOfflineProducts((prev) => prev.filter((p) => p.id !== productId));
    },
    [adminToken, isCloudAdmin, logoutAdmin]
  );

  const adminUpdateOfflineAuth = useCallback(
    async (username: string, password: string): Promise<string> => {
      if (!adminToken) throw new Error('Store admin login required');
      const resp = await fetch('/api/admin/offline/auth', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      if (resp.status === 401) {
        logoutAdmin();
        throw new Error('Admin session expired. Please sign in again.');
      }
      const data = (await resp.json().catch(() => ({}))) as {
        username?: string;
        error?: string;
      };
      if (!resp.ok || !data.username) {
        throw new Error(data.error || 'Unable to update offline employee login.');
      }
      setOfflinePosAdminUsername(data.username);
      return data.username;
    },
    [adminToken, logoutAdmin]
  );

  // --- Separate Offline Store Employee Selling POS Actions ---

  const logoutOfflineCashier = useCallback(() => {
    setOfflinePosToken(null);
    setOfflinePosUsername(null);
  }, []);

  const loginOfflineCashier = useCallback(
    async (username: string, password: string): Promise<string> => {
      const resp = await fetch('/api/offline/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        token?: string;
        username?: string;
        error?: string;
      };
      if (!resp.ok || !data.token) {
        throw new Error(data.error || 'Invalid offline store username or password.');
      }
      const resolvedUser = data.username || username.trim();
      setOfflinePosToken(data.token);
      setOfflinePosUsername(resolvedUser);
      return resolvedUser;
    },
    []
  );

  const fetchOfflinePosProducts = useCallback(async (): Promise<OfflineProduct[]> => {
    if (!offlinePosToken) throw new Error('Offline store employee login required.');
    const resp = await fetch('/api/offline/products', {
      headers: { Authorization: `Bearer ${offlinePosToken}` },
      cache: 'no-store',
    });
    if (resp.status === 401) {
      logoutOfflineCashier();
      throw new Error('Offline POS session expired. Please sign in again.');
    }
    const data = (await resp.json().catch(() => ({}))) as {
      products?: OfflineProduct[];
      error?: string;
    };
    if (!resp.ok) {
      throw new Error(data.error || 'Unable to load offline store products.');
    }
    return Array.isArray(data.products) ? data.products : [];
  }, [logoutOfflineCashier, offlinePosToken]);

  const lookupOfflineProductByBarcode = useCallback(
    async (rawBarcode: string): Promise<OfflineProduct> => {
      if (!offlinePosToken) throw new Error('Offline store employee login required.');
      const code = normalizeBarcode(rawBarcode);
      if (!code || code.length < 2) {
        throw new Error('Scan or enter a valid barcode.');
      }
      const resp = await fetch(
        `/api/offline/products/barcode?code=${encodeURIComponent(code)}`,
        {
          headers: { Authorization: `Bearer ${offlinePosToken}` },
          cache: 'no-store',
        }
      );
      if (resp.status === 401) {
        logoutOfflineCashier();
        throw new Error('Offline POS session expired. Please sign in again.');
      }
      const data = (await resp.json().catch(() => ({}))) as {
        product?: OfflineProduct;
        error?: string;
      };
      if (!resp.ok || !data.product) {
        throw new Error(data.error || `No product matching barcode "${code}".`);
      }
      return data.product;
    },
    [logoutOfflineCashier, offlinePosToken]
  );

  const validateOfflineCouponCode = useCallback(
    async (
      rawCode: string,
      subtotal: number,
      items?: Array<{ productId: string; quantity: number; unitPrice?: number }>
    ): Promise<{ coupon: CouponRecord; discountAmount: number }> => {
      if (!offlinePosToken) throw new Error('Offline store employee login required.');
      const code = normalizeCouponCode(rawCode);
      if (!isValidCouponCodeFormat(code)) {
        throw new Error('Enter a valid coupon code.');
      }
      const resp = await fetch('/api/offline/coupons/validate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${offlinePosToken}`,
        },
        body: JSON.stringify({ code, subtotal, items }),
      });
      if (resp.status === 401) {
        logoutOfflineCashier();
        throw new Error('Offline POS session expired. Please sign in again.');
      }
      const data = (await resp.json().catch(() => ({}))) as {
        valid?: boolean;
        coupon?: CouponRecord;
        discountAmount?: number;
        error?: string;
      };
      if (!resp.ok || !data.valid || !data.coupon) {
        throw new Error(data.error || 'Coupon code is invalid or inactive.');
      }
      return {
        coupon: data.coupon,
        discountAmount: Math.max(0, roundCurrencyTwo(Number(data.discountAmount) || 0)),
      };
    },
    [logoutOfflineCashier, offlinePosToken]
  );

  const fetchOfflinePosOrders = useCallback(async (): Promise<OrderRecord[]> => {
    if (!offlinePosToken) throw new Error('Offline store employee login required.');
    const resp = await fetch('/api/offline/orders', {
      headers: { Authorization: `Bearer ${offlinePosToken}` },
      cache: 'no-store',
    });
    if (resp.status === 401) {
      logoutOfflineCashier();
      throw new Error('Offline POS session expired. Please sign in again.');
    }
    const data = (await resp.json().catch(() => ({}))) as {
      orders?: OrderRecord[];
      error?: string;
    };
    if (!resp.ok) {
      throw new Error(data.error || 'Unable to load offline bills.');
    }
    return Array.isArray(data.orders) ? data.orders : [];
  }, [logoutOfflineCashier, offlinePosToken]);

  const downloadOfflinePosOrdersExcel = useCallback(async (): Promise<void> => {
    if (!offlinePosToken) throw new Error('Offline store employee login required.');
    const resp = await fetch('/api/offline/orders/export', {
      headers: { Authorization: `Bearer ${offlinePosToken}` },
      cache: 'no-store',
    });
    if (resp.status === 401) {
      logoutOfflineCashier();
      throw new Error('Offline POS session expired. Please sign in again.');
    }
    if (!resp.ok) {
      const errData = (await resp.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData.error || 'Unable to export offline store bills.');
    }
    const blob = await resp.blob();
    const blobUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    anchor.href = blobUrl;
    anchor.download = `blisskart-offline-store-bills-${dateStamp}.xlsx`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 2500);
  }, [logoutOfflineCashier, offlinePosToken]);

  const createOfflinePosOrder = useCallback(
    async (input: {
      items: Array<{ productId: string; quantity: number }>;
      paymentMethod: 'cash';
      customerName?: string;
      customerPhone?: string;
      customerEmail?: string;
      couponCode?: string;
    }): Promise<{ order: OrderRecord; products: OfflineProduct[] }> => {
      if (!offlinePosToken) throw new Error('Offline store employee login required.');
      const resp = await fetch('/api/offline/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${offlinePosToken}`,
        },
        body: JSON.stringify(input),
      });
      if (resp.status === 401) {
        logoutOfflineCashier();
        throw new Error('Offline POS session expired. Please sign in again.');
      }
      const data = (await resp.json().catch(() => ({}))) as {
        order?: OrderRecord;
        products?: OfflineProduct[];
        error?: string;
      };
      if (!resp.ok || !data.order) {
        throw new Error(data.error || 'Unable to complete offline store bill.');
      }
      return {
        order: data.order,
        products: Array.isArray(data.products) ? data.products : [],
      };
    },
    [logoutOfflineCashier, offlinePosToken]
  );

  const createOfflineRazorpaySession = useCallback(
    async (input: {
      items: Array<{ productId: string; quantity: number }>;
      customerName?: string;
      customerPhone?: string;
      customerEmail?: string;
      couponCode?: string;
    }) => {
      if (!offlinePosToken) throw new Error('Offline store employee login required.');
      const resp = await fetch('/api/offline/payments/create-razorpay-order', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${offlinePosToken}`,
        },
        body: JSON.stringify(input),
      });
      if (resp.status === 401) {
        logoutOfflineCashier();
        throw new Error('Offline POS session expired. Please sign in again.');
      }
      const data = (await resp.json().catch(() => ({}))) as {
        razorpayOrderId?: string;
        razorpayKeyId?: string;
        amountPaise?: number;
        sessionPayload?: Record<string, unknown>;
        sessionSignature?: string;
        error?: string;
      };
      if (
        !resp.ok ||
        !data.razorpayOrderId ||
        !data.razorpayKeyId ||
        !data.sessionPayload ||
        !data.sessionSignature
      ) {
        throw new Error(data.error || 'Unable to initialize Razorpay payment.');
      }
      return {
        razorpayOrderId: data.razorpayOrderId,
        razorpayKeyId: data.razorpayKeyId,
        amountPaise: Number(data.amountPaise) || 0,
        sessionPayload: data.sessionPayload,
        sessionSignature: data.sessionSignature,
      };
    },
    [logoutOfflineCashier, offlinePosToken]
  );

  const verifyOfflineRazorpayPayment = useCallback(
    async (input: {
      sessionPayload: Record<string, unknown>;
      sessionSignature: string;
      razorpayPaymentId: string;
      razorpayOrderId: string;
      razorpaySignature: string;
    }): Promise<{ order: OrderRecord; products: OfflineProduct[] }> => {
      if (!offlinePosToken) throw new Error('Offline store employee login required.');
      const resp = await fetch('/api/offline/payments/verify-razorpay', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${offlinePosToken}`,
        },
        body: JSON.stringify(input),
      });
      if (resp.status === 401) {
        logoutOfflineCashier();
        throw new Error('Offline POS session expired. Please sign in again.');
      }
      const data = (await resp.json().catch(() => ({}))) as {
        order?: OrderRecord;
        products?: OfflineProduct[];
        error?: string;
      };
      if (!resp.ok || !data.order) {
        throw new Error(data.error || 'Unable to verify Razorpay payment.');
      }
      return {
        order: data.order,
        products: Array.isArray(data.products) ? data.products : [],
      };
    },
    [logoutOfflineCashier, offlinePosToken]
  );


  const cartCount = useMemo(() => cart.reduce((acc, item) => acc + item.quantity, 0), [cart]);
  const cartSubtotal = useMemo(
    () =>
      Math.round(cart.reduce((acc, item) => acc + item.product.price * item.quantity, 0) * 100) /
      100,
    [cart]
  );

  const value = useMemo<StoreContextValue>(
    () => ({
      authReady,
      user,
      isAdmin,
      isCloudAdmin,
      cloudAdminEmail,
      cloudCatalogActive,
      cloudSyncBusy,
      connectCloudAdmin,
      syncLocalCatalogToCloud,
      adminSavePaymentConfig,
      adminUsername,
      adminSetupRequired,
      adminEnvConfigured,
      adminBackendUnavailable,
      adminStatusLoading,
      adminOrders,
      adminOrdersLoading,
      adminCustomers,
      adminLoginEvents,
      adminCustomersLoading,
      userProfile,
      categories,
      subcategories,
      products,
      productsLoading,
      cart,
      cartCount,
      cartSubtotal,
      orders,
      ordersLoading,
      authError,
      clearAuthError,
      signInWithGoogle,
      loginWithEmail,
      registerWithEmail,
      requestPasswordReset,
      verifyResetCode,
      confirmResetPassword,
      verifyEmailActionCode,
      resendVerificationEmail,
      logout,
      refreshAdminStatus,
      setupAdminCredentials,
      loginAdmin,
      loginAdminWithGoogle,
      logoutAdmin,
      refreshAdminOrders,
      refreshAdminCustomers,
      addToCart,
      updateCartQuantity,
      removeFromCart,
      clearCart,
      saveUserProfile,
      refreshOrders,
      createOrderInFirestore,
      createGuestOrder,
      cancelCustomerOrder,
      adminUpsertProduct,
      adminUploadProductImage,
      adminDeleteProduct,
      adminClearAllProducts,
      adminAddCategory,
      adminDeleteCategory,
      adminAddSubcategory,
      adminDeleteSubcategory,
      adminUpdateOrder,
      adminClearAllOrders,
      adminDownloadOrdersExcel,
      adminDownloadOfflineOrdersExcel,
      adminDownloadCustomersExcel,
      paymentQrConfig,
      storeOffers,
      adminSetStoreOffers,
      paymentGatewayConfig,
      refreshPaymentConfig,
      distributorProfile,
      distributorToken,
      isDistributor,
      adminDistributors,
      adminDistributorsLoading,
      refreshAdminDistributors,
      distributorSignUpWithKyc,
      distributorLogin,
      distributorLogout,
      refreshDistributorProfile,
      adminUpdateDistributorStatus,
      adminFetchDistributorKycImages,
      adminCoupons,
      adminCouponsLoading,
      refreshAdminCoupons,
      adminCreateCoupon,
      adminUpdateCoupon,
      adminDeleteCoupon,
      validateCouponCode,
      adminOfflineProducts,
      adminOfflineProductsLoading,
      refreshAdminOfflineProducts,
      adminUpsertOfflineProduct,
      adminDeleteOfflineProduct,
      offlinePosAdminUsername,
      offlinePosManagedByEnv,
      refreshAdminOfflineAuth,
      adminUpdateOfflineAuth,
      offlinePosToken,
      offlinePosUsername,
      isOfflineCashier,
      loginOfflineCashier,
      logoutOfflineCashier,
      fetchOfflinePosProducts,
      lookupOfflineProductByBarcode,
      validateOfflineCouponCode,
      fetchOfflinePosOrders,
      downloadOfflinePosOrdersExcel,
      createOfflinePosOrder,
      createOfflineRazorpaySession,
      verifyOfflineRazorpayPayment,
    }),
    [
      authReady,
      user,
      isAdmin,
      isCloudAdmin,
      cloudAdminEmail,
      cloudCatalogActive,
      cloudSyncBusy,
      connectCloudAdmin,
      syncLocalCatalogToCloud,
      adminSavePaymentConfig,
      adminUsername,
      adminSetupRequired,
      adminEnvConfigured,
      adminBackendUnavailable,
      adminStatusLoading,
      adminOrders,
      adminOrdersLoading,
      adminCustomers,
      adminLoginEvents,
      adminCustomersLoading,
      userProfile,
      categories,
      subcategories,
      products,
      productsLoading,
      cart,
      cartCount,
      cartSubtotal,
      orders,
      ordersLoading,
      authError,
      clearAuthError,
      signInWithGoogle,
      loginWithEmail,
      registerWithEmail,
      requestPasswordReset,
      verifyResetCode,
      confirmResetPassword,
      verifyEmailActionCode,
      resendVerificationEmail,
      logout,
      refreshAdminStatus,
      setupAdminCredentials,
      loginAdmin,
      loginAdminWithGoogle,
      logoutAdmin,
      refreshAdminOrders,
      refreshAdminCustomers,
      addToCart,
      updateCartQuantity,
      removeFromCart,
      clearCart,
      saveUserProfile,
      refreshOrders,
      createOrderInFirestore,
      createGuestOrder,
      cancelCustomerOrder,
      adminUpsertProduct,
      adminUploadProductImage,
      adminDeleteProduct,
      adminClearAllProducts,
      adminAddCategory,
      adminDeleteCategory,
      adminAddSubcategory,
      adminDeleteSubcategory,
      adminUpdateOrder,
      adminClearAllOrders,
      adminDownloadOrdersExcel,
      adminDownloadOfflineOrdersExcel,
      adminDownloadCustomersExcel,
      paymentQrConfig,
      storeOffers,
      adminSetStoreOffers,
      paymentGatewayConfig,
      refreshPaymentConfig,
      distributorProfile,
      distributorToken,
      isDistributor,
      adminDistributors,
      adminDistributorsLoading,
      refreshAdminDistributors,
      distributorSignUpWithKyc,
      distributorLogin,
      distributorLogout,
      refreshDistributorProfile,
      adminUpdateDistributorStatus,
      adminFetchDistributorKycImages,
      adminCoupons,
      adminCouponsLoading,
      refreshAdminCoupons,
      adminCreateCoupon,
      adminUpdateCoupon,
      adminDeleteCoupon,
      validateCouponCode,
      adminOfflineProducts,
      adminOfflineProductsLoading,
      refreshAdminOfflineProducts,
      adminUpsertOfflineProduct,
      adminDeleteOfflineProduct,
      offlinePosAdminUsername,
      offlinePosManagedByEnv,
      refreshAdminOfflineAuth,
      adminUpdateOfflineAuth,
      offlinePosToken,
      offlinePosUsername,
      isOfflineCashier,
      loginOfflineCashier,
      logoutOfflineCashier,
      fetchOfflinePosProducts,
      lookupOfflineProductByBarcode,
      validateOfflineCouponCode,
      fetchOfflinePosOrders,
      downloadOfflinePosOrdersExcel,
      createOfflinePosOrder,
      createOfflineRazorpaySession,
      verifyOfflineRazorpayPayment,
    ]
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
