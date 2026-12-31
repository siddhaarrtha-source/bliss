import { useEffect, useMemo, useState } from 'react';
import { Check, Minus, Plus, X } from 'lucide-react';
import {
  formatCurrency,
  getMaxAddableQuantity,
  getUnavailableStockLabel,
  isProductAvailable,
  PRODUCT_DESCRIPTION_SECTIONS,
  type Product,
  type ProductDescriptionSectionKey,
} from '../shared/catalog';
import { ProductVisual } from './ProductVisual';

interface ProductDetailModalProps {
  product: Product | null;
  onClose: () => void;
  onAddToCart: (product: Product, qty: number) => void;
}

export function ProductDetailModal({ product, onClose, onAddToCart }: ProductDetailModalProps) {
  const [quantity, setQuantity] = useState(1);

  const availableSections = useMemo(() => {
    if (!product) return [];
    return PRODUCT_DESCRIPTION_SECTIONS.map((sec) => ({
      ...sec,
      content: (product[sec.key] || '').trim(),
    })).filter((sec) => sec.content.length > 0);
  }, [product]);

  const [activeSection, setActiveSection] =
    useState<ProductDescriptionSectionKey>('longDescription');

  useEffect(() => {
    setQuantity(1);
    if (availableSections.length > 0) {
      setActiveSection(availableSections[0].key);
    } else {
      setActiveSection('longDescription');
    }
  }, [product?.id, availableSections]);

  if (!product) return null;

  const currentSection =
    availableSections.find((sec) => sec.key === activeSection) || availableSections[0] || null;

  const currentLines = currentSection
    ? currentSection.content
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
    : [];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-[#FAFBF9] border border-[#E1E5DD] rounded-xl max-w-4xl w-full max-h-[90vh] overflow-hidden shadow-lg grid grid-cols-1 md:grid-cols-2"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="aspect-[4/3] md:aspect-auto md:min-h-[420px] bg-white md:border-r md:border-[#E1E5DD]">
          <ProductVisual
            imageUrl={product.imageUrl}
            name={product.name}
            unitLabel={product.unitLabel}
          />
        </div>

        <div className="p-6 md:p-8 flex flex-col justify-between gap-6 max-h-[90vh] overflow-y-auto">
          <div>
            <div className="flex items-start justify-between gap-4">
              <p className="text-xs text-[#556157]">
                {product.category} <span aria-hidden="true">·</span> {product.origin}
              </p>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close product details"
                className="p-1.5 text-[#556157] hover:text-[#161D18] rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <h2 className="mt-2 font-serif text-2xl font-semibold text-[#161D18] leading-snug">
              {product.name}
            </h2>

            <div className="mt-3 flex items-baseline gap-3">
              <span className="font-mono text-xl font-medium text-[#1A3A2A] tabular-nums">
                {formatCurrency(product.price, 'INR')}
              </span>
              <span className="text-xs text-[#556157]">{product.unitLabel}</span>
            </div>

            <div className="mt-5 pt-5 border-t border-[#E1E5DD] space-y-4">
              {availableSections.length > 0 ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-4 border-b border-[#E1E5DD] overflow-x-auto">
                    {availableSections.map((sec) => {
                      const isSelected = currentSection?.key === sec.key;
                      return (
                        <button
                          key={sec.key}
                          type="button"
                          onClick={() => setActiveSection(sec.key)}
                          className={`pb-2 text-xs font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                            isSelected
                              ? 'border-[#1A3A2A] text-[#1A3A2A]'
                              : 'border-transparent text-[#556157] hover:text-[#161D18]'
                          }`}
                        >
                          {sec.label}
                        </button>
                      );
                    })}
                  </div>

                  {currentSection && (
                    <div className="min-h-[84px] text-sm text-[#39423B] leading-relaxed">
                      {currentLines.length > 1 ? (
                        <ul className="space-y-2">
                          {currentLines.map((line, idx) => (
                            <li key={idx} className="flex items-start gap-2">
                              <Check
                                className="w-3.5 h-3.5 text-[#1A3A2A] shrink-0 mt-1"
                                aria-hidden="true"
                              />
                              <span>{line}</span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="whitespace-pre-line">{currentSection.content}</p>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-sm text-[#39423B] leading-relaxed">{product.description}</p>
              )}

              <div className="pt-2 space-y-1">
                <p className="text-xs text-[#556157]">Standards: {product.certifications}</p>
                <p className="text-xs font-mono text-[#6B766C]">Product No: {product.sku}</p>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-[#E1E5DD] flex items-center gap-3">
            <div className="inline-flex items-center border border-[#D4DBD1] rounded-lg bg-white">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="p-2.5 text-[#4A554D] hover:text-[#161D18] cursor-pointer"
                aria-label="Decrease quantity"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="px-3 text-sm font-mono tabular-nums text-[#161D18]">
                {quantity}
              </span>
              <button
                type="button"
                disabled={quantity >= Math.max(1, getMaxAddableQuantity(product))}
                onClick={() =>
                  setQuantity((q) => Math.min(Math.max(1, getMaxAddableQuantity(product)), q + 1))
                }
                className="p-2.5 text-[#4A554D] hover:text-[#161D18] disabled:opacity-40 cursor-pointer"
                aria-label="Increase quantity"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              disabled={!isProductAvailable(product)}
              onClick={() => {
                onAddToCart(product, quantity);
                onClose();
              }}
              className="flex-1 py-2.5 px-5 text-sm font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 transition-colors cursor-pointer"
            >
              {isProductAvailable(product) ? 'Add to Bag' : getUnavailableStockLabel(product)}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
