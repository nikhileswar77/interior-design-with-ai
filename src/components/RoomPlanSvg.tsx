import { useState } from 'react';
import type { RoomCategory } from '../types/scene';

export function RoomPlanSvg({ roomType, className = '' }: { roomType: RoomCategory; className?: string }) {
  return (
    <div
      className={`relative flex items-center justify-center overflow-hidden bg-[#EAE5DC] dark:bg-[#211F1B] ${className}`}
    >
      <svg
        viewBox="0 0 320 240"
        className="h-full w-full text-[#8A7152] dark:text-[#B59C7A]"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label={`${roomType} architectural floor plan`}
      >
        <defs>
          <pattern id={`grid-${roomType}`} width="24" height="24" patternUnits="userSpaceOnUse">
            <path d="M 24 0 L 0 0 0 24" fill="none" stroke="currentColor" strokeOpacity="0.1" strokeWidth="0.7" />
          </pattern>
        </defs>
        <rect width="320" height="240" fill={`url(#grid-${roomType})`} />
        <rect x="44" y="34" width="232" height="172" stroke="currentColor" strokeWidth="2.4" />
        {/* Window opening */}
        <line x1="44" y1="78" x2="44" y2="152" stroke="#EFECE6" strokeWidth="4.5" />
        <line x1="41" y1="78" x2="41" y2="152" stroke="currentColor" strokeWidth="1" />
        <line x1="47" y1="78" x2="47" y2="152" stroke="currentColor" strokeWidth="1" />
        {/* Door swing */}
        <path d="M 276 172 L 246 172 A 30 30 0 0 0 276 142" stroke="currentColor" strokeOpacity="0.55" strokeWidth="1.2" strokeDasharray="3 3" />

        {roomType === 'bathroom' && (
          <>
            <rect x="64" y="50" width="96" height="48" rx="18" stroke="currentColor" strokeWidth="1.4" />
            <rect x="72" y="58" width="80" height="32" rx="12" stroke="currentColor" strokeOpacity="0.5" strokeWidth="1" />
            <rect x="190" y="48" width="70" height="28" stroke="currentColor" strokeWidth="1.4" />
            <circle cx="225" cy="62" r="8" stroke="currentColor" strokeOpacity="0.7" strokeWidth="1.1" />
            <circle cx="72" cy="176" r="14" stroke="currentColor" strokeOpacity="0.55" strokeWidth="1.1" />
          </>
        )}

        {roomType === 'study' && (
          <>
            <rect x="130" y="54" width="86" height="36" stroke="currentColor" strokeWidth="1.4" />
            <rect x="160" y="96" width="26" height="22" rx="4" stroke="currentColor" strokeWidth="1.2" />
            <rect x="58" y="48" width="24" height="72" stroke="currentColor" strokeOpacity="0.65" strokeWidth="1.1" />
            <circle cx="106" cy="158" r="20" stroke="currentColor" strokeWidth="1.3" />
            <rect x="82" y="134" width="128" height="58" stroke="currentColor" strokeOpacity="0.28" strokeWidth="1" strokeDasharray="4 4" />
          </>
        )}

        {roomType === 'studio' && (
          <>
            {/* Living zone */}
            <rect x="64" y="54" width="84" height="30" stroke="currentColor" strokeWidth="1.3" />
            <rect x="82" y="94" width="44" height="26" stroke="currentColor" strokeWidth="1.1" />
            {/* Sleeping zone */}
            <rect x="192" y="52" width="68" height="74" stroke="currentColor" strokeWidth="1.3" />
            <rect x="200" y="58" width="22" height="12" stroke="currentColor" strokeOpacity="0.6" strokeWidth="1" />
            <rect x="228" y="58" width="22" height="12" stroke="currentColor" strokeOpacity="0.6" strokeWidth="1" />
            {/* Kitchen island & dining */}
            <rect x="180" y="156" width="68" height="28" stroke="currentColor" strokeWidth="1.3" />
            <rect x="74" y="154" width="62" height="32" stroke="currentColor" strokeWidth="1.2" />
            <line x1="172" y1="34" x2="172" y2="128" stroke="currentColor" strokeOpacity="0.35" strokeDasharray="5 4" strokeWidth="1.2" />
          </>
        )}

        {!['bathroom', 'study', 'studio'].includes(roomType) && (
          <>
            <rect x="76" y="64" width="110" height="44" stroke="currentColor" strokeWidth="1.3" />
            <rect x="98" y="122" width="64" height="34" stroke="currentColor" strokeWidth="1.1" />
            <circle cx="224" cy="118" r="22" stroke="currentColor" strokeWidth="1.2" />
          </>
        )}
      </svg>
    </div>
  );
}

export function ResilientRoomImage({
  src,
  alt,
  roomType,
  className = '',
}: {
  src?: string;
  alt: string;
  roomType: RoomCategory;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return <RoomPlanSvg roomType={roomType} className={className} />;
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
