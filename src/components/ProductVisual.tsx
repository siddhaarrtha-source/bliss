import { useEffect, useId, useState } from 'react';
import { resolveCloudMediaFallback } from '../lib/productMedia';

interface ProductVisualProps {
  imageUrl: string;
  name: string;
  unitLabel: string;
  className?: string;
}

type VesselType = 'bottle' | 'capsule' | 'jar';
type VesselTone = 'sage' | 'plum' | 'rose' | 'emerald' | 'forest' | 'charcoal' | 'teal' | 'olive';

const TONE_PALETTE: Record<
  VesselTone,
  { bgTop: string; bgBottom: string; label: string; labelDark: string; accent: string }
> = {
  sage: {
    bgTop: '#F3F6F0',
    bgBottom: '#E4ECE0',
    label: '#2D6041',
    labelDark: '#1C3F2A',
    accent: '#C9A961',
  },
  plum: {
    bgTop: '#F5F2F6',
    bgBottom: '#EAE4EE',
    label: '#4E2D5C',
    labelDark: '#331D3D',
    accent: '#D4B06A',
  },
  rose: {
    bgTop: '#F7F1F4',
    bgBottom: '#ECE0E6',
    label: '#7B3455',
    labelDark: '#57223B',
    accent: '#D9B46B',
  },
  emerald: {
    bgTop: '#EFF5F0',
    bgBottom: '#DCE9DF',
    label: '#185438',
    labelDark: '#0F3824',
    accent: '#C9A961',
  },
  forest: {
    bgTop: '#F1F5EE',
    bgBottom: '#DFE8DA',
    label: '#224C34',
    labelDark: '#143120',
    accent: '#D2B26B',
  },
  charcoal: {
    bgTop: '#F2F4F2',
    bgBottom: '#E2E6E3',
    label: '#37423B',
    labelDark: '#232B26',
    accent: '#D4AE5F',
  },
  teal: {
    bgTop: '#EEF5F3',
    bgBottom: '#DCEAE6',
    label: '#134A46',
    labelDark: '#0B302E',
    accent: '#CBB16A',
  },
  olive: {
    bgTop: '#F4F6EE',
    bgBottom: '#E3E9D6',
    label: '#435821',
    labelDark: '#2D3C15',
    accent: '#D1B064',
  },
};

function parseVesselToken(imageUrl: string): { type: VesselType; tone: VesselTone } | null {
  if (!imageUrl.startsWith('bliss-vessel:')) return null;
  const [, rawType, rawTone] = imageUrl.split(':');
  const type: VesselType =
    rawType === 'bottle' || rawType === 'capsule' || rawType === 'jar' ? rawType : 'capsule';
  const tone: VesselTone = rawTone && rawTone in TONE_PALETTE ? (rawTone as VesselTone) : 'sage';
  return { type, tone };
}

function shortLabelTitle(name: string): { line1: string; line2: string } {
  const cleaned = name.replace(/\s+(Capsules|Powder)$/i, '').trim();
  const words = cleaned.split(/\s+/);
  if (words.length <= 2) {
    return { line1: words.join(' '), line2: '' };
  }
  return { line1: words.slice(0, 2).join(' '), line2: words.slice(2).join(' ') };
}

function BlissVesselArtwork({
  type,
  tone,
  name,
  unitLabel,
  className = '',
}: {
  type: VesselType;
  tone: VesselTone;
  name: string;
  unitLabel: string;
  className?: string;
}) {
  const uid = useId().replace(/:/g, '');
  const palette = TONE_PALETTE[tone];
  const { line1, line2 } = shortLabelTitle(name);
  const subKind = /capsules/i.test(name)
    ? 'CAPSULES'
    : /powder/i.test(name)
      ? 'HERBAL POWDER'
      : /gel/i.test(name)
        ? 'BOTANICAL GEL'
        : /shampoo/i.test(name)
          ? 'HERBAL SHAMPOO'
          : 'AYURVEDIC OIL';

  return (
    <div
      className={`relative w-full h-full flex items-center justify-center overflow-hidden select-none ${className}`}
      style={{
        background: `radial-gradient(circle at 50% 38%, ${palette.bgTop} 0%, ${palette.bgBottom} 100%)`,
      }}
    >
      <svg
        viewBox="0 0 280 210"
        className="w-full h-full"
        role="img"
        aria-label={`${name} — ${unitLabel}`}
      >
        <defs>
          <linearGradient id={`body-${uid}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#EBEFEA" />
            <stop offset="28%" stopColor="#FFFFFF" />
            <stop offset="72%" stopColor="#F5F7F4" />
            <stop offset="100%" stopColor="#D7DDD4" />
          </linearGradient>
          <linearGradient id={`glass-${uid}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={palette.labelDark} />
            <stop offset="30%" stopColor={palette.label} />
            <stop offset="80%" stopColor={palette.labelDark} />
            <stop offset="100%" stopColor="#121814" />
          </linearGradient>
          <linearGradient id={`cap-${uid}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#1F2420" />
            <stop offset="35%" stopColor="#3B423D" />
            <stop offset="100%" stopColor="#141815" />
          </linearGradient>
          <linearGradient id={`label-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={palette.label} />
            <stop offset="100%" stopColor={palette.labelDark} />
          </linearGradient>
          <radialGradient id={`shadow-${uid}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#162419" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#162419" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Subtle botanical backdrop arc */}
        <circle cx="140" cy="108" r="72" fill="#FFFFFF" fillOpacity="0.45" />
        <ellipse cx="140" cy="184" rx={type === 'jar' ? 66 : 48} ry="10" fill={`url(#shadow-${uid})`} />

        {type === 'bottle' && (
          <g>
            {/* Tall Hair/Skin Care Bottle */}
            <rect x="122" y="22" width="36" height="24" rx="4" fill={`url(#cap-${uid})`} />
            <rect x="120" y="45" width="40" height="4" rx="1.5" fill={palette.accent} />
            <path
              d="M112 52 C112 49, 122 49, 122 49 L158 49 C158 49, 168 49, 168 52 L171 62 L171 174 C171 179, 166 182, 161 182 L119 182 C114 182, 109 179, 109 174 L109 62 Z"
              fill={`url(#glass-${uid})`}
            />
            {/* Label */}
            <rect x="111" y="66" width="58" height="102" rx="2" fill="#FAFBF8" fillOpacity="0.96" />
            <rect x="111" y="66" width="58" height="3" fill={palette.accent} />
            <rect x="111" y="165" width="58" height="3" fill={palette.accent} />

            {/* Bliss crest & leaf mark */}
            <path
              d="M140 75 C135 78, 134 83, 140 86 C146 83, 145 78, 140 75 Z"
              fill={palette.label}
            />
            <text
              x="140"
              y="98"
              textAnchor="middle"
              fill="#1A3A2A"
              fontSize="10.5"
              fontFamily="Georgia, serif"
              fontWeight="700"
              letterSpacing="0.5"
            >
              Bliss
            </text>
            <line x1="122" y1="103" x2="158" y2="103" stroke={palette.accent} strokeWidth="0.9" />
            <rect x="114" y="109" width="52" height="44" rx="2" fill={`url(#label-${uid})`} />
            <text
              x="140"
              y={line2 ? '126' : '131'}
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="8.5"
              fontFamily="system-ui, sans-serif"
              fontWeight="700"
            >
              {line1}
            </text>
            {line2 && (
              <text
                x="140"
                y="137"
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize="8.5"
                fontFamily="system-ui, sans-serif"
                fontWeight="700"
              >
                {line2}
              </text>
            )}
            <text
              x="140"
              y="148"
              textAnchor="middle"
              fill={palette.accent}
              fontSize="5.4"
              fontFamily="system-ui, sans-serif"
              fontWeight="600"
              letterSpacing="0.8"
            >
              {subKind}
            </text>
            <text
              x="140"
              y="161"
              textAnchor="middle"
              fill="#556157"
              fontSize="5.8"
              fontFamily="monospace"
            >
              200 ml · Herbal
            </text>
            {/* Subtle highlight sheen */}
            <rect x="115" y="58" width="5" height="118" rx="2.5" fill="#FFFFFF" fillOpacity="0.22" />
          </g>
        )}

        {type === 'capsule' && (
          <g>
            {/* Ribbed white apothecary cap */}
            <rect x="108" y="34" width="64" height="22" rx="4" fill="#F2F4F0" stroke="#CBD4C9" strokeWidth="1" />
            <line x1="115" y1="36" x2="115" y2="54" stroke="#D5DDD3" strokeWidth="1.3" />
            <line x1="123" y1="36" x2="123" y2="54" stroke="#D5DDD3" strokeWidth="1.3" />
            <line x1="131" y1="36" x2="131" y2="54" stroke="#D5DDD3" strokeWidth="1.3" />
            <line x1="140" y1="36" x2="140" y2="54" stroke="#D5DDD3" strokeWidth="1.3" />
            <line x1="149" y1="36" x2="149" y2="54" stroke="#D5DDD3" strokeWidth="1.3" />
            <line x1="157" y1="36" x2="157" y2="54" stroke="#D5DDD3" strokeWidth="1.3" />
            <line x1="165" y1="36" x2="165" y2="54" stroke="#D5DDD3" strokeWidth="1.3" />

            {/* White apothecary capsule bottle body */}
            <path
              d="M112 56 L168 56 L180 70 C183 74, 184 78, 184 84 L184 168 C184 177, 177 182, 168 182 L112 182 C103 182, 96 177, 96 168 L96 84 C96 78, 97 74, 100 70 Z"
              fill={`url(#body-${uid})`}
              stroke="#D5DDD2"
              strokeWidth="1"
            />
            {/* Wrap label */}
            <rect x="97" y="80" width="86" height="84" rx="2" fill={`url(#label-${uid})`} />
            <rect x="97" y="80" width="86" height="3.5" fill={palette.accent} />
            <rect x="97" y="160.5" width="86" height="3.5" fill={palette.accent} />
            <rect x="103" y="88" width="74" height="22" rx="2" fill="#FAFBF8" fillOpacity="0.95" />
            <text
              x="140"
              y="102"
              textAnchor="middle"
              fill="#1A3A2A"
              fontSize="11"
              fontFamily="Georgia, serif"
              fontWeight="700"
            >
              Bliss
            </text>
            <text
              x="140"
              y={line2 ? '125' : '129'}
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="10"
              fontFamily="system-ui, sans-serif"
              fontWeight="700"
            >
              {line1}
            </text>
            {line2 && (
              <text
                x="140"
                y="137"
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize="10"
                fontFamily="system-ui, sans-serif"
                fontWeight="700"
              >
                {line2}
              </text>
            )}
            <text
              x="140"
              y="148"
              textAnchor="middle"
              fill={palette.accent}
              fontSize="6.2"
              fontFamily="system-ui, sans-serif"
              fontWeight="700"
              letterSpacing="1"
            >
              {subKind}
            </text>
            <text
              x="140"
              y="157"
              textAnchor="middle"
              fill="#E5ECE3"
              fontSize="5.6"
              fontFamily="monospace"
            >
              60 VEG CAPSULES
            </text>
            {/* Bottle reflection */}
            <rect x="103" y="68" width="6" height="106" rx="3" fill="#FFFFFF" fillOpacity="0.35" />
          </g>
        )}

        {type === 'jar' && (
          <g>
            {/* Wide herbal powder jar lid */}
            <rect x="92" y="42" width="96" height="24" rx="5" fill="#F2F4F0" stroke="#CBD4C9" strokeWidth="1" />
            <rect x="96" y="64" width="88" height="4" fill={palette.accent} />
            {/* Wide powder jar body */}
            <path
              d="M90 68 L190 68 L196 78 L196 164 C196 175, 187 182, 176 182 L104 182 C93 182, 84 175, 84 164 L84 78 Z"
              fill={`url(#body-${uid})`}
              stroke="#D5DDD2"
              strokeWidth="1"
            />
            {/* Label band */}
            <rect x="85" y="82" width="110" height="82" rx="2" fill={`url(#label-${uid})`} />
            <rect x="85" y="82" width="110" height="3.5" fill={palette.accent} />
            <rect x="85" y="160.5" width="110" height="3.5" fill={palette.accent} />

            <rect x="93" y="90" width="94" height="20" rx="2" fill="#FAFBF8" fillOpacity="0.95" />
            <text
              x="140"
              y="104"
              textAnchor="middle"
              fill="#1A3A2A"
              fontSize="11"
              fontFamily="Georgia, serif"
              fontWeight="700"
            >
              Bliss
            </text>
            <text
              x="140"
              y={line2 ? '125' : '129'}
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="10.5"
              fontFamily="system-ui, sans-serif"
              fontWeight="700"
            >
              {line1}
            </text>
            {line2 && (
              <text
                x="140"
                y="137"
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize="10"
                fontFamily="system-ui, sans-serif"
                fontWeight="700"
              >
                {line2}
              </text>
            )}
            <text
              x="140"
              y="148"
              textAnchor="middle"
              fill={palette.accent}
              fontSize="6"
              fontFamily="system-ui, sans-serif"
              fontWeight="700"
              letterSpacing="1"
            >
              {subKind}
            </text>
            <text
              x="140"
              y="157"
              textAnchor="middle"
              fill="#E5ECE3"
              fontSize="5.5"
              fontFamily="monospace"
            >
              200g · AYURVEDIC BLEND
            </text>
            {/* Studio sheen */}
            <rect x="91" y="76" width="7" height="98" rx="3.5" fill="#FFFFFF" fillOpacity="0.32" />
          </g>
        )}
      </svg>
    </div>
  );
}

export function ProductVisual({ imageUrl, name, unitLabel, className = '' }: ProductVisualProps) {
  const [imgError, setImgError] = useState(false);
  const [resolvedSrc, setResolvedSrc] = useState(imageUrl);

  useEffect(() => {
    setImgError(false);
    setResolvedSrc(imageUrl);
  }, [imageUrl]);

  const vesselSpec = parseVesselToken(resolvedSrc);
  if (vesselSpec) {
    return (
      <BlissVesselArtwork
        type={vesselSpec.type}
        tone={vesselSpec.tone}
        name={name}
        unitLabel={unitLabel}
        className={className}
      />
    );
  }

  if (!resolvedSrc || imgError) {
    const fallbackType: VesselType = /powder/i.test(name)
      ? 'jar'
      : /oil|shampoo|gel/i.test(name)
        ? 'bottle'
        : 'capsule';
    return (
      <BlissVesselArtwork
        type={fallbackType}
        tone="sage"
        name={name}
        unitLabel={unitLabel}
        className={className}
      />
    );
  }

  return (
    <div className="w-full h-full bg-white flex items-center justify-center p-2 overflow-hidden">
      <img
        key={resolvedSrc}
        src={resolvedSrc}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => {
          if (resolvedSrc.startsWith('/api/media/')) {
            void resolveCloudMediaFallback(resolvedSrc).then((fallbackUri) => {
              if (fallbackUri) {
                setResolvedSrc(fallbackUri);
              } else {
                setImgError(true);
              }
            });
            return;
          }
          setImgError(true);
        }}
        className={`max-w-full max-h-full w-full h-full object-contain object-center ${className}`}
      />
    </div>
  );
}
