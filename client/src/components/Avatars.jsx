import React from 'react';
import {
  Bot,
  Cpu,
  Eye,
  Fingerprint,
  Ghost,
  Radar,
  ScanFace,
  ShieldAlert,
  Sparkles,
  Zap,
} from 'lucide-react';

export const AVATARS = [
  { id: 'eye', label: 'Hawk Eye', Icon: Eye, bg: 'from-cyan-500 to-blue-600' },
  { id: 'scan', label: 'Scanner', Icon: ScanFace, bg: 'from-emerald-400 to-teal-600' },
  { id: 'radar', label: 'Radar', Icon: Radar, bg: 'from-violet-500 to-indigo-600' },
  { id: 'fingerprint', label: 'Forensic', Icon: Fingerprint, bg: 'from-amber-400 to-orange-600' },
  { id: 'bot', label: 'Synth', Icon: Bot, bg: 'from-rose-500 to-pink-600' },
  { id: 'cpu', label: 'Core', Icon: Cpu, bg: 'from-sky-400 to-cyan-600' },
  { id: 'zap', label: 'Pulse', Icon: Zap, bg: 'from-yellow-400 to-amber-600' },
  { id: 'ghost', label: 'Phantom', Icon: Ghost, bg: 'from-fuchsia-500 to-purple-700' },
  { id: 'shield', label: 'Sentinel', Icon: ShieldAlert, bg: 'from-red-500 to-rose-700' },
  { id: 'sparkles', label: 'Muse', Icon: Sparkles, bg: 'from-teal-400 to-emerald-600' },
];

export function AvatarBadge({ avatarId, size = 'md', className = '' }) {
  const found = AVATARS.find((a) => a.id === avatarId) || AVATARS[0];
  const { Icon, bg } = found;
  const sizes = {
    sm: 'w-8 h-8 rounded-lg',
    md: 'w-11 h-11 rounded-xl',
    lg: 'w-16 h-16 rounded-2xl',
    xl: 'w-20 h-20 rounded-2xl',
  };
  const iconSizes = {
    sm: 16,
    md: 22,
    lg: 32,
    xl: 40,
  };

  return (
    <div
      className={`bg-gradient-to-br ${bg} flex items-center justify-center text-white shadow-lg shrink-0 ${sizes[size] || sizes.md} ${className}`}
    >
      <Icon size={iconSizes[size] || 22} strokeWidth={2.2} />
    </div>
  );
}
