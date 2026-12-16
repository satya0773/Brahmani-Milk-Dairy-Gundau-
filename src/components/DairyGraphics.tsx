import React from 'react';

export const MilkSplashBadge: React.FC<{ className?: string }> = ({
  className = 'w-14 h-14',
}) => (
  <svg
    viewBox="0 0 96 96"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <defs>
      <radialGradient id="milkCrownGrad" cx="50%" cy="62%" r="55%">
        <stop offset="0%" stopColor="#ffffff" />
        <stop offset="72%" stopColor="#f2fbff" />
        <stop offset="100%" stopColor="#d4ecf2" />
      </radialGradient>
      <filter id="milkSoftShadow" x="-10%" y="-10%" width="120%" height="125%">
        <feDropShadow dx="0" dy="2" stdDeviation="2" floodColor="#0a4a24" floodOpacity="0.32" />
      </filter>
    </defs>
    {/* Subtle green leaf peeking behind milk splash */}
    <path
      d="M8 62 C3 46, 15 34, 30 43 C24 54, 18 62, 8 62 Z"
      fill="#48d63e"
    />
    {/* Floating milk droplets */}
    <circle cx="24" cy="24" r="3.4" fill="#ffffff" />
    <circle cx="44" cy="14" r="4" fill="#ffffff" />
    <circle cx="67" cy="21" r="3.2" fill="#ffffff" />
    <circle cx="79" cy="36" r="2.7" fill="#ffffff" />
    <circle cx="15" cy="39" r="2.6" fill="#ffffff" />
    {/* Crown milk splash body */}
    <g filter="url(#milkSoftShadow)">
      <path
        d="M12 69 C18 62, 23 50, 21 36 C26 42, 31 53, 35 55 C39 45, 42 29, 46 21 C49 33, 52 49, 57 53 C63 45, 68 35, 75 28 C72 41, 69 54, 74 61 C80 58, 86 53, 89 50 C85 62, 79 71, 68 76 C54 82, 34 82, 21 76 C15 74, 10 72, 12 69 Z"
        fill="url(#milkCrownGrad)"
      />
      <ellipse cx="49" cy="73" rx="30" ry="7.5" fill="#ffffff" opacity="0.95" />
    </g>
  </svg>
);

export const SteelMilkCanIcon: React.FC<{ className?: string }> = ({
  className = 'w-11 h-14',
}) => (
  <svg
    viewBox="0 0 64 80"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="steelBody" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stopColor="#6c8fa8" />
        <stop offset="22%" stopColor="#d9f0ff" />
        <stop offset="42%" stopColor="#ffffff" />
        <stop offset="68%" stopColor="#94b8d4" />
        <stop offset="88%" stopColor="#c9e4f7" />
        <stop offset="100%" stopColor="#557791" />
      </linearGradient>
      <linearGradient id="steelLid" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stopColor="#5d7f99" />
        <stop offset="38%" stopColor="#eef9ff" />
        <stop offset="75%" stopColor="#86acc9" />
        <stop offset="100%" stopColor="#4c6b82" />
      </linearGradient>
      <filter id="canShadow" x="-15%" y="-10%" width="130%" height="125%">
        <feDropShadow dx="0" dy="2" stdDeviation="2" floodColor="#063317" floodOpacity="0.4" />
      </filter>
    </defs>
    <g filter="url(#canShadow)">
      {/* Side handles */}
      <path
        d="M15 24 C8 25, 8 34, 15 35"
        stroke="#4f7490"
        strokeWidth="3.2"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M49 24 C56 25, 56 34, 49 35"
        stroke="#4f7490"
        strokeWidth="3.2"
        strokeLinecap="round"
        fill="none"
      />
      {/* Top lid handle */}
      <path
        d="M23 11 C23 5, 41 5, 41 11"
        stroke="#4a6f8a"
        strokeWidth="3"
        strokeLinecap="round"
        fill="none"
      />
      {/* Lid cap */}
      <rect x="19" y="10" width="26" height="6" rx="2.5" fill="url(#steelLid)" stroke="#4c6d87" strokeWidth="1" />
      {/* Neck */}
      <rect x="21" y="16" width="22" height="7" fill="url(#steelBody)" />
      {/* Shoulder taper */}
      <path
        d="M21 23 L13 33 L13 71 C13 74.5, 51 74.5, 51 71 L51 33 L43 23 Z"
        fill="url(#steelBody)"
        stroke="#52748f"
        strokeWidth="1.1"
      />
      {/* Horizontal structural ribs */}
      <path d="M13.5 34 Q32 37.5 50.5 34" stroke="#6489a6" strokeWidth="1.6" fill="none" />
      <path d="M13.5 64 Q32 67.5 50.5 64" stroke="#6489a6" strokeWidth="1.6" fill="none" />
      {/* Subtle emblem */}
      <ellipse cx="32" cy="49" rx="5.5" ry="6.8" fill="#5e8db0" opacity="0.35" />
      <path
        d="M32 44.5 C34.5 48, 35.5 50.2, 35.5 51.8 C35.5 53.7, 34 55, 32 55 C30 55, 28.5 53.7, 28.5 51.8 C28.5 50.2, 29.5 48, 32 44.5 Z"
        fill="#ffffff"
        opacity="0.8"
      />
    </g>
  </svg>
);

export const GreenLeavesCluster: React.FC<{
  side: 'left' | 'right';
  className?: string;
}> = ({ side, className = 'w-12 h-14' }) => (
  <svg
    viewBox="0 0 60 70"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    style={side === 'right' ? { transform: 'scaleX(-1)' } : undefined}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id={`leafG1_${side}`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#9af23c" />
        <stop offset="55%" stopColor="#3ec42d" />
        <stop offset="100%" stopColor="#147a1f" />
      </linearGradient>
      <linearGradient id={`leafG2_${side}`} x1="0" y1="1" x2="1" y2="0">
        <stop offset="0%" stopColor="#75e32b" />
        <stop offset="100%" stopColor="#1c8c28" />
      </linearGradient>
    </defs>
    {/* Top leaf */}
    <path
      d="M52 38 C38 22, 22 10, 12 7 C12 24, 24 38, 44 46 Z"
      fill={`url(#leafG1_${side})`}
    />
    <path d="M16 12 Q32 28 48 42" stroke="#c8ff8c" strokeWidth="1.2" opacity="0.7" />
    {/* Middle leaf */}
    <path
      d="M54 50 C34 40, 14 36, 4 39 C12 52, 28 58, 48 56 Z"
      fill={`url(#leafG2_${side})`}
    />
    <path d="M8 41 Q28 47 50 53" stroke="#b6f772" strokeWidth="1.1" opacity="0.7" />
    {/* Bottom accent leaf */}
    <path
      d="M50 56 C36 58, 22 61, 14 67 C28 68, 42 66, 54 60 Z"
      fill="#2aa82d"
    />
  </svg>
);

export const DairyCowsPasture: React.FC<{ className?: string }> = ({
  className = 'w-64 h-full',
}) => (
  <svg
    viewBox="0 0 320 72"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    preserveAspectRatio="xMaxYMax slice"
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="pastureGrass" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#72d645" />
        <stop offset="100%" stopColor="#2c9931" />
      </linearGradient>
      <linearGradient id="hillFar" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#92e366" />
        <stop offset="100%" stopColor="#48b33b" />
      </linearGradient>
    </defs>

    {/* Distant lush trees */}
    <ellipse cx="145" cy="40" rx="22" ry="15" fill="#4aa83c" opacity="0.75" />
    <ellipse cx="172" cy="36" rx="28" ry="18" fill="#3a9430" opacity="0.82" />
    <ellipse cx="212" cy="39" rx="24" ry="16" fill="#46a339" opacity="0.75" />
    <ellipse cx="255" cy="34" rx="26" ry="18" fill="#388f2f" opacity="0.8" />
    <ellipse cx="294" cy="38" rx="28" ry="17" fill="#46a339" opacity="0.78" />

    {/* Rolling green hills */}
    <path d="M0 72 Q90 48 185 54 T320 48 L320 72 Z" fill="url(#hillFar)" />
    <path d="M0 72 Q120 55 230 60 T320 56 L320 72 Z" fill="url(#pastureGrass)" />

    {/* Background grazing cows */}
    <g transform="translate(185, 42) scale(0.55)">
      <ellipse cx="22" cy="18" rx="16" ry="9" fill="#ffffff" />
      <ellipse cx="19" cy="16" rx="6" ry="5" fill="#1e242b" />
      <ellipse cx="30" cy="19" rx="4" ry="4" fill="#1e242b" />
      <circle cx="8" cy="15" r="5" fill="#1e242b" />
      <rect x="11" y="25" width="3" height="11" fill="#ffffff" />
      <rect x="29" y="25" width="3" height="11" fill="#1e242b" />
    </g>
    <g transform="translate(242, 40) scale(0.62)">
      <ellipse cx="24" cy="18" rx="17" ry="10" fill="#ffffff" />
      <ellipse cx="16" cy="17" rx="7" ry="6" fill="#1e242b" />
      <ellipse cx="32" cy="16" rx="5" ry="5" fill="#1e242b" />
      <circle cx="40" cy="14" r="5.5" fill="#ffffff" />
      <circle cx="41" cy="13" r="3" fill="#1e242b" />
      <rect x="13" y="26" width="3.2" height="12" fill="#1e242b" />
      <rect x="31" y="26" width="3.2" height="12" fill="#ffffff" />
    </g>

    {/* Foreground Holstein Cow 1 (Left-facing) */}
    <g transform="translate(28, 16)">
      {/* Legs */}
      <rect x="16" y="34" width="4.5" height="20" rx="1.5" fill="#1b2026" />
      <rect x="24" y="35" width="4.5" height="19" rx="1.5" fill="#ffffff" />
      <rect x="44" y="35" width="4.5" height="19" rx="1.5" fill="#1b2026" />
      <rect x="52" y="34" width="4.5" height="20" rx="1.5" fill="#ffffff" />
      {/* Body */}
      <path
        d="M14 21 C14 13, 56 12, 58 22 C60 32, 55 38, 45 38 L22 38 C14 38, 12 31, 14 21 Z"
        fill="#ffffff"
        stroke="#2a333d"
        strokeWidth="0.9"
      />
      {/* Black Holstein patches */}
      <path d="M22 14 C31 14, 34 23, 27 29 C22 32, 16 28, 17 20 Z" fill="#1a1f24" />
      <path d="M40 16 C48 15, 56 20, 55 29 C49 32, 41 28, 40 16 Z" fill="#1a1f24" />
      {/* Udder */}
      <ellipse cx="45" cy="38" rx="6" ry="3.2" fill="#f7c8d0" />
      {/* Neck & Head */}
      <path d="M16 17 L6 12 L2 21 L9 26 L18 25 Z" fill="#1a1f24" />
      <ellipse cx="5" cy="21" rx="3.8" ry="2.8" fill="#f2d5da" />
      {/* Ears & horns */}
      <ellipse cx="10" cy="11" rx="3" ry="1.5" transform="rotate(-20 10 11)" fill="#1a1f24" />
      <circle cx="7.5" cy="16.5" r="1.1" fill="#ffffff" />
    </g>

    {/* Foreground Holstein Cow 2 (Front-facing prominent) */}
    <g transform="translate(88, 10)">
      {/* Legs */}
      <rect x="13" y="36" width="5" height="24" rx="1.5" fill="#ffffff" stroke="#2c353f" strokeWidth="0.6" />
      <rect x="23" y="37" width="5" height="23" rx="1.5" fill="#1a1f24" />
      <rect x="40" y="36" width="5" height="24" rx="1.5" fill="#ffffff" stroke="#2c353f" strokeWidth="0.6" />
      <rect x="49" y="35" width="4.5" height="24" rx="1.5" fill="#1a1f24" />
      {/* Body */}
      <path
        d="M12 20 C12 11, 52 11, 55 22 C57 33, 52 40, 42 40 L20 40 C12 40, 10 31, 12 20 Z"
        fill="#ffffff"
        stroke="#252d36"
        strokeWidth="0.9"
      />
      {/* Patches */}
      <path d="M14 17 C22 13, 30 20, 27 31 C21 35, 13 31, 14 17 Z" fill="#1a1f24" />
      <path d="M36 14 C46 13, 54 19, 52 30 C46 33, 38 28, 36 14 Z" fill="#1a1f24" />
      {/* Head facing forward */}
      <ellipse cx="22" cy="16" rx="8.5" ry="10.5" fill="#1a1f24" />
      <path d="M19 8 L25 8 L24 22 L20 22 Z" fill="#ffffff" />
      <ellipse cx="22" cy="24" rx="6" ry="3.8" fill="#f2cfd6" />
      {/* Ears */}
      <ellipse cx="12.5" cy="12" rx="4.5" ry="2" transform="rotate(-18 12.5 12)" fill="#1a1f24" />
      <ellipse cx="31.5" cy="12" rx="4.5" ry="2" transform="rotate(18 31.5 12)" fill="#1a1f24" />
      {/* Eyes */}
      <circle cx="17.8" cy="15.5" r="1.2" fill="#ffffff" />
      <circle cx="26.2" cy="15.5" r="1.2" fill="#ffffff" />
    </g>
  </svg>
);

export const CalendarInputIcon: React.FC<{ className?: string }> = ({
  className = 'w-5 h-5',
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <rect x="2.5" y="4" width="19" height="17.5" rx="2" fill="#ffffff" stroke="#3b6ea5" strokeWidth="1.5" />
    <path d="M2.5 6 C2.5 4.9, 3.4 4, 4.5 4 L19.5 4 C20.6 4, 21.5 4.9, 21.5 6 L21.5 9 L2.5 9 Z" fill="#2176d2" />
    <rect x="6" y="2" width="2" height="4" rx="1" fill="#154d8a" />
    <rect x="16" y="2" width="2" height="4" rx="1" fill="#154d8a" />
    <rect x="5.5" y="11" width="2.5" height="2.2" rx="0.4" fill="#3b78bd" />
    <rect x="9.5" y="11" width="2.5" height="2.2" rx="0.4" fill="#3b78bd" />
    <rect x="13.5" y="11" width="2.5" height="2.2" rx="0.4" fill="#e53935" />
    <rect x="17" y="11" width="2" height="2.2" rx="0.4" fill="#3b78bd" />
    <rect x="5.5" y="14.8" width="2.5" height="2.2" rx="0.4" fill="#3b78bd" />
    <rect x="9.5" y="14.8" width="2.5" height="2.2" rx="0.4" fill="#f59e0b" />
    <rect x="13.5" y="14.8" width="2.5" height="2.2" rx="0.4" fill="#3b78bd" />
    <rect x="17" y="14.8" width="2" height="2.2" rx="0.4" fill="#3b78bd" />
    <rect x="5.5" y="18.2" width="2.5" height="1.8" rx="0.4" fill="#3b78bd" />
    <rect x="9.5" y="18.2" width="2.5" height="1.8" rx="0.4" fill="#3b78bd" />
  </svg>
);

export const FooterWaveBackground: React.FC = () => (
  <svg
    viewBox="0 0 1440 54"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className="absolute inset-0 w-full h-full pointer-events-none"
    preserveAspectRatio="none"
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="waveBase" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stopColor="#12803c" />
        <stop offset="45%" stopColor="#25ad57" />
        <stop offset="80%" stopColor="#199648" />
        <stop offset="100%" stopColor="#0f7035" />
      </linearGradient>
      <linearGradient id="waveSilk" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stopColor="#e8fff1" stopOpacity="0.95" />
        <stop offset="35%" stopColor="#9cf2be" stopOpacity="0.55" />
        <stop offset="75%" stopColor="#e2ffec" stopOpacity="0.88" />
        <stop offset="100%" stopColor="#72e09d" stopOpacity="0.7" />
      </linearGradient>
    </defs>
    {/* Lush green wave fill */}
    <path
      d="M0 24 C160 4, 340 42, 620 26 C920 8, 1180 34, 1440 12 L1440 54 L0 54 Z"
      fill="url(#waveBase)"
    />
    {/* Glossy silky white-mint highlight ribbon */}
    <path
      d="M0 30 C180 2, 390 48, 680 24 C960 0, 1200 34, 1440 16 L1440 24 C1200 42, 960 12, 680 34 C390 56, 180 14, 0 38 Z"
      fill="url(#waveSilk)"
    />
  </svg>
);

export const CornerLeavesAccent: React.FC = () => (
  <>
    {/* Top-left leaves peeking behind entry card matching screenshot */}
    <svg
      viewBox="0 0 64 110"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="pointer-events-none fixed left-0 top-[62px] w-11 h-20 z-0 opacity-95"
      aria-hidden="true"
    >
      <path d="M0 8 C28 16, 44 40, 34 72 C16 58, 4 38, 0 8 Z" fill="#32bf28" />
      <path d="M0 44 C18 46, 30 62, 22 92 C8 82, 0 64, 0 44 Z" fill="#5ce63c" />
    </svg>
    {/* Mid-left leaf accent near bottom of entry card */}
    <svg
      viewBox="0 0 56 76"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="pointer-events-none fixed left-0 top-[350px] w-8 h-12 z-0 opacity-90"
      aria-hidden="true"
    >
      <path d="M0 10 C22 14, 34 32, 26 60 C10 52, 0 36, 0 10 Z" fill="#46d435" />
    </svg>
  </>
);
