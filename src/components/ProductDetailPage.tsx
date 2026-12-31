import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Truck,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  getProductPath,
  getViewPath,
  isModifiedLinkClick,
} from '../lib/routes';
import {
  formatCurrency,
  getMaxAddableQuantity,
  getProductImageList,
  getUnavailableStockLabel,
  isProductAvailable,
  PRODUCT_DESCRIPTION_SECTIONS,
  type Product,
} from '../shared/catalog';
import { ProductVisual } from './ProductVisual';

interface ProductDetailPageProps {
  product: Product | null;
  loading: boolean;
  onGoHome: () => void;
  onGoShop: (category?: string, subcategory?: string) => void;
  onSelectProduct: (product: Product) => void;
  onAddToCart: (product: Product, qty: number) => void;
  onOpenCart: () => void;
}

function renderSectionContent(content: string) {
  const lines = content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length > 1) {
    return (
      <ul className="space-y-2.5 text-sm text-[#39423B] leading-relaxed">
        {lines.map((line, idx) => (
          <li key={idx} className="flex items-start gap-2.5">
            <Check
              className="w-4 h-4 text-[#1A3A2A] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>{line}</span>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <p className="text-sm text-[#39423B] leading-relaxed whitespace-pre-line">
      {content}
    </p>
  );
}

export function ProductDetailPage({
  product,
  loading,
  onGoHome,
  onGoShop,
  onSelectProduct,
  onAddToCart,
  onOpenCart,
}: ProductDetailPageProps) {
  const { products, cart, updateCartQuantity } = useStore();
  const [quantity, setQuantity] = useState(1);
  const [activeImageIndex, setActiveImageIndex] = useState(0);

  useEffect(() => {
    setQuantity(1);
    setActiveImageIndex(0);
  }, [product?.id]);

  const galleryImages = useMemo(() => {
    if (!product) return [];
    return getProductImageList(product);
  }, [product]);

  const populatedSections = useMemo(() => {
    if (!product) return [];
    return PRODUCT_DESCRIPTION_SECTIONS.map((sec) => ({
      ...sec,
      content: (product[sec.key] || '').trim(),
    })).filter((sec) => sec.content.length > 0);
  }, [product]);

  const relatedProducts = useMemo(() => {
    if (!product) return [];
    const activeOthers = products.filter((p) => p.isActive && p.id !== product.id);
    const sameCategory = activeOthers.filter((p) => p.category === product.category);
    const otherCategories = activeOthers.filter((p) => p.category !== product.category);
    return [...sameCategory, ...otherCategories].slice(0, 4);
  }, [products, product]);

  if (loading && !product) {
    return (
      <section className="max-w-[1200px] mx-auto px-6 py-10 md:py-14">
        <div className="h-4 w-52 bg-[#E1E5DD] rounded animate-pulse mb-8" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12">
          <div className="lg:col-span-6 aspect-[4/3] bg-white border border-[#E1E5DD] rounded-xl animate-pulse" />
          <div className="lg:col-span-6 space-y-5 animate-pulse">
            <div className="h-3 w-40 bg-[#E1E5DD] rounded" />
            <div className="h-9 w-72 bg-[#E1E5DD] rounded" />
            <div className="h-7 w-32 bg-[#E1E5DD] rounded" />
            <div className="h-24 w-full bg-[#F2F4F0] rounded-xl" />
            <div className="h-12 w-full bg-[#E1E5DD] rounded-lg" />
          </div>
        </div>
      </section>
    );
  }

  if (!product) {
    return (
      <section className="max-w-[1200px] mx-auto px-6 py-16 md:py-24">
        <div className="max-w-lg mx-auto bg-white border border-[#E1E5DD] rounded-xl p-10 text-center space-y-4">
          <h1 className="font-serif text-2xl font-semibold text-[#161D18]">
            Product Not Found
          </h1>
          <p className="text-sm text-[#556157] leading-relaxed">
            The product link you opened may have moved or is no longer active in our catalog.
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            <a
              href={getViewPath('shop')}
              onClick={(e) => {
                if (isModifiedLinkClick(e)) return;
                e.preventDefault();
                onGoShop('All');
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Browse All Products</span>
            </a>
            <a
              href={getViewPath('home')}
              onClick={(e) => {
                if (isModifiedLinkClick(e)) return;
                e.preventDefault();
                onGoHome();
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium text-[#161D18] border border-[#D4DBD1] rounded-lg hover:bg-[#F2F4F0] transition-colors"
            >
              <span>Go to Home</span>
            </a>
          </div>
        </div>
      </section>
    );
  }

  const available = isProductAvailable(product);
  const maxAddable = Math.max(1, getMaxAddableQuantity(product));
  const qtyInBag = cart.find((item) => item.product.id === product.id)?.quantity ?? 0;

  const longDescriptionSection = populatedSections.find(
    (s) => s.key === 'longDescription'
  );
  const detailCards = populatedSections.filter((s) => s.key !== 'longDescription');
  const trimmedShortDesc = product.description.trim();
  const showOverviewBlock =
    trimmedShortDesc.length > 0 &&
    trimmedShortDesc.toLowerCase() !==
      (longDescriptionSection?.content || '').trim().toLowerCase();

  return (
    <div className="bg-[#FAFBF9]">
      {/* Breadcrumb & Primary Product Section */}
      <section className="max-w-[1200px] mx-auto px-6 py-8 md:py-12">
        <nav
          aria-label="Breadcrumb"
          className="flex flex-wrap items-center justify-between gap-4 pb-6 mb-8 border-b border-[#E1E5DD] text-xs text-[#556157]"
        >
          <ol className="flex flex-wrap items-center gap-2">
            <li>
              <a
                href={getViewPath('home')}
                onClick={(e) => {
                  if (isModifiedLinkClick(e)) return;
                  e.preventDefault();
                  onGoHome();
                }}
                className="hover:text-[#1A3A2A] hover:underline underline-offset-4"
              >
                Home
              </a>
            </li>
            <li aria-hidden="true">/</li>
            <li>
              <a
                href={getViewPath('shop')}
                onClick={(e) => {
                  if (isModifiedLinkClick(e)) return;
                  e.preventDefault();
                  onGoShop('All');
                }}
                className="hover:text-[#1A3A2A] hover:underline underline-offset-4"
              >
                Shop
              </a>
            </li>
            {product.category && (
              <>
                <li aria-hidden="true">/</li>
                <li>
                  <a
                    href={getViewPath('shop', { category: product.category })}
                    onClick={(e) => {
                      if (isModifiedLinkClick(e)) return;
                      e.preventDefault();
                      onGoShop(product.category, '');
                    }}
                    className="hover:text-[#1A3A2A] hover:underline underline-offset-4"
                  >
                    {product.category}
                  </a>
                </li>
              </>
            )}
            {product.subcategory && (
              <>
                <li aria-hidden="true">/</li>
                <li>
                  <a
                    href={getViewPath('shop', {
                      category: product.category,
                      subcategory: product.subcategory,
                    })}
                    onClick={(e) => {
                      if (isModifiedLinkClick(e)) return;
                      e.preventDefault();
                      onGoShop(product.category, product.subcategory);
                    }}
                    className="hover:text-[#1A3A2A] hover:underline underline-offset-4"
                  >
                    {product.subcategory}
                  </a>
                </li>
              </>
            )}
            <li aria-hidden="true">/</li>
            <li className="text-[#161D18] font-medium" aria-current="page">
              {product.name}
            </li>
          </ol>

          <a
            href={getViewPath('shop')}
            onClick={(e) => {
              if (isModifiedLinkClick(e)) return;
              e.preventDefault();
              onGoShop('All');
            }}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1A3A2A] hover:underline underline-offset-4 shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back to Shop</span>
          </a>
        </nav>

        {/* Contiguous Gallery (Static/Sticky) + Scrolling Product Content */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-12 items-start">
          {/* Left/Top Gallery (Stays Static While Content Scrolls on Mobile & Desktop) */}
          {(() => {
            const safeIndex =
              galleryImages.length > 0
                ? Math.min(activeImageIndex, galleryImages.length - 1)
                : 0;
            const activeImageUrl = galleryImages[safeIndex] || product.imageUrl;
            const hasMultipleImages = galleryImages.length > 1;
            const showPrevImage = () =>
              setActiveImageIndex((prev) =>
                prev <= 0 ? galleryImages.length - 1 : prev - 1
              );
            const showNextImage = () =>
              setActiveImageIndex((prev) =>
                prev >= galleryImages.length - 1 ? 0 : prev + 1
              );

            return (
              <div className="sticky top-[6.5rem] sm:top-[7.5rem] md:top-20 lg:top-24 z-10 self-start lg:col-span-6 -mx-6 px-6 py-2.5 lg:mx-0 lg:px-0 lg:py-0 bg-[#FAFBF9]/95 backdrop-blur-sm lg:bg-transparent lg:backdrop-blur-none border-b border-[#E1E5DD] lg:border-b-0">
                <div className="relative h-[220px] sm:h-[260px] lg:h-auto lg:aspect-[4/3] w-full bg-white border border-[#E1E5DD] rounded-xl overflow-hidden shadow-xs">
                  <ProductVisual
                    imageUrl={activeImageUrl}
                    name={
                      hasMultipleImages
                        ? `${product.name} (image ${safeIndex + 1} of ${galleryImages.length})`
                        : product.name
                    }
                    unitLabel={product.unitLabel}
                  />

                  {hasMultipleImages && (
                    <>
                      <button
                        type="button"
                        onClick={showPrevImage}
                        aria-label="Previous product image"
                        className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/92 hover:bg-white border border-[#DCE4D8] text-[#161D18] shadow-sm flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={showNextImage}
                        aria-label="Next product image"
                        className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/92 hover:bg-white border border-[#DCE4D8] text-[#161D18] shadow-sm flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <span
                        aria-hidden="true"
                        className="absolute bottom-3 right-3 px-2 py-0.5 rounded-md bg-[#161D18]/75 text-white text-[11px] font-mono tabular-nums"
                      >
                        {safeIndex + 1} / {galleryImages.length}
                      </span>
                    </>
                  )}
                </div>

                {hasMultipleImages && (
                  <div
                    role="group"
                    aria-label="Product image gallery thumbnails"
                    className="mt-2.5 lg:mt-3 grid grid-cols-4 gap-2 sm:gap-2.5"
                  >
                    {galleryImages.map((imgUrl, idx) => {
                      const isSelected = idx === safeIndex;
                      return (
                        <button
                          key={`${imgUrl}-${idx}`}
                          type="button"
                          onClick={() => setActiveImageIndex(idx)}
                          aria-label={`View image ${idx + 1} of ${galleryImages.length}`}
                          aria-current={isSelected ? 'true' : undefined}
                          className={`relative aspect-[4/3] bg-white rounded-lg overflow-hidden transition-all cursor-pointer ${
                            isSelected
                              ? 'border-2 border-[#1A3A2A] ring-2 ring-[#1A3A2A]/15'
                              : 'border border-[#E1E5DD] hover:border-[#9EB0A2] opacity-85 hover:opacity-100'
                          }`}
                        >
                          <ProductVisual
                            imageUrl={imgUrl}
                            name={`${product.name} thumbnail ${idx + 1}`}
                            unitLabel={product.unitLabel}
                          />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Right/Bottom Content & Purchase Column (Scrolls Alongside/Under Image) */}
          <div className="lg:col-span-6 space-y-6 relative z-0">
            <div className="space-y-3">
              <p className="text-xs font-medium tracking-wide uppercase text-[#556157]">
                {[product.category, product.subcategory, product.origin]
                  .filter(Boolean)
                  .join(' · ')}
              </p>

              <h1 className="font-serif text-3xl md:text-4xl font-semibold text-[#161D18] leading-tight">
                {product.name}
              </h1>

              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 pt-1">
                <span className="font-mono text-2xl font-semibold text-[#1A3A2A] tabular-nums">
                  {formatCurrency(product.price, 'INR')}
                </span>
                <span className="text-xs text-[#556157]">{product.unitLabel}</span>
              </div>
            </div>

            {showOverviewBlock && (
              <p className="text-sm text-[#39423B] leading-relaxed border-t border-[#E1E5DD] pt-5">
                {trimmedShortDesc}
              </p>
            )}

            {/* Purchase Actions */}
            {(() => {
              const isInCart = qtyInBag > 0;
              const displayQty = isInCart ? qtyInBag : quantity;

              return (
                <div className="bg-white border border-[#E1E5DD] rounded-xl p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                    <div className="inline-flex items-center justify-between sm:justify-start border border-[#D4DBD1] rounded-lg bg-[#FAFBF9]">
                      <button
                        type="button"
                        disabled={!isInCart && quantity <= 1}
                        onClick={() => {
                          if (isInCart) {
                            updateCartQuantity(product.id, qtyInBag - 1);
                            if (qtyInBag <= 1) {
                              setQuantity(1);
                            }
                          } else {
                            setQuantity((q) => Math.max(1, q - 1));
                          }
                        }}
                        className="p-3 text-[#4A554D] hover:text-[#161D18] disabled:opacity-40 cursor-pointer"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="px-4 text-sm font-mono font-semibold tabular-nums text-[#161D18] min-w-[2.5rem] text-center">
                        {displayQty}
                      </span>
                      <button
                        type="button"
                        disabled={!available || displayQty >= maxAddable}
                        onClick={() => {
                          if (isInCart) {
                            updateCartQuantity(product.id, qtyInBag + 1);
                          } else {
                            setQuantity((q) => Math.min(maxAddable, q + 1));
                          }
                        }}
                        className="p-3 text-[#4A554D] hover:text-[#161D18] disabled:opacity-40 cursor-pointer"
                        aria-label="Increase quantity"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>

                    {isInCart ? (
                      <div
                        role="status"
                        aria-live="polite"
                        className="flex-1 inline-flex items-center justify-center gap-2 py-3 px-6 text-sm font-semibold text-[#1A3A2A] bg-[#F2F6F3] border border-[#C7D2C5] rounded-lg select-none"
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>Added to Cart</span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={!available}
                        onClick={() => onAddToCart(product, quantity)}
                        className="flex-1 inline-flex items-center justify-center gap-2 py-3 px-6 text-sm font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 transition-colors cursor-pointer"
                      >
                        <ShoppingBag className="w-4 h-4" aria-hidden="true" />
                        <span>{available ? 'Add to Bag' : getUnavailableStockLabel(product)}</span>
                      </button>
                    )}
                  </div>

                  {isInCart && (
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#EDF1EA] text-xs">
                      <span className="inline-flex items-center gap-1.5 font-medium text-[#1A3A2A]">
                        <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>
                          {qtyInBag} {qtyInBag === 1 ? 'unit' : 'units'} in your shopping bag
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={onOpenCart}
                        className="font-semibold text-[#1A3A2A] hover:underline underline-offset-4 cursor-pointer"
                      >
                        Open Bag &amp; Checkout
                      </button>
                    </div>
                  )}

              <div className="pt-2 border-t border-[#EDF1EA] grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-[#556157]">
                <div className="flex items-center gap-2">
                  <Truck className="w-3.5 h-3.5 text-[#1A3A2A] shrink-0" aria-hidden="true" />
                  <span>Free delivery on orders ₹999+ across India</span>
                </div>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#1A3A2A] shrink-0" aria-hidden="true" />
                  <span>Verified online payment &amp; GST invoice</span>
                </div>
              </div>
                </div>
              );
            })()}

            {/* Complete Product Information (Scrolls Alongside Sticky Image) */}
            <div className="pt-4 border-t border-[#E1E5DD] space-y-5">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-[#556157]">
                  Complete Product Information
                </p>
                <h2 className="mt-1 font-['Poppins',sans-serif] text-xl font-semibold text-[#161D18]">
                  Everything About {product.name}
                </h2>
              </div>

              {populatedSections.length > 0 ? (
                <div className="space-y-4">
                  {longDescriptionSection && (
                    <article className="bg-white border border-[#E1E5DD] rounded-xl p-5 md:p-6 space-y-2.5">
                      <h3 className="font-['Poppins',sans-serif] text-base font-semibold text-[#161D18] pb-2 border-b border-[#EDF1EA]">
                        {longDescriptionSection.label}
                      </h3>
                      {renderSectionContent(longDescriptionSection.content)}
                    </article>
                  )}

                  {detailCards.map((sec) => (
                    <article
                      key={sec.key}
                      className="bg-white border border-[#E1E5DD] rounded-xl p-5 md:p-6 space-y-2.5"
                    >
                      <h3 className="font-['Poppins',sans-serif] text-base font-semibold text-[#161D18] pb-2 border-b border-[#EDF1EA]">
                        {sec.label}
                      </h3>
                      {renderSectionContent(sec.content)}
                    </article>
                  ))}
                </div>
              ) : (
                <article className="bg-white border border-[#E1E5DD] rounded-xl p-5 md:p-6">
                  <p className="text-sm text-[#39423B] leading-relaxed whitespace-pre-line">
                    {product.description}
                  </p>
                </article>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Related Products */}
      {relatedProducts.length > 0 && (
        <section className="bg-[#F4F7F1] border-t border-[#E1E5DD] py-12 md:py-14">
          <div className="max-w-[1200px] mx-auto px-6 space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <h2 className="font-['Poppins',sans-serif] text-2xl font-semibold text-[#161D18]">
                  Explore More Natural Wellness
                </h2>
                <p className="mt-1 text-sm text-[#4A554D]">
                  Other organic and Ayurvedic essentials from our curated collection.
                </p>
              </div>
              <a
                href={getViewPath('shop')}
                onClick={(e) => {
                  if (isModifiedLinkClick(e)) return;
                  e.preventDefault();
                  onGoShop('All');
                }}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1A3A2A] hover:underline underline-offset-4 shrink-0"
              >
                <span>View Full Catalog</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </a>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {relatedProducts.map((rel) => {
                const relQty = cart.find((c) => c.product.id === rel.id)?.quantity ?? 0;
                const relAvailable = isProductAvailable(rel);
                const relMax = getMaxAddableQuantity(rel);
                const relHref = getProductPath(rel, products);

                return (
                  <article
                    key={rel.id}
                    className="group bg-white border border-[#DCE4D8] rounded-xl overflow-hidden flex flex-col justify-between transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
                  >
                    <div>
                      <a
                        href={relHref}
                        onClick={(e) => {
                          if (isModifiedLinkClick(e)) return;
                          e.preventDefault();
                          onSelectProduct(rel);
                        }}
                        className="block w-full aspect-[4/3] bg-white border-b border-[#EDF1EA] overflow-hidden"
                      >
                        <ProductVisual
                          imageUrl={rel.imageUrl}
                          name={rel.name}
                          unitLabel={rel.unitLabel}
                          className="transition-transform duration-300 group-hover:scale-[1.02]"
                        />
                      </a>

                      <div className="p-4 space-y-1.5">
                        <p className="text-[11px] font-medium text-[#556157] truncate">
                          {rel.category} <span aria-hidden="true">·</span> {rel.unitLabel}
                        </p>
                        <a
                          href={relHref}
                          onClick={(e) => {
                            if (isModifiedLinkClick(e)) return;
                            e.preventDefault();
                            onSelectProduct(rel);
                          }}
                          className="block"
                        >
                          <h3 className="font-['Poppins',sans-serif] text-[15px] font-semibold text-[#161D18] group-hover:text-[#1A3A2A] transition-colors leading-snug">
                            {rel.name}
                          </h3>
                        </a>
                      </div>
                    </div>

                    <div className="px-4 py-3.5 border-t border-[#EDF1EA] flex items-center justify-between gap-2.5">
                      <span className="font-mono text-sm font-semibold text-[#161D18] tabular-nums">
                        {formatCurrency(rel.price, 'INR')}
                      </span>

                      {relQty > 0 ? (
                        <div className="inline-flex items-center rounded-lg bg-[#1A3A2A] text-white shrink-0">
                          <button
                            type="button"
                            onClick={() => updateCartQuantity(rel.id, relQty - 1)}
                            aria-label={`Decrease ${rel.name} quantity`}
                            className="px-2.5 py-2 hover:bg-[#132B1F] rounded-l-lg transition-colors cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <span className="px-2 text-xs font-mono font-semibold tabular-nums min-w-[1.5rem] text-center">
                            {relQty}
                          </span>
                          <button
                            type="button"
                            disabled={relQty >= relMax}
                            onClick={() => updateCartQuantity(rel.id, relQty + 1)}
                            aria-label={`Increase ${rel.name} quantity`}
                            className="px-2.5 py-2 hover:bg-[#132B1F] disabled:opacity-45 rounded-r-lg transition-colors cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={!relAvailable}
                          onClick={() => onAddToCart(rel, 1)}
                          className="px-3.5 py-2 text-xs font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {relAvailable ? 'Add to Bag' : getUnavailableStockLabel(rel)}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
