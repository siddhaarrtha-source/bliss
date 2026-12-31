export type ProductCategory = string;
export type SubcategoryMap = Record<string, string[]>;

export const PRODUCT_CATEGORIES: string[] = [];

export const MAX_BAG_QUANTITY = 5;

export type CurrencyCode = 'INR' | 'USD';

export type SalesChannelType = 'website' | 'offline';

export type PaymentMethodType =
  | 'upi_qr'
  | 'razorpay'
  | 'stripe'
  | 'sandbox_upi'
  | 'sandbox_card'
  | 'cash'
  | 'card';

export interface PaymentQrConfig {
  enabled: boolean;
  qrImageUrl: string;
  upiId: string;
  merchantName: string;
  instructions: string;
  updatedAt?: string;
}

export type PaymentStatusType = 'verified' | 'pending_verification' | 'failed' | 'refunded';

export type DeliveryStatusType =
  | 'order_placed'
  | 'packed'
  | 'shipped'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled';

export type StockStatusType = 'in_stock' | 'out_of_stock' | 'unlimited' | 'upcoming';

export function normalizeStockStatus(raw: unknown): StockStatusType {
  if (raw === 'unlimited' || raw === 'out_of_stock' || raw === 'upcoming') {
    return raw;
  }
  return 'in_stock';
}

export const MAX_PRODUCT_IMAGES = 4;

export function normalizeProductImageUrls(
  primaryUrl?: unknown,
  extraUrls?: unknown
): string[] {
  const result: string[] = [];
  const pushUrl = (raw: unknown) => {
    if (typeof raw !== 'string') return;
    const trimmed = raw.trim().slice(0, 1500);
    if (!trimmed) return;
    if (result.includes(trimmed)) return;
    if (result.length < MAX_PRODUCT_IMAGES) {
      result.push(trimmed);
    }
  };
  if (Array.isArray(extraUrls)) {
    for (const item of extraUrls) {
      pushUrl(item);
    }
  }
  pushUrl(primaryUrl);
  // Ensure primaryUrl (if valid) leads when it wasn't explicitly first
  const cleanPrimary = typeof primaryUrl === 'string' ? primaryUrl.trim().slice(0, 1500) : '';
  if (cleanPrimary && result[0] !== cleanPrimary) {
    const without = result.filter((u) => u !== cleanPrimary);
    return [cleanPrimary, ...without].slice(0, MAX_PRODUCT_IMAGES);
  }
  return result.slice(0, MAX_PRODUCT_IMAGES);
}

export function getProductImageList(product: {
  imageUrl?: string;
  imageUrls?: string[];
}): string[] {
  return normalizeProductImageUrls(product.imageUrl, product.imageUrls);
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  category: ProductCategory;
  subcategory?: string;
  origin: string;
  description: string;
  longDescription?: string;
  keyBenefits?: string;
  whyChoose?: string;
  howToUse?: string;
  productDetails?: string;
  unitLabel: string;
  certifications: string;
  price: number;
  stock: number;
  stockStatus?: StockStatusType;
  imageUrl: string;
  imageUrls?: string[];
  isActive: boolean;
}

export interface OfflineProduct {
  id: string;
  sku: string;
  barcode: string;
  name: string;
  category: ProductCategory;
  unitLabel: string;
  price: number;
  stock: number;
  stockStatus?: StockStatusType;
  imageUrl: string;
  imageUrls?: string[];
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export function getEffectiveStockStatus(
  product: Pick<Product, 'stock' | 'stockStatus'>
): StockStatusType {
  if (product.stockStatus === 'unlimited') return 'unlimited';
  if (product.stockStatus === 'upcoming') return 'upcoming';
  if (product.stockStatus === 'out_of_stock' || product.stock <= 0) return 'out_of_stock';
  return 'in_stock';
}

export function isProductAvailable(product: Pick<Product, 'stock' | 'stockStatus'>): boolean {
  const status = getEffectiveStockStatus(product);
  return status === 'in_stock' || status === 'unlimited';
}

export function getUnavailableStockLabel(product: Pick<Product, 'stock' | 'stockStatus'>): string {
  return getEffectiveStockStatus(product) === 'upcoming' ? 'Upcoming' : 'Out of Stock';
}

export function getMaxAddableQuantity(
  product: Pick<Product, 'stock' | 'stockStatus'>,
  maxPerOrder = MAX_BAG_QUANTITY
): number {
  const status = getEffectiveStockStatus(product);
  if (status === 'out_of_stock' || status === 'upcoming') return 0;
  if (status === 'unlimited') return maxPerOrder;
  return Math.min(maxPerOrder, Math.max(1, product.stock));
}

export const PRODUCT_DESCRIPTION_SECTIONS = [
  { key: 'longDescription', label: 'Product Long Description' },
  { key: 'keyBenefits', label: 'Key Benefits' },
  { key: 'whyChoose', label: 'Why Choose' },
  { key: 'howToUse', label: 'How to Use' },
  { key: 'productDetails', label: 'Product Details' },
] as const;

export type ProductDescriptionSectionKey = (typeof PRODUCT_DESCRIPTION_SECTIONS)[number]['key'];

export interface ShippingAddress {
  line1: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}

export interface OrderItem {
  productId: string;
  sku: string;
  name: string;
  unitLabel: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface PaymentVerification {
  transactionRef: string;
  gateway: string;
  verifiedByServer: boolean;
  verificationDigest: string;
  verifiedAtIso: string;
}

export interface TrackingEvent {
  status: string;
  location: string;
  note: string;
  timestampIso: string;
}

export interface OrderRecord {
  id: string;
  orderNumber: string;
  invoiceNumber: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  shippingAddress: ShippingAddress;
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
  currency: CurrencyCode;
  salesChannel?: SalesChannelType;
  offlineCashier?: string;
  paymentMethod: PaymentMethodType;
  paymentStatus: PaymentStatusType;
  paymentVerification: PaymentVerification;
  deliveryStatus: DeliveryStatusType;
  trackingNumber: string;
  carrier: string;
  estimatedDelivery: string;
  trackingEvents: TrackingEvent[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  phone: string;
  addressLine1: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}

export interface CustomerAccountRecord {
  id: string;
  customerNumber: string;
  uid: string;
  displayName: string;
  email: string;
  phone: string;
  addressLine1: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  authProvider: string;
  emailVerified: boolean;
  registeredAt: string;
  lastLoginAt: string;
  loginCount: number;
  totalOrders?: number;
  totalSpent?: number;
}

export interface LoginAuditRecord {
  id: string;
  entryNumber: string;
  accountType: 'Customer' | 'Admin';
  eventType: 'Sign Up' | 'Login' | 'Admin Setup' | 'Admin Login' | 'Profile Updated';
  userIdentifier: string;
  name: string;
  email: string;
  phone: string;
  authMethod: string;
  emailVerified: string;
  timestampIso: string;
}

export type DistributorStatusType = 'pending' | 'approved' | 'rejected' | 'suspended';
export type DistributorKycDocType = 'aadhaar_front' | 'aadhaar_back' | 'pan_card';

export interface DistributorRecord {
  uid: string;
  distributorCode: string;
  fullName: string;
  businessName: string;
  email: string;
  phone: string;
  addressLine1: string;
  city: string;
  state: string;
  postalCode: string;
  aadhaarNumber: string;
  panNumber: string;
  aadhaarFrontMediaId: string;
  aadhaarBackMediaId: string;
  panCardMediaId: string;
  status: DistributorStatusType;
  rejectionReason: string;
  approvedBy: string;
  approvedAtIso: string;
  discountPercent?: number;
  createdAt?: string;
  updatedAt?: string;
}

export function maskAadhaarNumber(aadhaar: string): string {
  const digits = (aadhaar || '').replace(/\D/g, '');
  if (digits.length < 4) return 'XXXX XXXX XXXX';
  return `XXXX XXXX ${digits.slice(-4)}`;
}

export function maskPanNumber(pan: string): string {
  const clean = (pan || '').trim().toUpperCase();
  if (clean.length !== 10) return clean || '—';
  return `${clean.slice(0, 2)}XXXX${clean.slice(6)}`;
}

export type CouponDiscountType = 'fixed' | 'percent' | 'bogo';

export interface CouponLineItemInput {
  unitPrice?: number;
  quantity?: number;
}

export interface CouponRecord {
  code: string;
  discountType: CouponDiscountType;
  discountValue: number;
  description?: string;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export const FREE_SHIPPING_THRESHOLD_INR = 999;
export const FLAT_SHIPPING_FEE_INR = 79;
export const GST_RATE = 0;
export const MAX_DISTRIBUTOR_DISCOUNT_PERCENT = 90;
export const MAX_COUPON_PERCENT = 90;
export const MAX_COUPON_FIXED_AMOUNT = 50000;
export const BOGO_MIN_ITEMS_REQUIRED = 2;
export const STOREWIDE_BOGO_CODE = 'OFFER1PLUS1';

export interface StoreOffersConfig {
  bogoActive: boolean;
  updatedAt?: string;
}

export function normalizeStoreOffersConfig(
  raw?: Partial<StoreOffersConfig> | null
): StoreOffersConfig {
  const updatedAt =
    typeof raw?.updatedAt === 'string' && raw.updatedAt.trim().length > 0
      ? raw.updatedAt.trim()
      : undefined;
  return {
    bogoActive: Boolean(raw?.bogoActive),
    ...(updatedAt ? { updatedAt } : {}),
  };
}

export function isStorewideBogoCode(code?: string | null): boolean {
  return normalizeCouponCode(code) === STOREWIDE_BOGO_CODE;
}

export function roundCurrencyTwo(amount: number): number {
  return Math.round((Number.isFinite(amount) ? amount : 0) * 100) / 100;
}

export function normalizeCouponCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .slice(0, 32);
}

export function isValidCouponCodeFormat(code: string): boolean {
  return /^[A-Z0-9_-]{2,32}$/.test(code);
}

export function normalizeCouponDiscountType(raw: unknown): CouponDiscountType {
  if (raw === 'fixed' || raw === 'percent' || raw === 'bogo') return raw;
  return 'percent';
}

export function normalizeBarcode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\r\n\t]+/g, '').trim().slice(0, 80);
}

export function isValidBarcodeFormat(code: string): boolean {
  return /^[A-Za-z0-9._:/+-]{2,80}$/.test(code);
}

export function syncOnlineProductToOfflineProduct(
  online: Product,
  existingOffline: OfflineProduct | undefined,
  existingBarcodes?: Set<string>,
  nowIso = new Date().toISOString()
): OfflineProduct {
  const existingBarcode = existingOffline ? normalizeBarcode(existingOffline.barcode) : '';
  const barcode =
    existingBarcode && isValidBarcodeFormat(existingBarcode) ? existingBarcode : '';
  if (barcode && existingBarcodes) {
    existingBarcodes.add(barcode.toLowerCase());
  }

  const imageUrls = normalizeProductImageUrls(online.imageUrl, online.imageUrls);
  const stockStatus = getEffectiveStockStatus(online);
  const stock =
    stockStatus === 'out_of_stock' || stockStatus === 'upcoming'
      ? 0
      : Math.min(100000, Math.max(0, Math.round(Number(online.stock) || 0)));

  return {
    id: online.id,
    sku:
      String(online.sku || '01')
        .toUpperCase()
        .replace(/[^A-Z0-9-]/g, '')
        .slice(0, 32) || '01',
    barcode,
    name: String(online.name || '').trim().slice(0, 120),
    category: String(online.category || '').trim().slice(0, 80) || 'Offline Store',
    unitLabel: String(online.unitLabel || '').trim().slice(0, 40) || 'Standard Pack',
    price: Math.min(50000, Math.max(1, roundCurrencyTwo(Number(online.price) || 1))),
    stock,
    stockStatus,
    imageUrl: imageUrls[0] || '',
    imageUrls,
    isActive: Boolean(online.isActive),
    createdAt: existingOffline?.createdAt || nowIso,
    updatedAt: nowIso,
  };
}

export function normalizeCouponDiscountValue(
  discountType: CouponDiscountType,
  raw: unknown
): number {
  if (discountType === 'bogo') return 0;
  const num =
    typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : 0;
  if (!Number.isFinite(num) || num <= 0) return 0;
  const maxVal = discountType === 'percent' ? MAX_COUPON_PERCENT : MAX_COUPON_FIXED_AMOUNT;
  return Math.min(maxVal, roundCurrencyTwo(num));
}

export function isCouponOfferConfigured(
  coupon: Pick<CouponRecord, 'discountType' | 'discountValue'> | null | undefined
): boolean {
  if (!coupon) return false;
  if (coupon.discountType === 'bogo') return true;
  return normalizeCouponDiscountValue(coupon.discountType, coupon.discountValue) > 0;
}

export function countCouponEligibleUnits(items?: readonly CouponLineItemInput[]): number {
  if (!Array.isArray(items) || items.length === 0) return 0;
  let total = 0;
  for (const item of items) {
    const qty = Math.max(0, Math.floor(Number(item?.quantity) || 0));
    total += qty;
  }
  return total;
}

export function calculateBogoDiscount(items?: readonly CouponLineItemInput[]): number {
  if (!Array.isArray(items) || items.length === 0) return 0;
  const unitPrices: number[] = [];
  for (const item of items) {
    const qty = Math.min(1000, Math.max(0, Math.floor(Number(item?.quantity) || 0)));
    const price = Math.max(0, roundCurrencyTwo(Number(item?.unitPrice) || 0));
    if (qty <= 0 || price <= 0) continue;
    for (let i = 0; i < qty; i += 1) {
      unitPrices.push(price);
    }
  }
  if (unitPrices.length < BOGO_MIN_ITEMS_REQUIRED) return 0;
  unitPrices.sort((a, b) => a - b);
  const freeUnitCount = Math.floor(unitPrices.length / 2);
  let discount = 0;
  for (let i = 0; i < freeUnitCount; i += 1) {
    discount = roundCurrencyTwo(discount + unitPrices[i]);
  }
  return Math.max(0, discount);
}

export function formatCouponOfferLabel(
  discountType?: CouponDiscountType,
  discountValue?: number
): string {
  if (discountType === 'bogo') {
    return '1+1 Offer (Min 2 products)';
  }
  if (discountType === 'percent' && discountValue && discountValue > 0) {
    return `${discountValue}% off products`;
  }
  if (discountType === 'fixed' && discountValue && discountValue > 0) {
    return `₹${roundCurrencyTwo(discountValue).toLocaleString('en-IN')} off total`;
  }
  return 'Offer';
}

export function normalizeDistributorDiscountPercent(raw: unknown): number {
  const num =
    typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : 0;
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.min(MAX_DISTRIBUTOR_DISCOUNT_PERCENT, Math.round(num * 100) / 100);
}

export function calculateCouponDiscount(
  subtotalRaw: number,
  coupon: Pick<CouponRecord, 'discountType' | 'discountValue' | 'isActive'> | null | undefined,
  maxDeductionRaw?: number,
  items?: readonly CouponLineItemInput[]
): number {
  if (!coupon || !coupon.isActive) return 0;
  const subtotal = Math.max(0, roundCurrencyTwo(subtotalRaw));
  if (subtotal <= 0) return 0;

  let discount = 0;
  if (coupon.discountType === 'bogo') {
    if (countCouponEligibleUnits(items) < BOGO_MIN_ITEMS_REQUIRED) {
      return 0;
    }
    discount = Math.min(subtotal, calculateBogoDiscount(items));
  } else {
    const val = normalizeCouponDiscountValue(coupon.discountType, coupon.discountValue);
    if (val <= 0) return 0;
    discount =
      coupon.discountType === 'percent'
        ? roundCurrencyTwo((subtotal * val) / 100)
        : roundCurrencyTwo(val);
  }

  if (maxDeductionRaw !== undefined && Number.isFinite(maxDeductionRaw)) {
    discount = Math.min(discount, Math.max(0, roundCurrencyTwo(maxDeductionRaw)));
  }
  return Math.max(0, roundCurrencyTwo(discount));
}

export function computeOrderTotals(
  subtotalRaw: number,
  rawDiscountPercent?: unknown,
  coupon?: Pick<CouponRecord, 'code' | 'discountType' | 'discountValue' | 'isActive'> | null,
  items?: readonly CouponLineItemInput[],
  storeBogoActive = false
): {
  subtotal: number;
  taxAmount: number;
  shippingFee: number;
  overallBeforeDiscount: number;
  discountPercent: number;
  discountAmount: number;
  couponCode: string;
  couponDiscountType?: CouponDiscountType;
  couponDiscountValue: number;
  couponDiscountAmount: number;
  storeBogoApplied: boolean;
  totalAmount: number;
} {
  const subtotal = Math.max(0, roundCurrencyTwo(subtotalRaw));
  const taxAmount = roundCurrencyTwo(subtotal * GST_RATE);
  const shippingFee =
    subtotal === 0 ? 0 : subtotal >= FREE_SHIPPING_THRESHOLD_INR ? 0 : FLAT_SHIPPING_FEE_INR;
  const overallBeforeDiscount = roundCurrencyTwo(subtotal + taxAmount + shippingFee);
  const discountPercent = normalizeDistributorDiscountPercent(rawDiscountPercent);
  const discountAmount =
    discountPercent > 0 && overallBeforeDiscount > 0
      ? roundCurrencyTwo((overallBeforeDiscount * discountPercent) / 100)
      : 0;

  const remainingAfterDistributor = Math.max(
    0,
    roundCurrencyTwo(overallBeforeDiscount - discountAmount - (overallBeforeDiscount > 0 ? 1 : 0))
  );
  const hasActiveCoupon = Boolean(
    coupon &&
      coupon.isActive &&
      isValidCouponCodeFormat(normalizeCouponCode(coupon.code)) &&
      isCouponOfferConfigured(coupon)
  );
  const manualCouponDiscountAmount = hasActiveCoupon
    ? calculateCouponDiscount(subtotal, coupon, remainingAfterDistributor, items)
    : 0;

  const storeBogoRaw =
    storeBogoActive && subtotal > 0 && countCouponEligibleUnits(items) >= BOGO_MIN_ITEMS_REQUIRED
      ? Math.min(subtotal, calculateBogoDiscount(items), remainingAfterDistributor)
      : 0;
  const storeBogoDiscountAmount = Math.max(0, roundCurrencyTwo(storeBogoRaw));
  const useStoreBogo =
    storeBogoDiscountAmount > 0 && storeBogoDiscountAmount >= manualCouponDiscountAmount;

  const couponDiscountAmount = useStoreBogo
    ? storeBogoDiscountAmount
    : manualCouponDiscountAmount;
  const couponCode = useStoreBogo
    ? STOREWIDE_BOGO_CODE
    : hasActiveCoupon && couponDiscountAmount > 0
      ? normalizeCouponCode(coupon!.code)
      : '';
  const couponDiscountType = useStoreBogo
    ? ('bogo' as const)
    : hasActiveCoupon && couponDiscountAmount > 0
      ? coupon!.discountType
      : undefined;
  const couponDiscountValue = useStoreBogo
    ? 0
    : hasActiveCoupon && couponDiscountAmount > 0
      ? normalizeCouponDiscountValue(coupon!.discountType, coupon!.discountValue)
      : 0;

  const totalAmount =
    overallBeforeDiscount <= 0
      ? 0
      : Math.max(
          1,
          roundCurrencyTwo(overallBeforeDiscount - discountAmount - couponDiscountAmount)
        );
  return {
    subtotal,
    taxAmount,
    shippingFee,
    overallBeforeDiscount,
    discountPercent,
    discountAmount,
    couponCode,
    couponDiscountType,
    couponDiscountValue,
    couponDiscountAmount,
    storeBogoApplied: useStoreBogo,
    totalAmount,
  };
}

export function computeOfflineOrderTotals(
  subtotalRaw: number,
  coupon?: Pick<CouponRecord, 'code' | 'discountType' | 'discountValue' | 'isActive'> | null,
  items?: readonly CouponLineItemInput[],
  storeBogoActive = false
): {
  subtotal: number;
  taxAmount: number;
  shippingFee: number;
  overallBeforeDiscount: number;
  couponCode: string;
  couponDiscountType?: CouponDiscountType;
  couponDiscountValue: number;
  couponDiscountAmount: number;
  storeBogoApplied: boolean;
  totalAmount: number;
} {
  const subtotal = Math.max(0, roundCurrencyTwo(subtotalRaw));
  const taxAmount = roundCurrencyTwo(subtotal * GST_RATE);
  const shippingFee = 0;
  const overallBeforeDiscount = roundCurrencyTwo(subtotal + taxAmount);

  const remainingAfterFloor = Math.max(
    0,
    roundCurrencyTwo(overallBeforeDiscount - (overallBeforeDiscount > 0 ? 1 : 0))
  );
  const hasActiveCoupon = Boolean(
    coupon &&
      coupon.isActive &&
      isValidCouponCodeFormat(normalizeCouponCode(coupon.code)) &&
      isCouponOfferConfigured(coupon)
  );
  const manualCouponDiscountAmount = hasActiveCoupon
    ? calculateCouponDiscount(subtotal, coupon, remainingAfterFloor, items)
    : 0;

  const storeBogoRaw =
    storeBogoActive && subtotal > 0 && countCouponEligibleUnits(items) >= BOGO_MIN_ITEMS_REQUIRED
      ? Math.min(subtotal, calculateBogoDiscount(items), remainingAfterFloor)
      : 0;
  const storeBogoDiscountAmount = Math.max(0, roundCurrencyTwo(storeBogoRaw));
  const useStoreBogo =
    storeBogoDiscountAmount > 0 && storeBogoDiscountAmount >= manualCouponDiscountAmount;

  const couponDiscountAmount = useStoreBogo
    ? storeBogoDiscountAmount
    : manualCouponDiscountAmount;
  const couponCode = useStoreBogo
    ? STOREWIDE_BOGO_CODE
    : hasActiveCoupon && couponDiscountAmount > 0
      ? normalizeCouponCode(coupon!.code)
      : '';
  const couponDiscountType = useStoreBogo
    ? ('bogo' as const)
    : hasActiveCoupon && couponDiscountAmount > 0
      ? coupon!.discountType
      : undefined;
  const couponDiscountValue = useStoreBogo
    ? 0
    : hasActiveCoupon && couponDiscountAmount > 0
      ? normalizeCouponDiscountValue(coupon!.discountType, coupon!.discountValue)
      : 0;

  const totalAmount =
    overallBeforeDiscount <= 0
      ? 0
      : Math.max(1, roundCurrencyTwo(overallBeforeDiscount - couponDiscountAmount));

  return {
    subtotal,
    taxAmount,
    shippingFee,
    overallBeforeDiscount,
    couponCode,
    couponDiscountType,
    couponDiscountValue,
    couponDiscountAmount,
    storeBogoApplied: useStoreBogo,
    totalAmount,
  };
}

export const DELIVERY_STEPS: { key: DeliveryStatusType; label: string; description: string }[] = [
  {
    key: 'order_placed',
    label: 'Order Placed',
    description: 'Payment verified & order confirmed',
  },
  {
    key: 'packed',
    label: 'Packed',
    description: 'Packed safely for dispatch',
  },
  {
    key: 'shipped',
    label: 'Shipped',
    description: 'Dispatched via courier partner',
  },
  {
    key: 'out_for_delivery',
    label: 'Out for Delivery',
    description: 'With local delivery partner',
  },
  {
    key: 'delivered',
    label: 'Delivered',
    description: 'Handed over to recipient',
  },
];

export const DEFAULT_ORGANIC_CATALOG: Product[] = [];

export function formatCurrency(amount: number, currency: CurrencyCode = 'INR'): string {
  if (currency === 'USD') {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount);
  }
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(amount);
}
