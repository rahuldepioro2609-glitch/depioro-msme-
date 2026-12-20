/** Lightweight, retina-crisp vector artwork matching the DEPIORO AI auth screens. */

export function HeroGrowthArtwork({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 210 210" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="dpBar1" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#1d4ed8" />
        </linearGradient>
        <linearGradient id="dpBar2" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2dd4bf" />
          <stop offset="100%" stopColor="#0284c7" />
        </linearGradient>
        <linearGradient id="dpRocket" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="60%" stopColor="#dbeafe" />
          <stop offset="100%" stopColor="#60a5fa" />
        </linearGradient>
        <linearGradient id="dpFlame" x1="0.5" y1="0" x2="0.5" y2="1">
          <stop offset="0%" stopColor="#fde047" />
          <stop offset="55%" stopColor="#fb923c" />
          <stop offset="100%" stopColor="#f97316" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="dpMega" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f8fafc" />
          <stop offset="100%" stopColor="#93c5fd" />
        </linearGradient>
      </defs>

      {/* Soft ambient glow */}
      <circle cx="122" cy="95" r="72" fill="#0ea5e9" fillOpacity="0.16" />
      <circle cx="145" cy="148" r="52" fill="#14b8a6" fillOpacity="0.14" />

      {/* Rising 3D-style bars */}
      <rect x="34" y="150" width="24" height="44" rx="5" fill="url(#dpBar1)" opacity="0.88" />
      <rect x="64" y="130" width="24" height="64" rx="5" fill="url(#dpBar1)" opacity="0.94" />
      <rect x="94" y="106" width="26" height="88" rx="6" fill="url(#dpBar2)" />
      <rect x="126" y="76" width="28" height="118" rx="6" fill="url(#dpBar1)" />

      {/* Rocket exhaust flame */}
      <path d="M120 90 C106 112, 95 130, 88 152 C102 138, 114 124, 128 100 Z" fill="url(#dpFlame)" />

      {/* Rocket */}
      <g transform="translate(132 54) rotate(26)">
        <path d="M0 -34 C12 -20, 14 2, 10 22 L-10 22 C-14 2, -12 -20, 0 -34 Z" fill="url(#dpRocket)" stroke="#0f172a" strokeOpacity="0.15" strokeWidth="1" />
        <path d="M0 -34 C7 -24, 10 -14, 11 -6 L-11 -6 C-10 -14, -7 -24, 0 -34 Z" fill="#0d9488" />
        <circle cx="0" cy="1" r="6" fill="#0b1f3f" stroke="#7dd3fc" strokeWidth="2" />
        <path d="M-11 10 L-20 24 L-9 22 Z" fill="#1d4ed8" />
        <path d="M11 10 L20 24 L9 22 Z" fill="#0d9488" />
        <rect x="-6" y="22" width="12" height="4" rx="2" fill="#1e3a8a" />
      </g>

      {/* Megaphone in foreground */}
      <g transform="translate(110 148) rotate(-18)">
        <path d="M-24 2 L16 -14 L16 24 L-24 10 Z" fill="url(#dpMega)" stroke="#1e3a8a" strokeOpacity="0.18" strokeWidth="1" />
        <ellipse cx="16" cy="5" rx="6" ry="19" fill="#1e40af" />
        <ellipse cx="16" cy="5" rx="3.5" ry="13" fill="#0f172a" opacity="0.45" />
        <rect x="-32" y="1" width="10" height="10" rx="3" fill="#1d4ed8" />
        <path d="M-18 11 L-14 24 L-6 23 L-10 12 Z" fill="#0f172a" />
      </g>

      {/* Floating social badges */}
      {/* Instagram badge */}
      <g transform="translate(62 56)">
        <rect width="26" height="26" rx="8" fill="#e1306c" />
        <rect x="6" y="6" width="14" height="14" rx="4" stroke="#fff" strokeWidth="1.8" />
        <circle cx="13" cy="13" r="3.2" stroke="#fff" strokeWidth="1.8" />
        <circle cx="17.2" cy="8.8" r="1" fill="#fff" />
      </g>

      {/* Google badge */}
      <g transform="translate(166 78)">
        <circle cx="13" cy="13" r="13" fill="#ffffff" />
        <text x="13" y="18" textAnchor="middle" fontSize="14" fontWeight="800" fill="#2563eb" fontFamily="system-ui, sans-serif">
          G
        </text>
      </g>

      {/* YouTube badge */}
      <g transform="translate(168 116)">
        <rect width="26" height="19" rx="5" fill="#ef4444" />
        <path d="M10.5 6 L17 9.5 L10.5 13 Z" fill="#ffffff" />
      </g>

      {/* Growth arrow */}
      <path d="M158 158 L178 138 M178 138 L167 138 M178 138 L178 149" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function SignupBottomArtwork({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 360 110" fill="none" className={className} aria-hidden="true" preserveAspectRatio="none">
      <defs>
        <linearGradient id="dpWave1" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#071535" />
          <stop offset="55%" stopColor="#0d3b66" />
          <stop offset="100%" stopColor="#0d9488" />
        </linearGradient>
        <linearGradient id="dpWave2" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#1d4ed8" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#14b8a6" stopOpacity="0.35" />
        </linearGradient>
      </defs>

      <path d="M0 58 C75 24, 155 92, 240 62 C295 42, 330 22, 360 32 L360 110 L0 110 Z" fill="url(#dpWave2)" />
      <path d="M0 74 C90 42, 160 102, 255 78 C305 65, 338 45, 360 54 L360 110 L0 110 Z" fill="url(#dpWave1)" />

      {/* Mini analytics laptop */}
      <g transform="translate(132 18)">
        <rect x="6" y="4" width="84" height="52" rx="7" fill="#ffffff" stroke="#1e3a8a" strokeWidth="2.5" />
        <rect x="16" y="34" width="10" height="16" rx="2.5" fill="#60a5fa" />
        <rect x="31" y="26" width="10" height="24" rx="2.5" fill="#3b82f6" />
        <rect x="46" y="19" width="10" height="31" rx="2.5" fill="#0d9488" />
        <rect x="61" y="13" width="10" height="37" rx="2.5" fill="#1d4ed8" />
        <path d="M0 58 H96 L90 66 H6 Z" fill="#cbd5e1" />
      </g>

      {/* Target bullseye on right */}
      <g transform="translate(268 48)">
        <circle cx="0" cy="0" r="22" fill="#2563eb" />
        <circle cx="0" cy="0" r="14" fill="#ffffff" />
        <circle cx="0" cy="0" r="7" fill="#0d9488" />
        <path d="M2 0 L22 -18" stroke="#f59e0b" strokeWidth="3" strokeLinecap="round" />
      </g>

      {/* Chat card on left */}
      <g transform="translate(76 28)">
        <rect width="34" height="24" rx="6" fill="#0f2957" />
        <rect x="6" y="7" width="22" height="3" rx="1.5" fill="#5eead4" />
        <rect x="6" y="14" width="14" height="3" rx="1.5" fill="#93c5fd" />
      </g>
    </svg>
  );
}

export function OtpBottomArtwork({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 360 135" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="dpOtpWave" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#071535" />
          <stop offset="60%" stopColor="#0d3b66" />
          <stop offset="100%" stopColor="#0d9488" />
        </linearGradient>
        <linearGradient id="dpPhoneBg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#dbeafe" />
        </linearGradient>
      </defs>

      <path d="M0 95 C90 65, 165 128, 265 92 C312 75, 338 58, 360 66 L360 135 L0 135 Z" fill="#0ea5e9" fillOpacity="0.16" />
      <path d="M0 108 C95 82, 175 132, 275 104 C318 92, 342 80, 360 88 L360 135 L0 135 Z" fill="url(#dpOtpWave)" />

      {/* Megaphone left */}
      <g transform="translate(64 46) rotate(-14)">
        <path d="M-16 0 L14 -12 L14 18 L-16 8 Z" fill="#2563eb" />
        <ellipse cx="14" cy="3" rx="4.5" ry="15" fill="#0ea5e9" />
        <path d="M-10 8 L-6 20 L0 19 L-4 9 Z" fill="#0f172a" />
      </g>

      {/* Mini chart card */}
      <g transform="translate(56 80) rotate(-6)">
        <rect width="38" height="30" rx="7" fill="#1d4ed8" />
        <rect x="7" y="16" width="5" height="9" rx="1.5" fill="#93c5fd" />
        <rect x="15" y="12" width="5" height="13" rx="1.5" fill="#5eead4" />
        <rect x="23" y="7" width="5" height="18" rx="1.5" fill="#ffffff" />
      </g>

      {/* Tilted OTP Smartphone */}
      <g transform="translate(140 12) rotate(7)">
        <rect x="0" y="0" width="96" height="118" rx="16" fill="#0f172a" />
        <rect x="5" y="5" width="86" height="108" rx="12" fill="url(#dpPhoneBg)" />
        <rect x="34" y="10" width="28" height="4" rx="2" fill="#94a3b8" opacity="0.5" />
        {/* Teal shield */}
        <path d="M48 24 L65 31 V46 C65 57 57 65 48 69 C39 65 31 57 31 46 V31 Z" fill="#0d9488" />
        <path d="M42 46 L46.5 50.5 L55 41.5" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <text x="48" y="84" textAnchor="middle" fontSize="11" fontWeight="800" fill="#0f172a" fontFamily="system-ui, sans-serif">
          OTP
        </text>
        <text x="48" y="99" textAnchor="middle" fontSize="13" fontWeight="800" fill="#2563eb" letterSpacing="2" fontFamily="system-ui, sans-serif">
          ••••
        </text>
      </g>

      {/* Rising bar chart right */}
      <g transform="translate(274 52)">
        <rect x="0" y="28" width="9" height="18" rx="2.5" fill="#38bdf8" />
        <rect x="13" y="20" width="9" height="26" rx="2.5" fill="#2563eb" />
        <rect x="26" y="10" width="9" height="36" rx="2.5" fill="#0d9488" />
        <path d="M2 22 L17 11 L32 2 M32 2 L24 2 M32 2 L32 10" stroke="#0d9488" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}
