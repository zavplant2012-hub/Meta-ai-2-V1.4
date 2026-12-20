import { useState } from 'react';
import { META2_AVATAR_PATH } from '../lib/meta2Rules';

interface Meta2AvatarProps {
  size?: 'sm' | 'md' | 'lg';
}

export function Meta2Avatar({ size = 'md' }: Meta2AvatarProps) {
  const [fallbackSrc, setFallbackSrc] = useState<string>(META2_AVATAR_PATH);

  const sizeClass =
    size === 'sm'
      ? 'w-8 h-8 rounded-[9px]'
      : size === 'lg'
        ? 'w-20 h-20 rounded-[20px]'
        : 'w-10 h-10 rounded-[11px]';

  const isCutout = fallbackSrc === META2_AVATAR_PATH;

  return (
    <div
      className={`${sizeClass} bg-white border border-slate-200/80 dark:border-slate-700/80 overflow-hidden flex items-center justify-center shrink-0 shadow-xs`}
    >
      <img
        src={fallbackSrc}
        alt="Meta Ai 2 logo"
        referrerPolicy="no-referrer"
        onError={() => {
          if (fallbackSrc !== '/pwa-512x512.png') {
            setFallbackSrc('/pwa-512x512.png');
          }
        }}
        className={isCutout ? 'w-[145%] h-[145%] max-w-none object-contain' : 'w-full h-full object-contain'}
      />
    </div>
  );
}
