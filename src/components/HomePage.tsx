import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { getProductPath, getViewPath, isModifiedLinkClick } from '../lib/routes';
import {
  formatCurrency,
  getMaxAddableQuantity,
  getUnavailableStockLabel,
  isProductAvailable,
  type Product,
  type ProductCategory,
} from '../shared/catalog';
import { ProductVisual } from './ProductVisual';

interface HomePageProps {
  onGoShop: () => void;
  onSelectCategory: (category: ProductCategory) => void;
  onSelectProduct: (product: Product) => void;
  onAddToCart: (product: Product) => void;
  onGoAbout: () => void;
  onOpenOrders: () => void;
}

const HERO_IMAGE =
  '/assets/aistudio/Bliss_Ashwagandha_Herbal_Wellness_Display__1___1__4720c009.png';

interface CategoryProductShelfProps {
  category: string;
  items: Product[];
  allProducts: Product[];
  cart: { product: Product; quantity: number }[];
  onSelectCategory: (category: ProductCategory) => void;
  onSelectProduct: (product: Product) => void;
  onAddToCart: (product: Product) => void;
  updateCartQuantity: (productId: string, quantity: number) => void;
}

function CategoryProductShelf({
  category,
  items,
  allProducts,
  cart,
  onSelectCategory,
  onSelectProduct,
  onAddToCart,
  updateCartQuantity,
}: CategoryProductShelfProps) {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollButtons = useCallback(() => {
    const el = rowRef.current;
    if (!el) {
      setCanScrollLeft(false);
      setCanScrollRight(false);
      return;
    }
    const maxScroll = el.scrollWidth - el.clientWidth;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(maxScroll - el.scrollLeft > 4);
  }, []);

  useEffect(() => {
    updateScrollButtons();
    const el = rowRef.current;
    window.addEventListener('resize', updateScrollButtons);
    let observer: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updateScrollButtons);
      observer.observe(el);
    }
    return () => {
      window.removeEventListener('resize', updateScrollButtons);
      observer?.disconnect();
    };
  }, [items.length, updateScrollButtons]);

  const scrollByDirection = (direction: 'left' | 'right') => {
    const el = rowRef.current;
    if (!el) return;
    const step = Math.max(280, Math.floor(el.clientWidth * 0.75));
    el.scrollBy({
      left: direction === 'left' ? -step : step,
      behavior: 'smooth',
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCE4D8] pb-3">
        <div className="flex items-baseline gap-3">
          <h3 className="font-['Poppins',sans-serif] text-lg md:text-xl font-semibold text-[#161D18]">
            {category}
          </h3>
          <span className="font-mono text-xs font-medium text-[#556157]">
            {items.length} {items.length === 1 ? 'Item' : 'Items'}
          </span>
        </div>

        <div className="flex items-center gap-3">
          {(canScrollLeft || canScrollRight) && (
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => scrollByDirection('left')}
                disabled={!canScrollLeft}
                aria-label={`Scroll ${category} left`}
                className="w-8 h-8 rounded-full border border-[#C7D2C5] bg-white text-[#1A3A2A] hover:bg-[#1A3A2A] hover:text-white hover:border-[#1A3A2A] disabled:opacity-35 disabled:pointer-events-none transition-colors inline-flex items-center justify-center cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => scrollByDirection('right')}
                disabled={!canScrollRight}
                aria-label={`Scroll ${category} right`}
                className="w-8 h-8 rounded-full border border-[#C7D2C5] bg-white text-[#1A3A2A] hover:bg-[#1A3A2A] hover:text-white hover:border-[#1A3A2A] disabled:opacity-35 disabled:pointer-events-none transition-colors inline-flex items-center justify-center cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}

          <a
            href={getViewPath('shop', { category })}
            onClick={(e) => {
              if (isModifiedLinkClick(e)) return;
              e.preventDefault();
              onSelectCategory(category);
            }}
            className="inline-flex items-center gap-1 text-xs sm:text-sm font-medium text-[#1A3A2A] hover:underline underline-offset-4 cursor-pointer whitespace-nowrap"
          >
            <span>View All</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>

      <div className="relative">
        {canScrollLeft && (
          <button
            type="button"
            onClick={() => scrollByDirection('left')}
            aria-label={`Previous ${category} items`}
            className="hidden md:inline-flex items-center justify-center w-10 h-10 rounded-full bg-white/95 border border-[#DCE4D8] shadow-md text-[#1A3A2A] hover:bg-[#1A3A2A] hover:text-white transition-colors absolute -left-4 top-[36%] -translate-y-1/2 z-10 cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" aria-hidden="true" />
          </button>
        )}

        <div
          ref={rowRef}
          onScroll={updateScrollButtons}
          className="flex flex-nowrap gap-6 overflow-x-auto scroll-smooth snap-x snap-mandatory pb-2 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
        >
          {items.map((product) => {
            const qtyInBag = cart.find((c) => c.product.id === product.id)?.quantity ?? 0;
            const available = isProductAvailable(product);
            const maxAllowed = getMaxAddableQuantity(product);
            const productHref = getProductPath(product, allProducts);

            return (
              <article
                key={product.id}
                className="group bg-white border border-[#DCE4D8] rounded-xl overflow-hidden flex flex-col justify-between transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md hover:border-[#1A3A2A]/35 shrink-0 snap-start w-[78vw] max-w-[290px] sm:w-[270px] lg:w-[calc((100%-72px)/4)] lg:max-w-none"
              >
                <div>
                  <a
                    href={productHref}
                    onClick={(e) => {
                      if (isModifiedLinkClick(e)) return;
                      e.preventDefault();
                      onSelectProduct(product);
                    }}
                    className="block w-full aspect-[4/3] bg-white border-b border-[#EDF1EA] overflow-hidden text-left cursor-pointer"
                  >
                    <ProductVisual
                      imageUrl={product.imageUrl}
                      name={product.name}
                      unitLabel={product.unitLabel}
                      className="transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  </a>

                  <div className="p-4 space-y-1.5">
                    <p className="text-[11px] font-medium text-[#556157] truncate">
                      {[product.subcategory, product.unitLabel].filter(Boolean).join(' · ') ||
                        product.category}
                    </p>
                    <a
                      href={productHref}
                      onClick={(e) => {
                        if (isModifiedLinkClick(e)) return;
                        e.preventDefault();
                        onSelectProduct(product);
                      }}
                      className="text-left block w-full cursor-pointer"
                    >
                      <h4 className="font-['Poppins',sans-serif] text-[15px] font-semibold text-[#161D18] group-hover:text-[#1A3A2A] transition-colors leading-snug line-clamp-2">
                        {product.name}
                      </h4>
                    </a>
                    <p className="text-xs text-[#556157] line-clamp-2 leading-relaxed">
                      {product.description}
                    </p>
                  </div>
                </div>

                <div className="px-4 py-3.5 border-t border-[#EDF1EA] flex items-center justify-between gap-2.5">
                  <span className="font-mono text-sm font-semibold text-[#161D18] tabular-nums">
                    {formatCurrency(product.price, 'INR')}
                  </span>

                  {qtyInBag > 0 ? (
                    <div className="inline-flex items-center rounded-lg bg-[#1A3A2A] text-white shrink-0">
                      <button
                        type="button"
                        onClick={() => updateCartQuantity(product.id, qtyInBag - 1)}
                        aria-label={`Decrease ${product.name} quantity`}
                        className="px-2.5 py-2 hover:bg-[#132B1F] rounded-l-lg transition-colors cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <span className="px-2 text-xs font-mono font-semibold tabular-nums min-w-[1.5rem] text-center">
                        {qtyInBag}
                      </span>
                      <button
                        type="button"
                        disabled={qtyInBag >= maxAllowed}
                        onClick={() => updateCartQuantity(product.id, qtyInBag + 1)}
                        aria-label={`Increase ${product.name} quantity`}
                        className="px-2.5 py-2 hover:bg-[#132B1F] disabled:opacity-45 rounded-r-lg transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={!available}
                      onClick={() => onAddToCart(product)}
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {available ? 'Add to Bag' : getUnavailableStockLabel(product)}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        {canScrollRight && (
          <button
            type="button"
            onClick={() => scrollByDirection('right')}
            aria-label={`Next ${category} items`}
            className="hidden md:inline-flex items-center justify-center w-10 h-10 rounded-full bg-white/95 border border-[#DCE4D8] shadow-md text-[#1A3A2A] hover:bg-[#1A3A2A] hover:text-white transition-colors absolute -right-4 top-[36%] -translate-y-1/2 z-10 cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}

export function HomePage({
  onGoShop,
  onSelectCategory,
  onSelectProduct,
  onAddToCart,
  onGoAbout,
  onOpenOrders,
}: HomePageProps) {
  const { products, categories, cart, updateCartQuantity } = useStore();
  const [heroImgError, setHeroImgError] = useState(false);

  const activeProducts = useMemo(() => products.filter((p) => p.isActive), [products]);

  const categoryShelves = useMemo(() => {
    const orderedCategories: string[] = [];
    const seen = new Set<string>();

    for (const cat of categories) {
      const normalized = cat.trim().toLowerCase();
      if (normalized && !seen.has(normalized)) {
        seen.add(normalized);
        orderedCategories.push(cat);
      }
    }

    for (const product of activeProducts) {
      const normalized = (product.category || '').trim().toLowerCase();
      if (normalized && !seen.has(normalized)) {
        seen.add(normalized);
        orderedCategories.push(product.category);
      }
    }

    return orderedCategories
      .map((cat) => ({
        category: cat,
        items: activeProducts.filter(
          (p) => (p.category || '').trim().toLowerCase() === cat.trim().toLowerCase()
        ),
      }))
      .filter((shelf) => shelf.items.length > 0);
  }, [categories, activeProducts]);

  return (
    <div>
      {/* 1. Split-Screen Hero */}
      <section id="home" className="max-w-[1200px] mx-auto px-6 py-10 md:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <div className="lg:col-span-5 flex flex-col justify-center space-y-6">
            <p className="text-xs font-medium tracking-wide text-[#556157]">
              Bliss – Naturally Inspired Living
            </p>

            <h1 className="font-['Poppins',sans-serif] text-3xl md:text-[2.35rem] font-semibold text-[#161D18] leading-[1.2] tracking-[-0.015em] text-balance">
              Discover the Goodness of Nature for Everyday Wellness
            </h1>

            <p className="text-base text-[#4A554D] leading-relaxed max-w-lg">
              Welcome to Bliss, your destination for carefully selected organic, herbal and
              Ayurvedic products. Inspired by nature and traditional wisdom, we bring together
              quality products from trusted brands to complement your everyday wellness journey.
              <span className="block mt-3">
                At Bliss, we believe that healthier living begins with mindful choices. Discover
                natural goodness, embrace a balanced lifestyle and make wellness a part of your
                everyday life.
              </span>
            </p>

            <div className="flex flex-wrap items-center gap-4 sm:gap-5 pt-1">
              <a
                href={getViewPath('shop')}
                onClick={(e) => {
                  if (isModifiedLinkClick(e)) return;
                  e.preventDefault();
                  onGoShop();
                }}
                className="inline-flex items-center justify-center gap-2 px-5 sm:px-6 py-3 text-sm font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] transition-colors text-center cursor-pointer"
              >
                <span>Explore our Products</span>
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>

              <a
                href={getViewPath('orders')}
                onClick={(e) => {
                  if (isModifiedLinkClick(e)) return;
                  e.preventDefault();
                  onOpenOrders();
                }}
                className="text-sm font-medium text-[#4A554D] hover:text-[#1A3A2A] underline underline-offset-4 decoration-[#C5CEC4] hover:decoration-[#1A3A2A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                My Orders
              </a>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="w-full h-full min-h-[280px] lg:min-h-[430px] rounded-xl overflow-hidden bg-[#F2F4F0] border border-[#E1E5DD]">
              {heroImgError ? (
                <div className="w-full h-full flex items-center justify-center p-10 text-center">
                  <p className="font-serif text-xl text-[#1A3A2A]">
                    Bliss — Naturally Inspired Living
                  </p>
                </div>
              ) : (
                <img
                  src={HERO_IMAGE}
                  alt="Bliss Ashwagandha Capsules bottle with fresh ashwagandha roots, blossoms, and herbal powder"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgError(true)}
                  className="w-full h-full lg:h-full object-cover"
                />
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 2. Shop By Categories (Each Category Row Displays Its Own Products) */}
      {categoryShelves.length > 0 && (
        <section className="bg-[#F4F7F1] border-t border-[#E1E5DD] py-14">
          <div className="max-w-[1200px] mx-auto px-6 space-y-10">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div>
                <h2 className="font-['Poppins',sans-serif] text-2xl md:text-3xl font-semibold text-[#161D18]">
                  Shop By Categories
                </h2>
                <p className="mt-1.5 text-sm text-[#4A554D]">
                  Explore products organized by category for your everyday wellness and lifestyle.
                </p>
              </div>
              <a
                href={getViewPath('shop')}
                onClick={(e) => {
                  if (isModifiedLinkClick(e)) return;
                  e.preventDefault();
                  onGoShop();
                }}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1A3A2A] hover:underline underline-offset-4 cursor-pointer self-start md:self-auto shrink-0 whitespace-nowrap"
              >
                <span>View All Products</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </a>
            </div>

            <div className="space-y-10">
              {categoryShelves.map((shelf) => (
                <CategoryProductShelf
                  key={shelf.category}
                  category={shelf.category}
                  items={shelf.items}
                  allProducts={products}
                  cart={cart}
                  onSelectCategory={onSelectCategory}
                  onSelectProduct={onSelectProduct}
                  onAddToCart={onAddToCart}
                  updateCartQuantity={updateCartQuantity}
                />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 3. Everyday Wellness Pillars */}
      <section className="bg-white border-t border-[#E1E5DD] py-14">
        <div className="max-w-[1200px] mx-auto px-6 space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="max-w-2xl">
              <h2 className="font-['Poppins',sans-serif] text-2xl font-semibold text-[#161D18]">
                Rooted in Nature. Inspired by Wellness.
              </h2>
              <p className="mt-2 text-sm text-[#4A554D] leading-relaxed">
                Thoughtfully curated organic, herbal, and Ayurvedic essentials from trusted brands,
                delivered to your doorstep across India.
              </p>
            </div>

            <a
              href={getViewPath('about')}
              onClick={(e) => {
                if (isModifiedLinkClick(e)) return;
                e.preventDefault();
                onGoAbout();
              }}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1A3A2A] hover:underline underline-offset-4 cursor-pointer self-start md:self-auto shrink-0"
            >
              <span>Read Our Story</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </a>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-[#FAFBF9] border border-[#E1E5DD] rounded-xl p-6 space-y-2">
              <p className="font-['Poppins',sans-serif] text-base font-semibold text-[#161D18]">
                01. Curated Organic &amp; Herbal Range
              </p>
              <p className="text-sm text-[#4A554D] leading-relaxed">
                Every item is selected for authenticity, traditional Ayurvedic heritage, and clear,
                honest product details.
              </p>
            </div>
            <div className="bg-[#FAFBF9] border border-[#E1E5DD] rounded-xl p-6 space-y-2">
              <p className="font-['Poppins',sans-serif] text-base font-semibold text-[#161D18]">
                02. Trusted Brands &amp; Fair Pricing
              </p>
              <p className="text-sm text-[#4A554D] leading-relaxed">
                We partner with reliable suppliers so natural everyday wellness stays accessible and
                reasonably priced for every household.
              </p>
            </div>
            <div className="bg-[#FAFBF9] border border-[#E1E5DD] rounded-xl p-6 space-y-2">
              <p className="font-['Poppins',sans-serif] text-base font-semibold text-[#161D18]">
                03. Transparent Checkout &amp; Delivery
              </p>
              <p className="text-sm text-[#4A554D] leading-relaxed">
                Every order includes verified online payment confirmation, an instant order invoice,
                and shipment tracking across serviceable Indian locations.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
