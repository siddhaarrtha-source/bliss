import { ArrowRight, Mail, Phone } from 'lucide-react';

interface TermsConditionsPageProps {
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

const TERMS_SECTIONS: PolicySection[] = [
  {
    id: 'about-bliss',
    title: '1. About Bliss',
    paragraphs: [
      'Bliss is an online retail store offering a carefully selected range of organic, herbal, Ayurvedic, personal care and wellness products sourced from third-party brands and suppliers.',
      'We aim to make quality products accessible to customers while providing a convenient and reliable online shopping experience.',
    ],
  },
  {
    id: 'eligibility',
    title: '2. Eligibility to Use Our Website',
    paragraphs: [
      'To place an order on our website, you must be at least 18 years of age or use the website under the supervision of a parent or legal guardian, where legally permitted.',
      'By using our website, you agree to provide accurate and complete information during registration and checkout.',
    ],
  },
  {
    id: 'customer-account',
    title: '3. Customer Account',
    paragraphs: [
      'When creating an account with Bliss, you are responsible for maintaining the confidentiality of your login credentials.',
      'You agree to provide valid contact information, including your email address, mobile number and delivery address.',
      'If you notice any unauthorized activity on your account, please contact our customer support team immediately.',
    ],
  },
  {
    id: 'product-information',
    title: '4. Product Information and Availability',
    paragraphs: [
      'We make reasonable efforts to ensure that product descriptions, images, ingredients, prices and other information displayed on our website are accurate.',
      'However, product packaging, appearance, colour and formulations may occasionally change according to manufacturer updates.',
      'All products are subject to availability. If an ordered product becomes unavailable, we will inform you and arrange an appropriate replacement or refund, as applicable.',
    ],
  },
  {
    id: 'health-disclaimer',
    title: '5. Product Usage and Health Disclaimer',
    paragraphs: [
      'Our website offers organic, herbal, Ayurvedic and wellness products intended to complement everyday living and personal well-being.',
      'The information provided on our website is for general informational purposes and should not be considered a substitute for professional medical advice, diagnosis or treatment.',
    ],
  },
  {
    id: 'pricing-taxes',
    title: '6. Pricing and Taxes',
    paragraphs: [
      'All product prices displayed on our website are in Indian Rupees (INR) and include applicable taxes.',
      'Product prices, discounts and promotional offers may change from time to time.',
      'Applicable delivery charges and the final payable amount will be displayed during checkout before payment.',
      'Any pricing changes will not affect orders that have already been accepted, except where otherwise permitted by applicable law.',
    ],
  },
  {
    id: 'orders-payment',
    title: '7. Orders and Payment',
    paragraphs: [
      'Orders can be placed directly through our website using the available payment methods.',
      'We accept online payments through supported third-party payment service providers, which may include UPI, debit cards, credit cards and net banking.',
      'An order will be confirmed after successful payment verification and order acceptance.',
      'Bliss reserves the right to decline or cancel orders for legitimate reasons, including:',
    ],
    bullets: [
      'Product unavailability.',
      'Failed or incomplete payments.',
      'Incorrect or incomplete delivery information.',
      'Suspected fraudulent or unauthorized transactions.',
      'Genuine technical or pricing errors.',
    ],
    trailingParagraphs: [
      'If a prepaid order is cancelled by Bliss, the applicable amount will be refunded through the original payment method.',
    ],
  },
  {
    id: 'shipping-delivery',
    title: '8. Shipping and Delivery',
    paragraphs: [
      'We deliver products to serviceable locations across India through our delivery partners.',
      "Estimated delivery timelines may vary depending on the customer's location, product availability, courier operations and other circumstances.",
      'Customers are responsible for providing accurate delivery addresses and contact details.',
      'In case of delivery delays or issues, our customer support team will assist customers in finding a suitable resolution.',
      'For more information, please refer to our Shipping Policy.',
    ],
  },
  {
    id: 'order-cancellation',
    title: '9. Order Cancellation',
    paragraphs: [
      'Customers may request cancellation before their order has been packed or dispatched.',
      'Once an order has been shipped, cancellation may not be possible, subject to applicable consumer rights.',
      'For eligible prepaid orders that are successfully cancelled, refunds will be initiated within 7 business days.',
    ],
  },
  {
    id: 'offers-discounts',
    title: '10. Offers and Discounts',
    paragraphs: [
      'Promotional offers, discount coupons and special prices may be available from time to time.',
      'Each offer may have specific eligibility conditions, validity periods and usage restrictions.',
      'Offers cannot be exchanged for cash unless specifically stated. Bliss may modify or discontinue future promotional offers without affecting orders already accepted under valid offers.',
    ],
  },
  {
    id: 'privacy-security',
    title: '11. Privacy and Payment Security',
    paragraphs: [
      'We respect your privacy and take reasonable measures to protect your personal information.',
      'Customer information is used for account management, order processing, payment verification, delivery and customer support.',
      'Online payments are processed through third-party payment service providers. Bliss does not directly store complete card details, CVV numbers, UPI PINs or banking passwords.',
      'For more information about how we handle your personal information, please refer to our Privacy Policy.',
    ],
  },
  {
    id: 'acceptable-use',
    title: '12. Acceptable Use of Our Website',
    paragraphs: [
      'Customers agree not to misuse our website or engage in activities that may interfere with its normal operation.',
      'Prohibited activities include:',
    ],
    bullets: [
      'Providing false or misleading information.',
      'Making fraudulent transactions.',
      'Attempting unauthorized access to customer accounts or website systems.',
      'Misusing promotional offers or refund processes.',
      'Uploading harmful software or malicious content.',
      'Copying or distributing protected website content without permission.',
    ],
    trailingParagraphs: [
      'Bliss may restrict access to accounts involved in fraudulent, unlawful or abusive activities.',
    ],
  },
  {
    id: 'changes-to-terms',
    title: '13. Changes to Terms & Conditions',
    paragraphs: [
      'We may update these Terms & Conditions from time to time to reflect changes in our products, services, business practices or legal requirements.',
      'The updated version will be published on this page along with the revised date.',
      'Changes will apply prospectively and will not remove rights associated with previously accepted orders.',
    ],
  },
  {
    id: 'contact-us',
    title: '14. Contact Us',
    paragraphs: [
      'If you have any questions regarding our products, services, orders or these Terms & Conditions, please feel free to contact us.',
    ],
  },
];

export function TermsConditionsPage({ onGoContact, onGoShop }: TermsConditionsPageProps) {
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
            Bliss Policies <span aria-hidden="true">·</span> Updated Date: 15-12-2026
          </p>
          <h1 className="font-serif text-3xl md:text-4xl font-semibold text-[#161D18] leading-tight">
            Terms &amp; Conditions
          </h1>
          <p className="text-base text-[#39423B] leading-relaxed">
            Welcome to Bliss. We are happy to have you here. Our aim is to make shopping for
            natural, organic and wellness products simple, convenient and reliable.
          </p>
          <p className="text-base text-[#39423B] leading-relaxed">
            These Terms &amp; Conditions govern your use of our website and the purchase of products
            through our online store. By accessing our website or placing an order, you agree to
            these terms.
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
            <nav aria-label="Terms and conditions sections" className="space-y-1.5">
              {TERMS_SECTIONS.map((sec) => (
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

          {/* Terms Clauses */}
          <div className="lg:col-span-8 space-y-8">
            {TERMS_SECTIONS.map((sec) => (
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
                        <span>Email:</span>
                        <a
                          href="mailto:support@blisskart.in"
                          className="font-mono text-[#161D18] hover:text-[#1A3A2A] hover:underline"
                        >
                          support@blisskart.in
                        </a>
                      </div>
                      <div className="flex items-center gap-2">
                        <Phone className="w-3.5 h-3.5 text-[#1A3A2A] shrink-0" aria-hidden="true" />
                        <span>Phone:</span>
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
