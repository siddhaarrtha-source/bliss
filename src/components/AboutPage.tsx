import { ArrowRight, Check } from 'lucide-react';

interface AboutPageProps {
  onGoShop: () => void;
}

const CORE_VALUES = [
  {
    title: 'Nature First',
    body: 'We celebrate the goodness of nature and the wisdom of traditional wellness practices.',
  },
  {
    title: 'Quality & Authenticity',
    body: 'We prioritize carefully selected products from reliable brands and suppliers.',
  },
  {
    title: 'Honesty & Transparency',
    body: 'We believe in providing clear product information to help customers make informed decisions.',
  },
  {
    title: 'Customer Satisfaction',
    body: 'We strive to provide a convenient, reliable and enjoyable shopping experience.',
  },
  {
    title: 'Mindful Living',
    body: 'We encourage conscious choices that support everyday well-being and a more balanced lifestyle.',
  },
];

const WHY_CHOOSE_BLISS = [
  'Carefully selected organic and herbal products',
  'Products from trusted brands',
  'Traditional Ayurvedic wellness essentials',
  'Reasonable and competitive pricing',
  'Convenient online shopping',
  'Secure online payments',
  'Delivery across serviceable locations in India',
  'Dedicated customer support',
];

export function AboutPage({ onGoShop }: AboutPageProps) {
  return (
    <div>
      {/* 1. Editorial Intro */}
      <section className="max-w-[1200px] mx-auto px-6 py-12 md:py-16 border-b border-[#E1E5DD]">
        <div className="max-w-3xl space-y-5">
          <p className="text-xs font-medium tracking-wide text-[#556157]">About Us</p>
          <h1 className="font-['Poppins',sans-serif] tracking-[-0.01em] text-3xl md:text-5xl font-semibold text-[#161D18] leading-[1.15]">
            Rooted in Nature. Inspired by Wellness.
          </h1>
          <p className="text-base text-[#39423B] leading-relaxed">
            At Bliss, we believe that a balanced and fulfilling life begins with the goodness of
            nature. Our passion for natural living inspires us to bring you a carefully curated
            collection of organic, herbal and Ayurvedic products that complement your everyday
            wellness journey.
          </p>
          <p className="text-base text-[#39423B] leading-relaxed">
            We aim to make natural living simple, accessible and convenient by bringing together
            quality products from trusted brands, delivered directly to your doorstep.
          </p>
        </div>
      </section>

      {/* 2. Who We Are */}
      <section className="max-w-[1200px] mx-auto px-6 py-12 md:py-14 border-b border-[#E1E5DD]">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
          <div className="md:col-span-4">
            <h2 className="font-['Poppins',sans-serif] tracking-[-0.01em] text-2xl font-semibold text-[#161D18]">Who We Are</h2>
          </div>
          <div className="md:col-span-8 space-y-4 text-base text-[#39423B] leading-relaxed">
            <p>
              Bliss is an online destination for natural wellness and mindful living. We bring
              together traditional Ayurvedic wisdom and modern lifestyle needs through a
              thoughtfully selected range of products.
            </p>
            <p>
              From everyday essentials to herbal wellness products, our collection is designed for
              individuals and families who value nature, quality and conscious living.
            </p>
          </div>
        </div>
      </section>

      {/* 3. Our Mission & Our Vision */}
      <section className="bg-[#F2F4F0] border-b border-[#E1E5DD] py-12 md:py-14">
        <div className="max-w-[1200px] mx-auto px-6 grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white border border-[#E1E5DD] rounded-xl p-6 sm:p-8 space-y-3">
            <h2 className="font-['Poppins',sans-serif] tracking-[-0.01em] text-2xl font-semibold text-[#161D18]">Our Mission</h2>
            <p className="text-sm md:text-base text-[#39423B] leading-relaxed">
              Our mission is to make quality organic, herbal and Ayurvedic products accessible to
              everyone at reasonable prices. We strive to encourage mindful choices and help
              customers embrace a more natural way of living.
            </p>
          </div>

          <div className="bg-white border border-[#E1E5DD] rounded-xl p-6 sm:p-8 space-y-3">
            <h2 className="font-['Poppins',sans-serif] tracking-[-0.01em] text-2xl font-semibold text-[#161D18]">Our Vision</h2>
            <p className="text-sm md:text-base text-[#39423B] leading-relaxed">
              To become a trusted destination for natural wellness products across India, inspiring
              individuals and families to make informed choices and build a balanced lifestyle.
            </p>
          </div>
        </div>
      </section>

      {/* 4. Our Core Values */}
      <section className="max-w-[1200px] mx-auto px-6 py-12 md:py-16 border-b border-[#E1E5DD] space-y-8">
        <div>
          <h2 className="font-['Poppins',sans-serif] tracking-[-0.01em] text-2xl md:text-3xl font-semibold text-[#161D18]">
            Our Core Values
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {CORE_VALUES.map((val, idx) => (
            <div
              key={val.title}
              className="bg-white border border-[#E1E5DD] rounded-xl p-6 space-y-2.5"
            >
              <p className="font-mono text-xs text-[#556157]">0{idx + 1}</p>
              <h3 className="font-['Poppins',sans-serif] tracking-[-0.01em] text-lg font-semibold text-[#161D18]">{val.title}</h3>
              <p className="text-sm text-[#4A554D] leading-relaxed">{val.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 5. Why Choose Bliss? & Our Commitment to You */}
      <section className="bg-[#FAFBF9] border-b border-[#E1E5DD] py-12 md:py-16">
        <div className="max-w-[1200px] mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-7 bg-white border border-[#E1E5DD] rounded-xl p-6 sm:p-8 space-y-6">
            <h2 className="font-['Poppins',sans-serif] tracking-[-0.01em] text-2xl font-semibold text-[#161D18]">Why Choose Bliss?</h2>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {WHY_CHOOSE_BLISS.map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-sm text-[#39423B]">
                  <Check className="w-4 h-4 text-[#1A3A2A] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-5 bg-[#F2F4F0] border border-[#E1E5DD] rounded-xl p-6 sm:p-8 space-y-4">
            <h2 className="font-['Poppins',sans-serif] tracking-[-0.01em] text-2xl font-semibold text-[#161D18]">
              Our Commitment to You
            </h2>
            <p className="text-sm md:text-base text-[#39423B] leading-relaxed">
              At Bliss, your trust matters to us. We are committed to providing a seamless shopping
              experience, transparent product information and responsive customer service.
            </p>
            <p className="text-sm md:text-base text-[#39423B] leading-relaxed">
              Whether you are beginning your natural wellness journey or continuing a lifestyle
              inspired by nature, Bliss is here to be a part of your everyday life.
            </p>
          </div>
        </div>
      </section>

      {/* 6. Begin Your Journey with Bliss */}
      <section className="max-w-[1200px] mx-auto px-6 py-14 md:py-16">
        <div className="bg-[#1A3A2A] text-white rounded-xl p-6 sm:p-8 md:p-12 flex flex-col md:flex-row md:items-center justify-between gap-6 md:gap-8">
          <div className="space-y-3 max-w-xl">
            <h2 className="font-['Poppins',sans-serif] tracking-[-0.01em] text-2xl md:text-3xl font-semibold">
              Begin Your Journey with Bliss
            </h2>
            <p className="text-sm md:text-base text-[#E2EBE4] leading-relaxed">
              Discover the goodness of nature. Make mindful choices. Embrace everyday wellness.
            </p>
            <p className="text-xs font-medium tracking-wide text-[#C9DACD]">
              Nature. Wellness. Bliss.
            </p>
          </div>

          <button
            type="button"
            onClick={onGoShop}
            className="inline-flex items-center justify-center gap-2 w-full md:w-auto px-5 sm:px-6 py-3.5 text-sm font-semibold text-[#1A3A2A] bg-white rounded-lg hover:bg-[#F2F4F0] transition-colors text-center leading-snug cursor-pointer"
          >
            <span>Shop Now and Discover Natural Goodness</span>
            <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
          </button>
        </div>
      </section>
    </div>
  );
}
