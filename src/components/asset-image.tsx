'use client';

import { useEffect, useState } from 'react';
import { getAssetBlob } from '@/lib/assets';

/**
 * Renders a stored Blob asset without letting large data URLs sit in React
 * state or project records. Legacy projects pass their inline `src` as the
 * fallback while the Blob loads.
 */
export function AssetImage({
  assetId,
  fallbackSrc,
  alt,
  className,
}: {
  assetId?: string;
  fallbackSrc?: string;
  alt: string;
  className?: string;
}) {
  const [src, setSrc] = useState(fallbackSrc ?? '');

  useEffect(() => {
    setSrc(fallbackSrc ?? '');
    if (!assetId) return;
    let cancelled = false;
    let objectUrl: string | null = null;
    getAssetBlob(assetId)
      .then((blob) => {
        if (cancelled || !blob) return;
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [assetId, fallbackSrc]);

  if (!src) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      className={className}
      loading="lazy"
      decoding="async"
      draggable={false}
    />
  );
}
