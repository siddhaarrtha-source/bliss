import { Mail, Phone } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { getViewPath, isModifiedLinkClick } from '../lib/routes';
import { type ProductCategory } from '../shared/catalog';

interface FooterProps {
  onGoHome: () => void;
  onGoShop: () => void;
  onSelectCategory: (category: ProductCategory) => void;
  onGoAbout: () => void;
  onGoContact: () => void;
  onGoPrivacy: () => void;
  onGoReturnPolicy: () => void;
  onGoTerms: () => void;
  onOpenOrders: () => void;
  onOpenTracking: () => void;
  onOpenAdmin: () => void;
  onOpenOfflinePos: () => void;
}

export function Footer({
  onGoHome,
  onGoShop,
  onSelectCategory,
  onGoAbout,
  onGoContact,
  onGoPrivacy,
  onGoReturnPolicy,
  onGoTerms,
  onOpenOrders: _onOpenOrders,
  onOpenTracking: _onOpenTracking,
  onOpenAdmin,
  onOpenOfflinePos,
}: FooterProps) {
  const { user, categories, logout } = useStore();

  return (
    <footer className="bg-white border-t-2 border-[#1A3A2A]/15 text-[#4A554D] no-print">
      <div className="max-w-[1200px] mx-auto px-6 py-14 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-10">
        {/* Column 1: Brand & Assurance */}
        <div className="lg:col-span-4 space-y-4">
          <a
            href={getViewPath('home')}
            onClick={(e) => {
              if (isModifiedLinkClick(e)) return;
              e.preventDefault();
              onGoHome();
            }}
            aria-label="Bliss Home"
            className="inline-block cursor-pointer"
          >
            <img
              src="/assets/aistudio/ChatGPT_Image_Dec_12__2026__03_59_03_PM_78ba9596.webp"
              alt="Bliss"
              className="h-12 w-auto object-contain"
            />
          </a>
          <p className="text-xs leading-relaxed text-[#556157] max-w-xs">
            Carefully selected organic, herbal, and Ayurvedic wellness essentials crafted for mindful
            everyday living and delivered across India.
          </p>
        </div>

        {/* Column 2: Explore & Customer Care */}
        <div className="lg:col-span-2 space-y-3.5">
          <h3 className="font-['Poppins',sans-serif] text-xs font-semibold uppercase tracking-wider text-[#161D18]">
            Explore
          </h3>
          <ul className="space-y-2.5 text-xs">
            <li>
              <a
                href={getViewPath('home')}
                onClick={(e) => {
                  if (isModifiedLinkClick(e)) return;
                  e.preventDefault();
                  onGoHome();
                }}
                className="hover:text-[#1A3A2A] hover:underline underline-offset-4 cursor-pointer"
              >
                Home
              </a>
            </li>
            <li>
              <a
                href={getViewPath('shop')}
                onClick={(e) => {
                  if (isModifiedLinkClick(e)) return;
                  e.preventDefault();
                  onGoShop();
                }}
                className="hover:text-[#1A3A2A] hover:underline underline-offset-4 cursor-pointer"
              >
                Shop All Products
              </a>
            </li>
            <li>
              <a
                href={getViewPath('about')}
                onClick={(e) => {
                  if (isModifiedLinkClick(e)) return;
                  e.preventDefault();
                  onGoAbout();
                }}
                className="hover:text-[#1A3A2A] hover:underline underline-offset-4 cursor-pointer"
              >
                About Us
              </a>
            </li>
            <li>
              <a
                href={getViewPath('contact')}
                onClick={(e) => {
                  if (isModifiedLinkClick(e)) return;
                  e.preventDefault();
                  onGoContact();
                }}
                className="hover:text-[#1A3A2A] hover:underline underline-offset-4 cursor-pointer"
              >
                Contact Us
              </a>
            </li>
            <li>
              <a
                href={getViewPath('privacy')}
                onClick={(e) => {
                  if (isModifiedLinkClick(e)) return;
                  e.preventDefault();
                  onGoPrivacy();
                }}
                className="hover:text-[#1A3A2A] hover:underline underline-offset-4 cursor-pointer inline-block text-left"
              >
                Privacy &amp; Product Policy
              </a>
            </li>
            <li>
              <a
                href={getViewPath('return-policy')}
                onClick={(e) => {
                  if (isModifiedLinkClick(e)) return;
                  e.preventDefault();
                  onGoReturnPolicy();
                }}
                className="hover:text-[#1A3A2A] hover:underline underline-offset-4 cursor-pointer inline-block text-left"
              >
                Return &amp; Refund Policy
              </a>
            </li>
            <li>
              <a
                href={getViewPath('terms')}
                onClick={(e) => {
                  if (isModifiedLinkClick(e)) return;
                  e.preventDefault();
                  onGoTerms();
                }}
                className="hover:text-[#1A3A2A] hover:underline underline-offset-4 cursor-pointer inline-block text-left"
              >
                Terms &amp; Conditions
              </a>
            </li>
          </ul>
        </div>

        {/* Column 3: Categories */}
        <div className="lg:col-span-3 space-y-3.5">
          <h3 className="font-['Poppins',sans-serif] text-xs font-semibold uppercase tracking-wider text-[#161D18]">
            Categories
          </h3>
          <ul className="space-y-2.5 text-xs">
            {categories.length === 0 ? (
              <li>
                <a
                  href={getViewPath('shop')}
                  onClick={(e) => {
                    if (isModifiedLinkClick(e)) return;
                    e.preventDefault();
                    onGoShop();
                  }}
                  className="hover:text-[#1A3A2A] hover:underline underline-offset-4 cursor-pointer"
                >
                  All Wellness Products
                </a>
              </li>
            ) : (
              categories.map((category) => (
                <li key={category}>
                  <a
                    href={getViewPath('shop', { category })}
                    onClick={(e) => {
                      if (isModifiedLinkClick(e)) return;
                      e.preventDefault();
                      onSelectCategory(category);
                    }}
                    className="hover:text-[#1A3A2A] hover:underline underline-offset-4 cursor-pointer"
                  >
                    {category}
                  </a>
                </li>
              ))
            )}
          </ul>
        </div>

        {/* Column 4: Contact */}
        <div className="lg:col-span-3 space-y-3.5">
          <h3 className="font-['Poppins',sans-serif] text-xs font-semibold uppercase tracking-wider text-[#161D18]">
            Reach Us
          </h3>
          <div className="space-y-3 text-xs leading-relaxed">
            <div className="flex items-center gap-2.5">
              <Phone className="w-3.5 h-3.5 text-[#1A3A2A] shrink-0" aria-hidden="true" />
              <a
                href="tel:+919091333666"
                className="font-mono text-[#161D18] hover:text-[#1A3A2A] hover:underline"
              >
                +91 90913 33666
              </a>
            </div>
            <div className="flex items-center gap-2.5">
              <Mail className="w-3.5 h-3.5 text-[#1A3A2A] shrink-0" aria-hidden="true" />
              <a
                href="mailto:support@blisskart.in"
                className="font-mono text-[#161D18] hover:text-[#1A3A2A] hover:underline break-all"
              >
                support@blisskart.in
              </a>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Legal & Account Bar */}
      <div className="bg-[#F4F7F1] border-t border-[#E1E5DD]">
        <div className="max-w-[1200px] mx-auto px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#556157]">
          <p>Copyright © {new Date().getFullYear()} | Blisskart</p>

          <div className="flex flex-wrap items-center gap-5">
            <a
              href={getViewPath('privacy')}
              onClick={(e) => {
                if (isModifiedLinkClick(e)) return;
                e.preventDefault();
                onGoPrivacy();
              }}
              className="hover:text-[#1A3A2A] hover:underline cursor-pointer"
            >
              Privacy &amp; Product Policy
            </a>
            <a
              href={getViewPath('return-policy')}
              onClick={(e) => {
                if (isModifiedLinkClick(e)) return;
                e.preventDefault();
                onGoReturnPolicy();
              }}
              className="hover:text-[#1A3A2A] hover:underline cursor-pointer"
            >
              Return &amp; Refund Policy
            </a>
            <a
              href={getViewPath('terms')}
              onClick={(e) => {
                if (isModifiedLinkClick(e)) return;
                e.preventDefault();
                onGoTerms();
              }}
              className="hover:text-[#1A3A2A] hover:underline cursor-pointer"
            >
              Terms &amp; Conditions
            </a>
            <a
              href={getViewPath('offline-pos')}
              onClick={(e) => {
                if (isModifiedLinkClick(e)) return;
                e.preventDefault();
                onOpenOfflinePos();
              }}
              className="font-medium text-[#161D18] hover:text-[#1A3A2A] hover:underline cursor-pointer"
            >
              Offline Store Billing
            </a>
            <a
              href={getViewPath('admin')}
              onClick={(e) => {
                if (isModifiedLinkClick(e)) return;
                e.preventDefault();
                onOpenAdmin();
              }}
              className="font-medium text-[#161D18] hover:text-[#1A3A2A] hover:underline cursor-pointer"
            >
              Admin Dashboard
            </a>
            {user && (
              <button
                type="button"
                onClick={logout}
                className="hover:text-[#161D18] hover:underline cursor-pointer"
              >
                Sign Out ({user.email})
              </button>
            )}
          </div>
        </div>
      </div>
    </footer>
  );
}
