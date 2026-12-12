import { useEffect, useState } from 'react';
import { Compass } from 'lucide-react';
import { ProMatkaLogo } from './ProMatkaLogo';

export const ASSET_URLS = {
  logo: '/assets/aistudio/Gemini_Generated_Image_7ti1rt7ti1rt7ti1_3275778d.png',
  lockup: '/assets/pro-matka-lockup.svg',
  heroBanner: '/src/assets/images/hero_luxury_banner_1796412720741.jpg',
  starlineEmblem: '/src/assets/images/starline_emblem_1796412720908.jpg',
} as const;

export function BrandImage({
  src,
  alt,
  className = '',
  fallbackType = 'logo',
  isCustomUploaded = false,
}: {
  src: string;
  alt: string;
  className?: string;
  fallbackType?: 'logo' | 'banner' | 'starline';
  isCustomUploaded?: boolean;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (failed) {
    if (fallbackType === 'logo') {
      return (
        <div role="img" aria-label={alt} className={`w-full h-full ${className}`.trim()}>
          <ProMatkaLogo variant="emblem" />
        </div>
      );
    }

    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex items-center justify-center bg-[var(--pm-surface-elevated)] border border-[var(--pm-border-accent)] ${className}`}
      >
        <Compass className="w-7 h-7 text-[var(--pm-accent)]" />
      </div>
    );
  }

  const isDefaultBrandLogo = !isCustomUploaded && fallbackType === 'logo' && src === ASSET_URLS.logo;

  // Trim the uploaded logo's outer white canvas border so the dark navy & gold emblem fills medallions edge-to-edge
  if (isDefaultBrandLogo) {
    return (
      <div className="w-full h-full overflow-hidden bg-[#071124] flex items-center justify-center">
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className={`${className} w-full h-full object-cover object-center scale-[1.12]`.trim()}
        />
      </div>
    );
  }

  // Ensure uploaded logos never stretch or clip awkwardly
  const fitClass = isCustomUploaded
    ? fallbackType === 'banner'
      ? 'object-cover'
      : 'object-contain bg-[var(--pm-input)] p-0.5'
    : '';

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} ${fitClass}`.trim()}
    />
  );
}
