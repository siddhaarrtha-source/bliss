import { ArrowRight, Mail, Phone } from 'lucide-react';

interface ReturnRefundPolicyPageProps {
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

const RETURN_POLICY_SECTIONS: PolicySection[] = [
  {
    id: 'return-policy',
    title: '1. 7-Day Return Policy',
    paragraphs: [
      'Customers can request a return, replacement or refund within 7 days from the date of delivery under the following circumstances:',
    ],
    bullets: [
      'The product received is damaged or defective.',
      'An incorrect product has been delivered.',
      'The product is expired at the time of delivery.',
      'Items are missing from the order.',
      'The product seal or packaging was tampered with before delivery.',
      'The product differs significantly from its description on our website.',
    ],
  },
  {
    id: 'non-returnable-products',
    title: '2. Non-Returnable Products',
    paragraphs: [
      'For health, hygiene and safety reasons, opened or used organic, herbal, Ayurvedic, dietary supplement and personal care products are not eligible for change-of-mind returns.',
      'Products damaged due to improper handling or storage after delivery are also not eligible for returns.',
      'These restrictions do not affect your legal rights regarding defective, unsafe, expired or incorrectly delivered products.',
    ],
  },
  {
    id: 'how-to-request',
    title: '3. How to Request a Return',
    paragraphs: [
      'To request a return or refund, please contact our customer support team within 7 days of receiving your order.',
      'Please provide your order number, reason for the return and photographs of the product and packaging, wherever possible.',
      'Our team will review your request and guide you through the return or replacement process.',
    ],
  },
  {
    id: 'refund-processing',
    title: '4. Refund Processing',
    paragraphs: [
      'Once your refund request is approved, the refund will be initiated within 7 business days.',
      'The refund amount will be credited to the original payment method used during checkout. The time taken for the amount to reflect in your account may vary depending on your bank or payment service provider.',
      'You will be notified once the refund has been initiated.',
    ],
  },
  {
    id: 'replacement-policy',
    title: '5. Replacement Policy',
    paragraphs: [
      'If you receive a damaged, defective, expired or incorrect product, we may arrange a replacement at no additional cost.',
      'If the replacement product is unavailable, an applicable refund will be provided.',
    ],
  },
  {
    id: 'order-cancellation',
    title: '6. Order Cancellation',
    paragraphs: [
      'Orders can be cancelled before they are packed or dispatched. Once an order has been shipped, cancellation may not be possible.',
      'For successfully cancelled prepaid orders, the applicable refund will be initiated within 7 business days.',
    ],
  },
  {
    id: 'contact-us',
    title: '7. Contact Us',
    paragraphs: [
      'For any questions regarding returns, replacements or refunds, please contact our customer support team.',
    ],
    trailingParagraphs: [
      'We are committed to handling customer concerns fairly and transparently. Nothing in this policy limits your rights under applicable consumer protection laws in India.',
      'Thank you for shopping with Bliss.',
      'Team Bliss',
    ],
  },
];

export function ReturnRefundPolicyPage({ onGoContact, onGoShop }: ReturnRefundPolicyPageProps) {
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
            7-Day Return &amp; Refund Policy
          </h1>
          <p className="text-base text-[#39423B] leading-relaxed">
            At Bliss, your satisfaction is important to us. We aim to deliver quality products in
            good condition and provide a smooth shopping experience. If you experience any issues
            with your order, we are happy to assist you.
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
            <nav aria-label="Return and refund policy sections" className="space-y-1.5">
              {RETURN_POLICY_SECTIONS.map((sec) => (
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
            {RETURN_POLICY_SECTIONS.map((sec) => (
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

                  {sec.id !== 'contact-us' &&
                    sec.trailingParagraphs?.map((paragraph, idx) => (
                      <p key={idx}>{paragraph}</p>
                    ))}
                </div>

                {sec.id === 'contact-us' && (
                  <>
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

                    {sec.trailingParagraphs && (
                      <div className="pt-4 border-t border-[#EDF1EA] space-y-2.5 text-sm md:text-base text-[#39423B] leading-relaxed">
                        {sec.trailingParagraphs.map((paragraph, idx) => (
                          <p
                            key={idx}
                            className={
                              idx === sec.trailingParagraphs!.length - 1
                                ? 'font-semibold text-[#161D18]'
                                : undefined
                            }
                          >
                            {paragraph}
                          </p>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </article>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
