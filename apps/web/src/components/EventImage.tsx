import type { EventCategory } from '@ticketcraft/shared';
import { useState, type ReactNode } from 'react';

export interface EventImageProps {
  src: string | null;
  category: EventCategory;
  alt: string;
  priority?: boolean;
  className?: string;
}

export function EventImage({
  src,
  category,
  alt,
  priority = false,
  className = '',
}: EventImageProps): ReactNode {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const fallbackSrc = `/images/fallback/${category}.webp`;
  const effectiveSrc = src && failedSrc !== src ? src : fallbackSrc;

  return (
    <div className={`aspect-video w-full overflow-hidden bg-surface-low ${className}`.trim()}>
      <img
        src={effectiveSrc}
        alt={alt}
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => {
          if (src && effectiveSrc === src) {
            setFailedSrc(src);
          }
        }}
        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
      />
    </div>
  );
}
