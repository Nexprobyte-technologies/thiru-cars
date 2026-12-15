import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { formatInrLakhs, formatKm, safeExternalHref } from '../lib/format.ts';
import { formatOwnerLabel } from '../lib/vehicleOptions.ts';
import {
  getVehicleImages,
  hasEvBoardFields,
  hasTboardBoardFields,
  type SiteContent,
  type Vehicle,
} from '../../shared/types.ts';

interface PublicCarResponse {
  vehicle: Vehicle;
  content: SiteContent;
}

function toDigits(value: string): string {
  return value.replace(/[^\d]/g, '');
}

export function PublicCarView({ vehicleId }: { vehicleId: string }) {
  const [data, setData] = useState<PublicCarResponse | null>(null);
  const [error, setError] = useState('');
  const [imageIndex, setImageIndex] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void apiRequest<PublicCarResponse>(`/api/car/${encodeURIComponent(vehicleId)}`)
      .then((response) => {
        if (!cancelled) { setData(response); setImageIndex(0); }
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load this car.');
      });
    return () => {
      cancelled = true;
    };
  }, [vehicleId]);

  const contactNumbers = useMemo(() => {
    if (!data) return [];
    return data.content.contactPhone
      .split('/')
      .map((part) => part.trim())
      .filter(Boolean);
  }, [data]);

  if (error) {
    return (
      <div
        className="flex min-h-screen items-center justify-center p-6 text-center"
        style={{ backgroundColor: 'var(--site-bg)', color: 'var(--site-text)' }}
      >
        <div>
          <p className="text-lg font-semibold">Car not available</p>
          <p className="mt-1 text-sm" style={{ color: 'var(--site-muted)' }}>{error}</p>
          <a href="/" className="mt-4 inline-block text-sm font-semibold underline" style={{ color: 'var(--site-accent-bright)' }}>
            Back to showroom
          </a>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div
        className="flex min-h-screen items-center justify-center text-sm"
        style={{ backgroundColor: 'var(--site-bg)', color: 'var(--site-muted)' }}
      >
        Loading car details…
      </div>
    );
  }

  const { vehicle, content } = data;
  const callNumber = toDigits(content.cardCallNumber || contactNumbers[0] || '');
  const whatsappNumber = toDigits(content.cardWhatsappNumber || content.whatsappNumber || contactNumbers[0] || '');
  const displayPrice = vehicle.price;
  const whatsappText = `Hi, I am interested in ${vehicle.brand} ${vehicle.model} ${vehicle.year} (${vehicle.id}). Price: ${formatInrLakhs(displayPrice)}.`;
  const isTboard = hasTboardBoardFields(vehicle.boardType);
  const specs = [
    ['Year', vehicle.year],
    ['Variant', vehicle.variant],
    ['Registration', vehicle.reg],
    ['Owner', formatOwnerLabel(vehicle.owner)],
    ['Colour', vehicle.colour],
    ['Fuel', vehicle.fuel],
    ['Transmission', vehicle.trans],
    ['Kilometers', formatKm(vehicle.km)],
    isTboard ? ['FC', vehicle.fc] : null,
    ['Insurance', vehicle.insurance],
    isTboard ? ['Permit', vehicle.permit] : null,
    ['Tyres', vehicle.tyres],
    hasEvBoardFields(vehicle.boardType) ? ['Battery Capacity', vehicle.batteryCapacity] : null,
  ]
    .filter((entry): entry is [string, string] => entry !== null && Boolean(entry[1] && entry[1] !== '—'));
  const images = getVehicleImages(vehicle);

  return (
    <div className="min-h-screen overflow-x-hidden" style={{ backgroundColor: 'var(--site-bg)', color: 'var(--site-text)' }}>
      <header
        className="sticky top-0 z-10 border-b backdrop-blur"
        style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-border)' }}
      >
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-3 py-2.5 sm:gap-4 sm:px-4 sm:py-3">
          <div className="min-w-0">
            <p className="truncate text-xs font-extrabold tracking-tight sm:text-sm" style={{ color: 'var(--site-text)' }}>
              {content.brandName}
            </p>
            <p className="truncate text-[10px] sm:text-[11px]" style={{ color: 'var(--site-muted)' }}>{content.tagline}</p>
          </div>
          <a
            href="/"
            className="shrink-0 whitespace-nowrap text-[11px] font-semibold underline sm:text-xs"
            style={{ color: 'var(--site-accent-bright)' }}
          >
            Back to showroom
          </a>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-3 py-4 sm:px-4 sm:py-6">
        <div className="grid gap-4 sm:gap-6 lg:grid-cols-2">
          <div className="space-y-3">
            <div className="relative overflow-hidden rounded-xl border" style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-border)' }}>
              {images.length > 0 ? (
                <>
                  <img
                    src={images[Math.min(imageIndex, images.length - 1)]}
                    alt={`${vehicle.brand} ${vehicle.model} photo ${Math.min(imageIndex, images.length - 1) + 1}`}
                    className="aspect-[4/3] w-full object-contain"
                    referrerPolicy="no-referrer"
                  />
                  {images.length > 1 && (
                    <>
                      <button type="button" onClick={() => setImageIndex((i) => (i - 1 + images.length) % images.length)} aria-label="Previous image"
                        className="absolute left-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/65 text-white">
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <button type="button" onClick={() => setImageIndex((i) => (i + 1) % images.length)} aria-label="Next image"
                        className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/65 text-white">
                        <ChevronRight className="h-4 w-4" />
                      </button>
                      <div className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-semibold text-white">
                        {Math.min(imageIndex, images.length - 1) + 1}/{images.length}
                      </div>
                    </>
                  )}
                </>
              ) : (
                <div className="flex aspect-[4/3] items-center justify-center text-sm" style={{ color: 'var(--site-muted)' }}>
                  No images available
                </div>
              )}
            </div>
            {images.length > 1 && (
              <div className="grid grid-cols-5 gap-2 sm:grid-cols-6">
                {images.map((url, index) => (
                  <button key={`${url}-${index}`} type="button" onClick={() => setImageIndex(index)}
                    className="overflow-hidden rounded-lg border"
                    style={{ borderColor: index === Math.min(imageIndex, images.length - 1) ? 'var(--site-accent)' : 'var(--site-border)' }}>
                    <img src={url} alt={`${vehicle.brand} ${vehicle.model} thumbnail ${index + 1}`} className="aspect-square w-full object-cover" referrerPolicy="no-referrer" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="flex items-center gap-2">
              <span
                className="rounded-full px-2.5 py-1 text-[11px] font-bold"
                style={{ backgroundColor: 'var(--site-surface-alt)', color: 'var(--site-accent-bright)' }}
              >
                {vehicle.status}
              </span>
              {vehicle.featured && (
                <span
                  className="rounded-full px-2.5 py-1 text-[11px] font-bold"
                  style={{ backgroundColor: 'var(--site-surface-alt)', color: 'var(--site-muted)' }}
                >
                  Featured
                </span>
              )}
            </div>

            <h1 className="mt-3 text-xl font-extrabold tracking-tight sm:text-2xl lg:text-3xl">
              {vehicle.brand} {vehicle.model}
            </h1>
            <p className="mt-1 text-xs sm:text-sm" style={{ color: 'var(--site-muted)' }}>
              Year: {vehicle.year}
            </p>
            {vehicle.variant && (
              <p className="mt-0.5 text-xs sm:text-sm" style={{ color: 'var(--site-muted)' }}>{vehicle.variant}</p>
            )}

            <div className="mt-4">
              <p className="text-[10px] font-bold uppercase tracking-wide" style={{ color: 'var(--site-muted)' }}>
                Asking Price
              </p>
              <p className="text-lg font-extrabold" style={{ color: '#f87171' }}>
                {formatInrLakhs(vehicle.price)}
              </p>
              <p className="mt-1 text-[10px] font-bold uppercase tracking-wide" style={{ color: 'var(--site-muted)' }}>
                Final Price
              </p>
              <p className="text-xl font-extrabold sm:text-2xl" style={{ color: '#4ade80' }}>
                {formatInrLakhs(vehicle.finalPrice)}
              </p>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {specs.map(([label, value]) => (
                <div
                  key={label}
                  className="rounded-xl border px-2.5 py-2 sm:px-3"
                  style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-border)' }}
                >
                  <p className="text-[10px] uppercase tracking-wide" style={{ color: 'var(--site-muted)' }}>{label}</p>
                  <p className="mt-0.5 truncate text-xs font-semibold" title={value}>{value}</p>
                </div>
              ))}
            </div>

            <div
              className="mt-5 rounded-2xl border p-3.5 sm:p-4"
              style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-border)' }}
            >
              <p className="text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--site-muted)' }}>
                Direct Contact
              </p>
              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm font-semibold">
                {contactNumbers.map((number) => (
                  <a key={number} href={safeExternalHref(`tel:${toDigits(number)}`)} style={{ color: 'var(--site-text)' }}>
                    {number}
                  </a>
                ))}
              </div>
              <a
                href={safeExternalHref(`mailto:${content.contactEmail}`)}
                className="mt-2 block break-all text-xs underline"
                style={{ color: 'var(--site-muted)' }}
              >
                {content.contactEmail}
              </a>
              {(content.showroomAddress || content.showroomCity) && (
                <p className="mt-2 text-xs" style={{ color: 'var(--site-muted)' }}>
                  {[content.showroomAddress, content.showroomCity].filter(Boolean).join(', ')}
                </p>
              )}
            </div>

            <div className="mt-5 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:gap-3">
              {callNumber && (
                <a
                  href={safeExternalHref(`tel:${callNumber}`)}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold touch-manipulation sm:w-auto"
                  style={{ backgroundColor: 'var(--site-accent)', color: 'var(--site-accent-contrast)' }}
                >
                  Call
                </a>
              )}
              {whatsappNumber && (
                <a
                  href={safeExternalHref(`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(whatsappText)}`)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-bold touch-manipulation sm:w-auto"
                  style={{ borderColor: 'var(--site-border)', color: 'var(--site-text)' }}
                >
                  WhatsApp
                </a>
              )}
            </div>
          </div>
        </div>
      </main>

      <footer
        className="border-t px-3 py-4 text-center text-[11px] sm:px-4 sm:py-5 sm:text-xs"
        style={{ borderColor: 'var(--site-border)', color: 'var(--site-muted)' }}
      >
        {content.footerNote || `${content.brandName} - ${content.businessHours}`}
      </footer>
    </div>
  );
}
