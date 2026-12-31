import { ArrowRight, Mail, Phone } from 'lucide-react';

interface PrivacyPolicyPageProps {
  onGoContact: () => void;
  onGoShop: () => void;
}

interface PolicySection {
  id: string;
  title: string;
  paragraphs: string[];
  bullets?: string[];
  trailingParagraphs?: string[];
}

const POLICY_SECTIONS: PolicySection[] = [
  {
    id: 'our-products',
    title: '1. Our Products',
    paragraphs: [
      'Bliss brings together a carefully selected range of organic, herbal, Ayurvedic and natural wellness products sourced from third-party brands and suppliers.',
      'We aim to offer products that complement everyday living and personal wellness. As a retailer, we focus on selecting quality products and providing customers with the information they need to make informed choices.',
    ],
  },
  {
    id: 'product-quality',
    title: '2. Product Quality and Authenticity',
    paragraphs: [
      'We strive to source our products from reliable suppliers and authorized distributors wherever applicable.',
      'Our commitment includes:',
    ],
    bullets: [
      'Offering genuine products from trusted brands.',
      'Checking product packaging and expiry dates where applicable.',
      'Maintaining appropriate product storage conditions.',
      'Providing available manufacturer and product information.',
      'Avoiding the sale of expired or visibly damaged products.',
    ],
    trailingParagraphs: [
      'Organic certifications and other quality certifications are displayed only where supported by the relevant manufacturer or supplier documentation.',
    ],
  },
  {
    id: 'product-information',
    title: '3. Product Information and Ingredients',
    paragraphs: [
      'We make reasonable efforts to provide accurate product descriptions, ingredients, nutritional information, usage instructions, prices and images.',
      'Product information is generally based on details provided by the respective manufacturers.',
      'As formulations, packaging and ingredients may change, we recommend checking the information printed on the actual product label before use.',
      'Product colours, appearance and packaging may vary slightly from the images displayed on our website.',
    ],
  },
  {
    id: 'product-usage',
    title: '4. Product Usage and Safety',
    paragraphs: [
      'Our herbal, Ayurvedic and wellness products are intended to be used according to the instructions provided by their respective manufacturers.',
      'Every individual is different, and product suitability may vary depending on personal health, allergies and lifestyle.',
      'We encourage customers to:',
    ],
    bullets: [
      'Read product labels and usage instructions carefully.',
      'Check ingredients for known allergies or sensitivities.',
      'Follow the recommended usage and storage instructions.',
      'Consult a qualified healthcare professional before using supplements or Ayurvedic medicines, especially during pregnancy, breastfeeding or while taking medication.',
      'Keep products out of the reach of children where appropriate.',
    ],
    trailingParagraphs: [
      'Information provided on our website is for general informational purposes and should not replace professional medical advice, diagnosis or treatment.',
      'We do not guarantee specific health outcomes or results.',
    ],
  },
  {
    id: 'pricing-availability',
    title: '5. Product Pricing and Availability',
    paragraphs: [
      'All product prices displayed on our website are in Indian Rupees (INR), inclusive of applicable taxes unless otherwise indicated.',
      'Prices, discounts and product availability may change from time to time.',
      'We aim to maintain accurate stock information. If a product becomes unavailable after an order is placed, we will contact the customer and arrange an appropriate resolution, including a refund where applicable.',
      'Any delivery charges will be displayed before completing the purchase.',
    ],
  },
  {
    id: 'packaging-delivery',
    title: '6. Packaging and Delivery',
    paragraphs: [
      'We take reasonable care when preparing and packaging your orders to help ensure that products reach you in good condition.',
      'Orders are delivered through our delivery partners to serviceable locations across India.',
      'Delivery timelines may vary depending on your location, product availability, courier operations and unforeseen circumstances.',
      'Customers are encouraged to check their packages upon delivery and contact our support team if they receive damaged, incorrect or missing products.',
    ],
  },
  {
    id: 'returns-refunds',
    title: '7. Returns, Replacements and Refunds',
    paragraphs: [
      'Your satisfaction is important to us.',
      'If you receive a damaged, expired, defective or incorrect product, please contact our customer support team with your order details and relevant photographs, where available.',
      'For hygiene and safety reasons, certain opened or used food, herbal, personal care and wellness products may not be eligible for change-of-mind returns.',
      'These restrictions do not affect your applicable legal rights regarding defective, unsafe, misrepresented or incorrectly delivered products.',
      'All returns, replacements and refunds will be handled according to our Return & Refund Policy and applicable consumer protection laws.',
    ],
  },
  {
    id: 'personal-information',
    title: '8. Your Personal Information',
    paragraphs: [
      'When you create an account or place an order with Bliss, we may collect information such as your name, email address, phone number, delivery address and order details.',
      'We use this information to:',
    ],
    bullets: [
      'Manage your customer account.',
      'Verify your email address.',
      'Process and deliver your orders.',
      'Provide order confirmations and delivery updates.',
      'Assist with customer support, returns and refunds.',
      'Improve your shopping experience.',
      'Meet applicable legal requirements.',
    ],
    trailingParagraphs: [
      'We may also collect limited technical information, such as browser type, device information and website activity, to maintain and improve our website.',
    ],
  },
  {
    id: 'online-payments',
    title: '9. Secure Online Payments',
    paragraphs: [
      'Online payments are processed through Razorpay, our third-party payment gateway.',
      'Bliss does not directly store your complete debit card or credit card details, CVV, UPI PIN or banking passwords.',
      'We may retain payment references and transaction status for order processing, refunds and accounting purposes.',
    ],
  },
  {
    id: 'sharing-protecting',
    title: '10. Sharing and Protecting Your Information',
    paragraphs: [
      'We respect your privacy and do not sell or rent your personal information.',
      'Necessary information may be shared with payment providers, delivery partners, authentication services, database providers and other service providers involved in operating our website.',
      'We take reasonable security measures to protect your personal information from unauthorized access, misuse or disclosure.',
      'Your information is retained only for as long as reasonably necessary to provide our services and meet applicable legal obligations.',
    ],
  },
  {
    id: 'cookies-communications',
    title: '11. Cookies and Communications',
    paragraphs: [
      'Our website may use cookies and similar technologies to remember your shopping cart, maintain your login session and improve your browsing experience.',
      'You can manage cookies through your browser settings. Where required, we will seek your consent for non-essential tracking technologies.',
      'We may send you order confirmations, payment notifications and delivery updates.',
      'Promotional emails and special offers will be sent where you have agreed to receive them. You can unsubscribe from promotional communications at any time.',
    ],
  },
  {
    id: 'privacy-choices',
    title: '12. Your Privacy Choices',
    paragraphs: [
      'Subject to applicable law, you may request access to, correction or deletion of your personal information, withdraw consent where applicable, raise a privacy grievance or nominate another individual to exercise applicable data protection rights.',
      'You can contact our support team to make these requests. Some information may need to be retained for legal, tax or transaction-related purposes.',
      "Our website is intended for customers aged 18 years and above. We do not knowingly collect children's personal information without appropriate parental or lawful guardian consent where required.",
    ],
  },
  {
    id: 'retailer-responsibility',
    title: '13. Our Responsibility as a Retailer',
    paragraphs: [
      'Bliss is an online retailer of products manufactured by third-party brands.',
      'We do not manufacture or formulate the products unless specifically stated. Product formulations, ingredients and manufacturer-specific instructions are provided by the respective manufacturers.',
      'However, we remain committed to fulfilling our responsibilities as a retailer, addressing customer concerns and respecting applicable consumer rights.',
    ],
  },
  {
    id: 'policy-changes',
    title: '14. Changes to Our Policy',
    paragraphs: [
      'We may update this policy from time to time to reflect changes in our products, services, business practices or applicable laws.',
      'The latest version will always be available on this page.',
    ],
  },
  {
    id: 'contact-us',
    title: '15. Contact Us',
    paragraphs: [
      'If you have any questions about our products, orders, privacy practices or services, we are happy to assist you.',
    ],
  },
];

export function PrivacyPolicyPage({ onGoContact, onGoShop }: PrivacyPolicyPageProps) {
  function scrollToSection(id: string) {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  return (
    <div>
      {/* Header Banner */}
      <section className="max-w-[1200px] mx-auto px-6 py-12 md:py-16 border-b border-[#E1E5DD]">
        <div className="max-w-3xl space-y-4">
          <p className="text-xs font-medium text-[#556157]">
            Bliss Policies <span aria-hidden="true">·</span> Updated Date: 10-12-2026
          </p>
          <h1 className="font-serif text-3xl md:text-4xl font-semibold text-[#161D18] leading-tight">
            Privacy &amp; Product Policy
          </h1>
          <p className="text-base text-[#39423B] leading-relaxed">
            At Bliss, we believe that trust is the foundation of a good shopping experience. From
            the products we offer to the way we handle your personal information, we strive to
            maintain honesty, transparency and care.
          </p>
          <p className="text-base text-[#39423B] leading-relaxed">
            Our goal is to make shopping for organic, herbal and Ayurvedic products simple,
            convenient and reliable.
          </p>
        </div>
      </section>

      {/* Main Content + Section Directory */}
      <section className="max-w-[1200px] mx-auto px-6 py-12 md:py-14">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          {/* Quick Section Navigation (Desktop Sticky) */}
          <aside className="lg:col-span-4 lg:sticky lg:top-28 bg-[#F4F7F1] border border-[#DCE4D8] rounded-xl p-6 space-y-4">
            <h2 className="font-['Poppins',sans-serif] text-xs font-semibold uppercase tracking-wider text-[#161D18]">
              Policy Contents
            </h2>
            <nav aria-label="Policy sections" className="space-y-1.5">
              {POLICY_SECTIONS.map((sec) => (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => scrollToSection(sec.id)}
                  className="block w-full text-left text-xs text-[#4A554D] hover:text-[#1A3A2A] hover:underline underline-offset-4 py-1 transition-colors cursor-pointer"
                >
                  {sec.title}
                </button>
              ))}
            </nav>
          </aside>

          {/* Policy Clauses */}
          <div className="lg:col-span-8 space-y-8">
            {POLICY_SECTIONS.map((sec) => (
              <article
                key={sec.id}
                id={sec.id}
                className="scroll-mt-28 bg-white border border-[#E1E5DD] rounded-xl p-6 md:p-8 space-y-4"
              >
                <h2 className="font-serif text-xl md:text-2xl font-semibold text-[#161D18]">
                  {sec.title}
                </h2>

                <div className="space-y-3 text-sm md:text-base text-[#39423B] leading-relaxed">
                  {sec.paragraphs.map((paragraph, idx) => (
                    <p key={idx}>{paragraph}</p>
                  ))}

                  {sec.bullets && (
                    <ul className="list-disc pl-5 space-y-2 py-1 text-sm md:text-base text-[#39423B]">
                      {sec.bullets.map((bullet, idx) => (
                        <li key={idx}>{bullet}</li>
                      ))}
                    </ul>
                  )}

                  {sec.trailingParagraphs?.map((paragraph, idx) => (
                    <p key={idx}>{paragraph}</p>
                  ))}
                </div>

                {sec.id === 'contact-us' && (
                  <div className="pt-4 border-t border-[#EDF1EA] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1.5 text-xs text-[#4A554D]">
                      <div className="flex items-center gap-2">
                        <Mail className="w-3.5 h-3.5 text-[#1A3A2A] shrink-0" aria-hidden="true" />
                        <a
                          href="mailto:support@blisskart.in"
                          className="font-mono text-[#161D18] hover:text-[#1A3A2A] hover:underline"
                        >
                          support@blisskart.in
                        </a>
                      </div>
                      <div className="flex items-center gap-2">
                        <Phone className="w-3.5 h-3.5 text-[#1A3A2A] shrink-0" aria-hidden="true" />
                        <a
                          href="tel:+919091333666"
                          className="font-mono text-[#161D18] hover:text-[#1A3A2A] hover:underline"
                        >
                          +91 90913 33666
                        </a>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={onGoContact}
                        className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] transition-colors cursor-pointer"
                      >
                        <span>Contact Support</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={onGoShop}
                        className="px-4 py-2.5 text-xs font-medium text-[#1A3A2A] border border-[#C7D2C5] rounded-lg hover:bg-[#F2F6F3] transition-colors cursor-pointer"
                      >
                        Browse Shop
                      </button>
                    </div>
                  </div>
                )}
              </article>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
