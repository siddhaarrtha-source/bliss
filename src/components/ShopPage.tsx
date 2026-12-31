import { useMemo, useState } from 'react';
import { Minus, Plus, Search } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { getProductPath, getViewPath, isModifiedLinkClick } from '../lib/routes';
import {
  formatCurrency,
  getMaxAddableQuantity,
  getUnavailableStockLabel,
  isProductAvailable,
  type Product,
} from '../shared/catalog';
import { ProductVisual } from './ProductVisual';

interface ShopPageProps {
  selectedCategory: string;
  selectedSubcategory: string;
  onSelectCategory: (category: string) => void;
  onSelectSubcategory: (subcategory: string) => void;
  onSelectProduct: (product: Product) => void;
  onAddToCart: (product: Product) => void;
  onGoAbout: () => void;
  onOpenAdmin: () => void;
}

export function ShopPage({
  selectedCategory,
  selectedSubcategory,
  onSelectCategory,
  onSelectSubcategory,
  onSelectProduct,
  onAddToCart,
  onGoAbout,
  onOpenAdmin,
}: ShopPageProps) {
  const {
    products,
    categories,
    subcategories,
    productsLoading,
    isAdmin,
    cart,
    updateCartQuantity,
  } = useStore();
  const [searchQuery, setSearchQuery] = useState('');

  const activeProducts = useMemo(() => products.filter((p) => p.isActive), [products]);

  const activeCategorySubcategories = useMemo(() => {
    if (!selectedCategory || selectedCategory === 'All') return [];
    return subcategories[selectedCategory] || [];
  }, [selectedCategory, subcategories]);

  const visibleProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeProducts.filter((p) => {
      if (
        selectedCategory !== 'All' &&
        p.category.toLowerCase() !== selectedCategory.toLowerCase()
      ) {
        return false;
      }
      if (
        selectedSubcategory &&
        (p.subcategory || '').toLowerCase() !== selectedSubcategory.toLowerCase()
      ) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (p.subcategory || '').toLowerCase().includes(q) ||
        p.origin.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        (p.longDescription || '').toLowerCase().includes(q) ||
        (p.keyBenefits || '').toLowerCase().includes(q) ||
        (p.whyChoose || '').toLowerCase().includes(q) ||
        (p.howToUse || '').toLowerCase().includes(q) ||
        (p.productDetails || '').toLowerCase().includes(q)
      );
    });
  }, [activeProducts, selectedCategory, selectedSubcategory, searchQuery]);

  return (
    <section className="max-w-[1200px] mx-auto px-6 py-12 md:py-16">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 border-b border-[#E1E5DD] mb-8">
        <div>
          <p className="text-xs font-medium tracking-wide text-[#556157] mb-1.5">
            Bliss Wellness Store
          </p>
          <h1 className="font-serif text-3xl md:text-4xl font-semibold text-[#161D18]">
            Shop Organic, Herbal, Spiritual Books and Meditation Accessories
          </h1>
          <p className="mt-2 text-sm text-[#556157] max-w-xl">
            Browse carefully selected natural essentials with transparent details, verified online
            checkout, and doorstep delivery across India.
          </p>
        </div>

        <div className="relative w-full lg:w-72">
          <Search
            className="w-4 h-4 text-[#6B766C] absolute left-3.5 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search products..."
            className="w-full pl-9 pr-3.5 py-2 text-sm bg-white border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
          />
        </div>
      </div>

      {/* Category Filter Tabs */}
      {categories.length > 0 && (
      <div className="space-y-3 mb-8">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {['All', ...categories].map((cat) => (
            <a
              key={cat}
              href={getViewPath('shop', { category: cat })}
              onClick={(e) => {
                if (isModifiedLinkClick(e)) return;
                e.preventDefault();
                onSelectCategory(cat);
              }}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedCategory.toLowerCase() === cat.toLowerCase()
                  ? 'bg-[#1A3A2A] text-white'
                  : 'bg-[#F2F4F0] text-[#4A554D] hover:text-[#161D18]'
              }`}
            >
              {cat}
            </a>
          ))}
        </div>

        {/* Subcategory Filter Row (shown when active category has subcategories) */}
        {activeCategorySubcategories.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pl-1">
            <span className="text-[11px] font-medium text-[#556157] mr-1 shrink-0">
              Subcategory:
            </span>
            <a
              href={getViewPath('shop', { category: selectedCategory })}
              onClick={(e) => {
                if (isModifiedLinkClick(e)) return;
                e.preventDefault();
                onSelectSubcategory('');
              }}
              className={`px-3 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                !selectedSubcategory
                  ? 'border-[#1A3A2A] bg-[#F2F6F3] text-[#1A3A2A]'
                  : 'border-[#E1E5DD] bg-white text-[#4A554D] hover:text-[#161D18]'
              }`}
            >
              All {selectedCategory}
            </a>
            {activeCategorySubcategories.map((sub) => (
              <a
                key={sub}
                href={getViewPath('shop', {
                  category: selectedCategory,
                  subcategory: sub,
                })}
                onClick={(e) => {
                  if (isModifiedLinkClick(e)) return;
                  e.preventDefault();
                  onSelectSubcategory(sub);
                }}
                className={`px-3 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedSubcategory.toLowerCase() === sub.toLowerCase()
                    ? 'border-[#1A3A2A] bg-[#F2F6F3] text-[#1A3A2A]'
                    : 'border-[#E1E5DD] bg-white text-[#4A554D] hover:text-[#161D18]'
                }`}
              >
                {sub}
              </a>
            ))}
          </div>
        )}
      </div>
      )}

      {productsLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="bg-white border border-[#E1E5DD] rounded-xl overflow-hidden animate-pulse"
            >
              <div className="aspect-[4/3] bg-[#F2F4F0]" />
              <div className="p-5 space-y-3">
                <div className="h-3 w-28 bg-[#E1E5DD] rounded" />
                <div className="h-5 w-48 bg-[#E1E5DD] rounded" />
                <div className="h-4 w-20 bg-[#E1E5DD] rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : activeProducts.length === 0 ? (
        <div className="bg-white border border-[#E1E5DD] rounded-xl p-12 md:p-16 text-center space-y-4">
          <h2 className="font-serif text-2xl font-semibold text-[#161D18]">
            Collection Coming Soon
          </h2>
          <p className="text-sm text-[#556157] max-w-md mx-auto leading-relaxed">
            Our curated organic, herbal, and Ayurvedic products are currently being added to the
            store. Please check back shortly or explore our story.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
            <a
              href={getViewPath('about')}
              onClick={(e) => {
                if (isModifiedLinkClick(e)) return;
                e.preventDefault();
                onGoAbout();
              }}
              className="px-5 py-2.5 text-xs font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] transition-colors cursor-pointer"
            >
              About Bliss
            </a>
            {isAdmin && (
              <a
                href={getViewPath('admin')}
                onClick={(e) => {
                  if (isModifiedLinkClick(e)) return;
                  e.preventDefault();
                  onOpenAdmin();
                }}
                className="px-5 py-2.5 text-xs font-medium text-[#1A3A2A] border border-[#C7D2C5] rounded-lg hover:bg-[#F2F6F3] transition-colors cursor-pointer"
              >
                Add Products in Admin Dashboard
              </a>
            )}
          </div>
        </div>
      ) : visibleProducts.length === 0 ? (
        <div className="bg-white border border-[#E1E5DD] rounded-xl p-12 text-center space-y-2">
          <p className="font-serif text-lg text-[#161D18]">No products match your filter</p>
          <button
            type="button"
            onClick={() => {
              onSelectCategory('All');
              onSelectSubcategory('');
              setSearchQuery('');
            }}
            className="text-sm font-medium text-[#1A3A2A] underline cursor-pointer"
          >
            Reset catalog filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
          {visibleProducts.map((product) => {
            const qtyInBag = cart.find((c) => c.product.id === product.id)?.quantity ?? 0;
            const productHref = getProductPath(product, products);

            return (
              <article
                key={product.id}
                className="group bg-white border border-[#E1E5DD] rounded-xl overflow-hidden flex flex-col justify-between transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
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
                      className="transition-transform duration-300 group-hover:scale-[1.02]"
                    />
                  </a>

                  <div className="p-5 space-y-2">
                    <p className="text-xs text-[#556157]">
                      {[product.category, product.subcategory, product.origin]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    <a
                      href={productHref}
                      onClick={(e) => {
                        if (isModifiedLinkClick(e)) return;
                        e.preventDefault();
                        onSelectProduct(product);
                      }}
                      className="text-left block cursor-pointer"
                    >
                      <h2 className="font-serif text-lg font-semibold text-[#161D18] group-hover:text-[#1A3A2A] transition-colors leading-snug">
                        {product.name}
                      </h2>
                    </a>
                    <p className="text-xs text-[#556157]">{product.unitLabel}</p>
                  </div>
                </div>

                <div className="px-5 pb-5 pt-3 border-t border-[#F0F2EE] flex items-center justify-between gap-3">
                  <span className="font-mono text-base font-semibold text-[#161D18] tabular-nums">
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
                      <span className="px-2.5 text-xs font-mono font-semibold tabular-nums min-w-[1.75rem] text-center">
                        {qtyInBag}
                      </span>
                      <button
                        type="button"
                        disabled={qtyInBag >= getMaxAddableQuantity(product)}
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
                      disabled={!isProductAvailable(product)}
                      onClick={() => onAddToCart(product)}
                      className="px-4 py-2 text-xs font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {isProductAvailable(product) ? 'Add to Bag' : getUnavailableStockLabel(product)}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
