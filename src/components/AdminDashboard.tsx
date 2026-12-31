import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Barcode,
  Briefcase,
  CheckCircle2,
  Clock,
  Cloud,
  CloudOff,
  ExternalLink,
  Eye,
  EyeOff,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Gift,
  KeyRound,
  Lock,
  LogOut,
  Percent,
  Plus,
  RefreshCw,
  ScanBarcode,
  Search,
  ShieldCheck,
  Store,
  Table2,
  Tag,
  Trash2,
  Truck,
  Upload,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { exportDistributorsSheetWithKycImages } from '../lib/distributorSheetExport';
import { getProductPath } from '../lib/routes';
import {
  BOGO_MIN_ITEMS_REQUIRED,
  formatCouponOfferLabel,
  formatCurrency,
  getEffectiveStockStatus,
  getProductImageList,
  isStorewideBogoCode,
  isValidBarcodeFormat,
  maskAadhaarNumber,
  maskPanNumber,
  MAX_COUPON_FIXED_AMOUNT,
  MAX_COUPON_PERCENT,
  MAX_DISTRIBUTOR_DISCOUNT_PERCENT,
  MAX_PRODUCT_IMAGES,
  normalizeBarcode,
  normalizeCouponCode,
  normalizeDistributorDiscountPercent,
  normalizeProductImageUrls,
  type CouponDiscountType,
  type CouponRecord,
  type DeliveryStatusType,
  type DistributorRecord,
  type DistributorStatusType,
  type OfflineProduct,
  type OrderRecord,
  type PaymentStatusType,
  type Product,
  type ProductCategory,
  type StockStatusType,
} from '../shared/catalog';
import { ProductVisual } from './ProductVisual';

interface AdminDashboardProps {
  onOpenInvoice: (order: OrderRecord) => void;
  onOpenOfflinePos?: () => void;
}

const MAX_IMAGE_SIZE_MB = 5;
const MAX_IMAGE_SIZE_BYTES = MAX_IMAGE_SIZE_MB * 1024 * 1024;

function getNextProductId(online: Product[], offline: OfflineProduct[] = []): string {
  let maxNum = 0;
  for (const item of [...online, ...offline]) {
    const trimmed = (item.sku || '').trim();
    if (/^\d+$/.test(trimmed)) {
      const parsed = Number.parseInt(trimmed, 10);
      if (parsed > maxNum) {
        maxNum = parsed;
      }
    }
  }
  const combinedCount = new Set([
    ...online.map((p) => p.id),
    ...offline.map((p) => p.id),
  ]).size;
  const next = maxNum > 0 ? maxNum + 1 : combinedCount + 1;
  return String(next).padStart(2, '0');
}

function formatActionError(err: unknown, fallback: string): string {
  if (!(err instanceof Error)) return fallback;
  const raw = err.message.trim();
  if (raw.startsWith('{') && raw.endsWith('}')) {
    try {
      const parsed = JSON.parse(raw) as { error?: string; path?: string };
      if (parsed.error) {
        return `Cloud sync error (${parsed.path || 'catalog'}): ${parsed.error}`;
      }
    } catch {
      // Fall through to raw message
    }
  }
  return raw || fallback;
}

export function AdminDashboard({ onOpenInvoice, onOpenOfflinePos }: AdminDashboardProps) {
  const {
    isAdmin,
    isCloudAdmin,
    cloudAdminEmail,
    cloudCatalogActive,
    cloudSyncBusy,
    connectCloudAdmin,
    syncLocalCatalogToCloud,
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
    categories,
    subcategories,
    products,
    loginAdmin,
    loginAdminWithGoogle,
    setupAdminCredentials,
    logoutAdmin,
    refreshAdminOrders,
    refreshAdminCustomers,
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
    adminDistributors,
    adminDistributorsLoading,
    refreshAdminDistributors,
    adminUpdateDistributorStatus,
    adminFetchDistributorKycImages,
    adminCoupons,
    adminCouponsLoading,
    refreshAdminCoupons,
    adminCreateCoupon,
    adminUpdateCoupon,
    adminDeleteCoupon,
    storeOffers,
    adminSetStoreOffers,
    adminOfflineProducts,
    adminOfflineProductsLoading,
    refreshAdminOfflineProducts,
    adminUpsertOfflineProduct,
    adminDeleteOfflineProduct,
    offlinePosAdminUsername,
    offlinePosManagedByEnv,
    refreshAdminOfflineAuth,
    adminUpdateOfflineAuth,
  } = useStore();

  // Admin auth form state
  const [authUsername, setAuthUsername] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');

  const [tab, setTab] = useState<
    'catalog' | 'orders' | 'offline-orders' | 'customers' | 'distributors' | 'coupons' | 'offline'
  >('catalog');
  const [orderChannelFilter, setOrderChannelFilter] = useState<'all' | 'website' | 'offline'>('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [orderDateFilter, setOrderDateFilter] = useState<'all' | 'today' | '7d' | 'month'>('all');
  const [orderPaymentStatusFilter, setOrderPaymentStatusFilter] = useState<
    'all' | PaymentStatusType
  >('all');
  const [orderDeliveryStatusFilter, setOrderDeliveryStatusFilter] = useState<
    'all' | DeliveryStatusType
  >('all');
  const [offlineOrderDateFilter, setOfflineOrderDateFilter] = useState<
    'all' | 'today' | '7d' | 'month'
  >('all');
  const [offlineOrderPaymentFilter, setOfflineOrderPaymentFilter] = useState<
    'all' | 'cash' | 'online'
  >('all');
  const [offlineOrderPaymentStatusFilter, setOfflineOrderPaymentStatusFilter] = useState<
    'all' | PaymentStatusType
  >('all');
  const [offlineOrderDeliveryStatusFilter, setOfflineOrderDeliveryStatusFilter] = useState<
    'all' | DeliveryStatusType
  >('all');
  const [offlineOrderSearch, setOfflineOrderSearch] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [productCategoryFilter, setProductCategoryFilter] = useState('all');
  const [productStockFilter, setProductStockFilter] = useState<
    'all' | 'in_stock' | 'low_stock' | 'out_of_stock' | 'unlimited' | 'upcoming'
  >('all');
  const [productVisibilityFilter, setProductVisibilityFilter] = useState<
    'all' | 'visible' | 'hidden'
  >('all');
  const [customerSubTab, setCustomerSubTab] = useState<'accounts' | 'logins'>('accounts');
  const [clearingAll, setClearingAll] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [statusFeedback, setStatusFeedback] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [exportingOfflineExcel, setExportingOfflineExcel] = useState(false);
  const [cloudError, setCloudError] = useState('');

  // Distributor management & KYC inspection state
  const [distributorFilter, setDistributorFilter] = useState<'all' | DistributorStatusType>('all');
  const [distributorViewMode, setDistributorViewMode] = useState<'cards' | 'sheet'>('cards');
  const [kycPreviewByUid, setKycPreviewByUid] = useState<
    Record<
      string,
      { aadhaarFront: string | null; aadhaarBack: string | null; panCard: string | null }
    >
  >({});
  const fetchedKycUidsRef = useRef<Set<string>>(new Set());
  const [sheetKycProgress, setSheetKycProgress] = useState<{
    loaded: number;
    total: number;
  } | null>(null);
  const [exportingDistributorsSheet, setExportingDistributorsSheet] = useState(false);
  const [selectedDistributor, setSelectedDistributor] = useState<DistributorRecord | null>(null);
  const [kycImagesLoading, setKycImagesLoading] = useState(false);
  const [kycImages, setKycImages] = useState<{
    aadhaarFront: string | null;
    aadhaarBack: string | null;
    panCard: string | null;
  }>({ aadhaarFront: null, aadhaarBack: null, panCard: null });
  const [distributorRejectionReason, setDistributorRejectionReason] = useState('');
  const [modalDiscountPercent, setModalDiscountPercent] = useState('0');
  const [distributorDiscountDrafts, setDistributorDiscountDrafts] = useState<Record<string, string>>(
    {}
  );
  const [updatingDistributorUid, setUpdatingDistributorUid] = useState<string | null>(null);
  const [zoomedKycImage, setZoomedKycImage] = useState<{ title: string; url: string } | null>(null);

  // Order editing state
  const [editingOrder, setEditingOrder] = useState<OrderRecord | null>(null);
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatusType>('verified');
  const [deliveryStatus, setDeliveryStatus] = useState<DeliveryStatusType>('order_placed');
  const [trackingNumber, setTrackingNumber] = useState('');
  const [carrier, setCarrier] = useState('');
  const [estimatedDelivery, setEstimatedDelivery] = useState('');
  const [trackingLocation, setTrackingLocation] = useState(
    'Hyderabad Dispatch Hub (Banjara Hills)'
  );
  const [savingOrder, setSavingOrder] = useState(false);
  const [quickPayBusyId, setQuickPayBusyId] = useState<string | null>(null);
  const [quickTrackOrderId, setQuickTrackOrderId] = useState<string | null>(null);
  const [quickTrackValue, setQuickTrackValue] = useState('');
  const [savingQuickTrack, setSavingQuickTrack] = useState(false);
  const [confirmClearOrders, setConfirmClearOrders] = useState(false);
  const [clearingOrders, setClearingOrders] = useState(false);

  // Product editor state
  const [showProductForm, setShowProductForm] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [pSku, setPSku] = useState('01');
  const [pName, setPName] = useState('');
  const [pCategory, setPCategory] = useState<ProductCategory>('');
  const [pSubcategory, setPSubcategory] = useState('');
  const [pOrigin, setPOrigin] = useState('India');
  const [pLongDescription, setPLongDescription] = useState('');
  const [pKeyBenefits, setPKeyBenefits] = useState('');
  const [pWhyChoose, setPWhyChoose] = useState('');
  const [pHowToUse, setPHowToUse] = useState('');
  const [pProductDetails, setPProductDetails] = useState('');
  const [pUnitLabel, setPUnitLabel] = useState('Standard Pack');
  const [pCertifications, setPCertifications] = useState('100% Natural');
  const [pPrice, setPPrice] = useState('450');
  const [pStock, setPStock] = useState('25');
  const [pStockStatus, setPStockStatus] = useState<StockStatusType>('in_stock');
  const [pImageSlots, setPImageSlots] = useState<string[]>(() =>
    Array.from({ length: MAX_PRODUCT_IMAGES }, () => '')
  );
  const [pIsActive, setPIsActive] = useState(true);
  const [uploadingImageSlot, setUploadingImageSlot] = useState<number | null>(null);
  const [imageError, setImageError] = useState('');
  const [imageNote, setImageNote] = useState('');
  const [productFormError, setProductFormError] = useState('');
  const [savingProduct, setSavingProduct] = useState(false);

  // Category & Subcategory creation / management state
  const [showInlineCategoryAdd, setShowInlineCategoryAdd] = useState(false);
  const [inlineCategoryName, setInlineCategoryName] = useState('');
  const [savingInlineCategory, setSavingInlineCategory] = useState(false);
  const [showInlineSubcategoryAdd, setShowInlineSubcategoryAdd] = useState(false);
  const [inlineSubcategoryName, setInlineSubcategoryName] = useState('');
  const [savingInlineSubcategory, setSavingInlineSubcategory] = useState(false);
  const [showCategoriesModal, setShowCategoriesModal] = useState(false);
  const [modalCategoryName, setModalCategoryName] = useState('');
  const [categoryModalError, setCategoryModalError] = useState('');
  const [savingModalCategory, setSavingModalCategory] = useState(false);
  const [modalSubParentCat, setModalSubParentCat] = useState('');
  const [modalSubName, setModalSubName] = useState('');
  const [savingModalSub, setSavingModalSub] = useState(false);

  // Coupon management state
  const [editingCoupon, setEditingCoupon] = useState<CouponRecord | null>(null);
  const [couponCodeInput, setCouponCodeInput] = useState('');
  const [couponTypeInput, setCouponTypeInput] = useState<CouponDiscountType>('percent');
  const [couponValueInput, setCouponValueInput] = useState('10');
  const [couponDescInput, setCouponDescInput] = useState('');
  const [couponActiveInput, setCouponActiveInput] = useState(true);
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponActionCode, setCouponActionCode] = useState<string | null>(null);
  const [couponError, setCouponError] = useState('');
  const [confirmDeleteCouponCode, setConfirmDeleteCouponCode] = useState<string | null>(null);
  const [storeOfferBusy, setStoreOfferBusy] = useState(false);
  const [storeOfferError, setStoreOfferError] = useState('');

  // Offline Store inventory & employee credentials state
  const [offEditId, setOffEditId] = useState<string | null>(null);
  const [offSku, setOffSku] = useState('01');
  const [offBarcode, setOffBarcode] = useState('');
  const [offName, setOffName] = useState('');
  const [offCategory, setOffCategory] = useState('Offline Store');
  const [offUnitLabel, setOffUnitLabel] = useState('Standard Pack');
  const [offPrice, setOffPrice] = useState('250');
  const [offStock, setOffStock] = useState('20');
  const [offStockStatus, setOffStockStatus] = useState<StockStatusType>('in_stock');
  const [offImageSlots, setOffImageSlots] = useState<string[]>(() =>
    Array.from({ length: MAX_PRODUCT_IMAGES }, () => '')
  );
  const [offIsActive, setOffIsActive] = useState(true);
  const [offUploadingImageSlot, setOffUploadingImageSlot] = useState<number | null>(null);
  const [offImageError, setOffImageError] = useState('');
  const [offFormError, setOffFormError] = useState('');
  const [offSaving, setOffSaving] = useState(false);
  const [offActionId, setOffActionId] = useState<string | null>(null);
  const [offSearch, setOffSearch] = useState('');
  const [confirmDeleteOfflineId, setConfirmDeleteOfflineId] = useState<string | null>(null);

  const [showOffAuthForm, setShowOffAuthForm] = useState(false);
  const [offAuthUserInput, setOffAuthUserInput] = useState('');
  const [offAuthPassInput, setOffAuthPassInput] = useState('');
  const [showOffAuthPass, setShowOffAuthPass] = useState(false);
  const [offAuthBusy, setOffAuthBusy] = useState(false);
  const [offAuthError, setOffAuthError] = useState('');

  function resetOfflineProductForm(nextList?: OfflineProduct[]) {
    setOffEditId(null);
    setOffSku(getNextProductId(products, nextList ?? adminOfflineProducts));
    setOffBarcode('');
    setOffName('');
    setOffCategory(categories[0] || 'Offline Store');
    setOffUnitLabel('Standard Pack');
    setOffPrice('250');
    setOffStock('20');
    setOffStockStatus('in_stock');
    setOffImageSlots(Array.from({ length: MAX_PRODUCT_IMAGES }, () => ''));
    setOffIsActive(true);
    setOffImageError('');
    setOffFormError('');
    setConfirmDeleteOfflineId(null);
  }

  function startEditOfflineProduct(item: OfflineProduct) {
    setOffEditId(item.id);
    setOffSku(item.sku);
    setOffBarcode(item.barcode);
    setOffName(item.name);
    setOffCategory(item.category || 'Offline Store');
    setOffUnitLabel(item.unitLabel || 'Standard Pack');
    setOffPrice(String(item.price));
    const effective = getEffectiveStockStatus(item);
    setOffStockStatus(effective);
    setOffStock(String(item.stock));
    const existingImgs = getProductImageList(item);
    setOffImageSlots(
      Array.from({ length: MAX_PRODUCT_IMAGES }, (_, idx) => existingImgs[idx] || '')
    );
    setOffIsActive(item.isActive);
    setOffImageError('');
    setOffFormError('');
    setConfirmDeleteOfflineId(null);
  }

  async function handleOfflineProductImageSelect(
    slotIndex: number,
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setOffImageError('');
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setOffImageError('Please select a PNG, JPG, or WebP image file.');
      return;
    }
    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      setOffImageError(`Image exceeds ${MAX_IMAGE_SIZE_MB} MB limit.`);
      return;
    }
    setOffUploadingImageSlot(slotIndex);
    try {
      const uploadedUrl = await adminUploadProductImage(file);
      setOffImageSlots((prev) => prev.map((val, idx) => (idx === slotIndex ? uploadedUrl : val)));
    } catch (err) {
      setOffImageError(formatActionError(err, 'Failed to upload image.'));
    } finally {
      setOffUploadingImageSlot(null);
    }
  }

  async function handleSaveOfflineProduct(e: React.FormEvent) {
    e.preventDefault();
    setOffFormError('');
    setStatusFeedback('');

    const cleanBarcode = normalizeBarcode(offBarcode);
    if (cleanBarcode && !isValidBarcodeFormat(cleanBarcode)) {
      setOffFormError(
        'Enter or scan a valid barcode (2–80 characters: letters, numbers, or . _ : / + -), or leave blank.'
      );
      return;
    }
    if (offName.trim().length < 2) {
      setOffFormError('Product name must be at least 2 characters.');
      return;
    }
    const parsedPrice = Number(offPrice);
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0 || parsedPrice > 50000) {
      setOffFormError('Price must be between ₹1 and ₹50,000.');
      return;
    }

    const numericStock = Math.max(0, Math.round(Number(offStock) || 0));
    const resolvedStock =
      offStockStatus === 'out_of_stock' || offStockStatus === 'upcoming' ? 0 : numericStock;
    const resolvedStockStatus: StockStatusType =
      offStockStatus === 'in_stock' && resolvedStock <= 0 ? 'out_of_stock' : offStockStatus;

    const cleanId =
      offEditId ||
      `off_${offName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '')
        .slice(0, 28)}_${Date.now().toString().slice(-5)}`;

    setOffSaving(true);
    const cleanedOfflineImages = normalizeProductImageUrls(
      offImageSlots.find((u) => u.trim().length > 0) || '',
      offImageSlots
    );
    try {
      const saved = await adminUpsertOfflineProduct({
        id: cleanId,
        sku: offSku.trim().toUpperCase() || getNextProductId(products, adminOfflineProducts),
        barcode: cleanBarcode,
        name: offName.trim(),
        category: offCategory.trim() || 'Offline Store',
        unitLabel: offUnitLabel.trim() || 'Standard Pack',
        price: parsedPrice,
        stock: resolvedStock,
        stockStatus: resolvedStockStatus,
        imageUrl: cleanedOfflineImages[0] || '',
        imageUrls: cleanedOfflineImages,
        isActive: offIsActive,
      });
      const updatedList = adminOfflineProducts.some((p) => p.id === saved.id)
        ? adminOfflineProducts.map((p) => (p.id === saved.id ? saved : p))
        : [...adminOfflineProducts, saved];
      resetOfflineProductForm(updatedList);
      setStatusFeedback(
        `Saved offline product "${saved.name}" (Product ID: ${saved.sku}${
          saved.barcode ? `, Barcode: ${saved.barcode}` : ''
        }).`
      );
    } catch (err) {
      setOffFormError(formatActionError(err, 'Failed to save offline product.'));
    } finally {
      setOffSaving(false);
    }
  }

  async function handleToggleOfflineProductActive(item: OfflineProduct) {
    setOffActionId(item.id);
    setStatusFeedback('');
    try {
      await adminUpsertOfflineProduct({ ...item, isActive: !item.isActive });
      setStatusFeedback(
        `Offline product "${item.name}" is now ${!item.isActive ? 'active for POS scanning' : 'hidden from POS counter'}.`
      );
    } catch (err) {
      setStatusFeedback(formatActionError(err, 'Failed to update offline product.'));
    } finally {
      setOffActionId(null);
    }
  }

  async function handleDeleteOfflineProduct(item: OfflineProduct) {
    setOffActionId(item.id);
    setStatusFeedback('');
    try {
      await adminDeleteOfflineProduct(item.id);
      if (offEditId === item.id) {
        resetOfflineProductForm(adminOfflineProducts.filter((p) => p.id !== item.id));
      }
      setConfirmDeleteOfflineId(null);
      setStatusFeedback(`Deleted offline product "${item.name}".`);
    } catch (err) {
      setStatusFeedback(formatActionError(err, 'Failed to delete offline product.'));
    } finally {
      setOffActionId(null);
    }
  }

  async function handleSaveOfflineAuth(e: React.FormEvent) {
    e.preventDefault();
    setOffAuthError('');
    setStatusFeedback('');
    if (offAuthUserInput.trim().length < 4) {
      setOffAuthError('Employee username must be at least 4 characters.');
      return;
    }
    if (offAuthPassInput.length < 8) {
      setOffAuthError('Employee password must be at least 8 characters.');
      return;
    }
    setOffAuthBusy(true);
    try {
      const updatedUser = await adminUpdateOfflineAuth(offAuthUserInput.trim(), offAuthPassInput);
      setOffAuthPassInput('');
      setShowOffAuthForm(false);
      setStatusFeedback(`Updated offline POS employee login to username "${updatedUser}".`);
    } catch (err) {
      setOffAuthError(formatActionError(err, 'Unable to update employee credentials.'));
    } finally {
      setOffAuthBusy(false);
    }
  }

  function resetCouponForm() {
    setEditingCoupon(null);
    setCouponCodeInput('');
    setCouponTypeInput('percent');
    setCouponValueInput('10');
    setCouponDescInput('');
    setCouponActiveInput(true);
    setCouponError('');
  }

  function startEditCoupon(coupon: CouponRecord) {
    setEditingCoupon(coupon);
    setCouponCodeInput(coupon.code);
    setCouponTypeInput(coupon.discountType);
    setCouponValueInput(coupon.discountType === 'bogo' ? '0' : String(coupon.discountValue));
    setCouponDescInput(coupon.description || '');
    setCouponActiveInput(coupon.isActive);
    setCouponError('');
    setConfirmDeleteCouponCode(null);
  }

  async function handleCouponSubmit(e: React.FormEvent) {
    e.preventDefault();
    setCouponError('');
    setStatusFeedback('');

    const normalizedCode = editingCoupon
      ? editingCoupon.code
      : normalizeCouponCode(couponCodeInput);
    const parsedValue = couponTypeInput === 'bogo' ? 0 : Number(couponValueInput);

    if (!editingCoupon && !normalizedCode) {
      setCouponError('Please enter a coupon code (letters, numbers, hyphen, or underscore).');
      return;
    }
    if (couponTypeInput !== 'bogo') {
      if (!Number.isFinite(parsedValue) || parsedValue <= 0) {
        setCouponError('Please enter a discount value greater than 0.');
        return;
      }
      if (couponTypeInput === 'percent' && parsedValue > MAX_COUPON_PERCENT) {
        setCouponError(`Percentage discount cannot exceed ${MAX_COUPON_PERCENT}%.`);
        return;
      }
      if (couponTypeInput === 'fixed' && parsedValue > MAX_COUPON_FIXED_AMOUNT) {
        setCouponError(`Fixed price discount cannot exceed ₹${MAX_COUPON_FIXED_AMOUNT.toLocaleString('en-IN')}.`);
        return;
      }
    }

    setCouponBusy(true);
    try {
      if (editingCoupon) {
        const updated = await adminUpdateCoupon(editingCoupon, {
          discountType: couponTypeInput,
          discountValue: parsedValue,
          description: couponDescInput.trim(),
          isActive: couponActiveInput,
        });
        setStatusFeedback(
          `Coupon ${updated.code} updated (${updated.isActive ? 'Active' : 'Inactive'}).`
        );
      } else {
        const created = await adminCreateCoupon({
          code: normalizedCode,
          discountType: couponTypeInput,
          discountValue: parsedValue,
          description: couponDescInput.trim(),
          isActive: couponActiveInput,
        });
        setStatusFeedback(
          `Coupon ${created.code} created (${created.isActive ? 'Active' : 'Inactive'}).`
        );
      }
      resetCouponForm();
    } catch (err) {
      setCouponError(formatActionError(err, 'Could not save coupon code.'));
    } finally {
      setCouponBusy(false);
    }
  }

  async function handleToggleCouponActive(coupon: CouponRecord) {
    setCouponError('');
    setStatusFeedback('');
    setCouponActionCode(coupon.code);
    try {
      const updated = await adminUpdateCoupon(coupon, { isActive: !coupon.isActive });
      if (editingCoupon?.code === updated.code) {
        setEditingCoupon(updated);
        setCouponActiveInput(updated.isActive);
      }
      setStatusFeedback(
        `Coupon ${updated.code} is now ${updated.isActive ? 'Active' : 'Inactive'}.`
      );
    } catch (err) {
      setCouponError(formatActionError(err, 'Could not update coupon status.'));
    } finally {
      setCouponActionCode(null);
    }
  }

  async function handleDeleteCoupon(code: string) {
    setCouponError('');
    setStatusFeedback('');
    setCouponActionCode(code);
    try {
      await adminDeleteCoupon(code);
      if (editingCoupon?.code === code) {
        resetCouponForm();
      }
      setConfirmDeleteCouponCode(null);
      setStatusFeedback(`Coupon ${code} deleted.`);
    } catch (err) {
      setCouponError(formatActionError(err, 'Could not delete coupon code.'));
    } finally {
      setCouponActionCode(null);
    }
  }

  async function handleSetStoreBogoOffer(nextActive: boolean) {
    setStoreOfferError('');
    setStatusFeedback('');
    setStoreOfferBusy(true);
    try {
      const saved = await adminSetStoreOffers(nextActive);
      setStatusFeedback(
        saved.bogoActive
          ? 'Storewide 1+1 Offer is now ACTIVE across the entire Website and Offline Store.'
          : 'Storewide 1+1 Offer has been DEACTIVATED across Website and Offline Store.'
      );
    } catch (err) {
      setStoreOfferError(formatActionError(err, 'Could not update storewide 1+1 offer status.'));
    } finally {
      setStoreOfferBusy(false);
    }
  }

  // Reset cached KYC previews if Cloud Admin status changes so cloud-stored KYC documents load
  useEffect(() => {
    fetchedKycUidsRef.current.clear();
  }, [isCloudAdmin]);

  // Preload KYC document previews when Admin opens the "All Data & KYC Sheet" view
  useEffect(() => {
    if (!isAdmin || tab !== 'distributors' || distributorViewMode !== 'sheet') return;
    const targets =
      distributorFilter === 'all'
        ? adminDistributors
        : adminDistributors.filter((d) => d.status === distributorFilter);
    const missing = targets.filter((d) => !fetchedKycUidsRef.current.has(d.uid));
    if (missing.length === 0) return;

    let cancelled = false;
    (async () => {
      setSheetKycProgress({ loaded: 0, total: missing.length });
      let completed = 0;
      const batchSize = 3;
      for (let i = 0; i < missing.length; i += batchSize) {
        if (cancelled) return;
        const slice = missing.slice(i, i + batchSize);
        const batchResults = await Promise.all(
          slice.map(async (dist) => {
            try {
              const imgs = await adminFetchDistributorKycImages(dist);
              return { uid: dist.uid, imgs };
            } catch {
              return {
                uid: dist.uid,
                imgs: { aadhaarFront: null, aadhaarBack: null, panCard: null },
              };
            }
          })
        );
        if (cancelled) return;
        setKycPreviewByUid((prev) => {
          const next = { ...prev };
          for (const item of batchResults) {
            next[item.uid] = item.imgs;
            fetchedKycUidsRef.current.add(item.uid);
          }
          return next;
        });
        completed += batchResults.length;
        setSheetKycProgress({ loaded: completed, total: missing.length });
      }
      if (!cancelled) {
        setSheetKycProgress(null);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    adminDistributors,
    adminFetchDistributorKycImages,
    distributorFilter,
    distributorViewMode,
    isAdmin,
    tab,
  ]);

  async function handleAdminAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');

    if (adminSetupRequired) {
      if (authUsername.trim().length < 4) {
        setAuthError('Admin username must be at least 4 characters.');
        return;
      }
      if (authPassword.length < 8) {
        setAuthError('Admin password must be at least 8 characters.');
        return;
      }
    }

    setAuthBusy(true);
    try {
      if (adminSetupRequired) {
        await setupAdminCredentials(authUsername, authPassword);
      } else {
        await loginAdmin(authUsername, authPassword);
      }
      setAuthPassword('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setAuthBusy(false);
    }
  }

  const productFilterCategories = useMemo(() => {
    const unique = new Set<string>();
    let hasUncategorized = false;
    for (const p of products) {
      const cat = (p.category || '').trim();
      if (cat) unique.add(cat);
      else hasUncategorized = true;
    }
    return {
      list: Array.from(unique).sort((a, b) => a.localeCompare(b)),
      hasUncategorized,
    };
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    const list = products.filter((prod) => {
      if (q) {
        const hay = `${prod.name} ${prod.sku} ${prod.category || ''} ${prod.subcategory || ''} ${prod.unitLabel || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (productCategoryFilter === '__uncategorized__') {
        if ((prod.category || '').trim()) return false;
      } else if (productCategoryFilter !== 'all') {
        if ((prod.category || '').trim() !== productCategoryFilter) return false;
      }
      if (productVisibilityFilter === 'visible' && !prod.isActive) return false;
      if (productVisibilityFilter === 'hidden' && prod.isActive) return false;

      if (productStockFilter !== 'all') {
        const status = getEffectiveStockStatus(prod);
        if (productStockFilter === 'low_stock') {
          if (status !== 'in_stock' || prod.stock > 5) return false;
        } else if (status !== productStockFilter) {
          return false;
        }
      }
      return true;
    });

    return [...list].sort(
      (a, b) =>
        (a.sku || '').localeCompare(b.sku || '', undefined, {
          numeric: true,
          sensitivity: 'base',
        }) || a.name.localeCompare(b.name)
    );
  }, [
    productCategoryFilter,
    productSearch,
    productStockFilter,
    productVisibilityFilter,
    products,
  ]);

  const hasActiveProductFilters =
    productSearch.trim().length > 0 ||
    productCategoryFilter !== 'all' ||
    productStockFilter !== 'all' ||
    productVisibilityFilter !== 'all';

  function resetProductFilters() {
    setProductSearch('');
    setProductCategoryFilter('all');
    setProductStockFilter('all');
    setProductVisibilityFilter('all');
  }

  if (adminStatusLoading) {
    return (
      <section className="max-w-[1200px] mx-auto px-6 py-20">
        <div className="max-w-md mx-auto bg-white border border-[#E1E5DD] rounded-xl p-8 text-center">
          <p className="text-sm text-[#556157]">Loading Store Admin Portal...</p>
        </div>
      </section>
    );
  }

  if (!isAdmin) {
    return (
      <section className="max-w-[1200px] mx-auto px-6 py-16 md:py-20">
        <div className="max-w-md mx-auto bg-white border border-[#E1E5DD] rounded-xl p-8 space-y-5 shadow-sm">
          <div className="text-center space-y-2">
            <div className="w-11 h-11 rounded-full bg-[#F2F6F3] border border-[#C7D2C5] text-[#1A3A2A] flex items-center justify-center mx-auto">
              <Lock className="w-5 h-5" aria-hidden="true" />
            </div>
            <h1 className="font-serif text-2xl font-semibold text-[#161D18]">
              {adminSetupRequired ? 'Activate Store Admin Login' : 'Store Admin Login'}
            </h1>
            {adminSetupRequired && (
              <p className="text-xs text-[#556157] leading-relaxed">
                First-time activation: enter your store admin username and password once below to lock and sign in (or set ADMIN_USERNAME and ADMIN_PASSWORD in your host environment variables).
              </p>
            )}
          </div>

          {authError && (
            <div className="p-3 rounded-lg bg-[#FDF3F2] border border-[#E7C3BE] text-xs text-[#8C2D23] space-y-1">
              <p>{authError}</p>
              {!adminBackendUnavailable && !adminSetupRequired && !adminEnvConfigured && (
                <p className="text-[11px] text-[#6E261E]">
                  Note: Server environment variables (ADMIN_USERNAME / ADMIN_PASSWORD) are not active on this running server yet. If you just added or updated them in Hostinger, click Redeploy so the app restarts with the new values.
                </p>
              )}
            </div>
          )}

          <div className="space-y-2.5">
            <button
              type="button"
              disabled={authBusy || cloudSyncBusy}
              onClick={async () => {
                setAuthError('');
                setAuthBusy(true);
                try {
                  await loginAdminWithGoogle();
                } catch (err) {
                  setAuthError(
                    formatActionError(err, 'Unable to sign in with Google.')
                  );
                } finally {
                  setAuthBusy(false);
                }
              }}
              className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 text-sm font-semibold text-[#1A3A2A] bg-[#F2F6F3] border border-[#C7D2C5] rounded-lg hover:bg-[#E7EFE9] disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Cloud className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                {authBusy || cloudSyncBusy
                  ? 'Signing in with Google...'
                  : 'Sign in with Google (Bliss Admin)'}
              </span>
            </button>
            <p className="text-[11px] text-center text-[#556157]">
              Sign in with your authorized Bliss Google account to open Admin and turn on real-time Cloud Sync automatically.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="h-px flex-1 bg-[#E1E5DD]" />
            <span className="text-[11px] text-[#6B756D]">or use username &amp; password</span>
            <div className="h-px flex-1 bg-[#E1E5DD]" />
          </div>

          <form onSubmit={handleAdminAuthSubmit} className="space-y-4 text-xs">
            <div>
              <label
                htmlFor="admin-username"
                className="block font-medium text-[#4A554D] mb-1.5"
              >
                Username
              </label>
              <input
                id="admin-username"
                type="text"
                required
                autoComplete="username"
                value={authUsername}
                onChange={(e) => setAuthUsername(e.target.value)}
                placeholder="Enter admin username"
                className="w-full px-3.5 py-2.5 text-sm bg-[#FAFBF9] border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
              />
            </div>

            <div>
              <label
                htmlFor="admin-password"
                className="block font-medium text-[#4A554D] mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete={adminSetupRequired ? 'new-password' : 'current-password'}
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder="Enter admin password"
                  className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-[#FAFBF9] border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#556157] hover:text-[#161D18] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={authBusy}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 transition-colors cursor-pointer"
            >
              {authBusy
                ? adminSetupRequired
                  ? 'Activating & Signing In...'
                  : 'Signing In...'
                : adminSetupRequired
                  ? 'Activate & Sign In'
                  : 'Sign In'}
            </button>
          </form>
        </div>
      </section>
    );
  }

  async function handleClearAllProducts() {
    setClearingAll(true);
    setStatusFeedback('');
    try {
      await adminClearAllProducts();
      setConfirmClearAll(false);
      setStatusFeedback('All products removed from catalog.');
    } catch (err) {
      setStatusFeedback(err instanceof Error ? err.message : 'Failed to clear products.');
    } finally {
      setClearingAll(false);
    }
  }

  async function handleClearAllOrders() {
    setClearingOrders(true);
    setStatusFeedback('');
    try {
      await adminClearAllOrders();
      setConfirmClearOrders(false);
      setStatusFeedback('All website & offline orders, invoices, and revenue counters have been reset.');
    } catch (err) {
      setStatusFeedback(err instanceof Error ? err.message : 'Failed to reset orders and revenue.');
    } finally {
      setClearingOrders(false);
    }
  }

  function openOrderEditor(order: OrderRecord) {
    setEditingOrder(order);
    setPaymentStatus(order.paymentStatus);
    setDeliveryStatus(order.deliveryStatus);
    setTrackingNumber(order.trackingNumber);
    setCarrier(order.carrier);
    setEstimatedDelivery(order.estimatedDelivery);
    setTrackingLocation('Hyderabad Dispatch Hub (Banjara Hills)');
  }

  async function handleSaveOrderUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!editingOrder) return;
    setSavingOrder(true);
    setStatusFeedback('');
    try {
      await adminUpdateOrder(editingOrder, {
        paymentStatus,
        deliveryStatus,
        trackingNumber,
        carrier,
        estimatedDelivery,
        trackingLocation,
      });
      setStatusFeedback(`Updated ${editingOrder.orderNumber} successfully (synced to Cloud & Server).`);
      setEditingOrder(null);
    } catch (err) {
      setStatusFeedback(formatActionError(err, 'Order update failed.'));
    } finally {
      setSavingOrder(false);
    }
  }

  async function handleQuickTrackingSave(order: OrderRecord) {
    setSavingQuickTrack(true);
    setStatusFeedback('');
    try {
      const normalized = quickTrackValue.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 48);
      await adminUpdateOrder(order, {
        trackingNumber: normalized,
      });
      setStatusFeedback(
        normalized
          ? `Tracking number updated to ${normalized} for order ${order.orderNumber} and synced.`
          : `Tracking number cleared for order ${order.orderNumber} and synced.`
      );
      setQuickTrackOrderId(null);
      setQuickTrackValue('');
    } catch (err) {
      setStatusFeedback(formatActionError(err, 'Failed to update tracking number.'));
    } finally {
      setSavingQuickTrack(false);
    }
  }

  async function handleQuickPaymentDecision(order: OrderRecord, nextStatus: 'verified' | 'failed') {
    setQuickPayBusyId(order.id);
    setStatusFeedback('');
    try {
      await adminUpdateOrder(order, {
        paymentStatus: nextStatus,
        trackingLocation: 'Bliss Billing Desk',
        trackingNote:
          nextStatus === 'verified'
            ? `Manual payment verified by admin (${order.paymentVerification.transactionRef}).`
            : `Payment reference (${order.paymentVerification.transactionRef}) could not be verified and was marked failed.`,
      });
      setStatusFeedback(
        nextStatus === 'verified'
          ? `Marked order ${order.orderNumber} as Payment Verified and issued invoice across Cloud & Server.`
          : `Marked order ${order.orderNumber} payment as Rejected / Failed.`
      );
    } catch (err) {
      setStatusFeedback(formatActionError(err, 'Failed to update payment status.'));
    } finally {
      setQuickPayBusyId(null);
    }
  }


  function openNewProductForm() {
    setEditingProductId(null);
    setPSku(getNextProductId(products, adminOfflineProducts));
    setPName('');
    setPCategory(categories[0] || '');
    setPSubcategory('');
    setPOrigin('India');
    setPLongDescription('');
    setPKeyBenefits('');
    setPWhyChoose('');
    setPHowToUse('');
    setPProductDetails('');
    setPUnitLabel('Standard Pack');
    setPCertifications('100% Natural');
    setPPrice('495');
    setPStock('30');
    setPStockStatus('in_stock');
    setPImageSlots(Array.from({ length: MAX_PRODUCT_IMAGES }, () => ''));
    setImageError('');
    setImageNote('');
    setProductFormError('');
    setShowInlineCategoryAdd(categories.length === 0);
    setInlineCategoryName('');
    setShowInlineSubcategoryAdd(false);
    setInlineSubcategoryName('');
    setPIsActive(true);
    setShowProductForm(true);
  }

  function openEditProductForm(prod: Product) {
    setEditingProductId(prod.id);
    setPSku(prod.sku);
    setPName(prod.name);
    setPCategory(prod.category || categories[0] || '');
    setPSubcategory(prod.subcategory || '');
    setPOrigin(prod.origin || 'India');
    setPLongDescription(prod.longDescription || prod.description || '');
    setPKeyBenefits(prod.keyBenefits || '');
    setPWhyChoose(prod.whyChoose || '');
    setPHowToUse(prod.howToUse || '');
    setPProductDetails(prod.productDetails || '');
    setPUnitLabel(prod.unitLabel || 'Standard Pack');
    setPCertifications(prod.certifications || '100% Natural');
    setPPrice(String(prod.price));
    const effectiveStatus = getEffectiveStockStatus(prod);
    setPStockStatus(effectiveStatus);
    setPStock(String(prod.stock));
    const existingImgs = getProductImageList(prod);
    setPImageSlots(
      Array.from({ length: MAX_PRODUCT_IMAGES }, (_, idx) => existingImgs[idx] || '')
    );
    setImageError('');
    setImageNote(
      existingImgs.some((u) => u.startsWith('/api/uploads/'))
        ? 'One or more images use an older server-local path (/api/uploads/). Re-upload after connecting Cloud Sync so they sync across Preview and Hostinger.'
        : existingImgs.some((u) => u.startsWith('/api/media/'))
          ? 'Cloud Media images — synced automatically across Preview and Hostinger.'
          : ''
    );
    setProductFormError('');
    setShowInlineCategoryAdd(!prod.category && categories.length === 0);
    setInlineCategoryName('');
    setShowInlineSubcategoryAdd(false);
    setInlineSubcategoryName('');
    setPIsActive(prod.isActive);
    setShowProductForm(true);
  }

  async function handleAddInlineCategory() {
    setProductFormError('');
    const trimmed = inlineCategoryName.trim();
    if (trimmed.length < 2) {
      setProductFormError('Category name must be at least 2 characters.');
      return;
    }
    setSavingInlineCategory(true);
    try {
      const created = await adminAddCategory(trimmed);
      setPCategory(created);
      setPSubcategory('');
      setInlineCategoryName('');
      setShowInlineCategoryAdd(false);
    } catch (err) {
      setProductFormError(err instanceof Error ? err.message : 'Failed to add category.');
    } finally {
      setSavingInlineCategory(false);
    }
  }

  async function handleAddInlineSubcategory() {
    setProductFormError('');
    const trimmed = inlineSubcategoryName.trim();
    if (!pCategory.trim()) {
      setProductFormError('Select a parent category first.');
      return;
    }
    if (trimmed.length < 2) {
      setProductFormError('Subcategory name must be at least 2 characters.');
      return;
    }
    setSavingInlineSubcategory(true);
    try {
      const created = await adminAddSubcategory(pCategory, trimmed);
      setPSubcategory(created.subcategory);
      setInlineSubcategoryName('');
      setShowInlineSubcategoryAdd(false);
    } catch (err) {
      setProductFormError(err instanceof Error ? err.message : 'Failed to add subcategory.');
    } finally {
      setSavingInlineSubcategory(false);
    }
  }

  async function handleAddCategoryFromModal(e: React.FormEvent) {
    e.preventDefault();
    setCategoryModalError('');
    const trimmed = modalCategoryName.trim();
    if (trimmed.length < 2) {
      setCategoryModalError('Category name must be at least 2 characters.');
      return;
    }
    setSavingModalCategory(true);
    try {
      const created = await adminAddCategory(trimmed);
      setModalCategoryName('');
      setModalSubParentCat(created);
      setStatusFeedback(`Added category "${created}".`);
    } catch (err) {
      setCategoryModalError(err instanceof Error ? err.message : 'Failed to add category.');
    } finally {
      setSavingModalCategory(false);
    }
  }

  async function handleDeleteCategoryFromModal(cat: string) {
    setCategoryModalError('');
    try {
      await adminDeleteCategory(cat);
      if (modalSubParentCat.toLowerCase() === cat.toLowerCase()) {
        const nextCat = categories.find((c) => c.toLowerCase() !== cat.toLowerCase()) || '';
        setModalSubParentCat(nextCat);
      }
      setStatusFeedback(`Removed category "${cat}".`);
    } catch (err) {
      setCategoryModalError(err instanceof Error ? err.message : 'Failed to remove category.');
    }
  }

  async function handleAddSubcategoryFromModal(e: React.FormEvent) {
    e.preventDefault();
    setCategoryModalError('');
    const parentCat = modalSubParentCat || categories[0] || '';
    const trimmed = modalSubName.trim();
    if (!parentCat) {
      setCategoryModalError('Create or select a parent category first.');
      return;
    }
    if (trimmed.length < 2) {
      setCategoryModalError('Subcategory name must be at least 2 characters.');
      return;
    }
    setSavingModalSub(true);
    try {
      const created = await adminAddSubcategory(parentCat, trimmed);
      setModalSubName('');
      setStatusFeedback(
        `Added subcategory "${created.subcategory}" under "${created.category}".`
      );
    } catch (err) {
      setCategoryModalError(err instanceof Error ? err.message : 'Failed to add subcategory.');
    } finally {
      setSavingModalSub(false);
    }
  }

  async function handleDeleteSubcategoryFromModal(cat: string, sub: string) {
    setCategoryModalError('');
    try {
      await adminDeleteSubcategory(cat, sub);
      setStatusFeedback(`Removed subcategory "${sub}" from "${cat}".`);
    } catch (err) {
      setCategoryModalError(err instanceof Error ? err.message : 'Failed to remove subcategory.');
    }
  }

  async function handleProductImageSelect(
    slotIndex: number,
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImageError('');
    setImageNote('');

    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setImageError('Please select a PNG, JPG, or WebP image file.');
      return;
    }
    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      setImageError(`Image exceeds ${MAX_IMAGE_SIZE_MB} MB limit. Choose a smaller image.`);
      return;
    }

    setUploadingImageSlot(slotIndex);
    try {
      const uploadedUrl = await adminUploadProductImage(file);
      setPImageSlots((prev) => prev.map((val, idx) => (idx === slotIndex ? uploadedUrl : val)));
      if (uploadedUrl.startsWith('/api/media/')) {
        setImageNote(
          `Image ${slotIndex + 1} uploaded to Cloud Media — syncs automatically between Preview and your live Hostinger website.`
        );
      } else if (uploadedUrl.startsWith('/api/uploads/')) {
        setImageNote(
          'Saved locally only (Cloud Sync is disconnected). Connect Google Cloud Sync to sync images across Preview and Hostinger.'
        );
      } else {
        setImageNote(
          `Image ${slotIndex + 1} uploaded to cloud URL — syncs automatically across Preview & Hostinger.`
        );
      }
    } catch (err) {
      setImageError(formatActionError(err, 'Failed to upload image.'));
    } finally {
      setUploadingImageSlot(null);
    }
  }

  async function handleToggleProductVisibility(prod: Product) {
    setStatusFeedback('');
    try {
      await adminUpsertProduct({ ...prod, isActive: !prod.isActive });
      setStatusFeedback(
        `${prod.name} is now ${!prod.isActive ? 'visible in storefront' : 'hidden from storefront'}.`
      );
    } catch (err) {
      setStatusFeedback(formatActionError(err, 'Failed to update visibility.'));
    }
  }

  async function handleDeleteProduct(prod: Product) {
    setStatusFeedback('');
    try {
      await adminDeleteProduct(prod.id);
      setConfirmDeleteId(null);
      setStatusFeedback(`Deleted product "${prod.name}".`);
    } catch (err) {
      setStatusFeedback(formatActionError(err, 'Failed to delete product.'));
    }
  }

  async function handleSaveProduct(e: React.FormEvent) {
    e.preventDefault();
    setProductFormError('');
    setStatusFeedback('');

    const longDesc = pLongDescription.trim();
    const keyBenefits = pKeyBenefits.trim();
    const whyChoose = pWhyChoose.trim();
    const howToUse = pHowToUse.trim();
    const productDetails = pProductDetails.trim();
    const effectiveSummary =
      longDesc.slice(0, 220) ||
      keyBenefits.slice(0, 220) ||
      whyChoose.slice(0, 220) ||
      howToUse.slice(0, 220) ||
      productDetails.slice(0, 220);

    if (pCategory.trim().length < 2) {
      setProductFormError('Please select or add a Category first.');
      return;
    }

    if (effectiveSummary.length < 10) {
      setProductFormError('Please enter at least 10 characters in Product Description.');
      return;
    }

    setSavingProduct(true);
    try {
      const cleanId =
        editingProductId ||
        `prod_${pName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_|_$/g, '')
          .slice(0, 32)}_${Date.now().toString().slice(-4)}`;

      const numericStock = Math.max(0, Math.round(Number(pStock) || 0));
      const resolvedStock =
        pStockStatus === 'out_of_stock' || pStockStatus === 'upcoming' ? 0 : numericStock;
      const resolvedStockStatus: StockStatusType =
        pStockStatus === 'in_stock' && resolvedStock <= 0 ? 'out_of_stock' : pStockStatus;

      const cleanedImages = normalizeProductImageUrls(
        pImageSlots.find((u) => u.trim().length > 0) || '',
        pImageSlots
      );

      await adminUpsertProduct({
        id: cleanId,
        sku: pSku,
        name: pName.trim(),
        category: pCategory,
        subcategory: pSubcategory.trim() || undefined,
        origin: pOrigin.trim(),
        description: effectiveSummary,
        longDescription: longDesc,
        keyBenefits: pKeyBenefits.trim(),
        whyChoose: pWhyChoose.trim(),
        howToUse: pHowToUse.trim(),
        productDetails: pProductDetails.trim(),
        unitLabel: pUnitLabel.trim(),
        certifications: pCertifications.trim(),
        price: Number(pPrice),
        stock: resolvedStock,
        stockStatus: resolvedStockStatus,
        imageUrl: cleanedImages[0] || '',
        imageUrls: cleanedImages,
        isActive: pIsActive,
      });
      setShowProductForm(false);
      setStatusFeedback(`Saved product "${pName.trim()}".`);
    } catch (err) {
      const msg = formatActionError(err, 'Failed to save product.');
      setProductFormError(msg);
      setStatusFeedback(msg);
    } finally {
      setSavingProduct(false);
    }
  }

  async function openDistributorKycModal(dist: DistributorRecord) {
    setSelectedDistributor(dist);
    setDistributorRejectionReason(dist.rejectionReason || '');
    setModalDiscountPercent(String(normalizeDistributorDiscountPercent(dist.discountPercent)));
    const cached = kycPreviewByUid[dist.uid];
    if (cached && (cached.aadhaarFront || cached.aadhaarBack || cached.panCard)) {
      setKycImages(cached);
      setKycImagesLoading(false);
      return;
    }
    setKycImages({ aadhaarFront: null, aadhaarBack: null, panCard: null });
    setKycImagesLoading(true);
    try {
      const imgs = await adminFetchDistributorKycImages(dist);
      setKycImages(imgs);
      setKycPreviewByUid((prev) => ({ ...prev, [dist.uid]: imgs }));
      fetchedKycUidsRef.current.add(dist.uid);
    } catch {
      setKycImages({ aadhaarFront: null, aadhaarBack: null, panCard: null });
    } finally {
      setKycImagesLoading(false);
    }
  }

  async function handleDownloadDistributorsSheet(targets: DistributorRecord[]) {
    if (targets.length === 0) {
      setStatusFeedback('No distributor records matching the selected filter to export.');
      return;
    }
    setExportingDistributorsSheet(true);
    setStatusFeedback('');
    try {
      const resolvedMap: Record<
        string,
        { aadhaarFront: string | null; aadhaarBack: string | null; panCard: string | null }
      > = { ...kycPreviewByUid };

      const missing = targets.filter(
        (d) =>
          !fetchedKycUidsRef.current.has(d.uid) ||
          (!resolvedMap[d.uid]?.aadhaarFront &&
            !resolvedMap[d.uid]?.aadhaarBack &&
            !resolvedMap[d.uid]?.panCard)
      );

      if (missing.length > 0) {
        setSheetKycProgress({ loaded: 0, total: missing.length });
        let completed = 0;
        const batchSize = 3;
        for (let i = 0; i < missing.length; i += batchSize) {
          const slice = missing.slice(i, i + batchSize);
          const batchResults = await Promise.all(
            slice.map(async (dist) => {
              try {
                const imgs = await adminFetchDistributorKycImages(dist);
                return { uid: dist.uid, imgs };
              } catch {
                return {
                  uid: dist.uid,
                  imgs: { aadhaarFront: null, aadhaarBack: null, panCard: null },
                };
              }
            })
          );
          for (const item of batchResults) {
            resolvedMap[item.uid] = item.imgs;
            fetchedKycUidsRef.current.add(item.uid);
            completed += 1;
          }
          setKycPreviewByUid((prev) => {
            const next = { ...prev };
            for (const item of batchResults) {
              next[item.uid] = item.imgs;
            }
            return next;
          });
          setSheetKycProgress({ loaded: completed, total: missing.length });
        }
        setSheetKycProgress(null);
      }

      await exportDistributorsSheetWithKycImages(
        targets.map((dist) => {
          const imgs = resolvedMap[dist.uid] || {
            aadhaarFront: null,
            aadhaarBack: null,
            panCard: null,
          };
          return {
            distributor: dist,
            aadhaarFront: imgs.aadhaarFront,
            aadhaarBack: imgs.aadhaarBack,
            panCard: imgs.panCard,
          };
        })
      );

      setStatusFeedback(
        `Downloaded Distributors & KYC Excel Sheet (${targets.length} record${targets.length === 1 ? '' : 's'} with Aadhaar & PAN images).`
      );
    } catch (err) {
      setStatusFeedback(
        formatActionError(err, 'Failed to generate Distributors & KYC Excel sheet.')
      );
    } finally {
      setSheetKycProgress(null);
      setExportingDistributorsSheet(false);
    }
  }

  function getDistributorDiscountInput(dist: DistributorRecord): string {
    if (dist.uid in distributorDiscountDrafts) {
      return distributorDiscountDrafts[dist.uid];
    }
    return String(normalizeDistributorDiscountPercent(dist.discountPercent));
  }

  function parseDiscountInputOrThrow(raw: string): number {
    const trimmed = raw.trim();
    const num = trimmed === '' ? 0 : Number(trimmed);
    if (!Number.isFinite(num) || num < 0 || num > MAX_DISTRIBUTOR_DISCOUNT_PERCENT) {
      throw new Error(
        `Discount percentage must be between 0% and ${MAX_DISTRIBUTOR_DISCOUNT_PERCENT}%.`
      );
    }
    return normalizeDistributorDiscountPercent(num);
  }

  async function handleSaveDistributorDiscount(dist: DistributorRecord, rawVal: string) {
    setUpdatingDistributorUid(dist.uid);
    setStatusFeedback('');
    try {
      const nextDiscount = parseDiscountInputOrThrow(rawVal);
      await adminUpdateDistributorStatus(dist, {
        discountPercent: nextDiscount,
      });
      setDistributorDiscountDrafts((prev) => {
        const next = { ...prev };
        delete next[dist.uid];
        return next;
      });
      if (selectedDistributor?.uid === dist.uid) {
        setSelectedDistributor((prev) =>
          prev ? { ...prev, discountPercent: nextDiscount } : prev
        );
        setModalDiscountPercent(String(nextDiscount));
      }
      setStatusFeedback(
        `Updated distributor discount for ${dist.fullName} to ${nextDiscount}%. Applied automatically to overall cart total at checkout.`
      );
    } catch (err) {
      setStatusFeedback(formatActionError(err, 'Failed to update distributor discount percentage.'));
    } finally {
      setUpdatingDistributorUid(null);
    }
  }

  async function handleDistributorDecision(
    dist: DistributorRecord,
    nextStatus: DistributorStatusType,
    reason?: string,
    overrideDiscount?: number
  ) {
    setUpdatingDistributorUid(dist.uid);
    setStatusFeedback('');
    try {
      const resolvedDiscount =
        overrideDiscount !== undefined
          ? overrideDiscount
          : selectedDistributor?.uid === dist.uid
            ? parseDiscountInputOrThrow(modalDiscountPercent)
            : dist.uid in distributorDiscountDrafts
              ? parseDiscountInputOrThrow(distributorDiscountDrafts[dist.uid])
              : normalizeDistributorDiscountPercent(dist.discountPercent);
      await adminUpdateDistributorStatus(dist, {
        status: nextStatus,
        rejectionReason: reason,
        discountPercent: resolvedDiscount,
      });
      setDistributorDiscountDrafts((prev) => {
        const next = { ...prev };
        delete next[dist.uid];
        return next;
      });
      if (selectedDistributor?.uid === dist.uid) {
        setSelectedDistributor(null);
      }
      setStatusFeedback(
        nextStatus === 'approved'
          ? `Approved distributor ${dist.fullName} (${dist.email}) with ${resolvedDiscount}% cart discount. Distributor login is now active.`
          : nextStatus === 'rejected'
            ? `Rejected distributor application for ${dist.fullName}.`
            : nextStatus === 'suspended'
              ? `Suspended distributor account for ${dist.fullName}.`
              : `Moved distributor ${dist.fullName} back to pending approval.`
      );
    } catch (err) {
      setStatusFeedback(formatActionError(err, 'Failed to update distributor status.'));
    } finally {
      setUpdatingDistributorUid(null);
    }
  }

  const totalRevenue = adminOrders
    .filter((o) => o.paymentStatus === 'verified')
    .reduce((acc, o) => acc + o.totalAmount, 0);
  const pendingCheckCount = adminOrders.filter(
    (o) => o.paymentStatus === 'pending_verification'
  ).length;
  const pendingDistributorCount = adminDistributors.filter((d) => d.status === 'pending').length;
  const approvedDistributorCount = adminDistributors.filter((d) => d.status === 'approved').length;
  const rejectedOrSuspendedDistributorCount = adminDistributors.filter(
    (d) => d.status === 'rejected' || d.status === 'suspended'
  ).length;
  const filteredDistributors =
    distributorFilter === 'all'
      ? adminDistributors
      : adminDistributors.filter((d) => d.status === distributorFilter);
  const activeCount = products.filter((p) => p.isActive).length;
  const lowStockCount = products.filter((p) => {
    const status = getEffectiveStockStatus(p);
    return status !== 'unlimited' && status !== 'upcoming' && p.stock <= 10;
  }).length;

  return (
    <section className="max-w-[1200px] mx-auto px-6 py-12 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#E1E5DD] pb-6">
        <div>
          <h1 className="font-serif text-3xl font-semibold text-[#161D18]">
            Bliss Admin Dashboard
          </h1>
          <p className="mt-1.5 text-sm text-[#556157]">
            Manage organic products and inventory, verify payments, and update delivery tracking.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {adminUsername && (
            <span className="text-xs text-[#556157]">
              Admin: <span className="font-mono font-medium text-[#161D18]">{adminUsername}</span>
            </span>
          )}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F2F4F0] rounded-lg w-fit">
            <button
              type="button"
              onClick={() => setTab('catalog')}
              className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'catalog'
                  ? 'bg-white text-[#161D18] shadow-sm'
                  : 'text-[#4A554D] hover:text-[#161D18]'
              }`}
            >
              Products ({products.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('orders')}
              className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 ${
                tab === 'orders'
                  ? 'bg-white text-[#161D18] shadow-sm'
                  : 'text-[#4A554D] hover:text-[#161D18]'
              }`}
            >
              <span>Orders &amp; Tracking ({adminOrders.length})</span>
              {pendingCheckCount > 0 && (
                <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#FFF3D6] text-[#8A5300]">
                  {pendingCheckCount} to verify
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('offline-orders');
                refreshAdminOrders();
              }}
              className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 ${
                tab === 'offline-orders'
                  ? 'bg-white text-[#161D18] shadow-sm'
                  : 'text-[#4A554D] hover:text-[#161D18]'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                Offline Orders &amp; Tracking (
                {adminOrders.filter((o) => o.salesChannel === 'offline').length})
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('customers');
                refreshAdminCustomers();
              }}
              className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'customers'
                  ? 'bg-white text-[#161D18] shadow-sm'
                  : 'text-[#4A554D] hover:text-[#161D18]'
              }`}
            >
              Customers &amp; Logins ({adminCustomers.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('distributors');
                refreshAdminDistributors();
              }}
              className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 ${
                tab === 'distributors'
                  ? 'bg-white text-[#161D18] shadow-sm'
                  : 'text-[#4A554D] hover:text-[#161D18]'
              }`}
            >
              <span>Distributors ({adminDistributors.length})</span>
              {pendingDistributorCount > 0 && (
                <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#FFF3D6] text-[#8A5300]">
                  {pendingDistributorCount} pending
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('coupons');
                refreshAdminCoupons();
              }}
              className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 ${
                tab === 'coupons'
                  ? 'bg-white text-[#161D18] shadow-sm'
                  : 'text-[#4A554D] hover:text-[#161D18]'
              }`}
            >
              <Tag className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Coupons ({adminCoupons.length})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('offline');
                refreshAdminOfflineProducts();
                refreshAdminOfflineAuth();
              }}
              className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 ${
                tab === 'offline'
                  ? 'bg-white text-[#161D18] shadow-sm'
                  : 'text-[#4A554D] hover:text-[#161D18]'
              }`}
            >
              <Store className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Offline Store ({adminOfflineProducts.length})</span>
            </button>
          </div>
          <button
            type="button"
            onClick={logoutAdmin}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#4A554D] border border-[#D4DBD1] rounded-lg hover:text-[#8C2D23] hover:border-[#E7C3BE] transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* Unified Full-Store Cloud Firestore Sync Banner */}
      <div
        className={`rounded-xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
          isCloudAdmin
            ? 'bg-[#F2F6F3] border-[#C7D2C5]'
            : 'bg-[#FFF9ED] border-[#E6D1A7]'
        }`}
      >
        <div className="flex items-start gap-3">
          {isCloudAdmin ? (
            <Cloud className="w-5 h-5 text-[#1A3A2A] shrink-0 mt-0.5" aria-hidden="true" />
          ) : (
            <CloudOff className="w-5 h-5 text-[#8A5300] shrink-0 mt-0.5" aria-hidden="true" />
          )}
          <div className="space-y-1 text-xs">
            <p
              className={`font-semibold ${
                isCloudAdmin ? 'text-[#1A3A2A]' : 'text-[#6F4E11]'
              }`}
            >
              {isCloudAdmin
                ? `Cloud Sync Connected (${cloudAdminEmail})`
                : 'Cloud Sync Disconnected — Changes Saved Locally Only'}
            </p>
            <p className={isCloudAdmin ? 'text-[#39423B]' : 'text-[#6F4E11]/90'}>
              {isCloudAdmin
                ? 'All store data (products, images, orders, invoices, payment verification, QR settings, and customer records) syncs in real time with Firebase Firestore across Preview and Hostinger.'
                : 'Connect your authorized Google Admin account so products, orders, invoices, payment records, and customers sync two-way between Preview and your live Hostinger site.'}
            </p>
            {cloudError && <p className="text-[#8C2D23] font-medium pt-0.5">{cloudError}</p>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {isCloudAdmin ? (
            <button
              type="button"
              disabled={cloudSyncBusy}
              onClick={async () => {
                setCloudError('');
                setStatusFeedback('');
                try {
                  const res = await syncLocalCatalogToCloud();
                  if (res.orderSyncFailedCount > 0) {
                    setCloudError(
                      `Cloud sync finished with ${res.orderSyncFailedCount} order sync error(s): ${res.orderSyncErrorMessage || 'Firestore rejected the order write.'} (${res.cloudOrdersCount}/${res.serverOrdersCount} orders in cloud).`
                    );
                  } else {
                    setStatusFeedback(
                      `Full cloud sync complete: ${res.syncedProducts} product(s), ${res.syncedCategories} category(ies), ${res.cloudOrdersCount} order(s) in cloud (${res.syncedOrders} updated, ${res.serverOrdersCount} on this server), and ${res.syncedCustomers} customer record(s).`
                    );
                  }
                } catch (err) {
                  setCloudError(
                    formatActionError(err, 'Unable to sync local store data to cloud.')
                  );
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1A3A2A] bg-white border border-[#C7D2C5] rounded-lg hover:bg-[#FAFBF9] disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${cloudSyncBusy ? 'animate-spin' : ''}`} />
              <span>{cloudSyncBusy ? 'Syncing...' : 'Sync All Data to Cloud'}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={cloudSyncBusy}
              onClick={async () => {
                setCloudError('');
                setStatusFeedback('');
                try {
                  await connectCloudAdmin();
                  setStatusFeedback(
                    'Cloud Sync connected! Products, orders, invoices, payments, and customer records now sync two-way via Firestore.'
                  );
                } catch (err) {
                  setCloudError(
                    formatActionError(err, 'Unable to connect Google Cloud Sync.')
                  );
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 cursor-pointer"
            >
              <Cloud className="w-3.5 h-3.5" />
              <span>{cloudSyncBusy ? 'Connecting...' : 'Connect Cloud Sync (Google)'}</span>
            </button>
          )}
        </div>
      </div>

      {statusFeedback && (
        <div className="p-3.5 rounded-lg bg-[#F2F6F3] border border-[#C7D2C5] text-xs text-[#1A3A2A] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusFeedback}</span>
        </div>
      )}

      {tab === 'catalog' && (
        <div className="space-y-6">

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-[#E1E5DD] rounded-xl p-5">
              <p className="text-xs text-[#556157]">Total Products</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#161D18] tabular-nums">
                {products.length}
              </p>
            </div>
            <div className="bg-white border border-[#E1E5DD] rounded-xl p-5">
              <p className="text-xs text-[#556157]">Visible in Store</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#1A3A2A] tabular-nums">
                {activeCount}
              </p>
            </div>
            <div className="bg-white border border-[#E1E5DD] rounded-xl p-5">
              <p className="text-xs text-[#556157]">Low Stock (≤ 10)</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#161D18] tabular-nums">
                {lowStockCount}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3">
            {products.length > 0 &&
              (confirmClearAll ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(false)}
                    className="px-3 py-2 text-xs font-medium text-[#4A554D] border border-[#D4DBD1] rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={clearingAll}
                    onClick={handleClearAllProducts}
                    className="px-3.5 py-2 text-xs font-semibold text-white bg-[#8C2D23] rounded-lg hover:bg-[#71221A] disabled:opacity-50 cursor-pointer"
                  >
                    {clearingAll ? 'Removing...' : 'Confirm Remove All'}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium text-[#8C2D23] border border-[#E7C3BE] rounded-lg hover:bg-[#FDF3F2] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove All Products</span>
                </button>
              ))}
            <button
              type="button"
              onClick={() => {
                setCategoryModalError('');
                setModalCategoryName('');
                setModalSubParentCat(categories[0] || '');
                setModalSubName('');
                setShowCategoriesModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium text-[#1A3A2A] border border-[#C7D2C5] bg-white rounded-lg hover:bg-[#F2F6F3] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Categories &amp; Subcategories</span>
            </button>
            <button
              type="button"
              onClick={openNewProductForm}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Product</span>
            </button>
          </div>

          <div className="bg-white border border-[#E1E5DD] rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E1E5DD] bg-[#FAFBF9] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 flex-1">
                <div className="relative min-w-[200px] flex-1 max-w-xs">
                  <Search className="w-3.5 h-3.5 text-[#6B766C] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search name, Product ID, category..."
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[#D4DBD1] rounded-md focus:outline-none focus:border-[#1A3A2A]"
                  />
                </div>

                <select
                  aria-label="Filter by category"
                  value={productCategoryFilter}
                  onChange={(e) => setProductCategoryFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-white border border-[#D4DBD1] rounded-md text-[#161D18] focus:outline-none focus:border-[#1A3A2A] cursor-pointer"
                >
                  <option value="all">All Categories</option>
                  {productFilterCategories.list.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                  {productFilterCategories.hasUncategorized && (
                    <option value="__uncategorized__">Uncategorized</option>
                  )}
                </select>

                <select
                  aria-label="Filter by stock status"
                  value={productStockFilter}
                  onChange={(e) =>
                    setProductStockFilter(
                      e.target.value as
                        | 'all'
                        | 'in_stock'
                        | 'low_stock'
                        | 'out_of_stock'
                        | 'unlimited'
                        | 'upcoming'
                    )
                  }
                  className="px-2.5 py-1.5 text-xs bg-white border border-[#D4DBD1] rounded-md text-[#161D18] focus:outline-none focus:border-[#1A3A2A] cursor-pointer"
                >
                  <option value="all">All Stock</option>
                  <option value="in_stock">In Stock</option>
                  <option value="low_stock">Low Stock (≤ 5)</option>
                  <option value="out_of_stock">Out of Stock</option>
                  <option value="unlimited">Unlimited</option>
                  <option value="upcoming">Upcoming</option>
                </select>

                <select
                  aria-label="Filter by visibility"
                  value={productVisibilityFilter}
                  onChange={(e) =>
                    setProductVisibilityFilter(
                      e.target.value as 'all' | 'visible' | 'hidden'
                    )
                  }
                  className="px-2.5 py-1.5 text-xs bg-white border border-[#D4DBD1] rounded-md text-[#161D18] focus:outline-none focus:border-[#1A3A2A] cursor-pointer"
                >
                  <option value="all">All Visibility</option>
                  <option value="visible">Visible</option>
                  <option value="hidden">Hidden</option>
                </select>
              </div>

              <div className="flex items-center gap-2.5 shrink-0 text-xs text-[#556157]">
                <span className="font-mono tabular-nums">
                  {filteredProducts.length} / {products.length}
                </span>
                {hasActiveProductFilters && (
                  <button
                    type="button"
                    onClick={resetProductFilters}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#1A3A2A] bg-white border border-[#C7D2C5] rounded-md hover:bg-[#F2F6F3] cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                    <span>Clear Filters</span>
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E1E5DD] bg-[#FAFBF9] font-semibold text-[#4A554D]">
                    <th className="py-3 px-4">Product</th>
                    <th className="py-3 px-4">Product ID</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4 text-right">Price</th>
                    <th className="py-3 px-4 text-right">Stock</th>
                    <th className="py-3 px-4">Visibility</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E1E5DD]">
                  {products.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-[#556157]">
                        No products in catalog yet. Click &ldquo;Add Product&rdquo; to create your
                        first item.
                      </td>
                    </tr>
                  ) : filteredProducts.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center space-y-2 text-[#556157]">
                        <p>No products match the selected filters.</p>
                        <button
                          type="button"
                          onClick={resetProductFilters}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#1A3A2A] bg-white border border-[#C7D2C5] rounded-md hover:bg-[#F2F6F3] cursor-pointer"
                        >
                          Clear Filters
                        </button>
                      </td>
                    </tr>
                  ) : (
                    filteredProducts.map((prod) => (
                      <tr key={prod.id} className="hover:bg-[#FAFBF9]">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <div className="w-12 h-9 rounded-md overflow-hidden bg-[#F2F4F0] border border-[#E1E5DD] shrink-0">
                              <ProductVisual
                                imageUrl={prod.imageUrl}
                                name={prod.name}
                                unitLabel={prod.unitLabel}
                              />
                            </div>
                            <div>
                              <p className="font-medium text-[#161D18]">{prod.name}</p>
                              <p className="text-[#556157]">
                                {prod.unitLabel}
                                {getProductImageList(prod).length > 1 && (
                                  <span className="ml-2 font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#F2F4F0] text-[#4A554D] border border-[#D4DBD1]">
                                    {getProductImageList(prod).length} images
                                  </span>
                                )}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono text-[#556157]">{prod.sku}</td>
                        <td className="py-3 px-4 text-[#39423B]">
                          {prod.category ? (
                            <p>{prod.category}</p>
                          ) : (
                            <p className="text-[#6B766C] italic">Uncategorized</p>
                          )}
                          {prod.subcategory && (
                            <p className="text-[11px] text-[#556157] mt-0.5">{prod.subcategory}</p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {formatCurrency(prod.price, 'INR')}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {(() => {
                            const status = getEffectiveStockStatus(prod);
                            if (status === 'unlimited') {
                              return <span className="text-[#1A3A2A] font-medium">Unlimited</span>;
                            }
                            if (status === 'upcoming') {
                              return <span className="text-[#6F4E11] font-medium">Upcoming</span>;
                            }
                            if (status === 'out_of_stock') {
                              return <span className="text-[#8C2D23] font-medium">Out of Stock</span>;
                            }
                            return prod.stock;
                          })()}
                        </td>
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => handleToggleProductVisibility(prod)}
                            className={`px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer ${
                              prod.isActive
                                ? 'border-[#C7D2C5] text-[#1A3A2A] bg-[#F2F6F3]'
                                : 'border-[#E1E5DD] text-[#556157] bg-[#FAFBF9]'
                            }`}
                          >
                            {prod.isActive ? 'Visible' : 'Hidden'}
                          </button>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                          <a
                            href={getProductPath(prod, products)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-block px-2.5 py-1.5 font-medium text-[#4A554D] border border-[#E1E5DD] rounded-md hover:text-[#1A3A2A] hover:border-[#C7D2C5]"
                          >
                            View
                          </a>
                          <button
                            type="button"
                            onClick={() => openEditProductForm(prod)}
                            className="px-3 py-1.5 font-medium text-[#1A3A2A] border border-[#C7D2C5] rounded-md hover:bg-[#F2F6F3] cursor-pointer"
                          >
                            Edit
                          </button>
                          {confirmDeleteId === prod.id ? (
                            <button
                              type="button"
                              onClick={() => handleDeleteProduct(prod)}
                              className="px-2.5 py-1.5 font-semibold text-white bg-[#8C2D23] rounded-md hover:bg-[#71221A] cursor-pointer"
                            >
                              Confirm
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(prod.id)}
                              aria-label={`Delete ${prod.name}`}
                              className="p-1.5 text-[#6B766C] hover:text-[#8C2D23] border border-[#E1E5DD] rounded-md cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5 inline" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'orders' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-[#E1E5DD] rounded-xl p-5">
              <p className="text-xs text-[#556157]">Total Orders</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#161D18] tabular-nums">
                {adminOrders.length}
              </p>
            </div>
            <div className="bg-white border border-[#E1E5DD] rounded-xl p-5">
              <p className="text-xs text-[#556157]">Verified Online Revenue</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#1A3A2A] tabular-nums">
                {formatCurrency(totalRevenue, 'INR')}
              </p>
            </div>
            <div
              className={`border rounded-xl p-5 ${
                pendingCheckCount > 0
                  ? 'bg-[#FFF9ED] border-[#E6D1A7]'
                  : 'bg-white border-[#E1E5DD]'
              }`}
            >
              <p className="text-xs text-[#556157]">Pending Payment Check</p>
              <p
                className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
                  pendingCheckCount > 0 ? 'text-[#8A5300]' : 'text-[#161D18]'
                }`}
              >
                {pendingCheckCount}
              </p>
            </div>
            <div className="bg-white border border-[#E1E5DD] rounded-xl p-5">
              <p className="text-xs text-[#556157]">Awaiting Dispatch</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#161D18] tabular-nums">
                {
                  adminOrders.filter(
                    (o) => o.deliveryStatus === 'order_placed' || o.deliveryStatus === 'packed'
                  ).length
                }
              </p>
            </div>
          </div>


          {pendingCheckCount > 0 && (
            <div className="p-3.5 rounded-lg bg-[#FFF9ED] border border-[#E6D1A7] text-xs text-[#6F4E11] flex items-center gap-2.5">
              <Clock className="w-4 h-4 shrink-0" />
              <span>
                <strong>{pendingCheckCount}</strong> order{pendingCheckCount === 1 ? '' : 's'} {pendingCheckCount === 1 ? 'is' : 'are'} awaiting manual payment verification. Review the transaction reference and click <strong>Mark Paid</strong> or <strong>Reject</strong>.
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="inline-flex items-center gap-1 p-1 bg-[#F2F4F0] rounded-lg">
              {(
                [
                  { id: 'all', label: `All (${adminOrders.length})` },
                  {
                    id: 'website',
                    label: `Website (${adminOrders.filter((o) => o.salesChannel !== 'offline').length})`,
                  },
                  {
                    id: 'offline',
                    label: `Offline Store (${adminOrders.filter((o) => o.salesChannel === 'offline').length})`,
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setOrderChannelFilter(opt.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    orderChannelFilter === opt.id
                      ? 'bg-white text-[#161D18] shadow-sm'
                      : 'text-[#4A554D] hover:text-[#161D18]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap justify-end gap-2.5">
              <button
                type="button"
                disabled={exportingExcel}
                onClick={async () => {
                  setExportingExcel(true);
                  setStatusFeedback('');
                  try {
                    await adminDownloadOrdersExcel();
                    setStatusFeedback('Downloaded customer orders Excel sheet (.xlsx).');
                  } catch (err) {
                    setStatusFeedback(
                      err instanceof Error ? err.message : 'Failed to export Excel sheet.'
                    );
                  } finally {
                    setExportingExcel(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>{exportingExcel ? 'Preparing Excel...' : 'Download Excel (.xlsx)'}</span>
              </button>
              <button
                type="button"
                disabled={adminOrdersLoading}
                onClick={() => refreshAdminOrders()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#161D18] border border-[#D4DBD1] rounded-lg hover:bg-[#F2F4F0] disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${adminOrdersLoading ? 'animate-spin' : ''}`} />
                <span>{adminOrdersLoading ? 'Refreshing...' : 'Refresh Orders'}</span>
              </button>
              {adminOrders.length > 0 && (
                confirmClearOrders ? (
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      disabled={clearingOrders}
                      onClick={handleClearAllOrders}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#8C2D23] rounded-lg hover:bg-[#6E2119] disabled:opacity-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{clearingOrders ? 'Resetting...' : 'Confirm Reset All'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={clearingOrders}
                      onClick={() => setConfirmClearOrders(false)}
                      className="px-3 py-2 text-xs font-medium text-[#161D18] border border-[#D4DBD1] rounded-lg hover:bg-[#F2F4F0] disabled:opacity-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClearOrders(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#8C2D23] border border-[#E7C3BE] bg-[#FDF3F2] rounded-lg hover:bg-[#FBE7E4] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear Orders &amp; Revenue</span>
                  </button>
                )
              )}
            </div>
          </div>

          {(() => {
            const toKolkataDayKey = (raw?: string): string => {
              const parsed = raw ? new Date(raw) : new Date();
              const safe = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
              return new Intl.DateTimeFormat('en-CA', {
                timeZone: 'Asia/Kolkata',
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
              }).format(safe);
            };
            const todayKey = toKolkataDayKey();
            const currentMonthPrefix = todayKey.slice(0, 7);
            const sevenDaysAgoKey = toKolkataDayKey(
              new Date(Date.now() - 6 * 24 * 60 * 60 * 1000).toISOString()
            );
            const ordQuery = orderSearch.trim().toLowerCase();

            const visibleOrders = adminOrders.filter((o) => {
              if (orderChannelFilter === 'offline' && o.salesChannel !== 'offline') return false;
              if (orderChannelFilter === 'website' && o.salesChannel === 'offline') return false;
              if (
                orderPaymentStatusFilter !== 'all' &&
                o.paymentStatus !== orderPaymentStatusFilter
              ) {
                return false;
              }
              if (
                orderDeliveryStatusFilter !== 'all' &&
                o.deliveryStatus !== orderDeliveryStatusFilter
              ) {
                return false;
              }
              if (orderDateFilter !== 'all') {
                const dayKey = toKolkataDayKey(
                  typeof o.createdAt === 'string' ? o.createdAt : undefined
                );
                if (orderDateFilter === 'today' && dayKey !== todayKey) return false;
                if (orderDateFilter === '7d' && dayKey < sevenDaysAgoKey) return false;
                if (orderDateFilter === 'month' && !dayKey.startsWith(currentMonthPrefix)) {
                  return false;
                }
              }
              if (!ordQuery) return true;
              const matchesItem = o.items.some(
                (it) =>
                  it.name.toLowerCase().includes(ordQuery) ||
                  it.sku.toLowerCase().includes(ordQuery)
              );
              return (
                o.orderNumber.toLowerCase().includes(ordQuery) ||
                (o.invoiceNumber || '').toLowerCase().includes(ordQuery) ||
                o.customerName.toLowerCase().includes(ordQuery) ||
                o.customerPhone.toLowerCase().includes(ordQuery) ||
                (o.customerEmail || '').toLowerCase().includes(ordQuery) ||
                (o.shippingAddress?.city || '').toLowerCase().includes(ordQuery) ||
                (o.trackingNumber || '').toLowerCase().includes(ordQuery) ||
                (o.paymentVerification?.transactionRef || '').toLowerCase().includes(ordQuery) ||
                matchesItem
              );
            });

            const hasActiveOrderFilters =
              orderChannelFilter !== 'all' ||
              orderSearch.trim().length > 0 ||
              orderDateFilter !== 'all' ||
              orderPaymentStatusFilter !== 'all' ||
              orderDeliveryStatusFilter !== 'all';

            const resetOrderFilters = () => {
              setOrderChannelFilter('all');
              setOrderSearch('');
              setOrderDateFilter('all');
              setOrderPaymentStatusFilter('all');
              setOrderDeliveryStatusFilter('all');
            };

            return (
              <div className="bg-white border border-[#E1E5DD] rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-[#E1E5DD] bg-[#FAFBF9] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 flex-1">
                    <div className="relative min-w-[200px] flex-1 max-w-xs">
                      <Search className="w-3.5 h-3.5 text-[#6B766C] absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        placeholder="Search order, invoice, customer, ref..."
                        value={orderSearch}
                        onChange={(e) => setOrderSearch(e.target.value)}
                        className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[#D4DBD1] rounded-md focus:outline-none focus:border-[#1A3A2A]"
                      />
                    </div>

                    <select
                      aria-label="Filter orders by date"
                      value={orderDateFilter}
                      onChange={(e) =>
                        setOrderDateFilter(
                          e.target.value as 'all' | 'today' | '7d' | 'month'
                        )
                      }
                      className="px-2.5 py-1.5 text-xs bg-white border border-[#D4DBD1] rounded-md text-[#161D18] focus:outline-none focus:border-[#1A3A2A] cursor-pointer"
                    >
                      <option value="all">All Dates</option>
                      <option value="today">Today</option>
                      <option value="7d">Last 7 Days</option>
                      <option value="month">This Month</option>
                    </select>

                    <select
                      aria-label="Filter orders by payment status"
                      value={orderPaymentStatusFilter}
                      onChange={(e) =>
                        setOrderPaymentStatusFilter(
                          e.target.value as 'all' | PaymentStatusType
                        )
                      }
                      className="px-2.5 py-1.5 text-xs bg-white border border-[#D4DBD1] rounded-md text-[#161D18] focus:outline-none focus:border-[#1A3A2A] cursor-pointer"
                    >
                      <option value="all">All Payments</option>
                      <option value="pending_verification">Pending Verification</option>
                      <option value="verified">Verified</option>
                      <option value="failed">Failed</option>
                      <option value="refunded">Refunded</option>
                    </select>

                    <select
                      aria-label="Filter orders by delivery status"
                      value={orderDeliveryStatusFilter}
                      onChange={(e) =>
                        setOrderDeliveryStatusFilter(
                          e.target.value as 'all' | DeliveryStatusType
                        )
                      }
                      className="px-2.5 py-1.5 text-xs bg-white border border-[#D4DBD1] rounded-md text-[#161D18] focus:outline-none focus:border-[#1A3A2A] cursor-pointer"
                    >
                      <option value="all">All Delivery Status</option>
                      <option value="order_placed">Order Placed</option>
                      <option value="packed">Packed</option>
                      <option value="shipped">Shipped</option>
                      <option value="out_for_delivery">Out for Delivery</option>
                      <option value="delivered">Delivered</option>
                      <option value="cancelled">Cancelled</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0 text-xs text-[#556157]">
                    <span className="font-mono tabular-nums">
                      {visibleOrders.length} / {adminOrders.length}
                    </span>
                    {hasActiveOrderFilters && (
                      <button
                        type="button"
                        onClick={resetOrderFilters}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#1A3A2A] bg-white border border-[#C7D2C5] rounded-md hover:bg-[#F2F6F3] cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                        <span>Clear Filters</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[#E1E5DD] bg-[#FAFBF9] font-semibold text-[#4A554D]">
                        <th className="py-3 px-4">Order &amp; Invoice</th>
                        <th className="py-3 px-4">Customer</th>
                        <th className="py-3 px-4">Payment Verification</th>
                        <th className="py-3 px-4">Delivery Status</th>
                        <th className="py-3 px-4 text-right">Amount</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E1E5DD]">
                      {(() => {
                        if (visibleOrders.length === 0) {
                          return (
                            <tr>
                              <td colSpan={6} className="py-10 text-center space-y-2 text-[#556157]">
                                <p>
                                  {adminOrders.length === 0
                                    ? 'No orders recorded yet.'
                                    : 'No orders match the selected filters.'}
                                </p>
                                {hasActiveOrderFilters && (
                                  <button
                                    type="button"
                                    onClick={resetOrderFilters}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#1A3A2A] bg-white border border-[#C7D2C5] rounded-md hover:bg-[#F2F6F3] cursor-pointer"
                                  >
                                    Clear Filters
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        }
                    return visibleOrders.map((order) => {
                      const isPendingCheck = order.paymentStatus === 'pending_verification';
                      const isFailedPay = order.paymentStatus === 'failed';
                      const isBusyOrder = quickPayBusyId === order.id;
                      const isOfflineOrd = order.salesChannel === 'offline';
                      return (
                        <tr
                          key={order.id}
                          className={
                            isPendingCheck
                              ? 'bg-[#FFFDF7] hover:bg-[#FFF9ED]'
                              : 'hover:bg-[#FAFBF9]'
                          }
                        >
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-1.5">
                              <p className="font-mono font-semibold text-[#161D18]">
                                {order.orderNumber}
                              </p>
                              <span
                                className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${
                                  isOfflineOrd
                                    ? 'bg-[#E9F3EC] text-[#1A3A2A]'
                                    : 'bg-[#F2F4F0] text-[#556157]'
                                }`}
                              >
                                {isOfflineOrd ? 'Offline Store' : 'Website'}
                              </span>
                            </div>
                            <p className="font-mono text-[#6B766C] mt-0.5">
                              {order.paymentStatus === 'verified' && order.invoiceNumber
                                ? order.invoiceNumber
                                : 'Invoice pending payment'}
                            </p>
                          </td>
                          <td className="py-3.5 px-4">
                            <p className="font-medium text-[#161D18]">{order.customerName}</p>
                            <p className="text-[#556157]">{order.customerPhone}</p>
                            <p className="text-[#6B766C]">{order.shippingAddress.city}</p>
                          </td>
                          <td className="py-3.5 px-4 space-y-1">
                            {order.paymentStatus === 'verified' ? (
                              <p className="inline-flex items-center gap-1 font-medium text-[#1A3A2A]">
                                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                                <span>Verified</span>
                              </p>
                            ) : isPendingCheck ? (
                              <p className="inline-flex items-center gap-1 font-semibold text-[#8A5300]">
                                <Clock className="w-3.5 h-3.5 shrink-0" />
                                <span>Pending Manual Check</span>
                              </p>
                            ) : isFailedPay ? (
                              <p className="inline-flex items-center gap-1 font-semibold text-[#8C2D23]">
                                <XCircle className="w-3.5 h-3.5 shrink-0" />
                                <span>Failed / Rejected</span>
                              </p>
                            ) : (
                              <p className="inline-flex items-center gap-1 font-medium text-[#4A554D]">
                                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                                <span>{order.paymentStatus}</span>
                              </p>
                            )}
                            <p className="text-[11px] text-[#556157]">
                              {order.paymentVerification.gateway}
                            </p>
                            <p className="font-mono text-[#161D18]">
                              UTR / Ref: {order.paymentVerification.transactionRef}
                            </p>
                          </td>
                          <td className="py-3.5 px-4">
                            <p className="font-medium text-[#161D18]">
                              {order.deliveryStatus.replace(/_/g, ' ')}
                            </p>
                            {quickTrackOrderId === order.id ? (
                              <div className="mt-1.5 flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={quickTrackValue}
                                  onChange={(e) => setQuickTrackValue(e.target.value)}
                                  placeholder="Enter tracking #"
                                  className="w-36 px-2 py-1 text-xs font-mono border border-[#1A3A2A] rounded bg-white focus:outline-none"
                                />
                                <button
                                  type="button"
                                  disabled={savingQuickTrack}
                                  onClick={() => handleQuickTrackingSave(order)}
                                  className="px-2 py-1 text-[11px] font-semibold text-white bg-[#1A3A2A] rounded hover:bg-[#132B1F] disabled:opacity-50 cursor-pointer"
                                >
                                  {savingQuickTrack ? '...' : 'Save'}
                                </button>
                                <button
                                  type="button"
                                  disabled={savingQuickTrack}
                                  onClick={() => {
                                    setQuickTrackOrderId(null);
                                    setQuickTrackValue('');
                                  }}
                                  className="px-1.5 py-1 text-[11px] text-[#556157] hover:text-[#161D18] cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <div className="mt-0.5 flex items-center gap-2">
                                <span className="font-mono text-[#6B766C]">
                                  {order.trackingNumber || '—'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setQuickTrackOrderId(order.id);
                                    setQuickTrackValue(order.trackingNumber || '');
                                  }}
                                  className="text-[11px] font-medium text-[#1A3A2A] hover:underline cursor-pointer"
                                >
                                  {order.trackingNumber ? 'Edit' : 'Add Tracking'}
                                </button>
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono font-medium tabular-nums">
                            <p>{formatCurrency(order.totalAmount, order.currency)}</p>
                            {(order.discountAmount || 0) > 0 && (
                              <p className="text-[11px] font-sans font-normal text-[#1A3A2A]">
                                -{normalizeDistributorDiscountPercent(order.discountPercent)}% dist. discount
                              </p>
                            )}
                            {(order.couponDiscountAmount || 0) > 0 && (
                              <p className="text-[11px] font-sans font-normal text-[#1A3A2A]">
                                -{formatCurrency(order.couponDiscountAmount || 0, order.currency)}{' '}
                                {isStorewideBogoCode(order.couponCode)
                                  ? '(1+1 Storewide Offer)'
                                  : order.couponCode
                                    ? `(${order.couponCode})`
                                    : 'coupon'}
                              </p>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              {isPendingCheck && (
                                <>
                                  <button
                                    type="button"
                                    disabled={isBusyOrder}
                                    onClick={() => handleQuickPaymentDecision(order, 'verified')}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold text-white bg-[#1A3A2A] rounded-md hover:bg-[#132B1F] disabled:opacity-50 cursor-pointer"
                                  >
                                    <CheckCircle2 className="w-3 h-3" />
                                    <span>{isBusyOrder ? '...' : 'Mark Paid'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusyOrder}
                                    onClick={() => handleQuickPaymentDecision(order, 'failed')}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium text-[#8C2D23] border border-[#E7C3BE] bg-white rounded-md hover:bg-[#FDF3F2] disabled:opacity-50 cursor-pointer"
                                  >
                                    <XCircle className="w-3 h-3" />
                                    <span>Reject</span>
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => openOrderEditor(order)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium text-[#161D18] border border-[#D4DBD1] rounded-md hover:bg-[#F2F4F0] cursor-pointer"
                              >
                                <Truck className="w-3 h-3" />
                                <span>Manage</span>
                              </button>
                              {order.paymentStatus === 'verified' && Boolean(order.invoiceNumber) && (
                                <button
                                  type="button"
                                  onClick={() => onOpenInvoice(order)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium text-[#1A3A2A] border border-[#C7D2C5] rounded-md hover:bg-[#F2F6F3] cursor-pointer"
                                >
                                  <FileText className="w-3 h-3" />
                                  <span>Invoice</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    });
                  })()}
                </tbody>
              </table>
            </div>
          </div>
            );
          })()}
        </div>
      )}


      {tab === 'offline-orders' && (() => {
        const toKolkataDayKey = (raw?: string): string => {
          const parsed = raw ? new Date(raw) : new Date();
          const safe = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
          return new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Kolkata',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
          }).format(safe);
        };
        const todayKey = toKolkataDayKey();
        const currentMonthPrefix = todayKey.slice(0, 7);
        const sevenDaysAgoMs = Date.now() - 6 * 24 * 60 * 60 * 1000;
        const sevenDaysAgoKey = toKolkataDayKey(new Date(sevenDaysAgoMs).toISOString());

        const allOfflineOrders = adminOrders.filter((o) => o.salesChannel === 'offline');
        const q = offlineOrderSearch.trim().toLowerCase();

        const filteredOfflineOrders = allOfflineOrders.filter((order) => {
          if (offlineOrderPaymentFilter === 'cash' && order.paymentMethod !== 'cash') return false;
          if (offlineOrderPaymentFilter === 'online' && order.paymentMethod === 'cash') return false;
          if (
            offlineOrderPaymentStatusFilter !== 'all' &&
            order.paymentStatus !== offlineOrderPaymentStatusFilter
          ) {
            return false;
          }
          if (
            offlineOrderDeliveryStatusFilter !== 'all' &&
            order.deliveryStatus !== offlineOrderDeliveryStatusFilter
          ) {
            return false;
          }

          const dayKey = toKolkataDayKey(
            typeof order.createdAt === 'string' ? order.createdAt : undefined
          );
          if (offlineOrderDateFilter === 'today' && dayKey !== todayKey) return false;
          if (offlineOrderDateFilter === '7d' && dayKey < sevenDaysAgoKey) return false;
          if (offlineOrderDateFilter === 'month' && !dayKey.startsWith(currentMonthPrefix)) {
            return false;
          }

          if (!q) return true;
          const matchesItem = order.items.some(
            (it) =>
              it.name.toLowerCase().includes(q) ||
              it.sku.toLowerCase().includes(q)
          );
          return (
            order.orderNumber.toLowerCase().includes(q) ||
            (order.invoiceNumber || '').toLowerCase().includes(q) ||
            order.customerName.toLowerCase().includes(q) ||
            order.customerPhone.toLowerCase().includes(q) ||
            (order.offlineCashier || '').toLowerCase().includes(q) ||
            (order.trackingNumber || '').toLowerCase().includes(q) ||
            (order.paymentVerification?.transactionRef || '').toLowerCase().includes(q) ||
            matchesItem
          );
        });

        const verifiedFiltered = filteredOfflineOrders.filter(
          (o) => o.paymentStatus === 'verified'
        );
        const filteredRevenue = verifiedFiltered.reduce((sum, o) => sum + o.totalAmount, 0);
        const filteredCashRevenue = verifiedFiltered
          .filter((o) => o.paymentMethod === 'cash')
          .reduce((sum, o) => sum + o.totalAmount, 0);
        const filteredOnlineRevenue = verifiedFiltered
          .filter((o) => o.paymentMethod !== 'cash')
          .reduce((sum, o) => sum + o.totalAmount, 0);
        const filteredItemsSold = verifiedFiltered.reduce(
          (sum, o) => sum + o.items.reduce((acc, it) => acc + it.quantity, 0),
          0
        );

        return (
          <div className="space-y-6">
            {/* Offline Order & Selling KPI Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-[#E1E5DD] rounded-xl p-5">
                <p className="text-xs text-[#556157]">Offline Counter Bills</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-[#161D18] tabular-nums">
                  {filteredOfflineOrders.length}
                </p>
                {filteredOfflineOrders.length !== allOfflineOrders.length && (
                  <p className="mt-0.5 text-[11px] text-[#6B766C]">
                    of {allOfflineOrders.length} total bills
                  </p>
                )}
              </div>
              <div className="bg-white border border-[#E1E5DD] rounded-xl p-5">
                <p className="text-xs text-[#556157]">Verified Offline Sales</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-[#1A3A2A] tabular-nums">
                  {formatCurrency(filteredRevenue, 'INR')}
                </p>
              </div>
              <div className="bg-white border border-[#E1E5DD] rounded-xl p-5">
                <p className="text-xs text-[#556157]">Cash / Online Split</p>
                <p className="mt-1 font-mono text-sm font-semibold text-[#161D18] tabular-nums">
                  Cash: {formatCurrency(filteredCashRevenue, 'INR')}
                </p>
                <p className="font-mono text-xs text-[#556157] tabular-nums">
                  Online: {formatCurrency(filteredOnlineRevenue, 'INR')}
                </p>
              </div>
              <div className="bg-white border border-[#E1E5DD] rounded-xl p-5">
                <p className="text-xs text-[#556157]">Total Units Sold</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-[#161D18] tabular-nums">
                  {filteredItemsSold}
                </p>
              </div>
            </div>

            {/* Filters, Search & Sheet Export Bar */}
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="inline-flex items-center gap-1 p-1 bg-[#F2F4F0] rounded-lg">
                  {(
                    [
                      { id: 'all', label: 'All Dates' },
                      { id: 'today', label: 'Today' },
                      { id: '7d', label: 'Last 7 Days' },
                      { id: 'month', label: 'This Month' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setOfflineOrderDateFilter(opt.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                        offlineOrderDateFilter === opt.id
                          ? 'bg-white text-[#161D18] shadow-sm'
                          : 'text-[#4A554D] hover:text-[#161D18]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="inline-flex items-center gap-1 p-1 bg-[#F2F4F0] rounded-lg">
                  {(
                    [
                      { id: 'all', label: 'All Payments' },
                      { id: 'cash', label: 'Cash' },
                      { id: 'online', label: 'Online / Card' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setOfflineOrderPaymentFilter(opt.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                        offlineOrderPaymentFilter === opt.id
                          ? 'bg-white text-[#161D18] shadow-sm'
                          : 'text-[#4A554D] hover:text-[#161D18]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="relative min-w-[220px]">
                  <Search className="w-3.5 h-3.5 text-[#6B766C] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search order, invoice, phone, product..."
                    value={offlineOrderSearch}
                    onChange={(e) => setOfflineOrderSearch(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                  />
                </div>

                <select
                  aria-label="Filter offline orders by payment status"
                  value={offlineOrderPaymentStatusFilter}
                  onChange={(e) =>
                    setOfflineOrderPaymentStatusFilter(
                      e.target.value as 'all' | PaymentStatusType
                    )
                  }
                  className="px-2.5 py-1.5 text-xs bg-white border border-[#D4DBD1] rounded-md text-[#161D18] focus:outline-none focus:border-[#1A3A2A] cursor-pointer"
                >
                  <option value="all">All Payment Status</option>
                  <option value="verified">Verified</option>
                  <option value="pending_verification">Pending Verification</option>
                  <option value="failed">Failed</option>
                  <option value="refunded">Refunded</option>
                </select>

                <select
                  aria-label="Filter offline orders by delivery status"
                  value={offlineOrderDeliveryStatusFilter}
                  onChange={(e) =>
                    setOfflineOrderDeliveryStatusFilter(
                      e.target.value as 'all' | DeliveryStatusType
                    )
                  }
                  className="px-2.5 py-1.5 text-xs bg-white border border-[#D4DBD1] rounded-md text-[#161D18] focus:outline-none focus:border-[#1A3A2A] cursor-pointer"
                >
                  <option value="all">All Delivery Status</option>
                  <option value="delivered">Delivered</option>
                  <option value="order_placed">Order Placed</option>
                  <option value="packed">Packed</option>
                  <option value="shipped">Shipped</option>
                  <option value="out_for_delivery">Out for Delivery</option>
                  <option value="cancelled">Cancelled</option>
                </select>

                {(offlineOrderDateFilter !== 'all' ||
                  offlineOrderPaymentFilter !== 'all' ||
                  offlineOrderPaymentStatusFilter !== 'all' ||
                  offlineOrderDeliveryStatusFilter !== 'all' ||
                  offlineOrderSearch.trim().length > 0) && (
                  <button
                    type="button"
                    onClick={() => {
                      setOfflineOrderDateFilter('all');
                      setOfflineOrderPaymentFilter('all');
                      setOfflineOrderPaymentStatusFilter('all');
                      setOfflineOrderDeliveryStatusFilter('all');
                      setOfflineOrderSearch('');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#1A3A2A] bg-white border border-[#C7D2C5] rounded-md hover:bg-[#F2F6F3] cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                    <span>Clear Filters</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  disabled={exportingOfflineExcel}
                  onClick={async () => {
                    setExportingOfflineExcel(true);
                    setStatusFeedback('');
                    try {
                      await adminDownloadOfflineOrdersExcel();
                      setStatusFeedback(
                        'Downloaded Offline Orders & Daily Sales Tracking Excel sheet (.xlsx).'
                      );
                    } catch (err) {
                      setStatusFeedback(
                        err instanceof Error
                          ? err.message
                          : 'Failed to export offline store Excel sheet.'
                      );
                    } finally {
                      setExportingOfflineExcel(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>
                    {exportingOfflineExcel ? 'Preparing Excel...' : 'Download Excel (.xlsx)'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={adminOrdersLoading}
                  onClick={() => refreshAdminOrders()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#161D18] border border-[#D4DBD1] rounded-lg hover:bg-[#F2F4F0] disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${adminOrdersLoading ? 'animate-spin' : ''}`} />
                  <span>{adminOrdersLoading ? 'Refreshing...' : 'Refresh Sheet'}</span>
                </button>
              </div>
            </div>

            {/* Offline Orders & Selling Tracking Table */}
            <div className="bg-white border border-[#E1E5DD] rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E1E5DD] bg-[#FAFBF9] font-semibold text-[#4A554D]">
                      <th className="py-3 px-4">Order &amp; Invoice</th>
                      <th className="py-3 px-4">Customer &amp; Cashier</th>
                      <th className="py-3 px-4">Products Sold</th>
                      <th className="py-3 px-4">Payment &amp; Ref</th>
                      <th className="py-3 px-4">Status &amp; Tracking</th>
                      <th className="py-3 px-4 text-right">Amount</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E1E5DD]">
                    {filteredOfflineOrders.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-12 text-center text-[#556157]">
                          {allOfflineOrders.length === 0
                            ? 'No offline store orders recorded yet.'
                            : 'No offline store orders match your current filters.'}
                        </td>
                      </tr>
                    ) : (
                      filteredOfflineOrders.map((order) => {
                        const unitCount = order.items.reduce((sum, it) => sum + it.quantity, 0);
                        return (
                          <tr key={order.id} className="hover:bg-[#FAFBF9]">
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <p className="font-mono font-semibold text-[#161D18]">
                                {order.orderNumber}
                              </p>
                              <p className="font-mono text-[#6B766C] mt-0.5">
                                {order.paymentStatus === 'verified' && order.invoiceNumber
                                  ? order.invoiceNumber
                                  : 'Invoice pending'}
                              </p>
                              <p className="font-mono text-[11px] text-[#6B766C] mt-0.5">
                                {new Date(order.createdAt as string).toLocaleString('en-IN')}
                              </p>
                            </td>
                            <td className="py-3.5 px-4">
                              <p className="font-medium text-[#161D18]">{order.customerName}</p>
                              <p className="font-mono text-[#556157]">{order.customerPhone}</p>
                              <p className="font-mono text-[11px] text-[#6B766C] mt-0.5">
                                Cashier: {order.offlineCashier || 'offline-cashier'}
                              </p>
                            </td>
                            <td className="py-3.5 px-4 max-w-[240px]">
                              <p className="font-medium text-[#161D18]">{unitCount} unit(s)</p>
                              <p className="text-[11px] text-[#556157] line-clamp-2 mt-0.5">
                                {order.items
                                  .map((it) => `${it.name} × ${it.quantity}`)
                                  .join(', ')}
                              </p>
                            </td>
                            <td className="py-3.5 px-4 space-y-0.5">
                              {order.paymentStatus === 'verified' ? (
                                <p className="inline-flex items-center gap-1 font-medium text-[#1A3A2A]">
                                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                                  <span>Verified</span>
                                </p>
                              ) : (
                                <p className="inline-flex items-center gap-1 font-medium text-[#8A5300]">
                                  <Clock className="w-3.5 h-3.5 shrink-0" />
                                  <span>{order.paymentStatus}</span>
                                </p>
                              )}
                              <p className="text-[11px] text-[#556157]">
                                {order.paymentMethod === 'cash'
                                  ? 'Cash at Counter'
                                  : order.paymentVerification.gateway}
                              </p>
                              <p className="font-mono text-[11px] text-[#6B766C]">
                                Ref: {order.paymentVerification.transactionRef}
                              </p>
                            </td>
                            <td className="py-3.5 px-4">
                              <p className="font-medium text-[#161D18] capitalize">
                                {order.deliveryStatus.replace(/_/g, ' ')}
                              </p>
                              {quickTrackOrderId === order.id ? (
                                <div className="mt-1.5 flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    value={quickTrackValue}
                                    onChange={(e) => setQuickTrackValue(e.target.value)}
                                    placeholder="Tracking / note #"
                                    className="w-32 px-2 py-1 text-xs font-mono border border-[#1A3A2A] rounded bg-white focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    disabled={savingQuickTrack}
                                    onClick={() => handleQuickTrackingSave(order)}
                                    className="px-2 py-1 text-[11px] font-semibold text-white bg-[#1A3A2A] rounded hover:bg-[#132B1F] disabled:opacity-50 cursor-pointer"
                                  >
                                    {savingQuickTrack ? '...' : 'Save'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={savingQuickTrack}
                                    onClick={() => {
                                      setQuickTrackOrderId(null);
                                      setQuickTrackValue('');
                                    }}
                                    className="px-1.5 py-1 text-[11px] text-[#556157] hover:text-[#161D18] cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <div className="mt-0.5 flex items-center gap-2">
                                  <span className="font-mono text-[#6B766C]">
                                    {order.trackingNumber || '—'}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setQuickTrackOrderId(order.id);
                                      setQuickTrackValue(order.trackingNumber || '');
                                    }}
                                    className="text-[11px] font-medium text-[#1A3A2A] hover:underline cursor-pointer"
                                  >
                                    {order.trackingNumber ? 'Edit' : 'Add Ref'}
                                  </button>
                                </div>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono font-medium tabular-nums whitespace-nowrap">
                              <p>{formatCurrency(order.totalAmount, order.currency)}</p>
                              {(order.couponDiscountAmount || 0) > 0 && (
                                <p className="text-[11px] font-sans font-normal text-[#1A3A2A]">
                                  -{formatCurrency(order.couponDiscountAmount || 0, order.currency)}{' '}
                                  {isStorewideBogoCode(order.couponCode)
                                    ? '(1+1 Storewide)'
                                    : order.couponCode
                                      ? `(${order.couponCode})`
                                      : 'offer'}
                                </p>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openOrderEditor(order)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium text-[#161D18] border border-[#D4DBD1] rounded-md hover:bg-[#F2F4F0] cursor-pointer"
                                >
                                  <Truck className="w-3 h-3" />
                                  <span>Manage</span>
                                </button>
                                {order.paymentStatus === 'verified' && Boolean(order.invoiceNumber) && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenInvoice(order)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium text-[#1A3A2A] border border-[#C7D2C5] rounded-md hover:bg-[#F2F6F3] cursor-pointer"
                                  >
                                    <FileText className="w-3 h-3" />
                                    <span>Invoice</span>
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })()}

      {tab === 'customers' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-[#E1E5DD] rounded-xl p-5">
              <p className="text-xs text-[#556157]">Registered Customers</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#161D18] tabular-nums">
                {adminCustomers.length}
              </p>
            </div>
            <div className="bg-white border border-[#E1E5DD] rounded-xl p-5">
              <p className="text-xs text-[#556157]">Verified Accounts</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#1A3A2A] tabular-nums">
                {adminCustomers.filter((c) => c.emailVerified).length}
              </p>
            </div>
            <div className="bg-white border border-[#E1E5DD] rounded-xl p-5">
              <p className="text-xs text-[#556157]">Recorded Sign-In &amp; Login Events</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#161D18] tabular-nums">
                {adminLoginEvents.length}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-[#F2F4F0] rounded-lg w-fit">
              <button
                type="button"
                onClick={() => setCustomerSubTab('accounts')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  customerSubTab === 'accounts'
                    ? 'bg-white text-[#161D18] shadow-sm'
                    : 'text-[#4A554D] hover:text-[#161D18]'
                }`}
              >
                Sign-In Accounts ({adminCustomers.length})
              </button>
              <button
                type="button"
                onClick={() => setCustomerSubTab('logins')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  customerSubTab === 'logins'
                    ? 'bg-white text-[#161D18] shadow-sm'
                    : 'text-[#4A554D] hover:text-[#161D18]'
                }`}
              >
                Login History ({adminLoginEvents.length})
              </button>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                disabled={exportingExcel}
                onClick={async () => {
                  setExportingExcel(true);
                  setStatusFeedback('');
                  try {
                    await adminDownloadCustomersExcel();
                    setStatusFeedback(
                      'Downloaded admin-only sign-in, login, and orders Excel sheet (.xlsx).'
                    );
                  } catch (err) {
                    setStatusFeedback(
                      err instanceof Error ? err.message : 'Failed to export Excel sheet.'
                    );
                  } finally {
                    setExportingExcel(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>{exportingExcel ? 'Preparing Excel...' : 'Download Excel (.xlsx)'}</span>
              </button>
              <button
                type="button"
                disabled={adminCustomersLoading}
                onClick={() => refreshAdminCustomers()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#161D18] border border-[#D4DBD1] rounded-lg hover:bg-[#F2F4F0] disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${adminCustomersLoading ? 'animate-spin' : ''}`}
                />
                <span>{adminCustomersLoading ? 'Refreshing...' : 'Refresh Data'}</span>
              </button>
            </div>
          </div>

          <div className="p-3 rounded-lg bg-[#FAFBF9] border border-[#E1E5DD] text-xs text-[#556157] flex items-center gap-2">
            <Users className="w-4 h-4 text-[#1A3A2A] shrink-0" />
            <span>
              Admin-only view: Customer sign-in profiles, login activity, and Excel exports are restricted exclusively to authenticated Store Admin sessions.
            </span>
          </div>

          {customerSubTab === 'accounts' ? (
            <div className="bg-white border border-[#E1E5DD] rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E1E5DD] bg-[#FAFBF9] font-semibold text-[#4A554D]">
                      <th className="py-3 px-4">ID</th>
                      <th className="py-3 px-4">Customer Details</th>
                      <th className="py-3 px-4">Sign-In Method</th>
                      <th className="py-3 px-4">Address</th>
                      <th className="py-3 px-4">Orders &amp; Logins</th>
                      <th className="py-3 px-4">Last Login</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E1E5DD]">
                    {adminCustomers.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-[#556157]">
                          No customer sign-in records recorded yet.
                        </td>
                      </tr>
                    ) : (
                      adminCustomers.map((cust) => {
                        const fullAddr = [
                          cust.addressLine1,
                          cust.city,
                          cust.state,
                          cust.postalCode,
                          cust.country,
                        ]
                          .map((s) => (s || '').trim())
                          .filter(Boolean)
                          .join(', ');
                        return (
                          <tr key={cust.uid} className="hover:bg-[#FAFBF9]">
                            <td className="py-3.5 px-4 font-mono font-semibold text-[#161D18]">
                              {cust.customerNumber}
                            </td>
                            <td className="py-3.5 px-4">
                              <p className="font-medium text-[#161D18]">{cust.displayName}</p>
                              <p className="text-[#556157]">{cust.email || '—'}</p>
                              <p className="font-mono text-[#6B766C]">{cust.phone || 'No phone'}</p>
                            </td>
                            <td className="py-3.5 px-4">
                              <p className="font-medium text-[#161D18]">{cust.authProvider}</p>
                              <p
                                className={
                                  cust.emailVerified
                                    ? 'text-[#1A3A2A] font-medium'
                                    : 'text-[#9A5B13]'
                                }
                              >
                                {cust.emailVerified ? 'Verified' : 'Unverified'}
                              </p>
                            </td>
                            <td className="py-3.5 px-4 max-w-[240px]">
                              <p className="text-[#39423B] break-words">{fullAddr || '—'}</p>
                            </td>
                            <td className="py-3.5 px-4">
                              <p className="font-mono text-[#161D18]">
                                {cust.totalOrders ?? 0} orders ({formatCurrency(cust.totalSpent ?? 0, 'INR')})
                              </p>
                              <p className="text-[#556157]">{cust.loginCount} logins</p>
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap text-[#556157]">
                              <p>{new Date(cust.lastLoginAt).toLocaleDateString('en-IN')}</p>
                              <p className="text-[#6B766C]">
                                {new Date(cust.lastLoginAt).toLocaleTimeString('en-IN', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </p>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="bg-white border border-[#E1E5DD] rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E1E5DD] bg-[#FAFBF9] font-semibold text-[#4A554D]">
                      <th className="py-3 px-4">Log #</th>
                      <th className="py-3 px-4">Date &amp; Time</th>
                      <th className="py-3 px-4">Role &amp; Activity</th>
                      <th className="py-3 px-4">Name &amp; Account</th>
                      <th className="py-3 px-4">Phone</th>
                      <th className="py-3 px-4">Sign-In Method</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E1E5DD]">
                    {adminLoginEvents.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-[#556157]">
                          No login history events recorded yet.
                        </td>
                      </tr>
                    ) : (
                      adminLoginEvents.map((evt) => (
                        <tr key={evt.id} className="hover:bg-[#FAFBF9]">
                          <td className="py-3 px-4 font-mono font-semibold text-[#161D18]">
                            {evt.entryNumber}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap text-[#556157]">
                            {new Date(evt.timestampIso).toLocaleString('en-IN', {
                              year: 'numeric',
                              month: 'short',
                              day: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-medium text-[#161D18]">{evt.eventType}</p>
                            <p className="text-[#6B766C]">{evt.accountType}</p>
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-medium text-[#161D18]">{evt.name}</p>
                            <p className="text-[#556157]">{evt.email || evt.userIdentifier}</p>
                          </td>
                          <td className="py-3 px-4 font-mono text-[#556157]">
                            {evt.phone || '—'}
                          </td>
                          <td className="py-3 px-4">
                            <p className="text-[#161D18]">{evt.authMethod}</p>
                            <p className="text-[#6B766C]">{evt.emailVerified}</p>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'distributors' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-[#E1E5DD] rounded-xl p-5">
              <p className="text-xs text-[#556157]">Total Distributors</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#161D18] tabular-nums">
                {adminDistributors.length}
              </p>
            </div>
            <div
              className={`border rounded-xl p-5 ${
                pendingDistributorCount > 0
                  ? 'bg-[#FFF9ED] border-[#E6D1A7]'
                  : 'bg-white border-[#E1E5DD]'
              }`}
            >
              <p className="text-xs text-[#556157]">Pending Approval</p>
              <p
                className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
                  pendingDistributorCount > 0 ? 'text-[#8A5300]' : 'text-[#161D18]'
                }`}
              >
                {pendingDistributorCount}
              </p>
            </div>
            <div className="bg-white border border-[#E1E5DD] rounded-xl p-5">
              <p className="text-xs text-[#556157]">Approved Distributors</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#1A3A2A] tabular-nums">
                {approvedDistributorCount}
              </p>
            </div>
            <div className="bg-white border border-[#E1E5DD] rounded-xl p-5">
              <p className="text-xs text-[#556157]">Rejected / Suspended</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#8C2D23] tabular-nums">
                {rejectedOrSuspendedDistributorCount}
              </p>
            </div>
          </div>

          {pendingDistributorCount > 0 && (
            <div className="p-3.5 rounded-lg bg-[#FFF9ED] border border-[#E6D1A7] text-xs text-[#6F4E11] flex items-center gap-2.5">
              <Clock className="w-4 h-4 shrink-0" />
              <span>
                <strong>{pendingDistributorCount}</strong> distributor application
                {pendingDistributorCount === 1 ? ' is' : 's are'} awaiting KYC verification. Click{' '}
                <strong>Inspect KYC</strong> to review Aadhaar Front, Aadhaar Back, and PAN Card
                images before approving login access.
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F2F4F0] rounded-lg w-fit">
                {(
                  [
                    { id: 'all', label: `All (${adminDistributors.length})` },
                    { id: 'pending', label: `Pending (${pendingDistributorCount})` },
                    { id: 'approved', label: `Approved (${approvedDistributorCount})` },
                    { id: 'rejected', label: 'Rejected' },
                    { id: 'suspended', label: 'Suspended' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setDistributorFilter(item.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      distributorFilter === item.id
                        ? 'bg-white text-[#161D18] shadow-sm'
                        : 'text-[#4A554D] hover:text-[#161D18]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 p-1 bg-[#F2F4F0] rounded-lg w-fit">
                <button
                  type="button"
                  onClick={() => setDistributorViewMode('cards')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    distributorViewMode === 'cards'
                      ? 'bg-white text-[#161D18] shadow-sm'
                      : 'text-[#4A554D] hover:text-[#161D18]'
                  }`}
                >
                  <Briefcase className="w-3.5 h-3.5" />
                  <span>Applications</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDistributorViewMode('sheet')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    distributorViewMode === 'sheet'
                      ? 'bg-white text-[#161D18] shadow-sm'
                      : 'text-[#4A554D] hover:text-[#161D18]'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" />
                  <span>All Data &amp; KYC Sheet</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={exportingDistributorsSheet || filteredDistributors.length === 0}
                onClick={() => handleDownloadDistributorsSheet(filteredDistributors)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>
                  {exportingDistributorsSheet
                    ? sheetKycProgress
                      ? `Loading KYC (${sheetKycProgress.loaded}/${sheetKycProgress.total})...`
                      : 'Building Sheet...'
                    : `Download Sheet (.xlsx)`}
                </span>
              </button>

              <button
                type="button"
                disabled={adminDistributorsLoading}
                onClick={() => {
                  fetchedKycUidsRef.current.clear();
                  void refreshAdminDistributors();
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#161D18] border border-[#D4DBD1] rounded-lg hover:bg-[#F2F4F0] disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${adminDistributorsLoading ? 'animate-spin' : ''}`}
                />
                <span>{adminDistributorsLoading ? 'Refreshing...' : 'Refresh'}</span>
              </button>
            </div>
          </div>

          {distributorViewMode === 'sheet' ? (
            <div className="space-y-3">
              <div className="p-3 rounded-lg bg-[#FAFBF9] border border-[#E1E5DD] text-xs text-[#556157] flex flex-wrap items-center justify-between gap-2">
                <span>
                  Complete Distributors &amp; KYC Spreadsheet — includes full Aadhaar &amp; PAN numbers plus Aadhaar Front, Aadhaar Back, and PAN Card images (click any thumbnail to zoom, or export to Excel with embedded images).
                </span>
                {sheetKycProgress && (
                  <span className="font-mono text-[11px] text-[#1A3A2A] font-medium">
                    Loading KYC previews ({sheetKycProgress.loaded}/{sheetKycProgress.total})...
                  </span>
                )}
              </div>

              <div className="bg-white border border-[#E1E5DD] rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="min-w-[2020px] w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[#E1E5DD] bg-[#1A3A2A] text-white font-semibold">
                        <th className="py-3 px-3 border-r border-[#2A4E3B] text-center">#</th>
                        <th className="py-3 px-3 border-r border-[#2A4E3B]">Distributor Code</th>
                        <th className="py-3 px-3 border-r border-[#2A4E3B]">Status</th>
                        <th className="py-3 px-3 border-r border-[#2A4E3B]">Discount (%)</th>
                        <th className="py-3 px-3 border-r border-[#2A4E3B]">Full Name</th>
                        <th className="py-3 px-3 border-r border-[#2A4E3B]">Business / Agency</th>
                        <th className="py-3 px-3 border-r border-[#2A4E3B]">Email</th>
                        <th className="py-3 px-3 border-r border-[#2A4E3B]">Phone</th>
                        <th className="py-3 px-3 border-r border-[#2A4E3B]">Address</th>
                        <th className="py-3 px-3 border-r border-[#2A4E3B]">City / State / PIN</th>
                        <th className="py-3 px-3 border-r border-[#2A4E3B]">Aadhaar Number</th>
                        <th className="py-3 px-3 border-r border-[#2A4E3B]">PAN Number</th>
                        <th className="py-3 px-3 border-r border-[#2A4E3B]">Aadhaar Front</th>
                        <th className="py-3 px-3 border-r border-[#2A4E3B]">Aadhaar Back</th>
                        <th className="py-3 px-3 border-r border-[#2A4E3B]">PAN Card Image</th>
                        <th className="py-3 px-3 border-r border-[#2A4E3B]">Applied / Approved</th>
                        <th className="py-3 px-3 border-r border-[#2A4E3B]">Note</th>
                        <th className="py-3 px-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E1E5DD]">
                      {filteredDistributors.length === 0 ? (
                        <tr>
                          <td colSpan={18} className="py-10 text-center text-[#556157]">
                            No distributor applications matching this filter.
                          </td>
                        </tr>
                      ) : (
                        filteredDistributors.map((dist, idx) => {
                          const isPending = dist.status === 'pending';
                          const isBusy = updatingDistributorUid === dist.uid;
                          const kycImgs = kycPreviewByUid[dist.uid];
                          const kycLoaded = Boolean(kycImgs) || fetchedKycUidsRef.current.has(dist.uid);
                          const docSlots = [
                            { title: `${dist.fullName} — Aadhaar Front`, url: kycImgs?.aadhaarFront || null },
                            { title: `${dist.fullName} — Aadhaar Back`, url: kycImgs?.aadhaarBack || null },
                            { title: `${dist.fullName} — PAN Card`, url: kycImgs?.panCard || null },
                          ];

                          return (
                            <tr
                              key={dist.uid}
                              className={
                                isPending
                                  ? 'bg-[#FFFDF7] hover:bg-[#FFF9ED] align-middle'
                                  : 'hover:bg-[#FAFBF9] align-middle'
                              }
                            >
                              <td className="py-3 px-3 border-r border-[#E1E5DD] text-center font-mono text-[#556157]">
                                {idx + 1}
                              </td>
                              <td className="py-3 px-3 border-r border-[#E1E5DD] font-mono font-semibold text-[#161D18] whitespace-nowrap">
                                {dist.distributorCode || 'Pending Code'}
                              </td>
                              <td className="py-3 px-3 border-r border-[#E1E5DD] whitespace-nowrap">
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold ${
                                    dist.status === 'approved'
                                      ? 'border-[#C7D2C5] bg-[#F2F6F3] text-[#1A3A2A]'
                                      : dist.status === 'pending'
                                        ? 'border-[#E6D1A7] bg-[#FFF9ED] text-[#8A5300]'
                                        : 'border-[#E7C3BE] bg-[#FDF3F2] text-[#8C2D23]'
                                  }`}
                                >
                                  {dist.status === 'approved'
                                    ? 'Approved'
                                    : dist.status === 'pending'
                                      ? 'Pending'
                                      : dist.status === 'rejected'
                                        ? 'Rejected'
                                        : 'Suspended'}
                                </span>
                              </td>
                              <td className="py-3 px-3 border-r border-[#E1E5DD] whitespace-nowrap">
                                <div className="inline-flex items-center gap-1">
                                  <input
                                    type="number"
                                    min={0}
                                    max={MAX_DISTRIBUTOR_DISCOUNT_PERCENT}
                                    step="0.5"
                                    aria-label={`Discount percentage for ${dist.fullName}`}
                                    value={getDistributorDiscountInput(dist)}
                                    onChange={(e) =>
                                      setDistributorDiscountDrafts((prev) => ({
                                        ...prev,
                                        [dist.uid]: e.target.value,
                                      }))
                                    }
                                    className="w-16 px-2 py-1 text-xs font-mono border border-[#D4DBD1] rounded bg-white text-[#161D18] focus:outline-none focus:border-[#1A3A2A]"
                                  />
                                  <span className="text-[#556157] font-mono">%</span>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      handleSaveDistributorDiscount(
                                        dist,
                                        getDistributorDiscountInput(dist)
                                      )
                                    }
                                    className="px-2 py-1 text-[11px] font-semibold text-white bg-[#1A3A2A] rounded hover:bg-[#132B1F] disabled:opacity-50 cursor-pointer"
                                  >
                                    {isBusy ? '...' : 'Save'}
                                  </button>
                                </div>
                              </td>
                              <td className="py-3 px-3 border-r border-[#E1E5DD] font-medium text-[#161D18] whitespace-nowrap">
                                {dist.fullName}
                              </td>
                              <td className="py-3 px-3 border-r border-[#E1E5DD] text-[#39423B]">
                                {dist.businessName || 'Individual Partner'}
                              </td>
                              <td className="py-3 px-3 border-r border-[#E1E5DD] text-[#161D18]">
                                {dist.email}
                              </td>
                              <td className="py-3 px-3 border-r border-[#E1E5DD] font-mono text-[#161D18] whitespace-nowrap">
                                {dist.phone}
                              </td>
                              <td className="py-3 px-3 border-r border-[#E1E5DD] text-[#39423B] max-w-[220px]">
                                {dist.addressLine1}
                              </td>
                              <td className="py-3 px-3 border-r border-[#E1E5DD] text-[#39423B] whitespace-nowrap">
                                {dist.city}, {dist.state} — {dist.postalCode}
                              </td>
                              <td className="py-3 px-3 border-r border-[#E1E5DD] font-mono font-semibold text-[#161D18] whitespace-nowrap">
                                {dist.aadhaarNumber.replace(/(\d{4})(?=\d)/g, '$1 ')}
                              </td>
                              <td className="py-3 px-3 border-r border-[#E1E5DD] font-mono font-semibold text-[#161D18] whitespace-nowrap">
                                {dist.panNumber}
                              </td>
                              {docSlots.map((slot) => (
                                <td
                                  key={slot.title}
                                  className="py-2 px-2.5 border-r border-[#E1E5DD] text-center"
                                >
                                  {slot.url ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setZoomedKycImage({ title: slot.title, url: slot.url! })
                                      }
                                      className="w-28 h-20 rounded border border-[#D4DBD1] bg-white overflow-hidden cursor-pointer hover:border-[#1A3A2A] transition-colors inline-flex items-center justify-center"
                                    >
                                      <img
                                        src={slot.url}
                                        alt={slot.title}
                                        className="w-full h-full object-contain"
                                      />
                                    </button>
                                  ) : (
                                    <div className="w-28 h-20 rounded border border-dashed border-[#D4DBD1] bg-[#FAFBF9] inline-flex items-center justify-center p-1 text-[10px] text-[#6B766C]">
                                      {kycLoaded ? 'Unavailable' : 'Loading...'}
                                    </div>
                                  )}
                                </td>
                              ))}
                              <td className="py-3 px-3 border-r border-[#E1E5DD] text-[11px] text-[#556157] whitespace-nowrap space-y-0.5">
                                <p>
                                  Applied:{' '}
                                  {dist.createdAt
                                    ? new Date(dist.createdAt).toLocaleDateString('en-IN', {
                                        dateStyle: 'medium',
                                      })
                                    : '—'}
                                </p>
                                {dist.approvedBy && (
                                  <p className="text-[#1A3A2A]">
                                    By {dist.approvedBy}
                                    {dist.approvedAtIso
                                      ? ` (${new Date(dist.approvedAtIso).toLocaleDateString('en-IN')})`
                                      : ''}
                                  </p>
                                )}
                              </td>
                              <td className="py-3 px-3 border-r border-[#E1E5DD] text-[11px] text-[#8C2D23] max-w-[180px]">
                                {dist.rejectionReason || '—'}
                              </td>
                              <td className="py-3 px-3 text-right whitespace-nowrap">
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => openDistributorKycModal(dist)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium text-[#161D18] border border-[#D4DBD1] rounded-md hover:bg-[#F2F4F0] cursor-pointer"
                                  >
                                    <FileCheck2 className="w-3.5 h-3.5" />
                                    <span>Manage</span>
                                  </button>
                                  {isPending && (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => handleDistributorDecision(dist, 'approved')}
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold text-white bg-[#1A3A2A] rounded-md hover:bg-[#132B1F] disabled:opacity-50 cursor-pointer"
                                    >
                                      <CheckCircle2 className="w-3 h-3" />
                                      <span>{isBusy ? '...' : 'Approve'}</span>
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white border border-[#E1E5DD] rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E1E5DD] bg-[#FAFBF9] font-semibold text-[#4A554D]">
                      <th className="py-3 px-4">Partner &amp; Code</th>
                      <th className="py-3 px-4">Contact</th>
                      <th className="py-3 px-4">Address</th>
                      <th className="py-3 px-4">KYC Identifiers</th>
                      <th className="py-3 px-4">Discount (%)</th>
                      <th className="py-3 px-4">Approval Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E1E5DD]">
                    {filteredDistributors.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-[#556157]">
                          No distributor applications matching this filter.
                        </td>
                      </tr>
                    ) : (
                      filteredDistributors.map((dist) => {
                        const isPending = dist.status === 'pending';
                        const isBusy = updatingDistributorUid === dist.uid;
                        return (
                          <tr
                            key={dist.uid}
                            className={
                              isPending
                                ? 'bg-[#FFFDF7] hover:bg-[#FFF9ED]'
                                : 'hover:bg-[#FAFBF9]'
                            }
                          >
                            <td className="py-3.5 px-4">
                              <p className="font-mono font-semibold text-[#161D18]">
                                {dist.distributorCode || 'Pending Code'}
                              </p>
                              <p className="font-medium text-[#161D18] mt-0.5">{dist.fullName}</p>
                              {dist.businessName && (
                                <p className="text-[#556157]">{dist.businessName}</p>
                              )}
                            </td>
                            <td className="py-3.5 px-4">
                              <p className="text-[#161D18] break-all">{dist.email}</p>
                              <p className="font-mono text-[#556157]">{dist.phone}</p>
                            </td>
                            <td className="py-3.5 px-4 max-w-[200px]">
                              <p className="text-[#39423B] break-words">
                                {dist.city}, {dist.state} {dist.postalCode}
                              </p>
                              <p className="text-[11px] text-[#6B766C] truncate">
                                {dist.addressLine1}
                              </p>
                            </td>
                            <td className="py-3.5 px-4 font-mono space-y-0.5">
                              <p className="text-[#161D18]">
                                Aadhaar: {maskAadhaarNumber(dist.aadhaarNumber)}
                              </p>
                              <p className="text-[#556157]">
                                PAN: {maskPanNumber(dist.panNumber)}
                              </p>
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <input
                                  type="number"
                                  min={0}
                                  max={MAX_DISTRIBUTOR_DISCOUNT_PERCENT}
                                  step="0.5"
                                  aria-label={`Discount percentage for ${dist.fullName}`}
                                  value={getDistributorDiscountInput(dist)}
                                  onChange={(e) =>
                                    setDistributorDiscountDrafts((prev) => ({
                                      ...prev,
                                      [dist.uid]: e.target.value,
                                    }))
                                  }
                                  className="w-16 px-2 py-1.5 text-xs font-mono border border-[#D4DBD1] rounded-md bg-white text-[#161D18] focus:outline-none focus:border-[#1A3A2A]"
                                />
                                <span className="font-mono text-[#556157]">%</span>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    handleSaveDistributorDiscount(
                                      dist,
                                      getDistributorDiscountInput(dist)
                                    )
                                  }
                                  className="px-2.5 py-1.5 text-[11px] font-semibold text-[#1A3A2A] border border-[#C7D2C5] bg-[#F2F6F3] rounded-md hover:bg-[#E5ECE6] disabled:opacity-50 cursor-pointer"
                                >
                                  {isBusy ? '...' : 'Save'}
                                </button>
                              </div>
                            </td>
                            <td className="py-3.5 px-4">
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-semibold ${
                                  dist.status === 'approved'
                                    ? 'border-[#C7D2C5] bg-[#F2F6F3] text-[#1A3A2A]'
                                    : dist.status === 'pending'
                                      ? 'border-[#E6D1A7] bg-[#FFF9ED] text-[#8A5300]'
                                      : 'border-[#E7C3BE] bg-[#FDF3F2] text-[#8C2D23]'
                                }`}
                              >
                                {dist.status === 'approved'
                                  ? 'Approved'
                                  : dist.status === 'pending'
                                    ? 'Pending Approval'
                                    : dist.status === 'rejected'
                                      ? 'Rejected'
                                      : 'Suspended'}
                              </span>
                              {dist.rejectionReason && (
                                <p className="mt-1 text-[11px] text-[#8C2D23] max-w-[180px] truncate">
                                  {dist.rejectionReason}
                                </p>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openDistributorKycModal(dist)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium text-[#161D18] border border-[#D4DBD1] rounded-md hover:bg-[#F2F4F0] cursor-pointer"
                                >
                                  <FileCheck2 className="w-3.5 h-3.5" />
                                  <span>Inspect KYC</span>
                                </button>
                                {isPending && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleDistributorDecision(dist, 'approved')}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold text-white bg-[#1A3A2A] rounded-md hover:bg-[#132B1F] disabled:opacity-50 cursor-pointer"
                                  >
                                    <CheckCircle2 className="w-3 h-3" />
                                    <span>{isBusy ? '...' : 'Approve'}</span>
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Coupons & Offers Management Tab */}
      {tab === 'coupons' && (
        <div className="space-y-6">
          {/* Dedicated Storewide 1+1 Offer Card */}
          <div className="bg-white border border-[#E1E5DD] rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#F2F6F3] border border-[#C7D2C5] text-[#1A3A2A] flex items-center justify-center shrink-0">
                  <Gift className="w-4 h-4" />
                </div>
                <h2 className="font-serif text-xl font-semibold text-[#161D18]">
                  Storewide 1+1 Offer (Website &amp; Offline Store)
                </h2>
                <span
                  className={`text-[11px] font-semibold px-2.5 py-0.5 rounded border ${
                    storeOffers.bogoActive
                      ? 'bg-[#E9F3EC] text-[#1A3A2A] border-[#B8D7C0]'
                      : 'bg-[#F2F4F0] text-[#556157] border-[#D4DBD1]'
                  }`}
                >
                  {storeOffers.bogoActive ? 'Active' : 'Inactive'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={storeOfferBusy || storeOffers.bogoActive}
                  onClick={() => void handleSetStoreBogoOffer(true)}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer disabled:cursor-not-allowed ${
                    storeOffers.bogoActive
                      ? 'bg-[#1A3A2A] text-white border-[#1A3A2A] opacity-90'
                      : 'bg-[#1A3A2A] text-white border-[#1A3A2A] hover:bg-[#132B1F] disabled:opacity-50'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{storeOfferBusy && !storeOffers.bogoActive ? 'Activating...' : 'Activate 1+1 Offer'}</span>
                </button>
                <button
                  type="button"
                  disabled={storeOfferBusy || !storeOffers.bogoActive}
                  onClick={() => void handleSetStoreBogoOffer(false)}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer disabled:cursor-not-allowed ${
                    !storeOffers.bogoActive
                      ? 'bg-[#F2F4F0] text-[#6B766C] border-[#D4DBD1] opacity-75'
                      : 'bg-white text-[#8C2D23] border-[#E7C3BE] hover:bg-[#FDF3F2] disabled:opacity-50'
                  }`}
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>{storeOfferBusy && storeOffers.bogoActive ? 'Deactivating...' : 'Deactivate 1+1 Offer'}</span>
                </button>
              </div>
            </div>

            {storeOfferError && (
              <div className="p-3 rounded-lg bg-[#FDF3F2] border border-[#E7C3BE] text-xs text-[#8C2D23]">
                {storeOfferError}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div>
              <h2 className="font-serif text-xl font-semibold text-[#161D18]">Coupon Codes</h2>
              <p className="text-xs text-[#556157] mt-0.5">
                Create fixed price discounts (₹), percentage discounts, or code-based 1+1 coupons for customers to enter at checkout.
              </p>
            </div>
            <button
              type="button"
              onClick={refreshAdminCoupons}
              disabled={adminCouponsLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#161D18] border border-[#D4DBD1] bg-white rounded-lg hover:bg-[#F2F4F0] disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${adminCouponsLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Create / Edit Form */}
            <form
              onSubmit={handleCouponSubmit}
              className="lg:col-span-5 bg-white border border-[#E1E5DD] rounded-xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-[#E1E5DD] pb-3">
                <h3 className="font-serif text-base font-semibold text-[#161D18]">
                  {editingCoupon ? `Edit Coupon: ${editingCoupon.code}` : 'Create Coupon Code'}
                </h3>
                {editingCoupon && (
                  <button
                    type="button"
                    onClick={resetCouponForm}
                    className="text-xs text-[#556157] hover:text-[#161D18] cursor-pointer"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>

              {couponError && (
                <div className="p-3 rounded-lg bg-[#FDF3F2] border border-[#E7C3BE] text-xs text-[#8C2D23]">
                  {couponError}
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#4A554D]">
                  Coupon Code
                </label>
                <input
                  type="text"
                  required
                  disabled={Boolean(editingCoupon)}
                  maxLength={32}
                  placeholder="e.g. BLISS10 or SAVE100"
                  value={couponCodeInput}
                  onChange={(e) =>
                    setCouponCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))
                  }
                  className="w-full px-3.5 py-2.5 text-sm font-mono uppercase bg-[#FAFBF9] border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A] disabled:opacity-60"
                />
                <p className="text-[11px] text-[#6B766C]">
                  2–32 characters: letters, numbers, hyphens, or underscores.
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#4A554D]">
                  Offer / Discount Type
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCouponTypeInput('percent');
                      const val = Number(couponValueInput);
                      if (!Number.isFinite(val) || val <= 0 || val > MAX_COUPON_PERCENT) {
                        setCouponValueInput('10');
                      }
                    }}
                    className={`px-3 py-2.5 text-xs font-medium rounded-lg border transition-colors text-left cursor-pointer ${
                      couponTypeInput === 'percent'
                        ? 'bg-[#F2F6F3] border-[#1A3A2A] text-[#1A3A2A]'
                        : 'bg-white border-[#D4DBD1] text-[#4A554D] hover:bg-[#FAFBF9]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-semibold">
                      <Percent className="w-3.5 h-3.5 shrink-0" />
                      <span>Percentage (%)</span>
                    </div>
                    <p className="text-[11px] opacity-80 mt-0.5">% off products</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCouponTypeInput('fixed');
                      const val = Number(couponValueInput);
                      if (!Number.isFinite(val) || val <= 0) {
                        setCouponValueInput('100');
                      }
                    }}
                    className={`px-3 py-2.5 text-xs font-medium rounded-lg border transition-colors text-left cursor-pointer ${
                      couponTypeInput === 'fixed'
                        ? 'bg-[#F2F6F3] border-[#1A3A2A] text-[#1A3A2A]'
                        : 'bg-white border-[#D4DBD1] text-[#4A554D] hover:bg-[#FAFBF9]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-semibold">
                      <Tag className="w-3.5 h-3.5 shrink-0" />
                      <span>Fixed (₹)</span>
                    </div>
                    <p className="text-[11px] opacity-80 mt-0.5">Flat price off</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCouponTypeInput('bogo')}
                    className={`px-3 py-2.5 text-xs font-medium rounded-lg border transition-colors text-left cursor-pointer ${
                      couponTypeInput === 'bogo'
                        ? 'bg-[#F2F6F3] border-[#1A3A2A] text-[#1A3A2A]'
                        : 'bg-white border-[#D4DBD1] text-[#4A554D] hover:bg-[#FAFBF9]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-semibold">
                      <Gift className="w-3.5 h-3.5 shrink-0" />
                      <span>1+1 Offer</span>
                    </div>
                    <p className="text-[11px] opacity-80 mt-0.5">Buy any 2 items</p>
                  </button>
                </div>
              </div>

              {couponTypeInput === 'bogo' ? (
                <div className="p-3 rounded-lg bg-[#F2F6F3] border border-[#C7D2C5] text-xs text-[#1A3A2A] space-y-1">
                  <p className="font-semibold">1+1 Offer Rules (Online &amp; Offline Store)</p>
                  <p className="text-[11px] text-[#39423B] leading-relaxed">
                    Customer must buy at least {BOGO_MIN_ITEMS_REQUIRED} products in their bag or counter bill. The lower-priced unit in every 2-item pair is automatically discounted 100%.
                  </p>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#4A554D]">
                    {couponTypeInput === 'percent'
                      ? `Discount Percentage (up to ${MAX_COUPON_PERCENT}%)`
                      : `Fixed Discount Amount (₹1–₹${MAX_COUPON_FIXED_AMOUNT.toLocaleString('en-IN')})`}
                  </label>
                  <input
                    type="number"
                    required
                    min={couponTypeInput === 'percent' ? 0.01 : 1}
                    max={couponTypeInput === 'percent' ? MAX_COUPON_PERCENT : MAX_COUPON_FIXED_AMOUNT}
                    step="any"
                    value={couponValueInput}
                    onChange={(e) => setCouponValueInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm font-mono bg-[#FAFBF9] border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#4A554D]">
                  Description <span className="text-[#6B766C] font-normal">(optional)</span>
                </label>
                <input
                  type="text"
                  maxLength={140}
                  placeholder={couponTypeInput === 'bogo' ? 'e.g. Buy 1 Get 1 on any 2 products' : 'e.g. Festive wellness offer'}
                  value={couponDescInput}
                  onChange={(e) => setCouponDescInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FAFBF9] border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                />
              </div>

              <label className="flex items-center gap-2.5 text-xs text-[#39423B] cursor-pointer select-none pt-1">
                <input
                  type="checkbox"
                  checked={couponActiveInput}
                  onChange={(e) => setCouponActiveInput(e.target.checked)}
                  className="accent-[#1A3A2A]"
                />
                <span>Active (enable immediately for Online &amp; Offline Store)</span>
              </label>

              <div className="flex items-center gap-2.5 pt-2">
                <button
                  type="submit"
                  disabled={couponBusy}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>
                    {couponBusy
                      ? 'Saving...'
                      : editingCoupon
                        ? 'Save Changes'
                        : 'Create Coupon'}
                  </span>
                </button>
                {editingCoupon && (
                  <button
                    type="button"
                    onClick={resetCouponForm}
                    className="px-4 py-2.5 text-xs font-medium text-[#4A554D] border border-[#D4DBD1] rounded-lg hover:bg-[#F2F4F0] cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </form>

            {/* Coupons List */}
            <div className="lg:col-span-7 bg-white border border-[#E1E5DD] rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#E1E5DD] bg-[#FAFBF9] flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[#4A554D]">
                  All Coupons ({adminCoupons.length})
                </h3>
                <span className="text-xs text-[#556157]">
                  {adminCoupons.filter((c) => c.isActive).length} active
                </span>
              </div>

              {adminCouponsLoading && adminCoupons.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#556157]">
                  Loading coupons...
                </div>
              ) : adminCoupons.length === 0 ? (
                <div className="p-10 text-center space-y-2">
                  <Tag className="w-6 h-6 text-[#6B766C] mx-auto" aria-hidden="true" />
                  <p className="text-sm font-medium text-[#161D18]">No coupons created yet</p>
                  <p className="text-xs text-[#556157]">
                    Use the form on the left to create a fixed price or percentage coupon code.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#E1E5DD]">
                  {adminCoupons.map((coupon) => {
                    const isRowBusy = couponActionCode === coupon.code;
                    const isConfirmingDelete = confirmDeleteCouponCode === coupon.code;
                    return (
                      <div
                        key={coupon.code}
                        className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FAFBF9] transition-colors"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-semibold px-2.5 py-0.5 rounded bg-[#F2F4F0] text-[#161D18] border border-[#D4DBD1]">
                              {coupon.code}
                            </span>
                            <span className="text-xs font-semibold text-[#1A3A2A]">
                              {formatCouponOfferLabel(coupon.discountType, coupon.discountValue)}
                            </span>
                            <span
                              className={`text-[11px] font-medium px-2 py-0.5 rounded ${
                                coupon.isActive
                                  ? 'bg-[#E9F3EC] text-[#1A3A2A]'
                                  : 'bg-[#F2F4F0] text-[#6B766C]'
                              }`}
                            >
                              {coupon.isActive ? 'Active' : 'Inactive'}
                            </span>
                          </div>
                          {coupon.description && (
                            <p className="text-xs text-[#556157] truncate">{coupon.description}</p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={isRowBusy}
                            onClick={() => handleToggleCouponActive(coupon)}
                            className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors disabled:opacity-50 cursor-pointer ${
                              coupon.isActive
                                ? 'text-[#6F4E11] border-[#E6D1A7] bg-[#FFF9ED] hover:bg-[#FFF3D6]'
                                : 'text-[#1A3A2A] border-[#C7D2C5] bg-[#F2F6F3] hover:bg-[#E9F3EC]'
                            }`}
                          >
                            {isRowBusy
                              ? '...'
                              : coupon.isActive
                                ? 'Deactivate'
                                : 'Activate'}
                          </button>
                          <button
                            type="button"
                            disabled={isRowBusy}
                            onClick={() => startEditCoupon(coupon)}
                            className="px-2.5 py-1.5 text-xs font-medium text-[#161D18] border border-[#D4DBD1] bg-white rounded-md hover:bg-[#F2F4F0] disabled:opacity-50 cursor-pointer"
                          >
                            Edit
                          </button>
                          {isConfirmingDelete ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={isRowBusy}
                                onClick={() => handleDeleteCoupon(coupon.code)}
                                className="px-2.5 py-1.5 text-xs font-semibold text-white bg-[#8C2D23] rounded-md hover:bg-[#73231B] disabled:opacity-50 cursor-pointer"
                              >
                                {isRowBusy ? '...' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                disabled={isRowBusy}
                                onClick={() => setConfirmDeleteCouponCode(null)}
                                className="px-2 py-1.5 text-xs text-[#556157] hover:text-[#161D18] cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={isRowBusy}
                              onClick={() => setConfirmDeleteCouponCode(coupon.code)}
                              aria-label={`Delete coupon ${coupon.code}`}
                              className="p-1.5 text-[#6B766C] hover:text-[#8C2D23] border border-[#D4DBD1] bg-white rounded-md hover:border-[#E7C3BE] hover:bg-[#FDF3F2] disabled:opacity-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Offline Store Products, Barcode Registry & POS Counter Tab */}
      {tab === 'offline' && (() => {
        const offlineOrders = adminOrders.filter((o) => o.salesChannel === 'offline');
        const offlineRevenue = offlineOrders
          .filter((o) => o.paymentStatus === 'verified')
          .reduce((acc, o) => acc + o.totalAmount, 0);
        const activeOfflineCount = adminOfflineProducts.filter((p) => p.isActive).length;
        const offQuery = offSearch.trim().toLowerCase();
        const filteredOfflineProducts = offQuery
          ? adminOfflineProducts.filter(
              (p) =>
                p.barcode.toLowerCase().includes(offQuery) ||
                p.name.toLowerCase().includes(offQuery) ||
                p.sku.toLowerCase().includes(offQuery) ||
                p.category.toLowerCase().includes(offQuery)
            )
          : adminOfflineProducts;

        return (
          <div className="space-y-6">
            {/* Offline Store KPI Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-[#E1E5DD] rounded-xl p-5">
                <p className="text-xs text-[#556157]">Offline Store Products</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-[#161D18] tabular-nums">
                  {adminOfflineProducts.length}
                </p>
              </div>
              <div className="bg-white border border-[#E1E5DD] rounded-xl p-5">
                <p className="text-xs text-[#556157]">Active for Scanning</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-[#1A3A2A] tabular-nums">
                  {activeOfflineCount}
                </p>
              </div>
              <div className="bg-white border border-[#E1E5DD] rounded-xl p-5">
                <p className="text-xs text-[#556157]">Offline Counter Bills</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-[#161D18] tabular-nums">
                  {offlineOrders.length}
                </p>
              </div>
              <div className="bg-white border border-[#E1E5DD] rounded-xl p-5">
                <p className="text-xs text-[#556157]">Offline Counter Sales</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-[#1A3A2A] tabular-nums">
                  {formatCurrency(offlineRevenue, 'INR')}
                </p>
              </div>
            </div>

            {/* Separate Employee POS Access & Unified Sequence Info Card */}
            <div className="bg-white border border-[#E1E5DD] rounded-xl p-5 space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <ScanBarcode className="w-4 h-4 text-[#1A3A2A]" />
                    <h2 className="font-serif text-lg font-semibold text-[#161D18]">
                      Offline Store Selling Counter (2D Barcode Scanner POS)
                    </h2>
                  </div>
                  <p className="text-xs text-[#556157] max-w-2xl">
                    Employees sign in separately at{' '}
                    <span className="font-mono font-medium text-[#161D18]">/offline-pos</span>{' '}
                    with selling-only access (no Admin Catalog or Dashboard permissions). Order IDs
                    and Invoices continue in the exact same sequence across Website and Offline Store.
                    Products added or updated online automatically appear here—just edit a product
                    below if you want to scan or change its barcode.
                  </p>
                  <p className="text-xs text-[#4A554D]">
                    Employee Username:{' '}
                    <span className="font-mono font-semibold text-[#161D18]">
                      {offlinePosAdminUsername || '2026@PMCoffline'}
                    </span>
                    {offlinePosManagedByEnv && (
                      <span className="ml-2 text-[11px] text-[#556157]">
                        (managed via server environment)
                      </span>
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {!offlinePosManagedByEnv && (
                    <button
                      type="button"
                      onClick={() => {
                        setOffAuthError('');
                        setOffAuthUserInput(offlinePosAdminUsername || '2026@PMCoffline');
                        setOffAuthPassInput('');
                        setShowOffAuthForm((prev) => !prev);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#161D18] border border-[#D4DBD1] rounded-lg hover:bg-[#F2F4F0] cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>{showOffAuthForm ? 'Hide Login Settings' : 'Update Employee Login'}</span>
                    </button>
                  )}
                  {onOpenOfflinePos && (
                    <button
                      type="button"
                      onClick={onOpenOfflinePos}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open Offline Billing Counter</span>
                    </button>
                  )}
                </div>
              </div>

              {showOffAuthForm && !offlinePosManagedByEnv && (
                <form
                  onSubmit={handleSaveOfflineAuth}
                  className="pt-4 border-t border-[#E1E5DD] grid grid-cols-1 sm:grid-cols-12 gap-3 items-end text-xs"
                >
                  {offAuthError && (
                    <div className="sm:col-span-12 p-2.5 rounded-lg bg-[#FDF3F2] border border-[#E7C3BE] text-[#8C2D23]">
                      {offAuthError}
                    </div>
                  )}
                  <div className="sm:col-span-4 space-y-1">
                    <label className="block font-medium text-[#4A554D]">
                      New Employee Username
                    </label>
                    <input
                      type="text"
                      required
                      minLength={4}
                      maxLength={64}
                      value={offAuthUserInput}
                      onChange={(e) => setOffAuthUserInput(e.target.value)}
                      className="w-full px-3 py-2 font-mono bg-[#FAFBF9] border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                    />
                  </div>
                  <div className="sm:col-span-5 space-y-1">
                    <label className="block font-medium text-[#4A554D]">
                      New Employee Password (min 8 characters)
                    </label>
                    <div className="relative">
                      <input
                        type={showOffAuthPass ? 'text' : 'password'}
                        required
                        minLength={8}
                        maxLength={128}
                        value={offAuthPassInput}
                        onChange={(e) => setOffAuthPassInput(e.target.value)}
                        placeholder="Enter new employee password"
                        className="w-full pl-3 pr-9 py-2 bg-[#FAFBF9] border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowOffAuthPass((prev) => !prev)}
                        aria-label={showOffAuthPass ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#556157] cursor-pointer"
                      >
                        {showOffAuthPass ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                  <div className="sm:col-span-3 flex gap-2">
                    <button
                      type="submit"
                      disabled={offAuthBusy}
                      className="flex-1 py-2 px-3 font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 cursor-pointer"
                    >
                      {offAuthBusy ? 'Saving...' : 'Save Login'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowOffAuthForm(false)}
                      className="py-2 px-3 font-medium text-[#4A554D] border border-[#D4DBD1] rounded-lg cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* Add/Edit Offline Product + Offline Inventory List */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <form
                onSubmit={handleSaveOfflineProduct}
                className="lg:col-span-5 bg-white border border-[#E1E5DD] rounded-xl p-5 space-y-4 text-xs"
              >
                <div className="flex items-center justify-between border-b border-[#E1E5DD] pb-3">
                  <h3 className="font-serif text-base font-semibold text-[#161D18]">
                    {offEditId ? 'Edit Offline Store Product' : 'Add Offline Store Product'}
                  </h3>
                  {offEditId && (
                    <button
                      type="button"
                      onClick={() => resetOfflineProductForm()}
                      className="text-xs text-[#556157] hover:text-[#161D18] cursor-pointer"
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>

                {offFormError && (
                  <div className="p-3 rounded-lg bg-[#FDF3F2] border border-[#E7C3BE] text-[#8C2D23]">
                    {offFormError}
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="font-medium text-[#4A554D] inline-flex items-center gap-1">
                    <Barcode className="w-3.5 h-3.5 text-[#1A3A2A]" />
                    <span>Barcode / QR Value (Optional)</span>
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    placeholder="Scan with 2D scanner or enter barcode"
                    value={offBarcode}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                      }
                    }}
                    onChange={(e) => setOffBarcode(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm font-mono bg-[#FAFBF9] border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                  />
                  <p className="text-[11px] text-[#6B766C]">
                    Click inside and scan the product label using your 2D scanner, or leave blank until ready.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block font-medium text-[#4A554D]">Product ID</label>
                    <input
                      type="text"
                      required
                      maxLength={32}
                      value={offSku}
                      onChange={(e) =>
                        setOffSku(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''))
                      }
                      className="w-full px-3 py-2 font-mono uppercase bg-[#FAFBF9] border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                    />
                    <p className="text-[10px] text-[#6B766C]">
                      Shared across online &amp; offline store.
                    </p>
                  </div>
                  <div className="space-y-1">
                    <label className="block font-medium text-[#4A554D]">Category</label>
                    <input
                      type="text"
                      maxLength={80}
                      list="offline-category-suggestions"
                      value={offCategory}
                      onChange={(e) => setOffCategory(e.target.value)}
                      className="w-full px-3 py-2 bg-[#FAFBF9] border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                    />
                    <datalist id="offline-category-suggestions">
                      <option value="Offline Store" />
                      {categories.map((cat) => (
                        <option key={cat} value={cat} />
                      ))}
                    </datalist>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block font-medium text-[#4A554D]">Product Name</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    placeholder="e.g. Organic Ashwagandha Powder"
                    value={offName}
                    onChange={(e) => setOffName(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FAFBF9] border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block font-medium text-[#4A554D]">Pack / Unit Size</label>
                    <input
                      type="text"
                      required
                      maxLength={40}
                      placeholder="e.g. 250g Jar"
                      value={offUnitLabel}
                      onChange={(e) => setOffUnitLabel(e.target.value)}
                      className="w-full px-3 py-2 bg-[#FAFBF9] border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-medium text-[#4A554D]">Selling Price (₹)</label>
                    <input
                      type="number"
                      required
                      min={1}
                      max={50000}
                      step="any"
                      value={offPrice}
                      onChange={(e) => setOffPrice(e.target.value)}
                      className="w-full px-3 py-2 font-mono bg-[#FAFBF9] border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block font-medium text-[#4A554D]">Stock Availability</label>
                    <select
                      value={offStockStatus}
                      onChange={(e) => setOffStockStatus(e.target.value as StockStatusType)}
                      className="w-full px-3 py-2 bg-[#FAFBF9] border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                    >
                      <option value="in_stock">Tracked Count</option>
                      <option value="unlimited">Unlimited</option>
                      <option value="upcoming">Upcoming</option>
                      <option value="out_of_stock">Out of Stock</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="block font-medium text-[#4A554D]">Stock Quantity</label>
                    <input
                      type="number"
                      min={0}
                      max={100000}
                      disabled={offStockStatus !== 'in_stock'}
                      value={offStockStatus === 'in_stock' ? offStock : '0'}
                      onChange={(e) => setOffStock(e.target.value)}
                      className="w-full px-3 py-2 font-mono bg-[#FAFBF9] border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A] disabled:opacity-50"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block font-medium text-[#4A554D]">
                      Product Images{' '}
                      <span className="text-[#6B766C] font-normal">(up to 4)</span>
                    </label>
                    <span className="text-[10px] text-[#556157]">PNG/JPG/WebP · Max {MAX_IMAGE_SIZE_MB} MB</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {offImageSlots.map((slotUrl, slotIdx) => {
                      const isSlotUploading = offUploadingImageSlot === slotIdx;
                      return (
                        <div
                          key={`off-img-slot-${slotIdx}`}
                          className="p-2 rounded-lg border border-dashed border-[#C7D2C5] bg-[#FAFBF9] space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[10px] font-semibold text-[#4A554D]">
                              {slotIdx === 0 ? 'Image 1 (Main)' : `Image ${slotIdx + 1}`}
                            </span>
                            {slotUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  setOffImageSlots((prev) =>
                                    prev.map((v, i) => (i === slotIdx ? '' : v))
                                  )
                                }
                                className="text-[10px] text-[#8C2D23] hover:underline cursor-pointer"
                              >
                                Remove
                              </button>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="w-11 h-10 rounded-md overflow-hidden border border-[#E1E5DD] bg-white shrink-0">
                              <ProductVisual
                                imageUrl={slotUrl}
                                name={offName || `Image ${slotIdx + 1}`}
                                unitLabel={offUnitLabel}
                              />
                            </div>
                            <label
                              className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-medium border border-[#D4DBD1] bg-white rounded-md hover:bg-[#F2F4F0] ${
                                isSlotUploading ? 'opacity-60 pointer-events-none' : 'cursor-pointer'
                              }`}
                            >
                              <Upload className="w-3 h-3 text-[#1A3A2A] shrink-0" />
                              <span>{isSlotUploading ? '...' : slotUrl ? 'Replace' : 'Upload'}</span>
                              <input
                                type="file"
                                accept="image/png,image/jpeg,image/webp"
                                disabled={offUploadingImageSlot !== null}
                                onChange={(e) => void handleOfflineProductImageSelect(slotIdx, e)}
                                className="sr-only"
                              />
                            </label>
                          </div>
                          <input
                            type="text"
                            value={slotUrl}
                            onChange={(e) => {
                              const next = e.target.value;
                              setOffImageSlots((prev) =>
                                prev.map((v, i) => (i === slotIdx ? next : v))
                              );
                              setOffImageError('');
                            }}
                            placeholder="Or image URL"
                            className="w-full px-2 py-1 text-[10px] bg-white border border-[#D4DBD1] rounded text-[#161D18] placeholder:text-[#7A857C]"
                          />
                        </div>
                      );
                    })}
                  </div>
                  {offImageError && <p className="text-[11px] text-[#8C2D23]">{offImageError}</p>}
                </div>

                <label className="flex items-center gap-2.5 text-xs text-[#39423B] cursor-pointer select-none pt-1">
                  <input
                    type="checkbox"
                    checked={offIsActive}
                    onChange={(e) => setOffIsActive(e.target.checked)}
                    className="accent-[#1A3A2A]"
                  />
                  <span>Active (enabled for 2D scanner billing at counter)</span>
                </label>

                <div className="flex items-center gap-2.5 pt-2">
                  <button
                    type="submit"
                    disabled={offSaving || offUploadingImageSlot !== null}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>
                      {offSaving
                        ? 'Saving...'
                        : offEditId
                          ? 'Save Offline Product'
                          : 'Add Offline Product'}
                    </span>
                  </button>
                  {offEditId && (
                    <button
                      type="button"
                      onClick={() => resetOfflineProductForm()}
                      className="px-4 py-2.5 font-medium text-[#4A554D] border border-[#D4DBD1] rounded-lg hover:bg-[#F2F4F0] cursor-pointer"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </form>

              {/* Offline Store Catalog List */}
              <div className="lg:col-span-7 bg-white border border-[#E1E5DD] rounded-xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#E1E5DD] bg-[#FAFBF9] flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-[#4A554D]">
                    Offline Inventory ({filteredOfflineProducts.length})
                  </h3>
                  <div className="flex items-center gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-[#6B766C] absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        placeholder="Search Product ID, barcode, name..."
                        value={offSearch}
                        onChange={(e) => setOffSearch(e.target.value)}
                        className="pl-8 pr-3 py-1.5 text-xs bg-white border border-[#D4DBD1] rounded-md focus:outline-none focus:border-[#1A3A2A]"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={adminOfflineProductsLoading}
                      onClick={() => refreshAdminOfflineProducts()}
                      aria-label="Refresh offline inventory"
                      className="p-1.5 border border-[#D4DBD1] bg-white rounded-md hover:bg-[#F2F4F0] disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${adminOfflineProductsLoading ? 'animate-spin' : ''}`}
                      />
                    </button>
                  </div>
                </div>

                {adminOfflineProductsLoading && adminOfflineProducts.length === 0 ? (
                  <div className="p-8 text-center text-xs text-[#556157]">
                    Loading offline store inventory...
                  </div>
                ) : filteredOfflineProducts.length === 0 ? (
                  <div className="p-10 text-center space-y-2">
                    <Barcode className="w-6 h-6 text-[#6B766C] mx-auto" aria-hidden="true" />
                    <p className="text-sm font-medium text-[#161D18]">
                      {offSearch
                        ? 'No offline products match your search'
                        : 'No offline store products added yet'}
                    </p>
                    <p className="text-xs text-[#556157]">
                      Add products on the left with their barcode so cashiers can scan and bill them.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-[#E1E5DD] max-h-[600px] overflow-y-auto">
                    {filteredOfflineProducts.map((item) => {
                      const status = getEffectiveStockStatus(item);
                      const isRowBusy = offActionId === item.id;
                      const isConfirmingDel = confirmDeleteOfflineId === item.id;
                      return (
                        <div
                          key={item.id}
                          className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FAFBF9]"
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <div className="w-11 h-11 rounded-md overflow-hidden bg-[#F2F4F0] border border-[#E1E5DD] shrink-0">
                              <ProductVisual
                                imageUrl={item.imageUrl}
                                name={item.name}
                                unitLabel={item.unitLabel}
                              />
                            </div>
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-sm font-medium text-[#161D18] truncate">
                                  {item.name}
                                </p>
                                <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[#F2F4F0] text-[#4A554D] border border-[#D4DBD1]">
                                  ID: {item.sku}
                                </span>
                                {getProductImageList(item).length > 1 && (
                                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#F2F4F0] text-[#4A554D] border border-[#D4DBD1]">
                                    {getProductImageList(item).length} images
                                  </span>
                                )}
                                <span
                                  className={`text-[11px] font-medium px-2 py-0.5 rounded ${
                                    item.isActive
                                      ? 'bg-[#E9F3EC] text-[#1A3A2A]'
                                      : 'bg-[#F2F4F0] text-[#6B766C]'
                                  }`}
                                >
                                  {item.isActive ? 'Active' : 'Hidden'}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#556157]">
                                {item.barcode ? (
                                  <span className="inline-flex items-center gap-1 font-mono text-[#161D18]">
                                    <Barcode className="w-3 h-3 text-[#1A3A2A]" />
                                    {item.barcode}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-[#6B766C] italic">
                                    <Barcode className="w-3 h-3" />
                                    No barcode
                                  </span>
                                )}
                                <span>{item.unitLabel}</span>
                                <span className="font-mono font-semibold text-[#1A3A2A] tabular-nums">
                                  {formatCurrency(item.price, 'INR')}
                                </span>
                                <span className="font-mono tabular-nums">
                                  {status === 'unlimited' ? (
                                    <span className="text-[#1A3A2A]">Unlimited stock</span>
                                  ) : status === 'upcoming' ? (
                                    <span className="text-[#6F4E11]">Upcoming</span>
                                  ) : status === 'out_of_stock' ? (
                                    <span className="text-[#8C2D23]">Out of Stock</span>
                                  ) : (
                                    <span>Stock: {item.stock}</span>
                                  )}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={isRowBusy}
                              onClick={() => handleToggleOfflineProductActive(item)}
                              className="px-2.5 py-1.5 text-xs font-medium text-[#4A554D] border border-[#D4DBD1] bg-white rounded-md hover:bg-[#F2F4F0] disabled:opacity-50 cursor-pointer"
                            >
                              {item.isActive ? 'Disable' : 'Enable'}
                            </button>
                            <button
                              type="button"
                              disabled={isRowBusy}
                              onClick={() => startEditOfflineProduct(item)}
                              className="px-2.5 py-1.5 text-xs font-medium text-[#1A3A2A] border border-[#C7D2C5] bg-white rounded-md hover:bg-[#F2F6F3] disabled:opacity-50 cursor-pointer"
                            >
                              Edit
                            </button>
                            {isConfirmingDel ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={isRowBusy}
                                  onClick={() => handleDeleteOfflineProduct(item)}
                                  className="px-2.5 py-1.5 text-xs font-semibold text-white bg-[#8C2D23] rounded-md hover:bg-[#73231B] disabled:opacity-50 cursor-pointer"
                                >
                                  {isRowBusy ? '...' : 'Confirm'}
                                </button>
                                <button
                                  type="button"
                                  disabled={isRowBusy}
                                  onClick={() => setConfirmDeleteOfflineId(null)}
                                  className="px-2 py-1.5 text-xs text-[#556157] hover:text-[#161D18] cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={isRowBusy}
                                onClick={() => setConfirmDeleteOfflineId(item.id)}
                                aria-label={`Delete ${item.name}`}
                                className="p-1.5 text-[#6B766C] hover:text-[#8C2D23] border border-[#D4DBD1] bg-white rounded-md hover:border-[#E7C3BE] hover:bg-[#FDF3F2] disabled:opacity-50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Recent Offline Counter Bills (Shared Order ID & Invoice Sequence) */}
            <div className="bg-white border border-[#E1E5DD] rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#E1E5DD] bg-[#FAFBF9] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-[#4A554D]">
                    Offline Store Bills ({offlineOrders.length})
                  </h3>
                  <p className="text-[11px] text-[#556157]">
                    Uses the same continuous Order ID and Invoice sequence as Website orders.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTab('offline-orders')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1A3A2A] border border-[#C7D2C5] bg-white rounded-md hover:bg-[#F2F6F3] cursor-pointer"
                  >
                    <Table2 className="w-3.5 h-3.5" />
                    <span>Open Full Tracking Sheet</span>
                  </button>
                  <button
                    type="button"
                    disabled={exportingOfflineExcel}
                    onClick={async () => {
                      setExportingOfflineExcel(true);
                      setStatusFeedback('');
                      try {
                        await adminDownloadOfflineOrdersExcel();
                        setStatusFeedback('Downloaded offline store orders Excel sheet (.xlsx).');
                      } catch (err) {
                        setStatusFeedback(
                          err instanceof Error
                            ? err.message
                            : 'Failed to export offline store Excel sheet.'
                        );
                      } finally {
                        setExportingOfflineExcel(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#1A3A2A] rounded-md hover:bg-[#132B1F] disabled:opacity-50 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>
                      {exportingOfflineExcel ? 'Preparing Excel...' : 'Download Sheet (.xlsx)'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={adminOrdersLoading}
                    onClick={() => refreshAdminOrders()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#161D18] border border-[#D4DBD1] bg-white rounded-md hover:bg-[#F2F4F0] cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${adminOrdersLoading ? 'animate-spin' : ''}`} />
                    <span>Refresh Bills</span>
                  </button>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E1E5DD] bg-[#FAFBF9] font-semibold text-[#4A554D]">
                      <th className="py-3 px-4">Order ID &amp; Invoice #</th>
                      <th className="py-3 px-4">Cashier</th>
                      <th className="py-3 px-4">Customer</th>
                      <th className="py-3 px-4">Items &amp; Payment</th>
                      <th className="py-3 px-4 text-right">Amount</th>
                      <th className="py-3 px-4 text-right">Invoice</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E1E5DD]">
                    {offlineOrders.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-[#556157]">
                          No offline counter bills recorded yet.
                        </td>
                      </tr>
                    ) : (
                      offlineOrders.map((bill) => (
                        <tr key={bill.id} className="hover:bg-[#FAFBF9]">
                          <td className="py-3 px-4">
                            <p className="font-mono font-semibold text-[#161D18]">
                              {bill.orderNumber}
                            </p>
                            <p className="font-mono text-[#556157]">{bill.invoiceNumber}</p>
                          </td>
                          <td className="py-3 px-4 font-mono text-[#4A554D]">
                            {bill.offlineCashier || 'offline-cashier'}
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-medium text-[#161D18]">{bill.customerName}</p>
                            <p className="text-[#556157] font-mono">{bill.customerPhone}</p>
                          </td>
                          <td className="py-3 px-4">
                            <p className="text-[#161D18]">
                              {bill.items.reduce((sum, it) => sum + it.quantity, 0)} item(s) ·{' '}
                              {bill.paymentVerification.gateway}
                            </p>
                            <p className="font-mono text-[#6B766C]">
                              {new Date(bill.createdAt as string).toLocaleString('en-IN')}
                            </p>
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-semibold text-[#1A3A2A] tabular-nums">
                            {formatCurrency(bill.totalAmount, bill.currency)}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => onOpenInvoice(bill)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium text-[#1A3A2A] border border-[#C7D2C5] rounded-md hover:bg-[#F2F6F3] cursor-pointer"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              <span>Invoice</span>
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Manage Order Payment & Delivery Modal */}
      {editingOrder && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveOrderUpdate}
            className="bg-white border border-[#E1E5DD] rounded-xl max-w-lg w-full p-6 space-y-4 shadow-xl"
          >
            <div className="flex justify-between items-center border-b border-[#E1E5DD] pb-3 gap-3">
              <div>
                <h2 className="font-serif text-lg font-semibold text-[#161D18]">
                  Manage {editingOrder.orderNumber}
                </h2>
                <span className="font-mono text-xs text-[#556157]">
                  {editingOrder.paymentVerification.transactionRef}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setEditingOrder(null)}
                aria-label="Close modal"
                className="p-1.5 text-[#556157] hover:text-[#161D18] rounded-md hover:bg-[#F2F4F0] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium text-[#4A554D] mb-1">
                  Payment Verification Status
                </label>
                <select
                  value={paymentStatus}
                  onChange={(e) => setPaymentStatus(e.target.value as PaymentStatusType)}
                  className="w-full px-3 py-2 border border-[#D4DBD1] rounded-lg bg-white"
                >
                  <option value="verified">Verified</option>
                  <option value="pending_verification">Pending Verification</option>
                  <option value="failed">Failed</option>
                  <option value="refunded">Refunded</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-[#4A554D] mb-1">Delivery Milestone</label>
                <select
                  value={deliveryStatus}
                  onChange={(e) => setDeliveryStatus(e.target.value as DeliveryStatusType)}
                  className="w-full px-3 py-2 border border-[#D4DBD1] rounded-lg bg-white"
                >
                  <option value="order_placed">Order Placed</option>
                  <option value="packed">Packed</option>
                  <option value="shipped">Shipped</option>
                  <option value="out_for_delivery">Out for Delivery</option>
                  <option value="delivered">Delivered</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium text-[#4A554D] mb-1">Tracking Number</label>
                <input
                  type="text"
                  value={trackingNumber}
                  onChange={(e) => setTrackingNumber(e.target.value)}
                  placeholder="Optional until dispatched"
                  className="w-full px-3 py-2 font-mono border border-[#D4DBD1] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-[#4A554D] mb-1">Courier Partner</label>
                <input
                  type="text"
                  required
                  value={carrier}
                  onChange={(e) => setCarrier(e.target.value)}
                  className="w-full px-3 py-2 border border-[#D4DBD1] rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium text-[#4A554D] mb-1">Estimated Delivery</label>
                <input
                  type="date"
                  value={estimatedDelivery}
                  onChange={(e) => setEstimatedDelivery(e.target.value)}
                  className="w-full px-3 py-2 border border-[#D4DBD1] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-[#4A554D] mb-1">Hub Location</label>
                <input
                  type="text"
                  required
                  value={trackingLocation}
                  onChange={(e) => setTrackingLocation(e.target.value)}
                  className="w-full px-3 py-2 border border-[#D4DBD1] rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingOrder(null)}
                className="px-4 py-2 text-xs font-medium text-[#4A554D] border border-[#D4DBD1] rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingOrder}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 cursor-pointer"
              >
                {savingOrder ? 'Saving...' : 'Save Order Update'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Product Add/Edit Modal */}
      {showProductForm && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveProduct}
            className="bg-white border border-[#E1E5DD] rounded-xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-xl text-xs"
          >
            <div className="flex items-center justify-between border-b border-[#E1E5DD] pb-2.5">
              <h2 className="font-serif text-lg font-semibold text-[#161D18]">
                {editingProductId ? 'Edit Organic Product' : 'Add New Product'}
              </h2>
              <button
                type="button"
                onClick={() => setShowProductForm(false)}
                aria-label="Close modal"
                className="p-1.5 text-[#556157] hover:text-[#161D18] rounded-md hover:bg-[#F2F4F0] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {cloudCatalogActive && !isCloudAdmin && (
              <div className="p-3 rounded-lg bg-[#FFF9ED] border border-[#E6D1A7] text-xs text-[#6F4E11] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <span>
                  Connect Google Cloud Sync with your authorized admin account so product changes and
                  images sync to your live website.
                </span>
                <button
                  type="button"
                  disabled={cloudSyncBusy}
                  onClick={async () => {
                    setProductFormError('');
                    try {
                      await connectCloudAdmin();
                    } catch (err) {
                      setProductFormError(
                        formatActionError(err, 'Unable to connect Google Cloud Sync.')
                      );
                    }
                  }}
                  className="px-3 py-1.5 font-semibold text-white bg-[#1A3A2A] rounded-md hover:bg-[#132B1F] disabled:opacity-50 shrink-0 cursor-pointer"
                >
                  {cloudSyncBusy ? 'Connecting...' : 'Connect Cloud Sync'}
                </button>
              </div>
            )}

            {productFormError && (
              <div className="p-3 rounded-lg bg-[#FDF3F2] border border-[#E7C3BE] text-xs text-[#8C2D23]">
                {productFormError}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-[#4A554D] mb-1">Product ID</label>
                <input
                  type="text"
                  required
                  minLength={1}
                  value={pSku}
                  onChange={(e) => setPSku(e.target.value)}
                  className="w-full px-3 py-2 font-mono border border-[#D4DBD1] rounded-lg"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-medium text-[#4A554D]">Category</label>
                  <button
                    type="button"
                    onClick={() => {
                      setShowInlineCategoryAdd((prev) => !prev);
                      setInlineCategoryName('');
                      setProductFormError('');
                    }}
                    className="text-[11px] font-medium text-[#1A3A2A] hover:underline cursor-pointer"
                  >
                    {showInlineCategoryAdd ? 'Cancel' : '+ New Category'}
                  </button>
                </div>
                {showInlineCategoryAdd ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={inlineCategoryName}
                      onChange={(e) => setInlineCategoryName(e.target.value)}
                      placeholder="Enter new category"
                      className="flex-1 min-w-0 px-3 py-2 border border-[#D4DBD1] rounded-lg bg-white"
                    />
                    <button
                      type="button"
                      disabled={savingInlineCategory}
                      onClick={handleAddInlineCategory}
                      className="px-3 py-2 font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 shrink-0 cursor-pointer"
                    >
                      {savingInlineCategory ? '...' : 'Add'}
                    </button>
                  </div>
                ) : (
                  <select
                    value={pCategory}
                    onChange={(e) => {
                      const nextCat = e.target.value;
                      setPCategory(nextCat);
                      const validSubs = subcategories[nextCat] || [];
                      if (!validSubs.some((s) => s.toLowerCase() === pSubcategory.toLowerCase())) {
                        setPSubcategory('');
                      }
                      setShowInlineSubcategoryAdd(false);
                    }}
                    className="w-full px-3 py-2 border border-[#D4DBD1] rounded-lg bg-white"
                  >
                    <option value="">
                      {categories.length === 0
                        ? 'No categories yet — click + New Category'
                        : 'Select Category...'}
                    </option>
                    {Array.from(new Set([...categories, pCategory].filter(Boolean))).map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-medium text-[#4A554D]">Subcategory (Optional)</label>
                  <button
                    type="button"
                    onClick={() => {
                      setShowInlineSubcategoryAdd((prev) => !prev);
                      setInlineSubcategoryName('');
                      setProductFormError('');
                    }}
                    className="text-[11px] font-medium text-[#1A3A2A] hover:underline cursor-pointer"
                  >
                    {showInlineSubcategoryAdd ? 'Cancel' : '+ New Subcategory'}
                  </button>
                </div>
                {showInlineSubcategoryAdd ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={inlineSubcategoryName}
                      onChange={(e) => setInlineSubcategoryName(e.target.value)}
                      placeholder={`Under ${pCategory}`}
                      className="flex-1 min-w-0 px-3 py-2 border border-[#D4DBD1] rounded-lg bg-white"
                    />
                    <button
                      type="button"
                      disabled={savingInlineSubcategory}
                      onClick={handleAddInlineSubcategory}
                      className="px-3 py-2 font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 shrink-0 cursor-pointer"
                    >
                      {savingInlineSubcategory ? '...' : 'Add'}
                    </button>
                  </div>
                ) : (
                  <select
                    value={pSubcategory}
                    onChange={(e) => setPSubcategory(e.target.value)}
                    className="w-full px-3 py-2 border border-[#D4DBD1] rounded-lg bg-white"
                  >
                    <option value="">None / General</option>
                    {Array.from(
                      new Set([...(subcategories[pCategory] || []), pSubcategory].filter(Boolean))
                    ).map((sub) => (
                      <option key={sub} value={sub}>
                        {sub}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div>
                <label className="block font-medium text-[#4A554D] mb-1">Pack / Unit Label</label>
                <input
                  type="text"
                  value={pUnitLabel}
                  onChange={(e) => setPUnitLabel(e.target.value)}
                  placeholder="e.g. 60 Capsules Bottle"
                  className="w-full px-3 py-2 border border-[#D4DBD1] rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block font-medium text-[#4A554D] mb-1">Product Name</label>
              <input
                type="text"
                required
                minLength={2}
                value={pName}
                onChange={(e) => setPName(e.target.value)}
                className="w-full px-3 py-2 border border-[#D4DBD1] rounded-lg"
              />
            </div>

            <div className="p-3.5 rounded-lg border border-[#E1E5DD] bg-[#FAFBF9] space-y-3">
              <div>
                <span className="font-semibold text-[#161D18]">Product Description</span>
              </div>

              <div>
                <label className="block font-medium text-[#4A554D] mb-1">
                  Product Long Description
                </label>
                <textarea
                  rows={3}
                  value={pLongDescription}
                  onChange={(e) => setPLongDescription(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-[#D4DBD1] rounded-lg"
                />
              </div>

              <div>
                <label className="block font-medium text-[#4A554D] mb-1">Key Benefits</label>
                <textarea
                  rows={3}
                  value={pKeyBenefits}
                  onChange={(e) => setPKeyBenefits(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-[#D4DBD1] rounded-lg"
                />
              </div>

              <div>
                <label className="block font-medium text-[#4A554D] mb-1">Why Choose</label>
                <textarea
                  rows={2}
                  value={pWhyChoose}
                  onChange={(e) => setPWhyChoose(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-[#D4DBD1] rounded-lg"
                />
              </div>

              <div>
                <label className="block font-medium text-[#4A554D] mb-1">How to Use</label>
                <textarea
                  rows={2}
                  value={pHowToUse}
                  onChange={(e) => setPHowToUse(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-[#D4DBD1] rounded-lg"
                />
              </div>

              <div>
                <label className="block font-medium text-[#4A554D] mb-1">Product Details</label>
                <textarea
                  rows={2}
                  value={pProductDetails}
                  onChange={(e) => setPProductDetails(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-[#D4DBD1] rounded-lg"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="font-medium text-[#4A554D]">
                  Product Images <span className="text-[#6B766C] font-normal">(up to 4)</span>
                </label>
                <span className="text-[11px] text-[#556157]">
                  PNG, JPG, or WebP · Max {MAX_IMAGE_SIZE_MB} MB each
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {pImageSlots.map((slotUrl, slotIdx) => {
                  const isSlotUploading = uploadingImageSlot === slotIdx;
                  return (
                    <div
                      key={`web-img-slot-${slotIdx}`}
                      className="p-2.5 rounded-lg border border-dashed border-[#C7D2C5] bg-[#FAFBF9] space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-[#4A554D]">
                          {slotIdx === 0 ? 'Image 1 (Main Cover)' : `Image ${slotIdx + 1}`}
                        </span>
                        {slotUrl && (
                          <button
                            type="button"
                            onClick={() => {
                              setPImageSlots((prev) =>
                                prev.map((val, idx) => (idx === slotIdx ? '' : val))
                              );
                              setImageError('');
                              setImageNote('');
                            }}
                            className="text-[11px] font-medium text-[#8C2D23] hover:underline cursor-pointer"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="w-16 h-14 rounded-md overflow-hidden bg-white border border-[#E1E5DD] shrink-0">
                          <ProductVisual
                            imageUrl={slotUrl}
                            name={pName || `Image ${slotIdx + 1}`}
                            unitLabel={pUnitLabel}
                          />
                        </div>
                        <label
                          className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 font-medium rounded-md border border-[#C7D2C5] bg-white text-[#1A3A2A] hover:bg-[#F2F6F3] transition-colors ${
                            isSlotUploading ? 'opacity-60 pointer-events-none' : 'cursor-pointer'
                          }`}
                        >
                          <Upload className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {isSlotUploading
                              ? 'Uploading...'
                              : slotUrl
                                ? 'Replace'
                                : 'Upload'}
                          </span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            disabled={uploadingImageSlot !== null}
                            onChange={(e) => void handleProductImageSelect(slotIdx, e)}
                            className="sr-only"
                          />
                        </label>
                      </div>
                      <input
                        type="text"
                        value={slotUrl}
                        onChange={(e) => {
                          const next = e.target.value;
                          setPImageSlots((prev) =>
                            prev.map((val, idx) => (idx === slotIdx ? next : val))
                          );
                          setImageError('');
                          setImageNote('');
                        }}
                        placeholder="Or paste HTTPS image URL"
                        className="w-full px-2.5 py-1.5 text-[11px] bg-white border border-[#D4DBD1] rounded-md text-[#161D18] placeholder:text-[#7A857C]"
                      />
                    </div>
                  );
                })}
              </div>
              {imageError && <p className="text-[11px] text-[#8C2D23]">{imageError}</p>}
              {!imageError && imageNote && (
                <p className="text-[11px] text-[#556157]">{imageNote}</p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-[#4A554D] mb-1">Price (INR)</label>
                <input
                  type="number"
                  required
                  min={1}
                  step="0.01"
                  value={pPrice}
                  onChange={(e) => setPPrice(e.target.value)}
                  className="w-full px-3 py-2 font-mono border border-[#D4DBD1] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-[#4A554D] mb-1">Stock Count</label>
                <div className="space-y-2">
                  <select
                    value={pStockStatus}
                    onChange={(e) => {
                      const next = e.target.value as StockStatusType;
                      setPStockStatus(next);
                      if (next === 'out_of_stock' || next === 'upcoming') {
                        setPStock('0');
                      } else if (next === 'in_stock' && Number(pStock) <= 0) {
                        setPStock('10');
                      }
                    }}
                    className="w-full px-3 py-2 border border-[#D4DBD1] rounded-lg bg-white"
                  >
                    <option value="in_stock">Stock Quantity</option>
                    <option value="out_of_stock">Out of Stock</option>
                    <option value="unlimited">Unlimited Stock</option>
                    <option value="upcoming">Upcoming</option>
                  </select>
                  {pStockStatus === 'in_stock' && (
                    <input
                      type="number"
                      required
                      min={1}
                      value={pStock}
                      onChange={(e) => setPStock(e.target.value)}
                      className="w-full px-3 py-2 font-mono border border-[#D4DBD1] rounded-lg"
                    />
                  )}
                </div>
              </div>
            </div>

            <label className="flex items-center gap-2 pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={pIsActive}
                onChange={(e) => setPIsActive(e.target.checked)}
                className="accent-[#1A3A2A]"
              />
              <span>Visible in public storefront</span>
            </label>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#E1E5DD]">
              <button
                type="button"
                onClick={() => setShowProductForm(false)}
                className="px-4 py-2 font-medium text-[#4A554D] border border-[#D4DBD1] rounded-lg cursor-pointer"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={savingProduct || uploadingImageSlot !== null}
                className="px-4 py-2 font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 cursor-pointer"
              >
                {savingProduct ? 'Saving...' : 'Save Product'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Categories & Subcategories Modal */}
      {showCategoriesModal && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-[#E1E5DD] rounded-xl max-w-lg w-full max-h-[85vh] overflow-y-auto p-6 space-y-5 shadow-xl text-xs">
            <div className="flex items-center justify-between border-b border-[#E1E5DD] pb-2.5">
              <h2 className="font-serif text-lg font-semibold text-[#161D18]">
                Manage Categories &amp; Subcategories
              </h2>
              <button
                type="button"
                onClick={() => setShowCategoriesModal(false)}
                aria-label="Close modal"
                className="p-1.5 text-[#556157] hover:text-[#161D18] rounded-md hover:bg-[#F2F4F0] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {categoryModalError && (
              <div className="p-3 rounded-lg bg-[#FDF3F2] border border-[#E7C3BE] text-xs text-[#8C2D23]">
                {categoryModalError}
              </div>
            )}

            <form onSubmit={handleAddCategoryFromModal} className="space-y-2">
              <label className="block font-medium text-[#4A554D]">New Category Name</label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={48}
                  value={modalCategoryName}
                  onChange={(e) => setModalCategoryName(e.target.value)}
                  placeholder="e.g. Immunity Care"
                  className="flex-1 px-3 py-2 border border-[#D4DBD1] rounded-lg bg-[#FAFBF9] focus:outline-none focus:border-[#1A3A2A]"
                />
                <button
                  type="submit"
                  disabled={savingModalCategory}
                  className="px-4 py-2 font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 shrink-0 cursor-pointer"
                >
                  {savingModalCategory ? 'Adding...' : 'Add Category'}
                </button>
              </div>
            </form>

            {categories.length > 0 && (
              <form
                onSubmit={handleAddSubcategoryFromModal}
                className="space-y-2 pt-3 border-t border-[#E1E5DD]"
              >
                <label className="block font-medium text-[#4A554D]">
                  Add Subcategory Under Category
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <select
                    value={modalSubParentCat || categories[0]}
                    onChange={(e) => setModalSubParentCat(e.target.value)}
                    className="sm:col-span-5 px-3 py-2 border border-[#D4DBD1] rounded-lg bg-white focus:outline-none focus:border-[#1A3A2A]"
                  >
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={48}
                    value={modalSubName}
                    onChange={(e) => setModalSubName(e.target.value)}
                    placeholder="Subcategory name"
                    className="sm:col-span-5 px-3 py-2 border border-[#D4DBD1] rounded-lg bg-[#FAFBF9] focus:outline-none focus:border-[#1A3A2A]"
                  />
                  <button
                    type="submit"
                    disabled={savingModalSub}
                    className="sm:col-span-2 px-3 py-2 font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 cursor-pointer"
                  >
                    {savingModalSub ? '...' : 'Add'}
                  </button>
                </div>
              </form>
            )}

            <div className="pt-3 border-t border-[#E1E5DD] space-y-2">
              <p className="font-medium text-[#4A554D]">
                Store Categories &amp; Shop Submenus ({categories.length})
              </p>
              {categories.length === 0 ? (
                <p className="p-4 text-center text-[#556157] bg-[#FAFBF9] border border-[#E1E5DD] rounded-lg">
                  No categories added yet. Create your first category above and it will appear live
                  in the Shop menu.
                </p>
              ) : (
              <ul className="divide-y divide-[#E1E5DD] border border-[#E1E5DD] rounded-lg overflow-hidden">
                {categories.map((cat) => {
                  const productCount = products.filter(
                    (p) => p.category.toLowerCase() === cat.toLowerCase()
                  ).length;
                  const subs = subcategories[cat] || [];

                  return (
                    <li key={cat} className="bg-white">
                      <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                        <div>
                          <span className="font-medium text-[#161D18]">{cat}</span>
                          <span className="ml-2 font-mono text-[11px] text-[#6B766C]">
                            ({productCount} {productCount === 1 ? 'product' : 'products'})
                          </span>
                        </div>
                        {productCount === 0 ? (
                          <button
                            type="button"
                            onClick={() => handleDeleteCategoryFromModal(cat)}
                            aria-label={`Remove ${cat}`}
                            className="p-1 text-[#6B766C] hover:text-[#8C2D23] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <span className="text-[11px] text-[#6B766C]">In use</span>
                        )}
                      </div>

                      {subs.length > 0 && (
                        <ul className="border-t border-[#EDF1EA] bg-[#FAFBF9] divide-y divide-[#EDF1EA]">
                          {subs.map((sub) => {
                            const subCount = products.filter(
                              (p) =>
                                p.category.toLowerCase() === cat.toLowerCase() &&
                                (p.subcategory || '').toLowerCase() === sub.toLowerCase()
                            ).length;

                            return (
                              <li
                                key={`${cat}::${sub}`}
                                className="pl-7 pr-3.5 py-2 flex items-center justify-between gap-3"
                              >
                                <div>
                                  <span className="text-[#39423B]">{sub}</span>
                                  <span className="ml-2 font-mono text-[11px] text-[#6B766C]">
                                    ({subCount} {subCount === 1 ? 'product' : 'products'})
                                  </span>
                                </div>
                                {subCount === 0 ? (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteSubcategoryFromModal(cat, sub)}
                                    aria-label={`Remove subcategory ${sub}`}
                                    className="p-1 text-[#6B766C] hover:text-[#8C2D23] cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                ) : (
                                  <span className="text-[11px] text-[#6B766C]">In use</span>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
              )}
            </div>

            <div className="flex justify-end pt-2 border-t border-[#E1E5DD]">
              <button
                type="button"
                onClick={() => setShowCategoriesModal(false)}
                className="px-4 py-2 font-medium text-[#4A554D] border border-[#D4DBD1] rounded-lg cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Distributor KYC Verification & Approval Modal */}
      {selectedDistributor && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setSelectedDistributor(null)}
        >
          <div
            className="bg-white border border-[#E1E5DD] rounded-xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-xl text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#E1E5DD] pb-3.5">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Briefcase className="w-4 h-4 text-[#1A3A2A]" />
                  <h2 className="font-serif text-lg font-semibold text-[#161D18]">
                    Distributor KYC Review — {selectedDistributor.fullName}
                  </h2>
                </div>
                <p className="text-[#556157] font-mono">
                  {selectedDistributor.distributorCode || 'Pending Distributor Code'} ·{' '}
                  {selectedDistributor.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDistributor(null)}
                aria-label="Close KYC modal"
                className="p-1.5 text-[#556157] hover:text-[#161D18] rounded-md hover:bg-[#F2F4F0] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-lg bg-[#FAFBF9] border border-[#E1E5DD]">
              <div>
                <p className="text-[#556157]">Business / Agency</p>
                <p className="font-medium text-[#161D18]">
                  {selectedDistributor.businessName || 'Individual Partner'}
                </p>
              </div>
              <div>
                <p className="text-[#556157]">Mobile Phone</p>
                <p className="font-mono font-medium text-[#161D18]">
                  {selectedDistributor.phone}
                </p>
              </div>
              <div>
                <p className="text-[#556157]">Aadhaar Card Number</p>
                <p className="font-mono font-semibold text-[#161D18] tracking-wider">
                  {selectedDistributor.aadhaarNumber.replace(/(\d{4})(?=\d)/g, '$1 ')}
                </p>
              </div>
              <div>
                <p className="text-[#556157]">PAN Card Number</p>
                <p className="font-mono font-semibold text-[#161D18] tracking-wider">
                  {selectedDistributor.panNumber}
                </p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-[#556157]">Registered Address</p>
                <p className="font-medium text-[#161D18]">
                  {selectedDistributor.addressLine1}, {selectedDistributor.city},{' '}
                  {selectedDistributor.state} — {selectedDistributor.postalCode}
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              <p className="font-semibold text-[#161D18]">Uploaded KYC Documents</p>
              {kycImagesLoading ? (
                <div className="py-8 text-center text-[#556157] border border-[#E1E5DD] rounded-lg bg-[#FAFBF9]">
                  Loading confidential KYC images...
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {(
                    [
                      { title: 'Aadhaar Card Front', url: kycImages.aadhaarFront },
                      { title: 'Aadhaar Card Back', url: kycImages.aadhaarBack },
                      { title: 'PAN Card', url: kycImages.panCard },
                    ] as const
                  ).map((docItem) => (
                    <div
                      key={docItem.title}
                      className="border border-[#E1E5DD] rounded-lg p-3 bg-[#FAFBF9] space-y-2"
                    >
                      <p className="font-medium text-[#161D18]">{docItem.title}</p>
                      {docItem.url ? (
                        <button
                          type="button"
                          onClick={() =>
                            setZoomedKycImage({ title: docItem.title, url: docItem.url! })
                          }
                          className="w-full h-36 rounded border border-[#D4DBD1] bg-white overflow-hidden cursor-pointer hover:border-[#1A3A2A] transition-colors"
                        >
                          <img
                            src={docItem.url}
                            alt={docItem.title}
                            className="w-full h-full object-contain"
                          />
                        </button>
                      ) : (
                        <div className="w-full h-36 rounded border border-dashed border-[#D4DBD1] bg-white flex items-center justify-center text-center p-2 text-[11px] text-[#6B766C]">
                          Image unavailable (connect Cloud Sync or inspect on original server)
                        </div>
                      )}
                      {docItem.url && (
                        <p className="text-[11px] text-[#556157] text-center">Click image to zoom</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-4 rounded-lg bg-[#F2F6F3] border border-[#C7D2C5] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="font-semibold text-[#161D18] inline-flex items-center gap-1.5">
                  <Percent className="w-3.5 h-3.5 text-[#1A3A2A]" />
                  <span>Distributor Overall Cart Discount (%)</span>
                </label>
                <span className="text-[11px] text-[#556157]">
                  0% – {MAX_DISTRIBUTOR_DISCOUNT_PERCENT}% deducted from overall cart total at checkout
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={MAX_DISTRIBUTOR_DISCOUNT_PERCENT}
                  step="0.5"
                  value={modalDiscountPercent}
                  onChange={(e) => setModalDiscountPercent(e.target.value)}
                  className="w-28 px-3 py-2 font-mono font-semibold text-[#161D18] border border-[#C7D2C5] rounded-lg bg-white focus:outline-none focus:border-[#1A3A2A]"
                />
                <span className="font-mono font-semibold text-[#4A554D]">%</span>
                <button
                  type="button"
                  disabled={updatingDistributorUid === selectedDistributor.uid}
                  onClick={() =>
                    handleSaveDistributorDiscount(selectedDistributor, modalDiscountPercent)
                  }
                  className="px-3.5 py-2 font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 cursor-pointer"
                >
                  {updatingDistributorUid === selectedDistributor.uid
                    ? 'Saving...'
                    : 'Save Discount'}
                </button>
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-[#E1E5DD]">
              <label className="block font-medium text-[#4A554D]">
                Rejection or Suspension Reason (Optional note shown to distributor if blocked)
              </label>
              <input
                type="text"
                maxLength={300}
                value={distributorRejectionReason}
                onChange={(e) => setDistributorRejectionReason(e.target.value)}
                placeholder="e.g., PAN image is blurry — please re-submit clearer document"
                className="w-full px-3 py-2 border border-[#D4DBD1] rounded-lg bg-white"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E1E5DD]">
              <div className="flex flex-wrap items-center gap-2">
                {selectedDistributor.status !== 'approved' && (
                  <button
                    type="button"
                    disabled={updatingDistributorUid === selectedDistributor.uid}
                    onClick={() => handleDistributorDecision(selectedDistributor, 'approved')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>
                      {updatingDistributorUid === selectedDistributor.uid
                        ? 'Approving...'
                        : 'Approve Distributor'}
                    </span>
                  </button>
                )}

                {selectedDistributor.status !== 'rejected' && (
                  <button
                    type="button"
                    disabled={updatingDistributorUid === selectedDistributor.uid}
                    onClick={() =>
                      handleDistributorDecision(
                        selectedDistributor,
                        'rejected',
                        distributorRejectionReason
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 font-medium text-[#8C2D23] border border-[#E7C3BE] bg-[#FDF3F2] rounded-lg hover:bg-[#FBE7E4] disabled:opacity-50 cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Reject Application</span>
                  </button>
                )}

                {selectedDistributor.status === 'approved' && (
                  <button
                    type="button"
                    disabled={updatingDistributorUid === selectedDistributor.uid}
                    onClick={() =>
                      handleDistributorDecision(
                        selectedDistributor,
                        'suspended',
                        distributorRejectionReason
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 font-medium text-[#8C2D23] border border-[#E7C3BE] bg-[#FDF3F2] rounded-lg hover:bg-[#FBE7E4] disabled:opacity-50 cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Suspend Account</span>
                  </button>
                )}

                {selectedDistributor.status !== 'pending' && (
                  <button
                    type="button"
                    disabled={updatingDistributorUid === selectedDistributor.uid}
                    onClick={() => handleDistributorDecision(selectedDistributor, 'pending')}
                    className="px-3.5 py-2 font-medium text-[#6F4E11] border border-[#E6D1A7] bg-[#FFF9ED] rounded-lg hover:bg-[#FFF3D6] disabled:opacity-50 cursor-pointer"
                  >
                    Move to Pending
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setSelectedDistributor(null)}
                className="px-4 py-2 font-medium text-[#4A554D] border border-[#D4DBD1] rounded-lg cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Zoomed KYC Image Viewer */}
      {zoomedKycImage && (
        <div
          className="fixed inset-0 z-[60] bg-black/75 flex items-center justify-center p-4"
          onClick={() => setZoomedKycImage(null)}
        >
          <div
            className="bg-white rounded-xl max-w-3xl w-full p-4 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E1E5DD] pb-2">
              <p className="font-serif text-base font-semibold text-[#161D18]">
                {zoomedKycImage.title}
              </p>
              <button
                type="button"
                onClick={() => setZoomedKycImage(null)}
                className="p-1 text-[#556157] hover:text-[#161D18] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-[75vh] overflow-auto flex items-center justify-center bg-[#FAFBF9] rounded-lg p-2">
              <img
                src={zoomedKycImage.url}
                alt={zoomedKycImage.title}
                className="max-w-full max-h-[70vh] object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
