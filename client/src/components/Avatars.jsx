import React from 'react';
import ironManImg from '../assets/hero-ironman.png';
import blackWidowImg from '../assets/hero-blackwidow.png';
import pantherImg from '../assets/hero-panther.png';
import spiderManImg from '../assets/hero-spiderman.png';
import spiderWomanImg from '../assets/hero-spiderwoman.png';
import doneHeroImg from '../assets/hero-done.png';

export const DONE_HERO_IMG = doneHeroImg;

// Crisp pixel-art SVG data URIs for additional Stitch hero cards
function svgDataUri(svg) {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const wandaImg = svgDataUri(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges">
    <rect width="16" height="16" fill="#FFFFFF"/>
    <rect x="4" y="2" width="8" height="2" fill="#7A1D2B"/>
    <rect x="3" y="4" width="10" height="4" fill="#A12438"/>
    <rect x="5" y="3" width="1" height="2" fill="#E11D48"/>
    <rect x="10" y="3" width="1" height="2" fill="#E11D48"/>
    <rect x="6" y="4" width="4" height="1" fill="#F43F5E"/>
    <rect x="5" y="5" width="6" height="4" fill="#FCD5B5"/>
    <rect x="6" y="6" width="1" height="1" fill="#E11D48"/>
    <rect x="9" y="6" width="1" height="1" fill="#E11D48"/>
    <rect x="4" y="9" width="8" height="4" fill="#991B1B"/>
    <rect x="6" y="9" width="4" height="3" fill="#DC2626"/>
    <rect x="2" y="9" width="2" height="2" fill="#F43F5E"/>
    <rect x="12" y="9" width="2" height="2" fill="#F43F5E"/>
    <rect x="5" y="13" width="2" height="2" fill="#1A1B21"/>
    <rect x="9" y="13" width="2" height="2" fill="#1A1B21"/>
  </svg>`
);

const hulkImg = svgDataUri(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges">
    <rect width="16" height="16" fill="#FFFFFF"/>
    <rect x="4" y="2" width="8" height="2" fill="#1A1B21"/>
    <rect x="4" y="4" width="8" height="4" fill="#22C55E"/>
    <rect x="5" y="5" width="2" height="1" fill="#1A1B21"/>
    <rect x="9" y="5" width="2" height="1" fill="#1A1B21"/>
    <rect x="6" y="7" width="4" height="1" fill="#14532D"/>
    <rect x="2" y="8" width="12" height="4" fill="#16A34A"/>
    <rect x="4" y="12" width="8" height="2" fill="#7E22CE"/>
    <rect x="4" y="14" width="3" height="1" fill="#15803D"/>
    <rect x="9" y="14" width="3" height="1" fill="#15803D"/>
  </svg>`
);

const waspImg = svgDataUri(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges">
    <rect width="16" height="16" fill="#FFFFFF"/>
    <rect x="1" y="7" width="3" height="3" fill="#BAE6FD"/>
    <rect x="12" y="7" width="3" height="3" fill="#BAE6FD"/>
    <rect x="5" y="2" width="6" height="2" fill="#451A03"/>
    <rect x="5" y="4" width="6" height="4" fill="#FCD5B5"/>
    <rect x="5" y="5" width="6" height="2" fill="#EAB308"/>
    <rect x="6" y="5" width="1" height="1" fill="#1A1B21"/>
    <rect x="9" y="5" width="1" height="1" fill="#1A1B21"/>
    <rect x="5" y="8" width="6" height="5" fill="#1A1B21"/>
    <rect x="6" y="9" width="4" height="3" fill="#FACC15"/>
    <rect x="5" y="13" width="2" height="2" fill="#1A1B21"/>
    <rect x="9" y="13" width="2" height="2" fill="#1A1B21"/>
  </svg>`
);

const captainImg = svgDataUri(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges">
    <rect width="16" height="16" fill="#FFFFFF"/>
    <rect x="5" y="2" width="6" height="4" fill="#1D4ED8"/>
    <rect x="7" y="3" width="2" height="1" fill="#FFFFFF"/>
    <rect x="5" y="6" width="6" height="2" fill="#FCD5B5"/>
    <rect x="6" y="5" width="1" height="1" fill="#FFFFFF"/>
    <rect x="9" y="5" width="1" height="1" fill="#FFFFFF"/>
    <rect x="4" y="8" width="8" height="4" fill="#1D4ED8"/>
    <rect x="7" y="9" width="2" height="2" fill="#FFFFFF"/>
    <rect x="11" y="8" width="4" height="4" fill="#DC2626"/>
    <rect x="12" y="9" width="2" height="2" fill="#FFFFFF"/>
    <rect x="5" y="12" width="2" height="3" fill="#1E3A8A"/>
    <rect x="9" y="12" width="2" height="3" fill="#1E3A8A"/>
    <rect x="5" y="14" width="2" height="1" fill="#DC2626"/>
    <rect x="9" y="14" width="2" height="1" fill="#DC2626"/>
  </svg>`
);

export const AVATARS = [
  { id: 'ironman', label: 'Iron Man', src: ironManImg },
  { id: 'blackwidow', label: 'Black Widow', src: blackWidowImg },
  { id: 'panther', label: 'Panther', src: pantherImg },
  { id: 'spiderman', label: 'Spider Man', src: spiderManImg },
  { id: 'spiderwoman', label: 'Spider Woman', src: spiderWomanImg },
  { id: 'wanda', label: 'Wanda', src: wandaImg },
  { id: 'hulk', label: 'Hulk', src: hulkImg },
  { id: 'wasp', label: 'Wasp', src: waspImg },
  { id: 'captain', label: 'Captain', src: captainImg },
];

const LEGACY_MAP = {
  eye: 'ironman',
  scan: 'blackwidow',
  radar: 'panther',
  fingerprint: 'spiderman',
  bot: 'spiderwoman',
  cpu: 'captain',
  zap: 'wanda',
  ghost: 'panther',
  shield: 'captain',
  sparkles: 'wasp',
  cipher: 'ironman',
};

export function getAvatar(avatarId) {
  const mappedId = LEGACY_MAP[avatarId] || avatarId;
  return AVATARS.find((a) => a.id === mappedId) || AVATARS[0];
}

export function getAvatarSrc(avatarId) {
  return getAvatar(avatarId).src;
}

export function AvatarBadge({ avatarId, size = 'md', className = '', rounded = 'sm', floating = false }) {
  const { label, src } = getAvatar(avatarId);

  const sizes = {
    xs: 'w-7 h-7',
    sm: 'w-8 h-8',
    md: 'w-11 h-11',
    lg: 'w-16 h-16',
    xl: 'w-20 h-20',
  };

  const radius = rounded === 'full' ? 'rounded-full' : rounded === 'lg' ? 'rounded-lg' : 'rounded-sm';

  return (
    <div
      className={`bg-light-surface-bright border-2 border-ink overflow-hidden flex items-center justify-center shrink-0 ${
        sizes[size] || sizes.md
      } ${radius} ${className}`}
    >
      <img
        src={src}
        alt={`${label} pixel sprite`}
        className={`w-full h-full object-contain ${floating ? 'hero-float' : ''}`}
      />
    </div>
  );
}
