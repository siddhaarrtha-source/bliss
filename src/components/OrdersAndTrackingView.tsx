import { useEffect, useState } from 'react';
import { Check, Clock, FileText, MapPin, Package, RefreshCw, Search, ShieldCheck, Truck, XCircle } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  DELIVERY_STEPS,
  formatCurrency,
  isStorewideBogoCode,
  normalizeDistributorDiscountPercent,
  type DeliveryStatusType,
  type OrderRecord,
} from '../shared/catalog';

interface OrdersAndTrackingViewProps {
  mode: 'orders' | 'tracking';
  initialTrackingQuery?: string;
  onOpenInvoice: (order: OrderRecord) => void;
  onSwitchToTrack: (orderNumber: string) => void;
}

const STEP_INDEX: Record<DeliveryStatusType, number> = {
  order_placed: 0,
  packed: 1,
  shipped: 2,
  out_for_delivery: 3,
  delivered: 4,
  cancelled: -1,
};

function formatStatusLabel(status: string): string {
  return status
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export function OrdersAndTrackingView({
  mode,
  initialTrackingQuery = '',
  onOpenInvoice,
  onSwitchToTrack,
}: OrdersAndTrackingViewProps) {
  const { user, orders, ordersLoading, refreshOrders, cancelCustomerOrder } = useStore();
  const [searchCode, setSearchCode] = useState(initialTrackingQuery);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    void refreshOrders();
    const onFocus = () => {
      void refreshOrders();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refreshOrders]);

  async function handleManualRefresh() {
    setRefreshing(true);
    try {
      await refreshOrders();
    } finally {
      setRefreshing(false);
    }
  }

  if (!user && orders.length === 0) {
    return (
      <section className="max-w-[1200px] mx-auto px-6 py-20">
        <div className="max-w-lg mx-auto bg-white border border-[#E1E5DD] rounded-xl p-8 text-center space-y-3">
          <h1 className="font-serif text-2xl font-semibold text-[#161D18]">
            {mode === 'tracking' ? 'Track Your Shipment' : 'Your Orders & Invoices'}
          </h1>
          <p className="text-sm text-[#556157] leading-relaxed">
            No orders found on this browser yet. Place an order from the store to view your invoice
            and order status here.
          </p>
        </div>
      </section>
    );
  }

  const normalizedQuery = searchCode.trim().toUpperCase();
  const trackedOrder =
    mode === 'tracking'
      ? orders.find(
          (o) =>
            o.orderNumber.toUpperCase() === normalizedQuery ||
            (o.trackingNumber && o.trackingNumber.toUpperCase() === normalizedQuery)
        ) || (normalizedQuery === '' ? orders[0] : undefined)
      : undefined;

  async function handleCancel(order: OrderRecord) {
    setCancellingId(order.id);
    setCancelError(null);
    try {
      await cancelCustomerOrder(order);
    } catch (err) {
      setCancelError(err instanceof Error ? err.message : 'Unable to cancel order right now.');
    } finally {
      setCancellingId(null);
    }
  }

  if (mode === 'tracking') {
    return (
      <section className="max-w-[1200px] mx-auto px-6 py-12 space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-[#E1E5DD] pb-6">
          <div>
            <h1 className="font-serif text-3xl font-semibold text-[#161D18]">
              Delivery Tracking
            </h1>
            <p className="mt-1.5 text-sm text-[#556157]">
              Track your order dispatch, delivery updates, and estimated doorstep arrival.
            </p>
          </div>

          <div className="flex items-center gap-2 w-full md:w-96">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#6B766C] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchCode}
                onChange={(e) => setSearchCode(e.target.value)}
                placeholder="Order ID (e.g., 0001) or Tracking ID"
                className="w-full pl-9 pr-3.5 py-2.5 text-xs font-mono bg-white border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
              />
            </div>
          </div>
        </div>

        {orders.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[#556157]">Your shipments:</span>
            {orders.slice(0, 5).map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => setSearchCode(o.orderNumber)}
                className={`px-3 py-1.5 font-mono rounded-md border transition-colors cursor-pointer ${
                  trackedOrder?.id === o.id
                    ? 'bg-[#1A3A2A] text-white border-[#1A3A2A]'
                    : 'bg-white text-[#39423B] border-[#D4DBD1] hover:border-[#1A3A2A]'
                }`}
              >
                {o.orderNumber}
              </button>
            ))}
          </div>
        )}

        {ordersLoading ? (
          <div className="py-12 text-sm text-[#556157]">Loading shipment records...</div>
        ) : !trackedOrder ? (
          <div className="bg-white border border-[#E1E5DD] rounded-xl p-10 text-center space-y-2">
            <Truck className="w-6 h-6 text-[#556157] mx-auto" />
            <p className="font-serif text-lg text-[#161D18]">No matching shipment found</p>
            <p className="text-sm text-[#556157]">
              {orders.length === 0
                ? 'Place an order in the catalog to start tracking delivery milestones.'
                : 'Check the Order ID or Tracking Number and try again.'}
            </p>
          </div>
        ) : (
          <div className="bg-white border border-[#E1E5DD] rounded-xl p-6 md:p-8 space-y-8">
            {/* Shipment Header Metadata */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 pb-6 border-b border-[#E1E5DD]">
              <div>
                <p className="text-xs text-[#556157]">Order &amp; Invoice</p>
                <p className="mt-1 font-mono text-sm font-semibold text-[#161D18]">
                  {trackedOrder.orderNumber}
                </p>
                <p className="text-xs font-mono text-[#6B766C]">
                  {trackedOrder.paymentStatus === 'verified' && trackedOrder.invoiceNumber
                    ? trackedOrder.invoiceNumber
                    : 'Invoice pending payment'}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#556157]">Tracking Number</p>
                <p className="mt-1 font-mono text-sm font-semibold text-[#1A3A2A]">
                  {trackedOrder.trackingNumber || '—'}
                </p>
                <p className="text-xs text-[#556157]">{trackedOrder.carrier}</p>
              </div>
              <div>
                <p className="text-xs text-[#556157]">Current Milestone</p>
                <p className="mt-1 text-sm font-semibold text-[#161D18]">
                  {formatStatusLabel(trackedOrder.deliveryStatus)}
                </p>
                {trackedOrder.estimatedDelivery && (
                  <p className="text-xs text-[#556157]">
                    Est. Delivery: {trackedOrder.estimatedDelivery}
                  </p>
                )}
              </div>
              <div className="sm:text-right flex sm:flex-col sm:items-end justify-between">
                <span className="text-xs text-[#556157]">Invoice Receipt</span>
                {trackedOrder.paymentStatus === 'verified' && trackedOrder.invoiceNumber ? (
                  <button
                    type="button"
                    onClick={() => onOpenInvoice(trackedOrder)}
                    className="mt-1 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-[#1A3A2A] border border-[#C7D2C5] rounded-lg hover:bg-[#F2F4F0] cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>View Invoice</span>
                  </button>
                ) : (
                  <span className="mt-1 text-xs font-medium text-[#8A5300]">
                    Generated after payment
                  </span>
                )}
              </div>
            </div>

            {trackedOrder.paymentStatus === 'pending_verification' && (
              <div className="p-4 rounded-lg bg-[#FFF9ED] border border-[#E6D1A7] text-xs text-[#6F4E11] flex items-center gap-2.5">
                <Clock className="w-4 h-4 shrink-0" />
                <span>
                  <strong>Payment Verification Pending:</strong> Our store team is manually verifying your PhonePe / UPI transaction reference (
                  <span className="font-mono font-semibold">{trackedOrder.paymentVerification.transactionRef}</span>
                  ). Once confirmed, this page and your invoice will update automatically.
                </span>
              </div>
            )}

            {trackedOrder.paymentStatus === 'failed' && (
              <div className="p-4 rounded-lg bg-[#FDF3F2] border border-[#E7C3BE] text-xs text-[#8C2D23] flex items-center gap-2.5">
                <XCircle className="w-4 h-4 shrink-0" />
                <span>
                  <strong>Payment Not Verified:</strong> We could not match transaction reference{' '}
                  <span className="font-mono font-semibold">{trackedOrder.paymentVerification.transactionRef}</span>. Please contact store support for assistance.
                </span>
              </div>
            )}

            {/* 5-Stage Visual Milestone Bar */}
            {trackedOrder.deliveryStatus === 'cancelled' ? (
              <div className="p-4 rounded-lg bg-[#FDF3F2] border border-[#E7C3BE] text-sm text-[#8C2D23]">
                This order was cancelled prior to dispatch.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
                {DELIVERY_STEPS.map((step, idx) => {
                  const currentIdx = STEP_INDEX[trackedOrder.deliveryStatus];
                  const completed = idx <= currentIdx;
                  const isCurrent = idx === currentIdx;
                  return (
                    <div
                      key={step.key}
                      className={`p-4 rounded-lg border transition-colors ${
                        isCurrent
                          ? 'bg-[#F2F6F3] border-[#1A3A2A]'
                          : completed
                            ? 'bg-white border-[#C7D2C5]'
                            : 'bg-[#FAFBF9] border-[#E1E5DD] opacity-70'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="font-mono text-xs text-[#556157]">0{idx + 1}</span>
                        {completed && (
                          <Check className="w-4 h-4 text-[#1A3A2A]" aria-hidden="true" />
                        )}
                      </div>
                      <p className="text-sm font-semibold text-[#161D18]">{step.label}</p>
                      <p className="mt-1 text-xs text-[#556157] leading-snug">{step.description}</p>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Chronological Hub Event Ledger */}
            <div className="space-y-3 pt-2">
              <h2 className="text-sm font-semibold text-[#161D18]">Transit &amp; Hub Updates</h2>
              <div className="divide-y divide-[#E1E5DD] border border-[#E1E5DD] rounded-lg">
                {[...trackedOrder.trackingEvents].reverse().map((evt, index) => (
                  <div
                    key={`${evt.timestampIso}-${index}`}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5">
                      <p className="font-semibold text-[#161D18]">
                        {formatStatusLabel(evt.status)} ·{' '}
                        <span className="font-normal text-[#4A554D] inline-flex items-center gap-1">
                          <MapPin className="w-3 h-3 inline" />
                          {evt.location}
                        </span>
                      </p>
                      <p className="text-[#556157]">{evt.note}</p>
                    </div>
                    <span className="font-mono text-[#6B766C] shrink-0">
                      {new Date(evt.timestampIso).toLocaleString('en-IN', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>
    );
  }

  // My Orders View
  return (
    <section className="max-w-[1200px] mx-auto px-6 py-12 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E1E5DD] pb-6">
        <div>
          <h1 className="font-serif text-3xl font-semibold text-[#161D18]">My Orders &amp; Invoices</h1>
          <p className="mt-1.5 text-sm text-[#556157]">
            Verified order history {user ? `for ${user.email}` : 'on this browser'}. Download order
            invoices or inspect delivery progress anytime.
          </p>
        </div>
        <button
          type="button"
          disabled={refreshing}
          onClick={handleManualRefresh}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1A3A2A] border border-[#C7D2C5] rounded-lg hover:bg-[#F2F4F0] disabled:opacity-50 cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>{refreshing ? 'Refreshing...' : 'Refresh Status'}</span>
        </button>
      </div>

      {cancelError && (
        <div className="p-3.5 rounded-lg bg-[#FDF3F2] border border-[#E7C3BE] text-xs text-[#8C2D23]">
          {cancelError}
        </div>
      )}

      {ordersLoading ? (
        <div className="py-12 text-sm text-[#556157]">Loading your orders...</div>
      ) : orders.length === 0 ? (
        <div className="bg-white border border-[#E1E5DD] rounded-xl p-12 text-center space-y-2">
          <Package className="w-6 h-6 text-[#556157] mx-auto" />
          <p className="font-serif text-lg text-[#161D18]">No orders placed yet</p>
          <p className="text-sm text-[#556157]">
            Once you complete checkout, your verified payment receipt and order invoice will appear
            here.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {orders.map((order) => (
            <div
              key={order.id}
              className="bg-white border border-[#E1E5DD] rounded-xl p-6 space-y-4"
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#E1E5DD]">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
                  <span className="font-mono text-sm font-semibold text-[#161D18]">
                    {order.orderNumber}
                  </span>
                  <span className="text-[#556157]">
                    Invoice:{' '}
                    <span className="font-mono text-[#161D18]">
                      {order.paymentStatus === 'verified' && order.invoiceNumber
                        ? order.invoiceNumber
                        : 'Pending payment'}
                    </span>
                  </span>
                  {order.paymentStatus === 'verified' ? (
                    <span className="inline-flex items-center gap-1 text-[#1A3A2A] font-medium">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Payment Verified
                    </span>
                  ) : order.paymentStatus === 'pending_verification' ? (
                    <span className="inline-flex items-center gap-1 text-[#8A5300] font-semibold">
                      <Clock className="w-3.5 h-3.5" />
                      Payment Pending Verification
                    </span>
                  ) : order.paymentStatus === 'failed' ? (
                    <span className="inline-flex items-center gap-1 text-[#8C2D23] font-semibold">
                      <XCircle className="w-3.5 h-3.5" />
                      Payment Failed
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[#4A554D] font-medium">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Payment {formatStatusLabel(order.paymentStatus)}
                    </span>
                  )}
                  <span className="text-[#39423B] font-medium">
                    Delivery: {formatStatusLabel(order.deliveryStatus)}
                  </span>
                  {order.trackingNumber && (
                    <span className="text-[#556157]">
                      Tracking:{' '}
                      <span className="font-mono font-semibold text-[#1A3A2A]">
                        {order.trackingNumber}
                      </span>
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSwitchToTrack(order.orderNumber)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#161D18] border border-[#D4DBD1] rounded-lg hover:bg-[#F2F4F0] cursor-pointer"
                  >
                    <Truck className="w-3.5 h-3.5" />
                    <span>Track Delivery</span>
                  </button>
                  {order.paymentStatus === 'verified' && Boolean(order.invoiceNumber) && (
                    <button
                      type="button"
                      onClick={() => onOpenInvoice(order)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Invoice</span>
                    </button>
                  )}
                  {order.deliveryStatus === 'order_placed' && (
                    <button
                      type="button"
                      disabled={cancellingId === order.id}
                      onClick={() => handleCancel(order)}
                      className="px-3 py-1.5 text-xs font-medium text-[#8C2D23] border border-[#E7C3BE] rounded-lg hover:bg-[#FDF3F2] disabled:opacity-50 cursor-pointer"
                    >
                      {cancellingId === order.id ? 'Cancelling...' : 'Cancel'}
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div className="md:col-span-2 space-y-1.5">
                  {order.items.map((item) => (
                    <div
                      key={`${order.id}-${item.productId}`}
                      className="flex justify-between text-[#39423B]"
                    >
                      <span>
                        {item.name} ({item.unitLabel}) × {item.quantity}
                      </span>
                      <span className="font-mono tabular-nums text-[#161D18]">
                        {formatCurrency(item.lineTotal, order.currency)}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="md:text-right space-y-1 border-t md:border-t-0 pt-3 md:pt-0 border-[#E1E5DD]">
                  <p className="text-[#556157]">
                    Txn Ref:{' '}
                    <span className="font-mono text-[#161D18]">
                      {order.paymentVerification.transactionRef}
                    </span>
                  </p>
                  {(order.discountAmount || 0) > 0 && (
                    <p className="text-xs font-medium text-[#1A3A2A]">
                      Distributor Discount ({normalizeDistributorDiscountPercent(order.discountPercent)}%):{' '}
                      <span className="font-mono tabular-nums">
                        - {formatCurrency(order.discountAmount || 0, order.currency)}
                      </span>
                    </p>
                  )}
                  {(order.couponDiscountAmount || 0) > 0 && (
                    <p className="text-xs font-medium text-[#1A3A2A]">
                      {isStorewideBogoCode(order.couponCode) ? (
                        '1+1 Offer (Storewide)'
                      ) : (
                        <>
                          Coupon{' '}
                          {order.couponCode ? `(${order.couponCode})` : 'Discount'}
                          {order.couponDiscountType === 'bogo'
                            ? ' · 1+1 Offer'
                            : order.couponDiscountType === 'percent' && order.couponDiscountValue
                              ? ` · ${order.couponDiscountValue}%`
                              : ''}
                        </>
                      )}
                      :{' '}
                      <span className="font-mono tabular-nums">
                        - {formatCurrency(order.couponDiscountAmount || 0, order.currency)}
                      </span>
                    </p>
                  )}
                  <p className="text-sm font-semibold text-[#161D18]">
                    Total:{' '}
                    <span className="font-mono tabular-nums text-[#1A3A2A]">
                      {formatCurrency(order.totalAmount, order.currency)}
                    </span>
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
