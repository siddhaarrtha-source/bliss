import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Gift, ShoppingCart } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { getViewPath, isModifiedLinkClick } from '../lib/routes';

export type NavSection = 'home' | 'shop' | 'about' | 'contact' | 'account';

interface HeaderProps {
  activeSection: NavSection | null;
  onSelectSection: (section: NavSection) => void;
  onSelectCategory: (category: string, subcategory?: string) => void;
  onOpenCart: () => void;
}

const NAV_ITEMS: { section: NavSection; label: string }[] = [
  { section: 'home', label: 'Home' },
  { section: 'shop', label: 'Shop' },
  { section: 'about', label: 'About Us' },
  { section: 'contact', label: 'Contact' },
  { section: 'account', label: 'My Account' },
];

export function Header({
  activeSection,
  onSelectSection,
  onSelectCategory,
  onOpenCart,
}: HeaderProps) {
  const { cartCount, categories, storeOffers } = useStore();
  const [shopMenuOpen, setShopMenuOpen] = useState(false);
  const [mobileShopOpen, setMobileShopOpen] = useState(false);
  const shopWrapperRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  const clearCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const openShopMenu = () => {
    clearCloseTimer();
    setShopMenuOpen(true);
  };

  const scheduleCloseMenu = () => {
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setShopMenuOpen(false);
    }, 150);
  };

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!shopWrapperRef.current?.contains(target)) {
        setShopMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShopMenuOpen(false);
        setMobileShopOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      clearCloseTimer();
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  const navLinkClass = (section: NavSection, mobile = false) =>
    `${mobile ? 'text-xs sm:text-sm' : 'text-sm'} font-medium whitespace-nowrap shrink-0 pb-0.5 transition-colors cursor-pointer ${
      activeSection === section
        ? 'text-[#1A3A2A] border-b border-[#1A3A2A]'
        : 'text-[#4A554D] hover:text-[#161D18] border-b border-transparent hover:border-[#C5CEC4]'
    }`;

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-[#E1E5DD] no-print">
      {storeOffers.bogoActive && (
        <div className="bg-[#1A3A2A] text-white text-[11px] sm:text-xs py-1.5 px-4 text-center">
          <span className="inline-flex items-center gap-1.5 font-medium tracking-wide">
            <Gift className="w-3.5 h-3.5 text-[#D8E8DC] shrink-0" aria-hidden="true" />
            <span>
              1+1 Offer Active Storewide — Buy any 2 products and get the lower-priced item free
            </span>
          </span>
        </div>
      )}
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-16 sm:h-20 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Brand logo */}
        <a
          href={getViewPath('home')}
          onClick={(e) => {
            if (isModifiedLinkClick(e)) return;
            e.preventDefault();
            setShopMenuOpen(false);
            setMobileShopOpen(false);
            onSelectSection('home');
          }}
          aria-label="Bliss Home"
          className="inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer py-1"
        >
          <img
            src="/assets/aistudio/ChatGPT_Image_Dec_12__2026__03_59_03_PM_78ba9596.webp"
            alt="Bliss"
            className="h-10 sm:h-12 md:h-14 w-auto object-contain"
          />
        </a>

        {/* Zone 2: Home, Shop, About Us, Contact, My Account */}
        <nav className="hidden md:flex items-center gap-8" aria-label="Main navigation">
          {NAV_ITEMS.map(({ section, label }) => {
            if (section === 'shop') {
              return (
                <div
                  key={section}
                  ref={shopWrapperRef}
                  className="relative flex items-center"
                  onMouseEnter={openShopMenu}
                  onMouseLeave={scheduleCloseMenu}
                >
                  <div className="inline-flex items-center gap-1">
                    <a
                      href={getViewPath('shop')}
                      onClick={(e) => {
                        if (isModifiedLinkClick(e)) return;
                        e.preventDefault();
                        setShopMenuOpen(false);
                        onSelectCategory('All', '');
                      }}
                      className={navLinkClass('shop')}
                    >
                      {label}
                    </a>
                    {categories.length > 0 && (
                      <button
                        type="button"
                        aria-label="Toggle shop categories submenu"
                        aria-expanded={shopMenuOpen}
                        aria-haspopup="menu"
                        onClick={() => setShopMenuOpen((prev) => !prev)}
                        className="p-0.5 text-[#4A554D] hover:text-[#1A3A2A] transition-colors cursor-pointer"
                      >
                        <ChevronDown
                          className={`w-3.5 h-3.5 transition-transform duration-150 ${
                            shopMenuOpen ? 'rotate-180 text-[#1A3A2A]' : ''
                          }`}
                          aria-hidden="true"
                        />
                      </button>
                    )}
                  </div>

                  {shopMenuOpen && categories.length > 0 && (
                    <div
                      role="menu"
                      aria-label="Shop categories"
                      className="absolute left-0 top-full pt-2.5 z-50"
                    >
                      <div className="min-w-[250px] max-w-[320px] max-h-[72vh] overflow-y-auto bg-white border border-[#DCE4D8] rounded-xl shadow-lg py-2">
                        <a
                          role="menuitem"
                          href={getViewPath('shop')}
                          onClick={(e) => {
                            if (isModifiedLinkClick(e)) return;
                            e.preventDefault();
                            setShopMenuOpen(false);
                            onSelectCategory('All', '');
                          }}
                          className="block px-4 py-2 text-sm font-medium text-[#1A3A2A] hover:bg-[#F2F6F3] transition-colors"
                        >
                          All Products
                        </a>

                        {categories.length > 0 && (
                          <div className="border-t border-[#EDF1EA] mt-1.5 pt-1.5 space-y-0.5">
                            {categories.map((cat) => (
                              <a
                                key={cat}
                                role="menuitem"
                                href={getViewPath('shop', { category: cat })}
                                onClick={(e) => {
                                  if (isModifiedLinkClick(e)) return;
                                  e.preventDefault();
                                  setShopMenuOpen(false);
                                  onSelectCategory(cat, '');
                                }}
                                className="block px-4 py-2 text-sm font-medium text-[#161D18] hover:text-[#1A3A2A] hover:bg-[#F2F6F3] transition-colors"
                              >
                                {cat}
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            }

            return (
              <a
                key={section}
                href={getViewPath(section)}
                onClick={(e) => {
                  if (isModifiedLinkClick(e)) return;
                  e.preventDefault();
                  setShopMenuOpen(false);
                  onSelectSection(section);
                }}
                className={navLinkClass(section)}
              >
                {label}
              </a>
            );
          })}
        </nav>

        {/* Zone 3: Cart icon for items added by customer */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onOpenCart}
            aria-label={`Shopping cart with ${cartCount} items`}
            className="relative inline-flex items-center justify-center p-2.5 text-[#161D18] hover:text-[#1A3A2A] rounded-lg hover:bg-[#F2F4F0] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShoppingCart className="w-5 h-5" aria-hidden="true" />
            {cartCount > 0 && (
              <span className="ml-1.5 font-mono text-xs font-semibold text-[#1A3A2A] tabular-nums">
                {cartCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Compact mobile navigation row */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden border-t border-[#E1E5DD] px-4 sm:px-6 py-2.5"
      >
        <div className="flex items-center justify-between gap-2.5 flex-wrap">
          {NAV_ITEMS.map(({ section, label }) => {
            if (section === 'shop') {
              return (
                <div key={section} className="inline-flex items-center gap-0.5">
                  <a
                    href={getViewPath('shop')}
                    onClick={(e) => {
                      if (isModifiedLinkClick(e)) return;
                      e.preventDefault();
                      setMobileShopOpen(false);
                      onSelectCategory('All', '');
                    }}
                    className={navLinkClass('shop', true)}
                  >
                    {label}
                  </a>
                  {categories.length > 0 && (
                    <button
                      type="button"
                      aria-label="Toggle mobile shop categories"
                      aria-expanded={mobileShopOpen}
                      onClick={() => setMobileShopOpen((prev) => !prev)}
                      className="p-0.5 text-[#4A554D] hover:text-[#1A3A2A] cursor-pointer"
                    >
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform ${
                          mobileShopOpen ? 'rotate-180 text-[#1A3A2A]' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                  )}
                </div>
              );
            }

            return (
              <a
                key={section}
                href={getViewPath(section)}
                onClick={(e) => {
                  if (isModifiedLinkClick(e)) return;
                  e.preventDefault();
                  setMobileShopOpen(false);
                  onSelectSection(section);
                }}
                className={navLinkClass(section, true)}
              >
                {label}
              </a>
            );
          })}
        </div>

        {mobileShopOpen && categories.length > 0 && (
          <div className="mt-2.5 pt-2.5 border-t border-[#EDF1EA] space-y-1.5 text-xs">
            <a
              href={getViewPath('shop')}
              onClick={(e) => {
                if (isModifiedLinkClick(e)) return;
                e.preventDefault();
                setMobileShopOpen(false);
                onSelectCategory('All', '');
              }}
              className="block py-1 font-medium text-[#1A3A2A]"
            >
              All Products
            </a>
            {categories.map((cat) => (
              <a
                key={cat}
                href={getViewPath('shop', { category: cat })}
                onClick={(e) => {
                  if (isModifiedLinkClick(e)) return;
                  e.preventDefault();
                  setMobileShopOpen(false);
                  onSelectCategory(cat, '');
                }}
                className="block py-1 font-medium text-[#161D18]"
              >
                {cat}
              </a>
            ))}
          </div>
        )}
      </nav>
    </header>
  );
}
