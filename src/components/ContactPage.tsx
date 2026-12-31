import { useState } from 'react';
import { CheckCircle2, Mail, Phone } from 'lucide-react';

interface ContactPageProps {
  onOpenTracking: () => void;
  onOpenOrders: () => void;
}

const EMAIL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/;

function isValidPhoneNumber(value: string): boolean {
  const trimmed = value.trim();
  if (!/^\+?[\d\s\-()]+$/.test(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, '');
  return digits.length >= 10 && digits.length <= 13;
}

export function ContactPage({ onOpenTracking, onOpenOrders }: ContactPageProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const trimmedName = name.trim();
  const trimmedPhone = phone.trim();
  const trimmedEmail = email.trim();
  const trimmedMessage = message.trim();

  const phoneError =
    trimmedPhone.length > 0 && !isValidPhoneNumber(trimmedPhone)
      ? 'Enter a valid 10 to 13 digit phone number (e.g., +91 98765 43210).'
      : '';
  const emailError =
    trimmedEmail.length > 0 && !EMAIL_REGEX.test(trimmedEmail)
      ? 'Enter a valid email address (e.g., name@example.com).'
      : '';

  const isFormReady =
    trimmedName.length >= 2 &&
    isValidPhoneNumber(trimmedPhone) &&
    EMAIL_REGEX.test(trimmedEmail) &&
    trimmedMessage.length >= 10;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setSubmitted(false);

    if (trimmedName.length < 2) {
      setErrorMsg('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!isValidPhoneNumber(trimmedPhone)) {
      setErrorMsg('Please enter a valid phone number (10 to 13 digits, e.g., +91 98765 43210).');
      return;
    }
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      setErrorMsg('Please enter a valid email address (e.g., name@example.com).');
      return;
    }
    if (trimmedMessage.length < 10) {
      setErrorMsg('Please enter a message of at least 10 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const resp = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmedName,
          phone: trimmedPhone,
          email: trimmedEmail,
          message: trimmedMessage,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || 'Unable to send your message right now.');
      }
      setSubmitted(true);
      setName('');
      setEmail('');
      setPhone('');
      setMessage('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send your message right now.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="max-w-[1200px] mx-auto px-6 py-12 md:py-16">
      <div className="max-w-2xl pb-8 border-b border-[#E1E5DD] mb-10">
        <p className="text-xs font-medium tracking-wide text-[#556157] mb-1.5">Contact Us</p>
        <h1 className="font-serif text-3xl md:text-4xl font-semibold text-[#161D18]">
          We&apos;re Here to Help
        </h1>
        <p className="mt-2 text-sm md:text-base text-[#4A554D] leading-relaxed">
          Have questions about our organic, herbal, and Ayurvedic products, order status, or
          bulk wellness inquiries? Reach out to our team directly.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-[#E1E5DD] rounded-xl p-6 space-y-5">
            <div className="flex items-start gap-3.5">
              <Phone className="w-4 h-4 text-[#1A3A2A] shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="text-xs font-semibold text-[#161D18] mb-1">Customer Care Phone</p>
                <a
                  href="tel:+919091333666"
                  className="font-mono text-sm text-[#1A3A2A] hover:underline"
                >
                  +91 90913 33666
                </a>
              </div>
            </div>

            <div className="flex items-start gap-3.5 pt-4 border-t border-[#E1E5DD]">
              <Mail className="w-4 h-4 text-[#1A3A2A] shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="text-xs font-semibold text-[#161D18] mb-1">Email</p>
                <a
                  href="mailto:support@blisskart.in"
                  className="font-mono text-sm text-[#1A3A2A] hover:underline"
                >
                  support@blisskart.in
                </a>
              </div>
            </div>
          </div>

          <div className="bg-[#F2F4F0] border border-[#E1E5DD] rounded-xl p-6 space-y-3">
            <p className="font-serif text-base font-semibold text-[#161D18]">
              Looking for an Existing Order?
            </p>
            <p className="text-xs text-[#4A554D] leading-relaxed">
              Check live delivery milestones or download your verified order invoice anytime.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="button"
                onClick={onOpenTracking}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] cursor-pointer"
              >
                Track Delivery
              </button>
              <button
                type="button"
                onClick={onOpenOrders}
                className="px-4 py-2 text-xs font-medium text-[#161D18] bg-white border border-[#D4DBD1] rounded-lg hover:bg-[#FAFBF9] cursor-pointer"
              >
                My Orders &amp; Invoices
              </button>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7">
          <form
            noValidate
            onSubmit={handleSubmit}
            className="bg-white border border-[#E1E5DD] rounded-xl p-6 md:p-8 space-y-5"
          >
            <h2 className="font-serif text-xl font-semibold text-[#161D18]">Send Us a Message</h2>

            {errorMsg && (
              <div className="p-4 rounded-lg bg-[#FDF3F2] border border-[#E7C3BE] text-xs text-[#8C2D23]">
                {errorMsg}
              </div>
            )}

            {submitted && (
              <div className="p-4 rounded-lg bg-[#F2F6F3] border border-[#C7D2C5] text-xs text-[#1A3A2A] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  Thank you for writing to Bliss. Your message has been sent to support@blisskart.in and our team will reply shortly.
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-medium text-[#4A554D] mb-1.5">Full Name</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => {
                    setSubmitted(false);
                    setErrorMsg('');
                    setName(e.target.value);
                  }}
                  placeholder="Your name"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                />
              </div>

              <div>
                <label className="block font-medium text-[#4A554D] mb-1.5">Phone Number</label>
                <input
                  type="tel"
                  inputMode="tel"
                  required
                  maxLength={16}
                  value={phone}
                  onChange={(e) => {
                    setSubmitted(false);
                    setErrorMsg('');
                    const cleaned = e.target.value.replace(/[^0-9+\-\s()]/g, '');
                    setPhone(cleaned);
                  }}
                  placeholder="+91 98765 43210"
                  className={`w-full px-3.5 py-2.5 text-sm border rounded-lg focus:outline-none ${
                    phoneError
                      ? 'border-[#C45147] focus:border-[#8C2D23]'
                      : 'border-[#D4DBD1] focus:border-[#1A3A2A]'
                  }`}
                />
                {phoneError && <p className="mt-1 text-[11px] text-[#8C2D23]">{phoneError}</p>}
              </div>
            </div>

            <div className="text-xs">
              <label className="block font-medium text-[#4A554D] mb-1.5">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => {
                  setSubmitted(false);
                  setErrorMsg('');
                  setEmail(e.target.value);
                }}
                placeholder="you@example.com"
                className={`w-full px-3.5 py-2.5 text-sm border rounded-lg focus:outline-none ${
                  emailError
                    ? 'border-[#C45147] focus:border-[#8C2D23]'
                    : 'border-[#D4DBD1] focus:border-[#1A3A2A]'
                }`}
              />
              {emailError && <p className="mt-1 text-[11px] text-[#8C2D23]">{emailError}</p>}
            </div>

            <div className="text-xs">
              <label className="block font-medium text-[#4A554D] mb-1.5">Message</label>
              <textarea
                required
                minLength={10}
                rows={4}
                value={message}
                onChange={(e) => {
                  setSubmitted(false);
                  setErrorMsg('');
                  setMessage(e.target.value);
                }}
                placeholder="How can we assist you today?"
                className="w-full px-3.5 py-2.5 text-sm border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || !isFormReady}
              className="px-6 py-3 text-sm font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              {submitting ? 'Sending...' : 'Send Message'}
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
