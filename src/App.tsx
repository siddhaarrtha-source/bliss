import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Clock, FileText, Truck, X } from 'lucide-react';
import { AboutPage } from './components/AboutPage';
import { AdminDashboard } from './components/AdminDashboard';
import { CartCheckoutDrawer } from './components/CartCheckoutDrawer';
import { ContactPage } from './components/ContactPage';
import { DistributorPortalPage } from './components/DistributorPortalPage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Footer } from './components/Footer';
import { Header, type NavSection } from './components/Header';
import { HomePage } from './components/HomePage';
import { InvoiceModal } from './components/InvoiceModal';
import { MyAccountPage } from './components/MyAccountPage';
import { OfflinePosPage } from './components/OfflinePosPage';
import { OrdersAndTrackingView } from './components/OrdersAndTrackingView';
import { PrivacyPolicyPage } from './components/PrivacyPolicyPage';
import { ProductDetailPage } from './components/ProductDetailPage';
import { ReturnRefundPolicyPage } from './components/ReturnRefundPolicyPage';
import { ShopPage } from './components/ShopPage';
import { TermsConditionsPage } from './components/TermsConditionsPage';
import { WellnessChatbot } from './components/WellnessChatbot';
import { StoreProvider, useStore } from './context/StoreContext';
import {
  findProductBySlugOrId,
  getViewPath,
  parseLocationToRoute,
  type ActiveView,
} from './lib/routes';
import { formatCurrency, type OrderRecord, type Product } from './shared/catalog';

function StoreShell() {
  const { addToCart, authError, clearAuthError, products, productsLoading, isAdmin } = useStore();
  const initialRoute = useMemo(
    () => parseLocationToRoute(window.location.pathname, window.location.search),
    []
  );

  const [authAction, setAuthAction] = useState<{
    mode: 'resetPassword' | 'verifyEmail';
    oobCode: string;
  } | null>(() => initialRoute.authAction || null);
  const [activeView, setActiveView] = useState<ActiveView>(() => initialRoute.view);
  const [shopCategory, setShopCategory] = useState<string>(() => initialRoute.category || 'All');
  const [shopSubcategory, setShopSubcategory] = useState<string>(
    () => initialRoute.subcategory || ''
  );
  const [productSlugOrId, setProductSlugOrId] = useState<string>(
    () => initialRoute.productSlugOrId || ''
  );
  const [cartOpen, setCartOpen] = useState(false);
  const [invoiceOrder, setInvoiceOrder] = useState<OrderRecord | null>(null);
  const [autoPrintInvoice, setAutoPrintInvoice] = useState(false);
  const [confirmedOrder, setConfirmedOrder] = useState<OrderRecord | null>(null);
  const [trackingQuery, setTrackingQuery] = useState(() => initialRoute.trackingOrder || '');
  const [accountTab, setAccountTab] = useState<'login' | 'signup'>(
    () => initialRoute.accountTab || 'login'
  );
  const [distributorTab, setDistributorTab] = useState<'login' | 'signup'>(
    () => initialRoute.distributorTab || 'login'
  );

  const activeProduct = useMemo(() => {
    if (activeView !== 'product' || !productSlugOrId) return null;
    return findProductBySlugOrId(productSlugOrId, products, isAdmin);
  }, [activeView, productSlugOrId, products, isAdmin]);

  const navigateTo = useCallback(
    (
      view: ActiveView,
      options?: {
        category?: string;
        subcategory?: string;
        product?: Product;
        trackingOrder?: string;
        accountTab?: 'login' | 'signup';
        distributorTab?: 'login' | 'signup';
        replace?: boolean;
        preserveScroll?: boolean;
      }
    ) => {
      if (options?.category !== undefined) {
        setShopCategory(options.category);
      }
      if (options?.subcategory !== undefined) {
        setShopSubcategory(options.subcategory);
      } else if (options?.category !== undefined || view !== 'shop') {
        setShopSubcategory('');
      }
      if (options?.product) {
        setProductSlugOrId(options.product.id);
      } else if (view !== 'product') {
        setProductSlugOrId('');
      }
      if (options?.trackingOrder !== undefined) {
        setTrackingQuery(options.trackingOrder);
      }
      if (options?.accountTab !== undefined) {
        setAccountTab(options.accountTab);
      } else if (view === 'account') {
        setAccountTab('login');
      }
      if (options?.distributorTab !== undefined) {
        setDistributorTab(options.distributorTab);
      } else if (view === 'distributor') {
        setDistributorTab('login');
      }

      setActiveView(view);

      const targetPath = getViewPath(view, {
        category: options?.category,
        subcategory: options?.subcategory,
        product: options?.product,
        allProducts: products,
        trackingOrder: options?.trackingOrder,
        accountTab: options?.accountTab,
        distributorTab: options?.distributorTab,
      });

      const currentUrl = `${window.location.pathname}${window.location.search}`;
      if (currentUrl !== targetPath) {
        if (options?.replace) {
          window.history.replaceState({}, '', targetPath);
        } else {
          window.history.pushState({}, '', targetPath);
        }
      }

      if (!options?.preserveScroll) {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    },
    [products]
  );

  useEffect(() => {
    const handlePopState = () => {
      const next = parseLocationToRoute(window.location.pathname, window.location.search);
      setAuthAction(next.authAction || null);
      setActiveView(next.view);
      setShopCategory(next.category || 'All');
      setShopSubcategory(next.subcategory || '');
      setProductSlugOrId(next.productSlugOrId || '');
      if (next.trackingOrder !== undefined) {
        setTrackingQuery(next.trackingOrder);
      }
      if (next.accountTab !== undefined) {
        setAccountTab(next.accountTab);
      }
      if (next.distributorTab !== undefined) {
        setDistributorTab(next.distributorTab);
      }
      window.scrollTo({ top: 0, behavior: 'auto' });
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    let title = 'Bliss — Pure Organic & Ayurvedic Wellness';
    switch (activeView) {
      case 'shop':
        if (shopCategory && shopCategory !== 'All' && shopSubcategory) {
          title = `${shopSubcategory} — ${shopCategory} | Bliss`;
        } else if (shopCategory && shopCategory !== 'All') {
          title = `${shopCategory} — Shop | Bliss`;
        } else {
          title = 'Shop Organic, Herbal, Spiritual Books and Meditation Accessories | Bliss';
        }
        break;
      case 'product':
        title = activeProduct ? `${activeProduct.name} | Bliss` : 'Product Details | Bliss';
        break;
      case 'about':
        title = 'About Us | Bliss';
        break;
      case 'contact':
        title = 'Contact Us | Bliss';
        break;
      case 'account':
        title = 'My Account | Bliss';
        break;
      case 'orders':
        title = 'My Orders | Bliss';
        break;
      case 'tracking':
        title = 'Track Order | Bliss';
        break;
      case 'privacy':
        title = 'Privacy & Product Policy | Bliss';
        break;
      case 'return-policy':
        title = 'Return & Refund Policy | Bliss';
        break;
      case 'terms':
        title = 'Terms & Conditions | Bliss';
        break;
      case 'admin':
        title = 'Admin Dashboard | Bliss';
        break;
      case 'distributor':
        title = 'Distributor Portal | Bliss';
        break;
      case 'offline-pos':
        title = 'Offline Store POS | Bliss';
        break;
      case 'home':
      default:
        title = 'Bliss — Pure Organic & Ayurvedic Wellness';
        break;
    }
    document.title = title;
  }, [activeView, shopCategory, shopSubcategory, activeProduct]);

  function handleAddToCart(product: Product, qty = 1) {
    addToCart(product, qty);
  }

  function handleSwitchToTrack(orderNumber: string) {
    navigateTo('tracking', { trackingOrder: orderNumber });
  }

  function handleSelectProduct(product: Product) {
    navigateTo('product', { product });
  }

  const activeNavSection: NavSection | null =
    activeView === 'home' ||
    activeView === 'shop' ||
    activeView === 'about' ||
    activeView === 'contact' ||
    activeView === 'account'
      ? activeView
      : activeView === 'product'
        ? 'shop'
        : activeView === 'distributor'
          ? 'account'
          : null;

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFBF9] text-[#161D18] overflow-x-clip">
      <Header
        activeSection={activeNavSection}
        onSelectSection={(section) => {
          if (section === 'shop') {
            navigateTo('shop', { category: 'All', subcategory: '' });
          } else {
            navigateTo(section);
          }
        }}
        onSelectCategory={(cat, sub) =>
          navigateTo('shop', { category: cat, subcategory: sub || '' })
        }
        onOpenCart={() => setCartOpen(true)}
      />

      {authError && (
        <div className="bg-[#FDF3F2] border-b border-[#E7C3BE] px-6 py-3 no-print">
          <div className="max-w-[1200px] mx-auto flex items-center justify-between gap-4 text-xs text-[#8C2D23]">
            <span>{authError}</span>
            <button
              type="button"
              onClick={clearAuthError}
              aria-label="Dismiss sign-in notice"
              className="p-1 hover:text-[#5E1A13] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <main className="flex-1">
        {activeView === 'home' && (
          <HomePage
            onGoShop={() => navigateTo('shop', { category: 'All', subcategory: '' })}
            onSelectCategory={(cat) =>
              navigateTo('shop', { category: cat, subcategory: '' })
            }
            onSelectProduct={handleSelectProduct}
            onAddToCart={(p) => handleAddToCart(p, 1)}
            onGoAbout={() => navigateTo('about')}
            onOpenOrders={() => navigateTo('orders')}
          />
        )}

        {activeView === 'shop' && (
          <ShopPage
            selectedCategory={shopCategory}
            selectedSubcategory={shopSubcategory}
            onSelectCategory={(cat) =>
              navigateTo('shop', { category: cat, subcategory: '', preserveScroll: true })
            }
            onSelectSubcategory={(sub) =>
              navigateTo('shop', {
                category: shopCategory,
                subcategory: sub,
                preserveScroll: true,
              })
            }
            onSelectProduct={handleSelectProduct}
            onAddToCart={(p) => handleAddToCart(p, 1)}
            onGoAbout={() => navigateTo('about')}
            onOpenAdmin={() => navigateTo('admin')}
          />
        )}

        {activeView === 'product' && (
          <ProductDetailPage
            product={activeProduct}
            loading={productsLoading}
            onGoHome={() => navigateTo('home')}
            onGoShop={(cat, sub) =>
              navigateTo('shop', { category: cat || 'All', subcategory: sub || '' })
            }
            onSelectProduct={handleSelectProduct}
            onAddToCart={(p, qty) => handleAddToCart(p, qty)}
            onOpenCart={() => setCartOpen(true)}
          />
        )}

        {activeView === 'about' && (
          <AboutPage onGoShop={() => navigateTo('shop', { category: 'All' })} />
        )}

        {activeView === 'contact' && (
          <ContactPage
            onOpenTracking={() => navigateTo('tracking', { trackingOrder: '' })}
            onOpenOrders={() => navigateTo('orders')}
          />
        )}

        {activeView === 'account' && (
          <MyAccountPage
            initialAuthMode={accountTab}
            initialResetCode={authAction?.mode === 'resetPassword' ? authAction.oobCode : null}
            initialVerifyCode={authAction?.mode === 'verifyEmail' ? authAction.oobCode : null}
            onClearResetCode={() => {
              setAuthAction(null);
              if (window.location.search) {
                window.history.replaceState({}, '', getViewPath('account'));
              }
            }}
            onOpenOrders={() => navigateTo('orders')}
            onOpenTracking={() => navigateTo('tracking', { trackingOrder: '' })}
            onOpenOrderTracking={(orderNum) => handleSwitchToTrack(orderNum)}
            onOpenInvoice={(order) => setInvoiceOrder(order)}
            onGoShop={() => navigateTo('shop', { category: 'All' })}
            onGoPrivacy={() => navigateTo('privacy')}
            onOpenAdmin={() => navigateTo('admin')}
            onOpenDistributor={() => navigateTo('distributor')}
          />
        )}

        {activeView === 'privacy' && (
          <PrivacyPolicyPage
            onGoContact={() => navigateTo('contact')}
            onGoShop={() => navigateTo('shop', { category: 'All' })}
          />
        )}

        {activeView === 'return-policy' && (
          <ReturnRefundPolicyPage
            onGoContact={() => navigateTo('contact')}
            onGoShop={() => navigateTo('shop', { category: 'All' })}
          />
        )}

        {activeView === 'terms' && (
          <TermsConditionsPage
            onGoContact={() => navigateTo('contact')}
            onGoShop={() => navigateTo('shop', { category: 'All' })}
          />
        )}

        {(activeView === 'orders' || activeView === 'tracking') && (
          <OrdersAndTrackingView
            mode={activeView}
            initialTrackingQuery={trackingQuery}
            onOpenInvoice={(order) => setInvoiceOrder(order)}
            onSwitchToTrack={handleSwitchToTrack}
          />
        )}

        {activeView === 'admin' && (
          <AdminDashboard
            onOpenInvoice={(order) => setInvoiceOrder(order)}
            onOpenOfflinePos={() => navigateTo('offline-pos')}
          />
        )}

        {activeView === 'distributor' && (
          <DistributorPortalPage
            initialTab={distributorTab}
            onGoShop={() => navigateTo('shop', { category: 'All' })}
            onGoPrivacy={() => navigateTo('privacy')}
          />
        )}

        {activeView === 'offline-pos' && (
          <OfflinePosPage
            onOpenInvoice={(order) => {
              setAutoPrintInvoice(false);
              setInvoiceOrder(order);
            }}
            onPrintInvoice={(order) => {
              setInvoiceOrder(order);
              setAutoPrintInvoice(true);
            }}
            onBackToStore={() => navigateTo('home')}
          />
        )}
      </main>

      <Footer
        onGoHome={() => navigateTo('home')}
        onGoShop={() => navigateTo('shop', { category: 'All', subcategory: '' })}
        onSelectCategory={(cat) =>
          navigateTo('shop', { category: cat, subcategory: '' })
        }
        onGoAbout={() => navigateTo('about')}
        onGoContact={() => navigateTo('contact')}
        onGoPrivacy={() => navigateTo('privacy')}
        onGoReturnPolicy={() => navigateTo('return-policy')}
        onGoTerms={() => navigateTo('terms')}
        onOpenOrders={() => navigateTo('orders')}
        onOpenTracking={() => navigateTo('tracking', { trackingOrder: '' })}
        onOpenAdmin={() => navigateTo('admin')}
        onOpenOfflinePos={() => navigateTo('offline-pos')}
      />

      <CartCheckoutDrawer
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        onOrderCompleted={(order) => setConfirmedOrder(order)}
      />

      <InvoiceModal
        order={invoiceOrder}
        autoPrint={autoPrintInvoice}
        onAutoPrintHandled={() => setAutoPrintInvoice(false)}
        onClose={() => {
          setAutoPrintInvoice(false);
          setInvoiceOrder(null);
        }}
      />

      {activeView !== 'offline-pos' && <WellnessChatbot />}

      {/* Post-Checkout Order Confirmed Modal */}
      {confirmedOrder && (() => {
        const isPendingVerify = confirmedOrder.paymentStatus === 'pending_verification';
        return (
          <div
            className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4 no-print"
            onClick={() => setConfirmedOrder(null)}
          >
            <div
              className="bg-white border border-[#E1E5DD] rounded-xl max-w-md w-full p-7 space-y-5 shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div
                  className={`flex items-center gap-2.5 ${
                    isPendingVerify ? 'text-[#8A5300]' : 'text-[#1A3A2A]'
                  }`}
                >
                  {isPendingVerify ? (
                    <Clock className="w-5 h-5 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-5 h-5 shrink-0" />
                  )}
                  <h2 className="font-serif text-xl font-semibold text-[#161D18]">
                    {isPendingVerify
                      ? 'Order Submitted · Payment Pending Check'
                      : 'Order Confirmed'}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmedOrder(null)}
                  aria-label="Close confirmation"
                  className="p-1 text-[#556157] hover:text-[#161D18] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isPendingVerify && (
                <div className="p-3.5 rounded-lg bg-[#FFF9ED] border border-[#E6D1A7] text-xs text-[#6F4E11] leading-relaxed">
                  Thank you! Your UPI transaction reference has been recorded. Our store team will manually verify your QR payment before dispatching your order.
                </div>
              )}

              <div className="p-4 rounded-lg bg-[#FAFBF9] border border-[#E1E5DD] space-y-2 text-xs">
                <div className="flex justify-between gap-3">
                  <span className="text-[#556157] shrink-0">Order ID</span>
                  <span className="font-mono font-semibold text-[#161D18] break-all text-right">
                    {confirmedOrder.orderNumber}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#556157] shrink-0">Invoice Number</span>
                  <span className="font-mono text-[#161D18] break-all text-right">
                    {confirmedOrder.paymentStatus === 'verified' && confirmedOrder.invoiceNumber
                      ? confirmedOrder.invoiceNumber
                      : 'Generated after payment verification'}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#556157] shrink-0">
                    {isPendingVerify ? 'UTR / Payment Ref' : 'Payment Verification'}
                  </span>
                  <span
                    className={`font-mono break-all text-right ${
                      isPendingVerify ? 'text-[#8A5300] font-medium' : 'text-[#1A3A2A]'
                    }`}
                  >
                    {confirmedOrder.paymentVerification.transactionRef}
                  </span>
                </div>
                {confirmedOrder.trackingNumber && (
                  <div className="flex justify-between gap-3">
                    <span className="text-[#556157] shrink-0">Tracking Number</span>
                    <span className="font-mono text-[#161D18] break-all text-right">
                      {confirmedOrder.trackingNumber}
                    </span>
                  </div>
                )}
                <div className="pt-2 border-t border-[#E1E5DD] flex justify-between gap-3 font-semibold text-sm">
                  <span>{isPendingVerify ? 'Amount Payable' : 'Amount Paid'}</span>
                  <span className="font-mono tabular-nums text-[#1A3A2A]">
                    {formatCurrency(confirmedOrder.totalAmount, confirmedOrder.currency)}
                  </span>
                </div>
              </div>

              <div
                className={
                  confirmedOrder.paymentStatus === 'verified' && confirmedOrder.invoiceNumber
                    ? 'grid grid-cols-2 gap-3'
                    : 'grid grid-cols-1'
                }
              >
                {confirmedOrder.paymentStatus === 'verified' && confirmedOrder.invoiceNumber && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = confirmedOrder;
                      setConfirmedOrder(null);
                      setInvoiceOrder(target);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-xs font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>View Invoice</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const orderNum = confirmedOrder.orderNumber;
                    setConfirmedOrder(null);
                    handleSwitchToTrack(orderNum);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-xs font-medium text-[#161D18] border border-[#D4DBD1] rounded-lg hover:bg-[#F2F4F0] cursor-pointer"
                >
                  <Truck className="w-3.5 h-3.5" />
                  <span>Track Order</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StoreProvider>
        <StoreShell />
      </StoreProvider>
    </ErrorBoundary>
  );
}
