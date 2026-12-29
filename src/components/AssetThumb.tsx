import { useEffect, useRef, useState } from 'react';
import { getCachedAssetThumbnail, renderAssetThumbnail } from '../three/assetEngine';
import type { AssetCatalogItem, MaterialVariant } from '../types/scene';

interface AssetThumbProps {
  asset: AssetCatalogItem;
  variant: MaterialVariant;
  className?: string;
  imgClassName?: string;
}

export function AssetThumb({
  asset,
  variant,
  className = '',
  imgClassName = '',
}: AssetThumbProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [src, setSrc] = useState<string | null>(() => getCachedAssetThumbnail(asset, variant) ?? null);
  const [failed, setFailed] = useState(false);
  const [visible, setVisible] = useState(false);

  // Immediately pick up cache hit when variant changes
  useEffect(() => {
    const cached = getCachedAssetThumbnail(asset, variant);
    if (cached) {
      setSrc(cached);
      setFailed(false);
    } else {
      setSrc(null);
      setFailed(false);
    }
  }, [asset.id, variant.id, variant.color, variant.secondaryColor]);

  // Lazy visibility detection via IntersectionObserver
  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: '160px' }
    );
    io.observe(node);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    const cached = getCachedAssetThumbnail(asset, variant);
    if (cached) {
      setSrc(cached);
      return;
    }
    let cancelled = false;
    renderAssetThumbnail(asset, variant).then((url) => {
      if (cancelled) return;
      if (url) {
        setSrc(url);
        setFailed(false);
      } else {
        setFailed(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [visible, asset, variant]);

  return (
    <div
      ref={containerRef}
      className={`relative flex items-center justify-center overflow-hidden bg-[#E9E3D9] dark:bg-[#23211C] ${className}`}
    >
      {src ? (
        <img
          src={src}
          alt={`${asset.name} — ${variant.label}`}
          draggable={false}
          className={`h-full w-full object-contain transition-opacity duration-200 ${imgClassName}`}
        />
      ) : failed ? (
        <div
          className="h-12 w-20 rounded-sm border border-black/15 shadow-sm"
          style={{
            backgroundColor: variant.color,
            boxShadow: variant.secondaryColor
              ? `inset 0 -8px 0 0 ${variant.secondaryColor}`
              : undefined,
          }}
        />
      ) : (
        <div className="flex flex-col items-center gap-2 text-[#8E887E] dark:text-[#7A746A]">
          <div
            className="h-10 w-16 rounded-sm border border-black/10 opacity-45"
            style={{
              backgroundColor: variant.color,
              boxShadow: variant.secondaryColor
                ? `inset 0 -6px 0 0 ${variant.secondaryColor}`
                : undefined,
            }}
          />
        </div>
      )}
    </div>
  );
}
