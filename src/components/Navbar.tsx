import React, { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';

interface NavbarProps {
  activeView: 'storefront' | 'dashboard';
  onSwitchView: (view: 'storefront' | 'dashboard') => void;
  onOpenAuth: (mode?: 'login' | 'register' | 'claim') => void;
  onOpenEnquiry: () => void;
}

export function Navbar({ activeView, onSwitchView, onOpenAuth, onOpenEnquiry }: NavbarProps) {
  const { siteContent, user, bootstrapStatus, logout } = useApp();
  const isOperator = user && (user.role === 'admin' || user.role === 'staff');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const primaryActionLabel = isOperator
    ? activeView === 'dashboard'
      ? 'View Storefront'
      : 'Admin Console'
    : user
      ? 'Sign Out'
      : !bootstrapStatus.adminClaimed && !bootstrapStatus.envOverrideActive
        ? 'Setup Admin'
        : 'Sign In';

  const handlePrimaryAction = () => {
    setMobileMenuOpen(false);
    if (isOperator) {
      onSwitchView(activeView === 'dashboard' ? 'storefront' : 'dashboard');
      return;
    }
    if (user) {
      logout();
      return;
    }
    if (!bootstrapStatus.adminClaimed && !bootstrapStatus.envOverrideActive) {
      onOpenAuth('claim');
      return;
    }
    onOpenAuth('login');
  };

  const handleNavClick = () => {
    setMobileMenuOpen(false);
    onSwitchView('storefront');
  };

  return (
    <header
      className="sticky top-0 z-40 border-b backdrop-blur-md"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--site-bg) 90%, transparent)',
        borderColor: 'var(--site-border)',
      }}
    >
      <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-2 px-3 py-2.5 sm:gap-6 sm:px-6 sm:py-4">
        <button
          type="button"
          onClick={() => {
            handleNavClick();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          aria-label="Go to storefront"
          className="flex min-w-0 flex-1 items-center gap-2 text-left font-display text-[11px] font-bold leading-tight tracking-tight sm:flex-none sm:gap-3 sm:text-2xl sm:leading-normal"
          style={{ color: 'var(--site-text)' }}
        >
          {siteContent?.logoUrl && (
            <img
              src={siteContent.logoUrl}
              alt={`${siteContent.brandName} emblem`}
              referrerPolicy="no-referrer"
              className="h-9 max-w-[84px] shrink-0 rounded-md border object-contain sm:h-16 sm:max-w-[220px] lg:h-20 lg:max-w-[320px]"
              style={{ borderColor: 'var(--site-accent)' }}
            />
          )}
          <span className="min-w-0 break-words">
            {siteContent?.brandName || 'Thiru Annamalaiyar Cars'}
          </span>
        </button>

        <nav
          className="hidden md:flex items-center gap-6 text-sm font-medium"
          style={{ color: 'var(--site-muted)' }}
        >
          <a
            href="#inventory"
            onClick={handleNavClick}
            className="transition-colors hover:opacity-100 whitespace-nowrap shrink-0"
            style={{ color: activeView === 'storefront' ? 'var(--site-text)' : 'var(--site-muted)' }}
          >
            Inventory
          </a>
          <a href="#enquiries" onClick={handleNavClick} className="transition-colors hover:opacity-90 whitespace-nowrap shrink-0">
            Add Enquiry
          </a>
          <a href="#showroom" onClick={handleNavClick} className="transition-colors hover:opacity-90 whitespace-nowrap shrink-0">
            Showroom
          </a>
          {isOperator && (
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                logout();
              }}
              className="transition-colors hover:opacity-90 whitespace-nowrap shrink-0"
            >
              Sign Out
            </button>
          )}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={handlePrimaryAction}
            className="hidden items-center rounded-lg px-4 py-2 text-xs font-semibold transition-opacity hover:opacity-90 whitespace-nowrap sm:inline-flex"
            style={{
              backgroundColor: 'var(--site-accent)',
              color: 'var(--site-accent-contrast)',
            }}
          >
            {primaryActionLabel}
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((open) => !open)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-nav-menu"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border md:hidden"
            style={{ borderColor: 'var(--site-border)', color: 'var(--site-text)' }}
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <nav
          id="mobile-nav-menu"
          data-mobile-menu
          className="max-h-[calc(100vh-64px)] overflow-y-auto border-t px-3 py-3 md:hidden"
          style={{ borderColor: 'var(--site-border)', backgroundColor: 'var(--site-surface)' }}
        >
          <div className="mx-auto flex max-w-[1360px] flex-col gap-1">
            <a
              href="#inventory"
              onClick={handleNavClick}
              className="rounded-lg px-3 py-3 text-sm font-semibold"
              style={{ color: activeView === 'storefront' ? 'var(--site-text)' : 'var(--site-muted)' }}
            >
              Inventory
            </a>
            <a href="#enquiries" onClick={handleNavClick} className="rounded-lg px-3 py-3 text-sm font-semibold">
              Add Enquiry
            </a>
            <a href="#showroom" onClick={handleNavClick} className="rounded-lg px-3 py-3 text-sm font-semibold">
              Showroom
            </a>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenEnquiry();
              }}
              className="rounded-lg px-3 py-3 text-left text-sm font-semibold"
            >
              Quick Enquiry
            </button>
            {isOperator && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  logout();
                }}
                className="rounded-lg px-3 py-3 text-left text-sm font-semibold"
              >
                Sign Out
              </button>
            )}
            <button
              type="button"
              onClick={handlePrimaryAction}
              className="mt-2 rounded-lg px-4 py-3 text-sm font-semibold"
              style={{ backgroundColor: 'var(--site-accent)', color: 'var(--site-accent-contrast)' }}
            >
              {primaryActionLabel}
            </button>
          </div>
        </nav>
      )}
    </header>
  );
}
