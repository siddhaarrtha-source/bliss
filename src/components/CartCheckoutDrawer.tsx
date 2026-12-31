import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Gift,
  Lock,
  Minus,
  Plus,
  ShieldCheck,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  BOGO_MIN_ITEMS_REQUIRED,
  computeOrderTotals,
  countCouponEligibleUnits,
  formatCouponOfferLabel,
  formatCurrency,
  FREE_SHIPPING_THRESHOLD_INR,
  getMaxAddableQuantity,
  isStorewideBogoCode,
  normalizeCouponCode,
  normalizeDistributorDiscountPercent,
  type CouponDiscountType,
  type CouponRecord,
  type OrderItem,
  type OrderRecord,
  type PaymentMethodType,
  type PaymentStatusType,
  type PaymentVerification,
} from '../shared/catalog';
import { ProductVisual } from './ProductVisual';
import { loadRazorpayCheckoutScript } from '../lib/razorpay';

interface CartCheckoutDrawerProps {
  open: boolean;
  onClose: () => void;
  onOrderCompleted: (order: OrderRecord) => void;
}

interface PaymentSessionResponse {
  mode: 'sandbox' | 'razorpay' | 'stripe';
  checkoutUrl?: string;
  razorpayOrderId?: string;
  razorpayKeyId?: string;
  amountPaise?: number;
  sessionPayload: {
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
    razorpayOrderId?: string;
    expiresAt: number;
  };
  sessionSignature: string;
}

export function CartCheckoutDrawer({
  open,
  onClose,
  onOrderCompleted,
}: CartCheckoutDrawerProps) {
  const {
    user,
    userProfile,
    isDistributor,
    distributorToken,
    distributorProfile,
    refreshDistributorProfile,
    cart,
    cartSubtotal,
    storeOffers,
    paymentGatewayConfig,
    refreshPaymentConfig,
    updateCartQuantity,
    removeFromCart,
    clearCart,
    saveUserProfile,
    createOrderInFirestore,
    createGuestOrder,
    validateCouponCode,
  } = useStore();

  const [step, setStep] = useState<'bag' | 'checkout' | 'gateway'>('bag');

  // Shipping Form
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [line1, setLine1] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [country, setCountry] = useState('India');
  const [saveAddress, setSaveAddress] = useState(true);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodType>(() =>
    paymentGatewayConfig.razorpayConfigured
      ? 'razorpay'
      : paymentGatewayConfig.stripeConfigured
        ? 'stripe'
        : 'sandbox_upi'
  );

  // Gateway & Verification state
  const [pendingSession, setPendingSession] = useState<PaymentSessionResponse | null>(null);
  const [upiHandle, setUpiHandle] = useState('customer@okaxis');
  const [cardLast4, setCardLast4] = useState('4242');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Coupon state
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<CouponRecord | null>(null);
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponError, setCouponError] = useState('');

  useEffect(() => {
    if (open) {
      void refreshPaymentConfig();
      if (isDistributor) {
        void refreshDistributorProfile();
      }
    } else {
      setErrorMsg('');
      setCouponError('');
      if (cart.length === 0) {
        setStep('bag');
        setAppliedCoupon(null);
        setCouponInput('');
      }
    }
  }, [open, cart.length, isDistributor, refreshDistributorProfile, refreshPaymentConfig]);

  useEffect(() => {
    const preferredMethod: PaymentMethodType = paymentGatewayConfig.razorpayConfigured
      ? 'razorpay'
      : paymentGatewayConfig.stripeConfigured
        ? 'stripe'
        : 'sandbox_upi';
    setPaymentMethod((prev) =>
      prev === 'razorpay' && !paymentGatewayConfig.razorpayConfigured
        ? preferredMethod
        : prev === 'stripe' && !paymentGatewayConfig.stripeConfigured
          ? preferredMethod
          : prev === 'upi_qr'
            ? preferredMethod
            : prev === 'sandbox_upi' &&
                (paymentGatewayConfig.razorpayConfigured || paymentGatewayConfig.stripeConfigured)
              ? preferredMethod
              : prev
    );
  }, [paymentGatewayConfig.razorpayConfigured, paymentGatewayConfig.stripeConfigured]);

  useEffect(() => {
    if (userProfile) {
      setCustomerName(userProfile.displayName || user?.displayName || '');
      setCustomerEmail(userProfile.email || user?.email || '');
      setCustomerPhone(userProfile.phone || '');
      setLine1(userProfile.addressLine1 || '');
      setCity(userProfile.city || '');
      setStateName(userProfile.state || '');
      setPostalCode(userProfile.postalCode || '');
      setCountry(userProfile.country || 'India');
    } else if (isDistributor && distributorProfile) {
      setCustomerName((prev) => prev || distributorProfile.fullName || '');
      setCustomerEmail((prev) => prev || distributorProfile.email || '');
      setCustomerPhone((prev) => prev || distributorProfile.phone || '');
      setLine1((prev) => prev || distributorProfile.addressLine1 || '');
      setCity((prev) => prev || distributorProfile.city || '');
      setStateName((prev) => prev || distributorProfile.state || '');
      setPostalCode((prev) => prev || distributorProfile.postalCode || '');
      setCountry((prev) => prev || 'India');
    } else if (user) {
      setCustomerName((prev) => prev || user.displayName || '');
      setCustomerEmail((prev) => prev || user.email || '');
    }
  }, [distributorProfile, isDistributor, user, userProfile]);

  if (!open) return null;

  const activeDistributorDiscount = isDistributor
    ? normalizeDistributorDiscountPercent(distributorProfile?.discountPercent)
    : 0;
  const cartItemsForCoupon = cart.map((c) => ({
    productId: c.product.id,
    quantity: c.quantity,
    unitPrice: c.product.price,
  }));
  const totalCartUnits = countCouponEligibleUnits(cartItemsForCoupon);
  const orderPricing = computeOrderTotals(
    cartSubtotal,
    activeDistributorDiscount,
    appliedCoupon,
    cartItemsForCoupon,
    storeOffers.bogoActive
  );
  const estimatedTax = orderPricing.taxAmount;
  const estimatedShipping = orderPricing.shippingFee;
  const estimatedDiscountPercent = orderPricing.discountPercent;
  const estimatedDiscountAmount = orderPricing.discountAmount;
  const estimatedCouponCode = orderPricing.couponCode;
  const estimatedCouponDiscountAmount = orderPricing.couponDiscountAmount;
  const storeBogoApplied = orderPricing.storeBogoApplied;
  const estimatedTotal = orderPricing.totalAmount;

  async function handleApplyCoupon() {
    setCouponError('');
    const normalized = normalizeCouponCode(couponInput);
    if (!normalized) {
      setCouponError('Please enter a coupon code.');
      return;
    }
    setCouponBusy(true);
    try {
      const result = await validateCouponCode(normalized, cartSubtotal, cartItemsForCoupon);
      setAppliedCoupon(result.coupon);
      setCouponInput(result.coupon.code);
    } catch (err) {
      setAppliedCoupon(null);
      setCouponError(err instanceof Error ? err.message : 'Invalid or inactive coupon code.');
    } finally {
      setCouponBusy(false);
    }
  }

  function handleRemoveCoupon() {
    setAppliedCoupon(null);
    setCouponInput('');
    setCouponError('');
  }

  async function verifyAndCompleteOrder(
    session: PaymentSessionResponse,
    verifyBody: Record<string, unknown>
  ) {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (user) {
      const idToken = await user.getIdToken();
      headers.Authorization = `Bearer ${idToken}`;
    }

    const verifyResp = await fetch('/api/payments/verify', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        sessionPayload: session.sessionPayload,
        sessionSignature: session.sessionSignature,
        ...verifyBody,
      }),
    });

    const verifyData = (await verifyResp.json()) as {
      verified?: boolean;
      paymentStatus?: PaymentStatusType;
      invoiceNumber?: string;
      paymentVerification?: PaymentVerification;
      error?: string;
    };

    if (!verifyResp.ok || !verifyData.verified || !verifyData.paymentVerification) {
      throw new Error(verifyData.error || 'Payment verification failed.');
    }

    const resolvedPaymentStatus: PaymentStatusType = verifyData.paymentStatus || 'verified';
    const resolvedInvoiceNumber =
      resolvedPaymentStatus === 'verified' ? (verifyData.invoiceNumber || '').trim() : '';

    const s = session.sessionPayload;
    const cleanEmail = (customerEmail || user?.email || '').trim().slice(0, 160);
    const shippingAddress = {
      line1: line1.trim().slice(0, 160),
      city: city.trim().slice(0, 80),
      state: stateName.trim().slice(0, 80),
      postalCode: postalCode.trim().slice(0, 24),
      country: (country.trim() || 'India').slice(0, 80),
    };

    const createdOrder = user
      ? await createOrderInFirestore({
          orderNumber: s.orderNumber,
          invoiceNumber: resolvedInvoiceNumber,
          userId: user.uid,
          customerName: customerName.trim().slice(0, 100),
          customerEmail: cleanEmail,
          customerPhone: customerPhone.trim().slice(0, 30),
          shippingAddress,
          items: s.items,
          subtotal: s.subtotal,
          taxAmount: s.taxAmount,
          shippingFee: s.shippingFee,
          discountPercent: normalizeDistributorDiscountPercent(s.discountPercent),
          discountAmount: s.discountAmount || 0,
          ...(s.couponCode && (s.couponDiscountAmount || 0) > 0
            ? {
                couponCode: s.couponCode,
                couponDiscountType: s.couponDiscountType,
                couponDiscountValue: s.couponDiscountValue,
                couponDiscountAmount: s.couponDiscountAmount,
              }
            : {}),
          totalAmount: s.totalAmount,
          currency: s.currency,
          paymentMethod: s.paymentMethod,
          paymentStatus: resolvedPaymentStatus,
          paymentVerification: verifyData.paymentVerification,
          deliveryStatus: 'order_placed',
          trackingNumber: s.trackingNumber,
          carrier: 'Bliss Express Delivery',
          estimatedDelivery: '',
          trackingEvents: [
            {
              status: 'order_placed',
              location: 'Bliss Fulfillment Center',
              note: `Online payment verified (${verifyData.paymentVerification.transactionRef}). Preparing your order.`,
              timestampIso: verifyData.paymentVerification.verifiedAtIso,
            },
          ],
        })
      : await createGuestOrder({
          sessionPayload: session.sessionPayload,
          sessionSignature: session.sessionSignature,
          paymentVerification: verifyData.paymentVerification,
          invoiceNumber: resolvedInvoiceNumber,
          customerName: customerName.trim().slice(0, 100),
          customerEmail: cleanEmail,
          customerPhone: customerPhone.trim().slice(0, 30),
          shippingAddress,
        });

    clearCart();
    setAppliedCoupon(null);
    setCouponInput('');
    setCouponError('');
    setPendingSession(null);
    setStep('bag');
    onClose();
    onOrderCompleted(createdOrder);
  }

  async function handleStartPayment(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');

    if (appliedCoupon?.discountType === 'bogo' && totalCartUnits < BOGO_MIN_ITEMS_REQUIRED) {
      setErrorMsg(
        `Coupon "${appliedCoupon.code}" is a 1+1 offer and requires buying at least ${BOGO_MIN_ITEMS_REQUIRED} products. Add another product or remove the coupon.`
      );
      return;
    }

    const cleanEmail = (customerEmail || user?.email || '').trim();
    if (
      !customerName.trim() ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) ||
      customerPhone.trim().length < 5 ||
      line1.trim().length < 3 ||
      !city.trim() ||
      !stateName.trim() ||
      postalCode.trim().length < 2
    ) {
      setErrorMsg('Please enter a valid email and complete all shipping address fields.');
      return;
    }

    setBusy(true);
    let keepBusyUntilModalCompletes = false;
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (isDistributor && distributorToken) {
        headers['x-distributor-token'] = distributorToken;
      }
      if (user) {
        if (saveAddress) {
          await saveUserProfile({
            displayName: customerName.trim(),
            email: user.email || cleanEmail,
            phone: customerPhone.trim(),
            addressLine1: line1.trim(),
            city: city.trim(),
            state: stateName.trim(),
            postalCode: postalCode.trim(),
            country: country.trim() || 'India',
          });
        }
        const idToken = await user.getIdToken();
        headers.Authorization = `Bearer ${idToken}`;
      }

      const resp = await fetch('/api/payments/create-session', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          items: cart.map((c) => ({ productId: c.product.id, quantity: c.quantity })),
          paymentMethod,
          couponCode: appliedCoupon?.code || '',
        }),
      });

      const data = (await resp.json()) as PaymentSessionResponse & { error?: string };
      if (!resp.ok) {
        throw new Error(data.error || 'Could not initialize payment session.');
      }

      if (data.mode === 'stripe' && data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }

      if (data.mode === 'razorpay') {
        if (!data.razorpayOrderId || !data.razorpayKeyId) {
          throw new Error('Razorpay checkout details were incomplete.');
        }
        await loadRazorpayCheckoutScript();
        if (!window.Razorpay) {
          throw new Error('Razorpay Checkout failed to initialize in this browser.');
        }

        keepBusyUntilModalCompletes = true;
        const rzp = new window.Razorpay({
          key: data.razorpayKeyId,
          amount: data.amountPaise || Math.round(data.sessionPayload.totalAmount * 100),
          currency: data.sessionPayload.currency,
          name: 'Bliss',
          description: `Order ${data.sessionPayload.orderNumber}`,
          order_id: data.razorpayOrderId,
          prefill: {
            name: customerName.trim(),
            email: cleanEmail,
            contact: customerPhone.replace(/[^\d+]/g, ''),
          },
          notes: {
            orderNumber: data.sessionPayload.orderNumber,
          },
          theme: { color: '#1A3A2A' },
          handler: async (rpResponse) => {
            setBusy(true);
            setErrorMsg('');
            try {
              await verifyAndCompleteOrder(data, {
                razorpayPaymentId: rpResponse.razorpay_payment_id,
                razorpayOrderId: rpResponse.razorpay_order_id,
                razorpaySignature: rpResponse.razorpay_signature,
              });
            } catch (err) {
              setErrorMsg(
                err instanceof Error
                  ? err.message
                  : 'Razorpay payment succeeded but order confirmation failed.'
              );
            } finally {
              setBusy(false);
            }
          },
          modal: {
            ondismiss: () => {
              setBusy(false);
              setErrorMsg('Razorpay payment window was closed before completing payment.');
            },
          },
        });
        rzp.on('payment.failed', (failureResp) => {
          setBusy(false);
          const errInfo = failureResp?.error;
          const detail = [errInfo?.description, errInfo?.reason]
            .filter((part) => typeof part === 'string' && part.trim().length > 0)
            .join(' — ');
          setErrorMsg(
            detail || 'Razorpay payment failed. Please try another payment method.'
          );
        });
        rzp.open();
        return;
      }

      setPendingSession(data);
      setStep('gateway');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start checkout.');
    } finally {
      if (!keepBusyUntilModalCompletes) {
        setBusy(false);
      }
    }
  }

  async function handleVerifyAndConfirmOrder() {
    if (!pendingSession) return;
    setErrorMsg('');
    setBusy(true);

    try {
      const channel = paymentMethod === 'sandbox_upi' ? 'upi' : 'card';
      await verifyAndCompleteOrder(pendingSession, {
        sandboxInstrument: {
          channel,
          referenceHint: channel === 'upi' ? upiHandle : cardLast4,
        },
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Order confirmation failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex justify-end no-print">
      <aside
        className="w-full max-w-lg bg-[#FAFBF9] h-full border-l border-[#E1E5DD] flex flex-col justify-between shadow-xl"
      >
        {/* Drawer Header */}
        <div className="px-6 py-5 border-b border-[#E1E5DD] flex items-center justify-between">
          <div className="flex items-center gap-3">
            {step !== 'bag' && (
              <button
                type="button"
                onClick={() => setStep(step === 'gateway' ? 'checkout' : 'bag')}
                className="p-1.5 text-[#4A554D] hover:text-[#161D18] rounded-md cursor-pointer"
                aria-label="Go back"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <h2 className="font-serif text-xl font-semibold text-[#161D18]">
              {step === 'bag' && 'Your Bag'}
              {step === 'checkout' && 'Shipping & Payment'}
              {step === 'gateway' && 'Verify Online Payment'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="p-1.5 text-[#556157] hover:text-[#161D18] rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {errorMsg && (
            <div className="mb-4 p-3.5 rounded-lg bg-[#FDF3F2] border border-[#E7C3BE] text-xs text-[#8C2D23]">
              {errorMsg}
            </div>
          )}

          {step === 'bag' && (
            <>
              {cart.length === 0 ? (
                <div className="py-16 text-center space-y-3">
                  <p className="font-serif text-lg text-[#161D18]">Your shopping bag is empty</p>
                  <p className="text-sm text-[#556157]">
                    Explore our cold-pressed oils, raw wildflower honey, and herbal formulations.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#E1E5DD]">
                  {cart.map(({ product, quantity }) => (
                    <div key={product.id} className="py-4 flex gap-4">
                      <div className="w-20 h-16 rounded-lg overflow-hidden bg-[#F2F4F0] shrink-0 border border-[#E1E5DD]">
                        <ProductVisual
                          imageUrl={product.imageUrl}
                          name={product.name}
                          unitLabel={product.unitLabel}
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-sm font-medium text-[#161D18] truncate">
                            {product.name}
                          </h3>
                          <button
                            type="button"
                            onClick={() => removeFromCart(product.id)}
                            aria-label={`Remove ${product.name}`}
                            className="text-[#6B766C] hover:text-[#8C2D23] p-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <p className="text-xs text-[#556157]">{product.unitLabel}</p>
                        <div className="mt-2.5 flex items-center justify-between">
                          <div className="inline-flex items-center border border-[#D4DBD1] rounded-md bg-white">
                            <button
                              type="button"
                              onClick={() => updateCartQuantity(product.id, quantity - 1)}
                              className="p-1.5 text-[#4A554D] hover:text-[#161D18] cursor-pointer"
                              aria-label="Decrease"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="px-2.5 text-xs font-mono tabular-nums">
                              {quantity}
                            </span>
                            <button
                              type="button"
                              disabled={quantity >= getMaxAddableQuantity(product)}
                              onClick={() => updateCartQuantity(product.id, quantity + 1)}
                              className="p-1.5 text-[#4A554D] hover:text-[#161D18] disabled:opacity-40 cursor-pointer"
                              aria-label="Increase"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                          <span className="font-mono text-sm font-medium text-[#161D18] tabular-nums">
                            {formatCurrency(product.price * quantity, 'INR')}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {step === 'checkout' && (
            <form id="checkout-form" onSubmit={handleStartPayment} className="space-y-5">
              {user && (
                <div className="text-xs text-[#4A554D] pb-3 border-b border-[#E1E5DD]">
                  Signed in as <span className="font-medium text-[#161D18]">{user.email}</span>
                </div>
              )}

              <div className="space-y-3">
                <h3 className="text-xs font-semibold tracking-wide text-[#4A554D]">
                  Delivery Details
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    placeholder="Full Name"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                  />
                  <input
                    type="tel"
                    required
                    placeholder="Phone Number"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                  />
                </div>
                <input
                  type="email"
                  required
                  placeholder="Email Address (for order confirmation & invoice)"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                />
                <input
                  type="text"
                  required
                  placeholder="Street Address, Building / Apartment"
                  value={line1}
                  onChange={(e) => setLine1(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                />
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    placeholder="City"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                  />
                  <input
                    type="text"
                    required
                    placeholder="State"
                    value={stateName}
                    onChange={(e) => setStateName(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    placeholder="PIN / Postal Code"
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Country"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                  />
                </div>
                {user && (
                  <label className="flex items-center gap-2 text-xs text-[#4A554D] pt-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={saveAddress}
                      onChange={(e) => setSaveAddress(e.target.checked)}
                      className="accent-[#1A3A2A]"
                    />
                    Save this shipping address to my profile
                  </label>
                )}
              </div>

                  <div className="space-y-3 pt-2">
                    <h3 className="text-xs font-semibold tracking-wide text-[#4A554D]">
                      Online Payment Method
                    </h3>
                    <div className="space-y-2">
                      {paymentGatewayConfig.razorpayConfigured && (
                        <label className="flex items-center justify-between p-3.5 rounded-lg border border-[#D4DBD1] bg-white cursor-pointer">
                          <div className="flex items-center gap-3">
                            <input
                              type="radio"
                              name="paymentMethod"
                              checked={paymentMethod === 'razorpay'}
                              onChange={() => setPaymentMethod('razorpay')}
                              className="accent-[#1A3A2A]"
                            />
                            <div>
                              <p className="text-sm font-medium text-[#161D18]">
                                Razorpay (UPI, Cards, NetBanking)
                              </p>
                              <p className="text-xs text-[#556157]">Live Gateway Verification</p>
                            </div>
                          </div>
                        </label>
                      )}

                      {paymentGatewayConfig.stripeConfigured && (
                        <label className="flex items-center justify-between p-3.5 rounded-lg border border-[#D4DBD1] bg-white cursor-pointer">
                          <div className="flex items-center gap-3">
                            <input
                              type="radio"
                              name="paymentMethod"
                              checked={paymentMethod === 'stripe'}
                              onChange={() => setPaymentMethod('stripe')}
                              className="accent-[#1A3A2A]"
                            />
                            <div>
                              <p className="text-sm font-medium text-[#161D18]">
                                Stripe Checkout (Cards)
                              </p>
                              <p className="text-xs text-[#556157]">Live Gateway Verification</p>
                            </div>
                          </div>
                        </label>
                      )}

                      {paymentGatewayConfig.sandboxEnabled && (
                        <>
                          <label className="flex items-center justify-between p-3.5 rounded-lg border border-[#D4DBD1] bg-white cursor-pointer">
                            <div className="flex items-center gap-3">
                              <input
                                type="radio"
                                name="paymentMethod"
                                checked={paymentMethod === 'sandbox_upi'}
                                onChange={() => setPaymentMethod('sandbox_upi')}
                                className="accent-[#1A3A2A]"
                              />
                              <div>
                                <p className="text-sm font-medium text-[#161D18]">
                                  UPI Instant Pay (Verified Checkout)
                                </p>
                                <p className="text-xs text-[#556157]">
                                  GPay · PhonePe · Paytm · Server Signature Verified
                                </p>
                              </div>
                            </div>
                          </label>

                          <label className="flex items-center justify-between p-3.5 rounded-lg border border-[#D4DBD1] bg-white cursor-pointer">
                            <div className="flex items-center gap-3">
                              <input
                                type="radio"
                                name="paymentMethod"
                                checked={paymentMethod === 'sandbox_card'}
                                onChange={() => setPaymentMethod('sandbox_card')}
                                className="accent-[#1A3A2A]"
                              />
                              <div>
                                <p className="text-sm font-medium text-[#161D18]">
                                  Credit / Debit Card (Verified Checkout)
                                </p>
                                <p className="text-xs text-[#556157]">
                                  Visa · Mastercard · RuPay · Server Signature Verified
                                </p>
                              </div>
                            </div>
                          </label>
                        </>
                      )}
                    </div>
                  </div>
            </form>
          )}

          {step === 'gateway' && pendingSession && (
            <div className="space-y-5">
              <div className="p-4 rounded-xl bg-white border border-[#E1E5DD] space-y-2">
                <div className="flex items-center justify-between text-xs text-[#556157]">
                  <span>Order Reference</span>
                  <span className="font-mono text-[#161D18]">
                    {pendingSession.sessionPayload.orderNumber}
                  </span>
                </div>
                {((pendingSession.sessionPayload.discountAmount || 0) > 0 ||
                  (pendingSession.sessionPayload.couponDiscountAmount || 0) > 0) && (
                  <div className="flex items-center justify-between text-xs text-[#556157]">
                    <span>Cart Overall Total</span>
                    <span className="font-mono text-[#161D18] tabular-nums">
                      {formatCurrency(
                        pendingSession.sessionPayload.subtotal +
                          pendingSession.sessionPayload.taxAmount +
                          pendingSession.sessionPayload.shippingFee,
                        'INR'
                      )}
                    </span>
                  </div>
                )}
                {(pendingSession.sessionPayload.discountAmount || 0) > 0 && (
                  <div className="flex items-center justify-between text-xs font-medium text-[#1A3A2A]">
                    <span>
                      Distributor Discount (
                      {normalizeDistributorDiscountPercent(
                        pendingSession.sessionPayload.discountPercent
                      )}
                      %)
                    </span>
                    <span className="font-mono tabular-nums">
                      - {formatCurrency(pendingSession.sessionPayload.discountAmount || 0, 'INR')}
                    </span>
                  </div>
                )}
                {(pendingSession.sessionPayload.couponDiscountAmount || 0) > 0 && (
                  <div className="flex items-center justify-between text-xs font-medium text-[#1A3A2A]">
                    <span>
                      {isStorewideBogoCode(pendingSession.sessionPayload.couponCode)
                        ? '1+1 Offer (Storewide)'
                        : `Coupon ${
                            pendingSession.sessionPayload.couponCode
                              ? `(${pendingSession.sessionPayload.couponCode})`
                              : 'Discount'
                          }`}
                    </span>
                    <span className="font-mono tabular-nums">
                      -{' '}
                      {formatCurrency(
                        pendingSession.sessionPayload.couponDiscountAmount || 0,
                        'INR'
                      )}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between text-xs text-[#556157] pt-1 border-t border-[#E1E5DD]">
                  <span>Amount Payable</span>
                  <span className="font-mono text-base font-semibold text-[#1A3A2A] tabular-nums">
                    {formatCurrency(pendingSession.sessionPayload.totalAmount, 'INR')}
                  </span>
                </div>
              </div>

              <div className="p-5 rounded-xl bg-white border border-[#E1E5DD] space-y-4">
                <div className="flex items-center gap-2 text-xs font-medium text-[#1A3A2A]">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Server-Signed Payment Session Active</span>
                </div>

                {paymentMethod === 'sandbox_upi' ? (
                  <div className="space-y-2">
                    <label className="block text-xs font-medium text-[#4A554D]">
                      UPI ID / VPA (Test Authorization)
                    </label>
                    <input
                      type="text"
                      value={upiHandle}
                      onChange={(e) => setUpiHandle(e.target.value)}
                      placeholder="name@okaxis"
                      className="w-full px-3.5 py-2.5 text-sm font-mono bg-[#FAFBF9] border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                    />
                  </div>
                ) : (
                  <div className="space-y-2">
                    <label className="block text-xs font-medium text-[#4A554D]">
                      Card Last 4 Digits (Test Authorization)
                    </label>
                    <input
                      type="text"
                      maxLength={4}
                      value={cardLast4}
                      onChange={(e) => setCardLast4(e.target.value.replace(/\D/g, ''))}
                      placeholder="4242"
                      className="w-full px-3.5 py-2.5 text-sm font-mono bg-[#FAFBF9] border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                    />
                  </div>
                )}

                <button
                  type="button"
                  disabled={busy}
                  onClick={handleVerifyAndConfirmOrder}
                  className="w-full py-3 px-4 text-sm font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {busy
                      ? 'Verifying Payment...'
                      : `Authorize & Pay ${formatCurrency(pendingSession.sessionPayload.totalAmount, 'INR')}`}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Drawer Footer Summary */}
        {cart.length > 0 && step !== 'gateway' && (
          <div className="px-6 py-5 border-t border-[#E1E5DD] bg-white space-y-3">
            {storeOffers.bogoActive && (
              <div className="px-3 py-2 rounded-lg bg-[#F2F6F3] border border-[#C7D2C5] text-xs text-[#1A3A2A] flex items-center gap-2">
                <Gift className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {storeBogoApplied
                    ? `1+1 Offer Applied — Lowest-priced item in each pair free (-${formatCurrency(estimatedCouponDiscountAmount, 'INR')})`
                    : totalCartUnits < BOGO_MIN_ITEMS_REQUIRED
                      ? `1+1 Offer Active Storewide — Add 1 more product to get 1 free.`
                      : `1+1 Offer Active Storewide`}
                </span>
              </div>
            )}
            {/* Coupon Code Input */}
            <div className="space-y-1.5 pb-2 border-b border-[#E1E5DD]">
              {appliedCoupon ? (
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#F2F6F3] border border-[#C7D2C5] text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <Tag className="w-3.5 h-3.5 text-[#1A3A2A] shrink-0" aria-hidden="true" />
                      <span className="font-mono font-semibold text-[#161D18]">
                        {appliedCoupon.code}
                      </span>
                      <span className="text-[#1A3A2A] truncate">
                        ({formatCouponOfferLabel(appliedCoupon.discountType, appliedCoupon.discountValue)})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleRemoveCoupon}
                      className="text-[11px] font-medium text-[#8C2D23] hover:underline shrink-0 cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                  {appliedCoupon.discountType === 'bogo' &&
                    totalCartUnits < BOGO_MIN_ITEMS_REQUIRED && (
                      <p className="text-[11px] text-[#8C2D23]">
                        Add at least {BOGO_MIN_ITEMS_REQUIRED} products to your bag to activate this 1+1 offer.
                      </p>
                    )}
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Tag
                      className="w-3.5 h-3.5 text-[#6B766C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      maxLength={32}
                      placeholder="Have a coupon code?"
                      value={couponInput}
                      onChange={(e) => {
                        setCouponInput(
                          e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '')
                        );
                        if (couponError) setCouponError('');
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleApplyCoupon();
                        }
                      }}
                      className="w-full pl-8 pr-3 py-2 text-xs font-mono uppercase bg-[#FAFBF9] border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={couponBusy || !couponInput.trim()}
                    onClick={() => void handleApplyCoupon()}
                    className="px-3.5 py-2 text-xs font-semibold text-[#1A3A2A] bg-[#F2F6F3] border border-[#C7D2C5] rounded-lg hover:bg-[#E9F3EC] disabled:opacity-50 shrink-0 cursor-pointer"
                  >
                    {couponBusy ? '...' : 'Apply'}
                  </button>
                </div>
              )}
              {couponError && <p className="text-[11px] text-[#8C2D23]">{couponError}</p>}
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between text-[#556157]">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums text-[#161D18]">
                  {formatCurrency(cartSubtotal, 'INR')}
                </span>
              </div>
              {estimatedTax > 0 && (
                <div className="flex justify-between text-[#556157]">
                  <span>Tax (GST)</span>
                  <span className="font-mono tabular-nums text-[#161D18]">
                    {formatCurrency(estimatedTax, 'INR')}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-[#556157]">
                <span>
                  Shipping{' '}
                  {estimatedShipping === 0 && `(Free above ₹${FREE_SHIPPING_THRESHOLD_INR})`}
                </span>
                <span className="font-mono tabular-nums text-[#161D18]">
                  {estimatedShipping === 0 ? 'Free' : formatCurrency(estimatedShipping, 'INR')}
                </span>
              </div>
              {estimatedDiscountPercent > 0 && estimatedDiscountAmount > 0 && (
                <div className="flex justify-between text-[#1A3A2A] font-medium">
                  <span>Distributor Discount ({estimatedDiscountPercent}%)</span>
                  <span className="font-mono tabular-nums">
                    - {formatCurrency(estimatedDiscountAmount, 'INR')}
                  </span>
                </div>
              )}
              {estimatedCouponDiscountAmount > 0 && (
                <div className="flex justify-between text-[#1A3A2A] font-medium">
                  <span>
                    {isStorewideBogoCode(estimatedCouponCode)
                      ? '1+1 Offer (Storewide)'
                      : `Coupon ${estimatedCouponCode ? `(${estimatedCouponCode})` : 'Discount'}`}
                  </span>
                  <span className="font-mono tabular-nums">
                    - {formatCurrency(estimatedCouponDiscountAmount, 'INR')}
                  </span>
                </div>
              )}
              <div className="pt-2 border-t border-[#E1E5DD] flex justify-between text-sm font-semibold text-[#161D18]">
                <span>Total</span>
                <span className="font-mono tabular-nums text-[#1A3A2A]">
                  {formatCurrency(estimatedTotal, 'INR')}
                </span>
              </div>
            </div>

            {step === 'bag' ? (
              <button
                type="button"
                onClick={() => setStep('checkout')}
                className="w-full py-3 px-5 text-sm font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] transition-colors cursor-pointer"
              >
                Proceed to Checkout
              </button>
            ) : (
              <button
                type="submit"
                form="checkout-form"
                disabled={busy}
                className="w-full py-3 px-5 text-sm font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span className="text-center leading-snug">
                  {busy
                    ? 'Creating Verified Session...'
                    : `Continue to Payment · ${formatCurrency(estimatedTotal, 'INR')}`}
                </span>
              </button>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
