import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Banknote,
  Barcode,
  CheckCircle2,
  CreditCard,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Gift,
  Lock,
  LogOut,
  Minus,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  ScanBarcode,
  Search,
  ShoppingBag,
  Store,
  Tag,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { loadRazorpayCheckoutScript } from '../lib/razorpay';
import {
  BOGO_MIN_ITEMS_REQUIRED,
  computeOfflineOrderTotals,
  countCouponEligibleUnits,
  formatCouponOfferLabel,
  formatCurrency,
  getEffectiveStockStatus,
  getMaxAddableQuantity,
  isProductAvailable,
  isStorewideBogoCode,
  normalizeBarcode,
  normalizeCouponCode,
  type CouponRecord,
  type OfflineProduct,
  type OrderRecord,
} from '../shared/catalog';
import { ProductVisual } from './ProductVisual';

interface OfflinePosPageProps {
  onOpenInvoice: (order: OrderRecord) => void;
  onPrintInvoice?: (order: OrderRecord) => void;
  onBackToStore: () => void;
}

interface PosCartLine {
  product: OfflineProduct;
  quantity: number;
}

function getPosDayKey(dateIso?: string): string {
  const parsed = dateIso ? new Date(dateIso) : new Date();
  const safeDate = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(safeDate);
}

export function OfflinePosPage({
  onOpenInvoice,
  onPrintInvoice,
  onBackToStore,
}: OfflinePosPageProps) {
  const {
    paymentGatewayConfig,
    storeOffers,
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
  } = useStore();

  // Separate employee login state
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Counter workstation state
  const [posView, setPosView] = useState<'counter' | 'bills'>('counter');
  const [catalog, setCatalog] = useState<OfflineProduct[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [posOrders, setPosOrders] = useState<OrderRecord[]>([]);
  const [posOrdersLoading, setPosOrdersLoading] = useState(false);

  const [scanInput, setScanInput] = useState('');
  const [scanBusy, setScanBusy] = useState(false);
  const [scanStatus, setScanStatus] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const [cart, setCart] = useState<PosCartLine[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'razorpay'>('cash');

  // Coupon state
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<CouponRecord | null>(null);
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponError, setCouponError] = useState('');

  // Checkout / completed bill state
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const [completedBill, setCompletedBill] = useState<OrderRecord | null>(null);
  const [exportingBillsExcel, setExportingBillsExcel] = useState(false);
  const [billsExportError, setBillsExportError] = useState('');

  const scannerInputRef = useRef<HTMLInputElement | null>(null);
  const hidBufferRef = useRef('');
  const hidLastKeyTimeRef = useRef(0);
  const cartRef = useRef<PosCartLine[]>(cart);
  const catalogRef = useRef<OfflineProduct[]>(catalog);

  useEffect(() => {
    cartRef.current = cart;
  }, [cart]);

  useEffect(() => {
    catalogRef.current = catalog;
  }, [catalog]);

  const loadPosWorkspaceData = useCallback(async () => {
    setCatalogLoading(true);
    setPosOrdersLoading(true);
    try {
      const [prods, bills] = await Promise.all([
        fetchOfflinePosProducts(),
        fetchOfflinePosOrders(),
      ]);
      setCatalog(prods);
      setPosOrders(bills);
    } catch (err) {
      setScanStatus({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to load offline store data.',
      });
    } finally {
      setCatalogLoading(false);
      setPosOrdersLoading(false);
    }
  }, [fetchOfflinePosOrders, fetchOfflinePosProducts]);

  useEffect(() => {
    if (!isOfflineCashier) {
      setCatalog([]);
      setPosOrders([]);
      setCart([]);
      setAppliedCoupon(null);
      setCompletedBill(null);
      setScanStatus(null);
      return;
    }
    void loadPosWorkspaceData();
  }, [isOfflineCashier, loadPosWorkspaceData]);

  useEffect(() => {
    if (isOfflineCashier && posView === 'counter' && !completedBill) {
      window.setTimeout(() => scannerInputRef.current?.focus(), 60);
    }
  }, [completedBill, isOfflineCashier, posView]);

  useEffect(() => {
    if (!paymentGatewayConfig.razorpayConfigured && paymentMethod === 'razorpay') {
      setPaymentMethod('cash');
    }
  }, [paymentGatewayConfig.razorpayConfigured, paymentMethod]);

  const todayKey = getPosDayKey();

  const todayBills = useMemo(
    () =>
      posOrders.filter(
        (bill) => typeof bill.createdAt === 'string' && getPosDayKey(bill.createdAt) === todayKey
      ),
    [posOrders, todayKey]
  );

  const todayBillsTotal = useMemo(
    () => todayBills.reduce((sum, bill) => sum + (Number(bill.totalAmount) || 0), 0),
    [todayBills]
  );

  const todayDisplayDate = useMemo(
    () =>
      new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }).format(new Date()),
    [todayKey]
  );

  const subtotal = useMemo(
    () =>
      Math.round(cart.reduce((sum, line) => sum + line.product.price * line.quantity, 0) * 100) /
      100,
    [cart]
  );

  const posItemsForCoupon = useMemo(
    () =>
      cart.map((line) => ({
        productId: line.product.id,
        quantity: line.quantity,
        unitPrice: line.product.price,
      })),
    [cart]
  );

  const totalBillUnits = useMemo(
    () => countCouponEligibleUnits(posItemsForCoupon),
    [posItemsForCoupon]
  );

  const totals = useMemo(
    () =>
      computeOfflineOrderTotals(
        subtotal,
        appliedCoupon,
        posItemsForCoupon,
        storeOffers.bogoActive
      ),
    [subtotal, appliedCoupon, posItemsForCoupon, storeOffers.bogoActive]
  );

  const cartQtyById = useMemo(() => {
    const map = new Map<string, number>();
    for (const line of cart) {
      map.set(line.product.id, line.quantity);
    }
    return map;
  }, [cart]);

  const addProductToBillCart = useCallback(
    (product: OfflineProduct): boolean => {
      if (!isProductAvailable(product)) {
        const stockMode = getEffectiveStockStatus(product);
        setScanStatus({
          type: 'error',
          text:
            stockMode === 'upcoming'
              ? `${product.name} (${product.barcode}) is upcoming and not yet available for sale.`
              : `${product.name} (${product.barcode}) is currently out of stock.`,
        });
        return false;
      }

      const maxQty = getMaxAddableQuantity(product);
      const currentCart = cartRef.current;
      const existingQty = currentCart.find((l) => l.product.id === product.id)?.quantity || 0;
      if (existingQty >= maxQty) {
        setScanStatus({
          type: 'error',
          text: `Stock limit reached (${maxQty}) for ${product.name}.`,
        });
        return false;
      }

      const nextQty = existingQty + 1;
      const nextCart = currentCart.some((l) => l.product.id === product.id)
        ? currentCart.map((l) =>
            l.product.id === product.id ? { product, quantity: l.quantity + 1 } : l
          )
        : [...currentCart, { product, quantity: 1 }];
      cartRef.current = nextCart;
      setCart(nextCart);

      setScanStatus({
        type: 'success',
        text: `Added ${product.name} (${product.barcode}) — Qty in bill: ${nextQty}`,
      });
      return true;
    },
    []
  );

  const handleScanLookup = useCallback(
    async (rawCode: string) => {
      const code = normalizeBarcode(rawCode);
      setScanInput('');
      setCheckoutError('');
      if (!code || code.length < 2) {
        setScanStatus({ type: 'error', text: 'Scan or enter a valid product barcode.' });
        window.setTimeout(() => scannerInputRef.current?.focus(), 0);
        return;
      }

      const codeLower = code.toLowerCase();
      const liveCatalog = catalogRef.current;
      const localHit =
        liveCatalog.find((p) => p.barcode && p.barcode.toLowerCase() === codeLower) ||
        liveCatalog.find((p) => p.sku.toLowerCase() === codeLower) ||
        liveCatalog.find((p) => p.id.toLowerCase() === codeLower) ||
        null;

      if (localHit) {
        addProductToBillCart(localHit);
        window.setTimeout(() => scannerInputRef.current?.focus(), 0);
        return;
      }

      setScanBusy(true);
      try {
        const fetched = await lookupOfflineProductByBarcode(code);
        setCatalog((prev) => {
          const next = prev.some((p) => p.id === fetched.id) ? prev : [...prev, fetched];
          catalogRef.current = next;
          return next;
        });
        addProductToBillCart(fetched);
      } catch (err) {
        setScanStatus({
          type: 'error',
          text: err instanceof Error ? err.message : `No product found for barcode "${code}".`,
        });
      } finally {
        setScanBusy(false);
        window.setTimeout(() => scannerInputRef.current?.focus(), 0);
      }
    },
    [addProductToBillCart, lookupOfflineProductByBarcode]
  );

  const finalizeCompletedBill = useCallback(
    (result: { order: OrderRecord; products: OfflineProduct[] }) => {
      setCompletedBill(result.order);
      if (result.products.length > 0) {
        setCatalog(result.products);
      } else {
        void loadPosWorkspaceData();
      }
      setPosOrders((prev) => [result.order, ...prev.filter((o) => o.id !== result.order.id)]);
      setCart([]);
      setCustomerName('');
      setCustomerPhone('');
      setCouponInput('');
      setAppliedCoupon(null);
      setScanStatus({
        type: 'success',
        text: `Bill completed: Order #${result.order.orderNumber} (${result.order.invoiceNumber}).`,
      });
      onOpenInvoice(result.order);
    },
    [loadPosWorkspaceData, onOpenInvoice]
  );

  const handleCompleteBill = useCallback(async () => {
    if (cart.length === 0 || checkoutBusy) return;
    setCheckoutError('');
    if (appliedCoupon?.discountType === 'bogo' && totalBillUnits < BOGO_MIN_ITEMS_REQUIRED) {
      setCheckoutError(
        `Coupon "${appliedCoupon.code}" is a 1+1 offer and requires at least ${BOGO_MIN_ITEMS_REQUIRED} products. Add another item or remove the coupon.`
      );
      return;
    }
    setCheckoutBusy(true);
    let keepBusyForRazorpay = false;
    try {
      const items = cart.map((l) => ({ productId: l.product.id, quantity: l.quantity }));
      const trimmedName = customerName.trim();
      const trimmedPhone = customerPhone.trim();

      if (paymentMethod === 'cash') {
        const result = await createOfflinePosOrder({
          items,
          paymentMethod: 'cash',
          customerName: trimmedName || undefined,
          customerPhone: trimmedPhone || undefined,
          couponCode: appliedCoupon?.code,
        });
        finalizeCompletedBill(result);
        return;
      }

      if (!paymentGatewayConfig.razorpayConfigured) {
        throw new Error(
          'Razorpay account is not configured yet. Select Cash or configure Razorpay keys in server Secrets.'
        );
      }

      const rpSession = await createOfflineRazorpaySession({
        items,
        customerName: trimmedName || undefined,
        customerPhone: trimmedPhone || undefined,
        couponCode: appliedCoupon?.code,
      });

      await loadRazorpayCheckoutScript();
      if (!window.Razorpay) {
        throw new Error('Razorpay Checkout failed to initialize in this browser.');
      }

      keepBusyForRazorpay = true;
      const rzp = new window.Razorpay({
        key: rpSession.razorpayKeyId,
        amount: rpSession.amountPaise,
        currency: 'INR',
        name: 'Bliss · Offline Store',
        description: 'In-Store Counter Purchase',
        order_id: rpSession.razorpayOrderId,
        prefill: {
          name: trimmedName || undefined,
          contact: trimmedPhone.replace(/[^\d+]/g, '') || undefined,
        },
        notes: {
          channel: 'offline',
          cashier: offlinePosUsername || 'offline-cashier',
        },
        theme: { color: '#1A3A2A' },
        handler: async (rpResponse) => {
          setCheckoutBusy(true);
          setCheckoutError('');
          try {
            const result = await verifyOfflineRazorpayPayment({
              sessionPayload: rpSession.sessionPayload,
              sessionSignature: rpSession.sessionSignature,
              razorpayPaymentId: rpResponse.razorpay_payment_id,
              razorpayOrderId: rpResponse.razorpay_order_id,
              razorpaySignature: rpResponse.razorpay_signature,
            });
            finalizeCompletedBill(result);
          } catch (err) {
            setCheckoutError(
              err instanceof Error
                ? err.message
                : 'Razorpay payment succeeded but invoice verification failed.'
            );
          } finally {
            setCheckoutBusy(false);
          }
        },
        modal: {
          ondismiss: () => {
            setCheckoutBusy(false);
            setCheckoutError('Razorpay payment window was closed before completing payment.');
          },
        },
      });
      rzp.on('payment.failed', (failureResp) => {
        setCheckoutBusy(false);
        const errInfo = failureResp?.error;
        const detail = [errInfo?.description, errInfo?.reason]
          .filter((part) => typeof part === 'string' && part.trim().length > 0)
          .join(' — ');
        setCheckoutError(detail || 'Razorpay payment failed. Please retry or use Cash.');
      });
      rzp.open();
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : 'Unable to generate bill.');
    } finally {
      if (!keepBusyForRazorpay) {
        setCheckoutBusy(false);
      }
    }
  }, [
    appliedCoupon?.code,
    appliedCoupon?.discountType,
    cart,
    checkoutBusy,
    createOfflinePosOrder,
    createOfflineRazorpaySession,
    customerName,
    customerPhone,
    finalizeCompletedBill,
    offlinePosUsername,
    paymentGatewayConfig.razorpayConfigured,
    paymentMethod,
    totalBillUnits,
    verifyOfflineRazorpayPayment,
  ]);

  // Global rapid-keystroke 2D scanner capture + F9 quick billing shortcut
  useEffect(() => {
    if (!isOfflineCashier || posView !== 'counter' || completedBill) return;

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F9') {
        e.preventDefault();
        void handleCompleteBill();
        return;
      }

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase() || '';
      const isEditable =
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        Boolean(target?.isContentEditable);

      if (isEditable) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const now = Date.now();
      const gapMs = now - hidLastKeyTimeRef.current;
      if (gapMs > 120) {
        hidBufferRef.current = '';
      }
      hidLastKeyTimeRef.current = now;

      if (e.key === 'Enter' || (e.key === 'Tab' && gapMs <= 80 && hidBufferRef.current.length >= 2)) {
        const scanned = hidBufferRef.current.trim();
        hidBufferRef.current = '';
        if (scanned.length >= 2) {
          e.preventDefault();
          void handleScanLookup(scanned);
        }
        return;
      }

      if (e.key.length === 1) {
        hidBufferRef.current += e.key;
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [completedBill, handleCompleteBill, handleScanLookup, isOfflineCashier, posView]);

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoginError('');
    setLoginBusy(true);
    try {
      await loginOfflineCashier(loginUsername.trim(), loginPassword);
      setLoginPassword('');
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoginBusy(false);
    }
  }

  async function handleApplyCoupon(e: React.FormEvent) {
    e.preventDefault();
    setCouponError('');
    const code = normalizeCouponCode(couponInput);
    if (!code) {
      setCouponError('Enter a coupon code.');
      return;
    }
    setCouponBusy(true);
    try {
      const res = await validateOfflineCouponCode(code, subtotal, posItemsForCoupon);
      setAppliedCoupon(res.coupon);
      setCouponInput(res.coupon.code);
    } catch (err) {
      setCouponError(err instanceof Error ? err.message : 'Coupon code could not be applied.');
    } finally {
      setCouponBusy(false);
    }
  }

  function updateLineQty(productId: string, delta: number) {
    setCart((prev) =>
      prev
        .map((line) => {
          if (line.product.id !== productId) return line;
          const maxQty = getMaxAddableQuantity(line.product);
          const nextQty = Math.min(maxQty, line.quantity + delta);
          return nextQty <= 0 ? null : { ...line, quantity: nextQty };
        })
        .filter((l): l is PosCartLine => l !== null)
    );
  }

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return catalog;
    return catalog.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
    );
  }, [catalog, searchQuery]);

  // --- Screen 1: Dedicated Employee Selling-Only Login ---
  if (!isOfflineCashier) {
    return (
      <section className="max-w-[1200px] mx-auto px-6 py-16 flex flex-col items-center">
        <div className="w-full max-w-md bg-white border border-[#E1E5DD] rounded-xl p-8 space-y-6">
          <div className="space-y-2 text-center">
            <div className="w-11 h-11 rounded-full bg-[#F2F6F3] border border-[#C7D2C5] text-[#1A3A2A] flex items-center justify-center mx-auto">
              <Store className="w-5 h-5" />
            </div>
            <h1 className="font-serif text-2xl font-semibold text-[#161D18]">
              Offline Store Billing Login
            </h1>
            <p className="text-xs text-[#556157] leading-relaxed">
              Sign in with your store counter credentials for barcode scanning and customer billing.
            </p>
          </div>

          {loginError && (
            <div className="p-3 rounded-lg bg-[#FDF3F2] border border-[#E7C3BE] text-xs text-[#8C2D23] flex items-start gap-2">
              <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{loginError}</span>
            </div>
          )}

          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="offline-pos-username"
                className="block text-xs font-medium text-[#4A554D]"
              >
                Counter Username
              </label>
              <input
                id="offline-pos-username"
                type="text"
                required
                autoComplete="username"
                autoFocus
                placeholder="Enter offline counter username"
                value={loginUsername}
                onChange={(e) => setLoginUsername(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono bg-[#FAFBF9] border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="offline-pos-password"
                className="block text-xs font-medium text-[#4A554D]"
              >
                Counter Password
              </label>
              <div className="relative">
                <input
                  id="offline-pos-password"
                  type={showLoginPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  placeholder="Enter counter password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-[#FAFBF9] border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                />
                <button
                  type="button"
                  onClick={() => setShowLoginPassword((prev) => !prev)}
                  aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#556157] hover:text-[#161D18] cursor-pointer"
                >
                  {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loginBusy}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Lock className="w-4 h-4" />
              <span>{loginBusy ? 'Signing In...' : 'Open Billing Counter'}</span>
            </button>
          </form>

          <div className="pt-4 border-t border-[#E1E5DD] text-center">
            <button
              type="button"
              onClick={onBackToStore}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#556157] hover:text-[#1A3A2A] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Return to Website Storefront</span>
            </button>
          </div>
        </div>
      </section>
    );
  }

  // --- Screen 2: Active Offline Store 2D Scanner POS Counter ---
  return (
    <section className="max-w-[1280px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* POS Workstation Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[#E1E5DD] pb-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#1A3A2A] text-white flex items-center justify-center shrink-0">
            <ScanBarcode className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-serif text-2xl font-semibold text-[#161D18]">
              Offline Store POS Counter
            </h1>
            <p className="text-xs text-[#556157] mt-0.5">
              Cashier:{' '}
              <span className="font-mono font-semibold text-[#161D18]">{offlinePosUsername}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-1 p-1 bg-[#F2F4F0] rounded-lg">
            <button
              type="button"
              onClick={() => setPosView('counter')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                posView === 'counter'
                  ? 'bg-white text-[#161D18] shadow-sm'
                  : 'text-[#4A554D] hover:text-[#161D18]'
              }`}
            >
              Billing Counter
            </button>
            <button
              type="button"
              onClick={() => {
                setPosView('bills');
                void loadPosWorkspaceData();
              }}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                posView === 'bills'
                  ? 'bg-white text-[#161D18] shadow-sm'
                  : 'text-[#4A554D] hover:text-[#161D18]'
              }`}
            >
              Today&apos;s Bills ({todayBills.length})
            </button>
          </div>

          <button
            type="button"
            disabled={catalogLoading}
            onClick={() => void loadPosWorkspaceData()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#161D18] border border-[#D4DBD1] bg-white rounded-lg hover:bg-[#F2F4F0] disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${catalogLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={logoutOfflineCashier}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#4A554D] border border-[#D4DBD1] bg-white rounded-lg hover:text-[#8C2D23] hover:border-[#E7C3BE] cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {posView === 'bills' ? (
        <div className="bg-white border border-[#E1E5DD] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E1E5DD] bg-[#FAFBF9] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wide text-[#4A554D]">
                Today&apos;s Store Billings ({todayBills.length}) · {todayDisplayDate}
              </h2>
              <p className="text-[11px] text-[#556157] mt-0.5">
                Day total: <span className="font-mono font-semibold text-[#1A3A2A]">{formatCurrency(todayBillsTotal, 'INR')}</span> · Resets fresh each day
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={exportingBillsExcel}
                onClick={async () => {
                  setExportingBillsExcel(true);
                  setBillsExportError('');
                  try {
                    await downloadOfflinePosOrdersExcel();
                  } catch (err) {
                    setBillsExportError(
                      err instanceof Error ? err.message : 'Failed to download offline store sheet.'
                    );
                  } finally {
                    setExportingBillsExcel(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#1A3A2A] rounded-md hover:bg-[#132B1F] disabled:opacity-50 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>{exportingBillsExcel ? 'Preparing Sheet...' : 'Download Sheet (.xlsx)'}</span>
              </button>
              <button
                type="button"
                disabled={posOrdersLoading}
                onClick={() => void loadPosWorkspaceData()}
                className="text-xs font-medium text-[#1A3A2A] hover:underline cursor-pointer"
              >
                {posOrdersLoading ? 'Refreshing...' : 'Refresh List'}
              </button>
            </div>
          </div>
          {billsExportError && (
            <div className="px-5 py-2.5 bg-[#FDF3F2] border-b border-[#E7C3BE] text-xs text-[#8C2D23]">
              {billsExportError}
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E1E5DD] bg-[#FAFBF9] font-semibold text-[#4A554D]">
                  <th className="py-3 px-4">Order ID &amp; Invoice #</th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Items &amp; Payment</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4 text-right">Invoice</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E1E5DD]">
                {todayBills.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-[#556157]">
                      No offline store billings yet for today ({todayDisplayDate}).
                    </td>
                  </tr>
                ) : (
                  todayBills.map((bill) => (
                    <tr key={bill.id} className="hover:bg-[#FAFBF9]">
                      <td className="py-3 px-4">
                        <p className="font-mono font-semibold text-[#161D18]">{bill.orderNumber}</p>
                        <p className="font-mono text-[#556157]">{bill.invoiceNumber}</p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-[#161D18]">{bill.customerName}</p>
                        <p className="font-mono text-[#556157]">{bill.customerPhone}</p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="text-[#161D18]">
                          {bill.items.reduce((sum, i) => sum + i.quantity, 0)} item(s) ·{' '}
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
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenInvoice(bill)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium text-[#1A3A2A] border border-[#C7D2C5] rounded-md hover:bg-[#F2F6F3] cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>Invoice</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => (onPrintInvoice ? onPrintInvoice(bill) : onOpenInvoice(bill))}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium text-white bg-[#1A3A2A] rounded-md hover:bg-[#132B1F] cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Print</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Side: 2D Scanner Input + Searchable Offline Product Grid */}
          <div className="lg:col-span-7 space-y-4">
            {/* 2D Barcode Scanner Form */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleScanLookup(scanInput);
              }}
              className="bg-white border-2 border-[#1A3A2A] rounded-xl p-4 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <label
                  htmlFor="pos-barcode-scanner"
                  className="font-semibold text-[#1A3A2A] inline-flex items-center gap-1.5"
                >
                  <Barcode className="w-4 h-4" />
                  <span>2D Barcode / QR Scanner Input</span>
                </label>
              </div>
              <div className="flex gap-2">
                <input
                  id="pos-barcode-scanner"
                  ref={scannerInputRef}
                  type="text"
                  autoFocus
                  value={scanInput}
                  onChange={(e) => setScanInput(e.target.value)}
                  placeholder="Scan barcode with 2D scanner or enter barcode / Product ID..."
                  className="flex-1 px-3.5 py-2.5 text-sm font-mono bg-[#FAFBF9] border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                />
                <button
                  type="submit"
                  disabled={scanBusy}
                  className="px-4 py-2.5 text-xs font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 shrink-0 cursor-pointer"
                >
                  {scanBusy ? 'Finding...' : 'Add Item'}
                </button>
              </div>
            </form>

            {scanStatus && (
              <div
                className={`p-3 rounded-lg border text-xs flex items-center gap-2 ${
                  scanStatus.type === 'success'
                    ? 'bg-[#F2F6F3] border-[#C7D2C5] text-[#1A3A2A]'
                    : scanStatus.type === 'error'
                      ? 'bg-[#FDF3F2] border-[#E7C3BE] text-[#8C2D23]'
                      : 'bg-white border-[#E1E5DD] text-[#4A554D]'
                }`}
              >
                {scanStatus.type === 'error' ? (
                  <XCircle className="w-4 h-4 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                )}
                <span>{scanStatus.text}</span>
              </div>
            )}

            {/* Quick-Pick Catalog */}
            <div className="bg-white border border-[#E1E5DD] rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-[#E1E5DD] bg-[#FAFBF9] flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-semibold uppercase tracking-wide text-[#4A554D]">
                  Offline Store Catalog ({filteredCatalog.length})
                </span>
                <div className="relative flex-1 max-w-xs">
                  <Search className="w-3.5 h-3.5 text-[#6B766C] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search Product ID, barcode, name..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[#D4DBD1] rounded-md focus:outline-none focus:border-[#1A3A2A]"
                  />
                </div>
              </div>

              {catalogLoading && catalog.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#556157]">
                  Loading offline store products...
                </div>
              ) : filteredCatalog.length === 0 ? (
                <div className="p-10 text-center space-y-2">
                  <ShoppingBag className="w-6 h-6 text-[#6B766C] mx-auto" />
                  <p className="text-sm font-medium text-[#161D18]">
                    {searchQuery
                      ? 'No offline products match your search'
                      : 'No active offline store products configured yet'}
                  </p>
                  <p className="text-xs text-[#556157]">
                    Ask Store Admin to add offline products with barcodes in Admin Dashboard →
                    Offline Store.
                  </p>
                </div>
              ) : (
                <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[580px] overflow-y-auto">
                  {filteredCatalog.map((item) => {
                    const available = isProductAvailable(item);
                    const stockMode = getEffectiveStockStatus(item);
                    const inCartQty = cartQtyById.get(item.id) || 0;
                    const maxAddable = getMaxAddableQuantity(item);
                    const canAddMore = available && inCartQty < maxAddable;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        disabled={!canAddMore}
                        onClick={() => addProductToBillCart(item)}
                        className={`text-left p-3 rounded-lg border transition-colors flex items-start gap-3 ${
                          canAddMore
                            ? 'bg-white border-[#E1E5DD] hover:border-[#1A3A2A] hover:bg-[#FAFBF9] cursor-pointer'
                            : 'bg-[#FAFBF9] border-[#E1E5DD] opacity-60 cursor-not-allowed'
                        }`}
                      >
                        <div className="w-12 h-12 rounded-md overflow-hidden border border-[#E1E5DD] bg-[#F2F4F0] shrink-0">
                          <ProductVisual
                            imageUrl={item.imageUrl}
                            name={item.name}
                            unitLabel={item.unitLabel}
                          />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-semibold text-[#161D18] leading-snug line-clamp-2">
                              {item.name}
                            </p>
                            <span className="font-mono text-xs font-semibold text-[#1A3A2A] tabular-nums shrink-0">
                              {formatCurrency(item.price, 'INR')}
                            </span>
                          </div>
                          <p className="font-mono text-[11px] text-[#556157] truncate">
                            {item.barcode ? `${item.barcode} · ` : ''}ID: {item.sku} · {item.unitLabel}
                          </p>
                          <div className="flex items-center justify-between text-[11px] pt-0.5">
                            <span
                              className={
                                stockMode === 'upcoming'
                                  ? 'text-[#6F4E11] font-medium'
                                  : !available
                                    ? 'text-[#8C2D23] font-medium'
                                    : 'text-[#556157] font-mono tabular-nums'
                              }
                            >
                              {stockMode === 'unlimited'
                                ? 'Unlimited stock'
                                : stockMode === 'upcoming'
                                  ? 'Upcoming'
                                  : !available
                                    ? 'Out of stock'
                                    : `Stock: ${Math.max(0, item.stock - inCartQty)}`}
                            </span>
                            {inCartQty > 0 && (
                              <span className="font-mono font-semibold px-1.5 py-0.5 rounded bg-[#E9F3EC] text-[#1A3A2A]">
                                In bill: {inCartQty}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right Side: Live Cart Value, Payment Selector & Billing Confirmation */}
          <div className="lg:col-span-5 space-y-4">
            {completedBill && (
              <div className="bg-[#F2F6F3] border border-[#1A3A2A]/30 rounded-xl p-5 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 text-[#1A3A2A]">
                    <CheckCircle2 className="w-5 h-5 shrink-0" />
                    <h2 className="font-serif text-lg font-semibold text-[#161D18]">
                      Bill Generated Successfully
                    </h2>
                  </div>
                </div>
                <div className="bg-white border border-[#DCE4D8] rounded-lg p-3.5 space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[#556157]">Order ID</span>
                    <span className="font-mono font-semibold text-[#161D18]">
                      {completedBill.orderNumber}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#556157]">Invoice Number</span>
                    <span className="font-mono font-semibold text-[#161D18]">
                      {completedBill.invoiceNumber}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#556157]">Payment</span>
                    <span className="text-[#161D18]">{completedBill.paymentVerification.gateway}</span>
                  </div>
                  <div className="pt-1.5 border-t border-[#E1E5DD] flex justify-between font-semibold text-sm">
                    <span>Amount Received</span>
                    <span className="font-mono tabular-nums text-[#1A3A2A]">
                      {formatCurrency(completedBill.totalAmount, completedBill.currency)}
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onPrintInvoice
                        ? onPrintInvoice(completedBill)
                        : onOpenInvoice(completedBill)
                    }
                    className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print Invoice</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenInvoice(completedBill)}
                    className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold text-[#1A3A2A] bg-white border border-[#C7D2C5] rounded-lg hover:bg-[#F2F6F3] cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>View / PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCompletedBill(null);
                      scannerInputRef.current?.focus();
                    }}
                    className="py-2.5 px-3 text-xs font-medium text-[#161D18] bg-white border border-[#D4DBD1] rounded-lg hover:bg-[#FAFBF9] cursor-pointer"
                  >
                    Start Next Bill
                  </button>
                </div>
              </div>
            )}

            {storeOffers.bogoActive && (
              <div className="px-4 py-2.5 rounded-xl bg-[#F2F6F3] border border-[#C7D2C5] text-xs text-[#1A3A2A] flex items-center gap-2">
                <Gift className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {totals.storeBogoApplied
                    ? `Storewide 1+1 Offer Applied (-${formatCurrency(totals.couponDiscountAmount, 'INR')})`
                    : cart.length > 0 && totalBillUnits < BOGO_MIN_ITEMS_REQUIRED
                      ? `1+1 Offer Active — Scan or add 1 more product to get 1 product free.`
                      : `Storewide 1+1 Offer Active — Buy any 2 products, lower-priced item is free.`}
                </span>
              </div>
            )}

            <div className="bg-white border border-[#E1E5DD] rounded-xl p-5 space-y-5">
              <div className="flex items-center justify-between border-b border-[#E1E5DD] pb-3">
                <div className="flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-[#1A3A2A]" />
                  <h2 className="font-serif text-lg font-semibold text-[#161D18]">
                    Current Bill ({cart.reduce((acc, l) => acc + l.quantity, 0)} items)
                  </h2>
                </div>
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setCart([]);
                      setAppliedCoupon(null);
                      setCouponError('');
                    }}
                    className="text-xs text-[#8C2D23] hover:underline cursor-pointer"
                  >
                    Clear Bill
                  </button>
                )}
              </div>

              {cart.length === 0 ? (
                <div className="py-10 text-center space-y-2 border border-dashed border-[#D4DBD1] rounded-lg bg-[#FAFBF9]">
                  <ScanBarcode className="w-6 h-6 text-[#6B766C] mx-auto" />
                  <p className="text-xs font-medium text-[#161D18]">
                    Ready to scan products
                  </p>
                  <p className="text-[11px] text-[#556157] px-4">
                    Scan any barcode with your 2D scanner or click a product card to add it to the bill.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#E1E5DD] max-h-64 overflow-y-auto pr-1">
                  {cart.map((line) => (
                    <div key={line.product.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-[#161D18] truncate">{line.product.name}</p>
                        <p className="font-mono text-[11px] text-[#556157]">
                          {formatCurrency(line.product.price, 'INR')} ·{' '}
                          {line.product.barcode || `ID: ${line.product.sku}`}
                        </p>
                      </div>

                      <div className="inline-flex items-center border border-[#D4DBD1] rounded-md bg-[#FAFBF9]">
                        <button
                          type="button"
                          onClick={() => updateLineQty(line.product.id, -1)}
                          aria-label={`Decrease ${line.product.name}`}
                          className="p-1.5 text-[#4A554D] hover:text-[#161D18] cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="px-2 font-mono font-semibold tabular-nums text-[#161D18]">
                          {line.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateLineQty(line.product.id, 1)}
                          aria-label={`Increase ${line.product.name}`}
                          className="p-1.5 text-[#4A554D] hover:text-[#161D18] cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>

                      <span className="w-16 text-right font-mono font-semibold tabular-nums text-[#161D18]">
                        {formatCurrency(line.product.price * line.quantity, 'INR')}
                      </span>

                      <button
                        type="button"
                        onClick={() =>
                          setCart((prev) => prev.filter((l) => l.product.id !== line.product.id))
                        }
                        aria-label={`Remove ${line.product.name}`}
                        className="p-1 text-[#6B766C] hover:text-[#8C2D23] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Customer Details for Invoice */}
              <div className="space-y-2 text-xs">
                <p className="text-[11px] font-medium text-[#4A554D]">
                  Customer Details (printed on invoice)
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="pos-customer-name"
                      className="block text-[11px] text-[#556157] mb-1"
                    >
                      Customer Name
                    </label>
                    <input
                      id="pos-customer-name"
                      type="text"
                      maxLength={100}
                      placeholder="Walk-in Customer"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      className="w-full px-3 py-2 bg-[#FAFBF9] border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="pos-customer-phone"
                      className="block text-[11px] text-[#556157] mb-1"
                    >
                      Phone Number
                    </label>
                    <input
                      id="pos-customer-phone"
                      type="tel"
                      maxLength={20}
                      placeholder="Customer mobile number"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      className="w-full px-3 py-2 font-mono bg-[#FAFBF9] border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                    />
                  </div>
                </div>
              </div>

              {/* Coupon Code */}
              <form onSubmit={handleApplyCoupon} className="space-y-1.5 text-xs">
                <label className="block text-[11px] font-medium text-[#4A554D]">
                  Coupon Code (optional)
                </label>
                {appliedCoupon ? (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#F2F6F3] border border-[#C7D2C5] text-[#1A3A2A]">
                      <span className="inline-flex items-center gap-1.5 font-mono font-semibold">
                        <Tag className="w-3.5 h-3.5" />
                        {appliedCoupon.code} (
                        {formatCouponOfferLabel(
                          appliedCoupon.discountType,
                          appliedCoupon.discountValue
                        )}
                        )
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setAppliedCoupon(null);
                          setCouponInput('');
                        }}
                        className="text-[11px] font-medium text-[#8C2D23] hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                    {appliedCoupon.discountType === 'bogo' &&
                      totalBillUnits < BOGO_MIN_ITEMS_REQUIRED && (
                        <p className="text-[11px] text-[#8C2D23]">
                          Add at least {BOGO_MIN_ITEMS_REQUIRED} products to apply this 1+1 offer.
                        </p>
                      )}
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      maxLength={32}
                      placeholder="Enter coupon code"
                      value={couponInput}
                      onChange={(e) =>
                        setCouponInput(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))
                      }
                      className="flex-1 px-3 py-2 font-mono uppercase bg-[#FAFBF9] border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                    />
                    <button
                      type="submit"
                      disabled={couponBusy || cart.length === 0}
                      className="px-3.5 py-2 font-medium text-[#1A3A2A] border border-[#C7D2C5] bg-[#F2F6F3] rounded-lg hover:bg-[#E9F3EC] disabled:opacity-50 cursor-pointer"
                    >
                      {couponBusy ? '...' : 'Apply'}
                    </button>
                  </div>
                )}
                {couponError && <p className="text-[11px] text-[#8C2D23]">{couponError}</p>}
              </form>

              {/* Payment Method Selector */}
              <div className="space-y-1.5 text-xs">
                <label className="block text-[11px] font-medium text-[#4A554D]">
                  Counter Payment Method
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setCheckoutError('');
                      setPaymentMethod('cash');
                    }}
                    className={`py-2.5 px-3 rounded-lg border font-medium flex flex-col items-center gap-1 transition-colors cursor-pointer ${
                      paymentMethod === 'cash'
                        ? 'bg-[#F2F6F3] border-[#1A3A2A] text-[#1A3A2A]'
                        : 'bg-white border-[#D4DBD1] text-[#4A554D] hover:bg-[#FAFBF9]'
                    }`}
                  >
                    <Banknote className="w-4 h-4" />
                    <span>Cash</span>
                    <span className="text-[10px] font-normal text-[#556157]">
                      Collect at counter
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={!paymentGatewayConfig.razorpayConfigured}
                    onClick={() => {
                      setCheckoutError('');
                      setPaymentMethod('razorpay');
                    }}
                    className={`py-2.5 px-3 rounded-lg border font-medium flex flex-col items-center gap-1 transition-colors ${
                      !paymentGatewayConfig.razorpayConfigured
                        ? 'bg-[#FAFBF9] border-[#E1E5DD] text-[#6B766C] opacity-65 cursor-not-allowed'
                        : paymentMethod === 'razorpay'
                          ? 'bg-[#F2F6F3] border-[#1A3A2A] text-[#1A3A2A] cursor-pointer'
                          : 'bg-white border-[#D4DBD1] text-[#4A554D] hover:bg-[#FAFBF9] cursor-pointer'
                    }`}
                  >
                    <CreditCard className="w-4 h-4" />
                    <span>Online / Card</span>
                    <span className="text-[10px] font-normal text-[#556157]">
                      {paymentGatewayConfig.razorpayConfigured
                        ? 'Razorpay (UPI, Cards)'
                        : 'Razorpay keys needed'}
                    </span>
                  </button>
                </div>
                {!paymentGatewayConfig.razorpayConfigured && (
                  <p className="text-[11px] text-[#556157]">
                    Add <span className="font-mono">RAZORPAY_KEY_ID</span> and{' '}
                    <span className="font-mono">RAZORPAY_KEY_SECRET</span> in server Secrets to
                    accept live Online / Card payments via your Razorpay account. Cash works
                    immediately.
                  </p>
                )}
              </div>

              {/* Live Totals Summary */}
              <div className="pt-3 border-t border-[#E1E5DD] space-y-1.5 text-xs">
                <div className="flex justify-between text-[#556157]">
                  <span>Items Subtotal</span>
                  <span className="font-mono tabular-nums text-[#161D18]">
                    {formatCurrency(totals.subtotal, 'INR')}
                  </span>
                </div>
                {totals.couponDiscountAmount > 0 && (
                  <div className="flex justify-between text-[#1A3A2A] font-medium">
                    <span>
                      {isStorewideBogoCode(totals.couponCode)
                        ? '1+1 Offer (Storewide)'
                        : `Coupon (${totals.couponCode})`}
                    </span>
                    <span className="font-mono tabular-nums">
                      - {formatCurrency(totals.couponDiscountAmount, 'INR')}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-[#556157]">
                  <span>Counter Handling</span>
                  <span className="font-mono text-[#1A3A2A]">Free</span>
                </div>
                <div className="pt-2 border-t border-[#1A3A2A]/20 flex justify-between items-baseline text-base font-semibold text-[#161D18]">
                  <span>Total Payable</span>
                  <span className="font-mono text-xl tabular-nums text-[#1A3A2A]">
                    {formatCurrency(totals.totalAmount, 'INR')}
                  </span>
                </div>
              </div>

              {checkoutError && (
                <div className="p-3 rounded-lg bg-[#FDF3F2] border border-[#E7C3BE] text-xs text-[#8C2D23]">
                  {checkoutError}
                </div>
              )}

              <button
                type="button"
                disabled={cart.length === 0 || checkoutBusy}
                onClick={() => void handleCompleteBill()}
                className="w-full py-3 px-4 text-sm font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 transition-colors cursor-pointer"
              >
                {checkoutBusy
                  ? paymentMethod === 'razorpay'
                    ? 'Processing Razorpay Payment...'
                    : 'Generating Bill & Invoice...'
                  : paymentMethod === 'razorpay'
                    ? `Pay via Razorpay & Generate Invoice · ${formatCurrency(totals.totalAmount, 'INR')} (F9)`
                    : `Collect Cash & Generate Invoice · ${formatCurrency(totals.totalAmount, 'INR')} (F9)`}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
