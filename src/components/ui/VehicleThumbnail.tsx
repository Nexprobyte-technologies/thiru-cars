import React from 'react';
import { Car } from 'lucide-react';

type ThumbnailVehicle = {
  imageUrl?: string;
  imageUrl2?: string;
  imageUrls?: string[];
  brand?: string;
  model?: string;
};

export function VehicleThumbnail({
  vehicle,
  className = 'h-10 w-14',
}: {
  vehicle?: ThumbnailVehicle | null;
  className?: string;
}) {
  const src = vehicle?.imageUrl || vehicle?.imageUrl2 || vehicle?.imageUrls?.[0];
  const alt = `${vehicle?.brand || ''} ${vehicle?.model || ''}`.trim() || 'Vehicle';

  return (
    <div
      className={`${className} shrink-0 overflow-hidden rounded-lg border`}
      style={{ borderColor: 'var(--site-border)', backgroundColor: 'var(--site-bg)' }}
    >
      {src ? (
        <img src={src} alt={alt} loading="lazy" className="h-full w-full object-cover" />
      ) : (
        <div className="flex h-full w-full items-center justify-center" style={{ color: 'var(--site-muted)' }}>
          <Car className="h-4 w-4" />
        </div>
      )}
    </div>
  );
}
