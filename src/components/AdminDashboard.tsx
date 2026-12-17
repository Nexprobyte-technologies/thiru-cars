import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Building2,
  Car,
  CheckCheck,
  ClipboardList,
  FileEdit,
  ImagePlus,
  LayoutGrid,
  MapPin,
  MessageSquare,
  Palette,
  ShieldCheck,
  Trash2,
  UserRound,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { apiRequest, uploadVehicleImage } from '../lib/api.ts';
import { formatRelativeTime } from '../lib/format.ts';
import type { AppNotification, UserAccount } from '../../shared/types.ts';
import { AnalyticsPanel } from './dashboard/AnalyticsPanel.tsx';
import { InventoryPanel } from './dashboard/InventoryPanel.tsx';
import { EnquiriesPanel } from './dashboard/EnquiriesPanel.tsx';
import { StaffUsersPanel } from './dashboard/StaffUsersPanel.tsx';
import { SiteCmsPanel } from './dashboard/SiteCmsPanel.tsx';
import { ThemeStudioPanel } from './dashboard/ThemeStudioPanel.tsx';
import { AdminAccountPanel } from './dashboard/AdminAccountPanel.tsx';
import { SalesFollowUpsPanel } from './dashboard/SalesFollowUpsPanel.tsx';
import { DealerDirectoryPanel } from './DealerDirectoryPanel.tsx';

export type DashboardTabId =
  | 'account'
  | 'analytics'
  | 'inventory'
  | 'customer-profile-stocks'
  | 'olx-stocks'
  | 'dealer-profile-leads'
  | 'enquiries'
  | 'office-enquiry'
  | 'olx-enquiry'
  | 'purchasing-dealers'
  | 'dealer-catalogs'
  | 'trichy-dealers'
  | 'sales-followups'
  | 'users'
  | 'staff'
  | 'cms'
  | 'theme'
  | 'logo'
  | 'notifications';

type TabId = DashboardTabId;

export function AdminDashboard({
  onOpenStorefront,
  initialTab,
}: {
  onOpenStorefront: () => void;
  initialTab?: DashboardTabId;
}) {
  const {
    siteContent,
    user,
    token,
    notifications,
    unreadCount,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotification,
    pushToast,
  } = useApp();

  const [activeTab, setActiveTab] = useState<TabId>(initialTab || 'analytics');
  const [activeShortcut, setActiveShortcut] = useState<string | null>(null);
  const [usersList, setUsersList] = useState<UserAccount[]>([]);
  const [logoUrl, setLogoUrl] = useState(siteContent?.logoUrl || '');
  const [logoUploading, setLogoUploading] = useState(false);
  const [logoSaving, setLogoSaving] = useState(false);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
      setActiveShortcut(null);
    }
  }, [initialTab]);

  useEffect(() => {
    setLogoUrl(siteContent?.logoUrl || '');
  }, [siteContent?.logoUrl]);

  const refreshUsers = useCallback(async () => {
    if (!token) return;
    try {
      const res = await apiRequest<{ users: UserAccount[] }>('/api/admin/users', { token });
      setUsersList(res.users);
    } catch {
      // Ignore if insufficient role
    }
  }, [token]);

  useEffect(() => {
    void refreshUsers();
  }, [refreshUsers]);

  if (!user || (user.role !== 'admin' && user.role !== 'staff')) {
    return null;
  }

  const isAdmin = user.role === 'admin';
  const canEditSite = isAdmin || user.permissions.canEditSiteContent;
  const staffMembers = usersList.filter((u) => u.role === 'admin' || u.role === 'staff');

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !token) return;
    setLogoUploading(true);
    try {
      const res = await uploadVehicleImage(file, token);
      setLogoUrl(res.url);
      pushToast({ title: 'Logo Uploaded', message: 'Click Save Logo to publish it live.', type: 'cms' });
    } catch (err: unknown) {
      pushToast({
        title: 'Logo Upload Failed',
        message: err instanceof Error ? err.message : 'Unable to upload logo',
        type: 'system',
      });
    } finally {
      setLogoUploading(false);
      e.target.value = '';
    }
  };

  const handleSaveLogo = async () => {
    if (!token || !canEditSite) return;
    setLogoSaving(true);
    try {
      const res = await apiRequest<{ content: { logoUrl: string } }>('/api/admin/content', {
        method: 'PUT',
        body: { logoUrl },
        token,
      });
      setLogoUrl(res.content.logoUrl);
      pushToast({ title: 'Logo Published', message: 'Website logo updated for all visitors.', type: 'cms' });
    } catch (err: unknown) {
      pushToast({
        title: 'Logo Save Failed',
        message: err instanceof Error ? err.message : 'Unable to save logo',
        type: 'system',
      });
    } finally {
      setLogoSaving(false);
    }
  };

  const handleDeleteNotification = async (n: AppNotification) => {
    if (!isAdmin) return;
    if (!window.confirm(`Delete notification "${n.title}"? This cannot be undone.`)) return;
    try {
      await deleteNotification(n.id);
      pushToast({ title: 'Notification Deleted', message: `"${n.title}" was removed.`, type: 'system' });
    } catch (err: unknown) {
      pushToast({
        title: 'Delete Failed',
        message: err instanceof Error ? err.message : 'Unable to delete notification',
        type: 'system',
      });
    }
  };

  type NavItem = {
    key: string;
    id: TabId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    hidden?: boolean;
  };

  const navGroups: Array<{ label: string; items: NavItem[] }> = [
    {
      label: 'Stocks',
      items: [
        {
          key: 'customer-profile-stocks',
          id: 'customer-profile-stocks',
          label: 'Customer Profile Stocks',
          icon: Car,
        },
        { key: 'olx-stocks', id: 'olx-stocks', label: 'OLX Stocks', icon: Car },
        {
          key: 'dealer-profile-leads',
          id: 'dealer-profile-leads',
          label: 'Dealer Profile Leads',
          icon: Car,
        },
      ],
    },
    {
      label: 'Enquiries',
      items: [
        {
          key: 'office-enquiry',
          id: 'office-enquiry',
          label: 'Office Enquiry',
          icon: MessageSquare,
        },
        {
          key: 'olx-enquiry',
          id: 'olx-enquiry',
          label: 'OLX Enquiry',
          icon: MessageSquare,
        },
      ],
    },
    {
      label: 'Dealers',
      items: [
        { key: 'purchase-dealer', id: 'purchasing-dealers', label: 'Purchase Dealer', icon: Building2 },
        { key: 'trichy-dealer', id: 'trichy-dealers', label: 'Trichy Dealer', icon: MapPin },
        { key: 'dealer-catalogs', id: 'dealer-catalogs', label: 'Dealer Catlogs', icon: BookOpen },
        { key: 'sales-followups', id: 'sales-followups', label: 'After Sale Follow-ups', icon: ClipboardList },
      ],
    },
    {
      label: 'Administration',
      items: [
        { key: 'analytics', id: 'analytics', label: 'Site Analytics', icon: BarChart3 },
        { key: 'users', id: 'users', label: 'Customer Data', icon: Users },
        { key: 'staff', id: 'staff', label: 'Manage Staff', icon: ShieldCheck, hidden: !isAdmin },
        { key: 'cms', id: 'cms', label: 'Full-Page Editor', icon: FileEdit, hidden: !canEditSite },
        { key: 'theme', id: 'theme', label: 'Website Colors', icon: Palette, hidden: !canEditSite },
        { key: 'logo', id: 'logo', label: 'Logo Settings', icon: ImagePlus, hidden: !canEditSite },
        { key: 'account', id: 'account', label: 'My Account', icon: UserRound },
      ],
    },
  ];

  const allNavItems = navGroups.flatMap((group) => group.items);
  const activeKey = activeShortcut ?? allNavItems.find((item) => item.id === activeTab)?.key ?? null;
  const activeLabel =
    allNavItems.find((item) => item.key === activeKey)?.label ||
    allNavItems.find((item) => item.id === activeTab)?.label ||
    'Console';

  const handleNavSelect = (item: NavItem) => {
    setActiveShortcut(item.key);
    setActiveTab(item.id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div
      className="min-h-[calc(100vh-65px)]"
      style={{ backgroundColor: 'var(--site-bg)', color: 'var(--site-text)' }}
    >
      <div className="mx-auto flex max-w-[1440px] flex-col lg:flex-row">
        {/* Sidebar */}
        <aside
          className="w-full shrink-0 border-b p-4 lg:w-64 lg:border-b-0 lg:border-r lg:min-h-[calc(100vh-65px)]"
          style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-border)' }}
        >
          <div className="mb-4 flex items-center gap-3 px-2">
            {siteContent?.logoUrl && (
              <img
                src={siteContent.logoUrl}
                alt={siteContent.brandName}
                referrerPolicy="no-referrer"
                className="h-14 max-w-[160px] rounded-md object-contain border shrink-0"
                style={{ borderColor: 'var(--site-accent)' }}
              />
            )}
            <div className="min-w-0">
              <p className="text-[11px] font-medium uppercase tracking-wider" style={{ color: 'var(--site-muted)' }}>
                {isAdmin ? 'Administrator Console' : 'Staff Workspace'}
              </p>
              <p className="mt-0.5 font-display text-sm font-bold truncate">{user.name}</p>
              <p className="text-xs truncate" style={{ color: 'var(--site-muted)' }}>
                {user.staffCode || user.email}
              </p>
            </div>
          </div>

          <nav className="flex flex-col gap-3">
            {navGroups.map((group) => {
              const visibleItems = group.items.filter((item) => !item.hidden);
              if (visibleItems.length === 0) return null;

              return (
                <div key={group.label} className="space-y-1">
                  <p
                    className="px-3 text-[10px] font-semibold uppercase tracking-wider"
                    style={{ color: 'var(--site-muted)' }}
                  >
                    {group.label}
                  </p>
                  <div className="flex gap-1 overflow-x-auto lg:flex-col">
                    {visibleItems.map((item) => {
                      const Icon = item.icon;
                      const active = item.key === activeKey;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => handleNavSelect(item)}
                          className="flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                          style={
                            active
                              ? { backgroundColor: 'var(--site-accent)', color: 'var(--site-accent-contrast)' }
                              : { color: 'var(--site-muted)' }
                          }
                        >
                          <span className="flex items-center gap-2.5">
                            <Icon className="h-4 w-4 shrink-0" />
                            <span>{item.label}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </nav>
        </aside>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 min-w-0">
          {/* Top Breadcrumb Header */}
          <div
            className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b pb-4"
            style={{ borderColor: 'var(--site-border)' }}
          >
            <div>
              <p className="text-xs" style={{ color: 'var(--site-muted)' }}>
                Operations / {activeLabel}
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold tracking-tight">{activeLabel}</h1>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={onOpenStorefront}
                className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--site-surface)',
                  borderColor: 'var(--site-border)',
                  color: 'var(--site-text)',
                }}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>Open Storefront</span>
              </button>
            </div>
          </div>

          {activeTab === 'account' && <AdminAccountPanel />}
          {activeTab === 'analytics' && <AnalyticsPanel />}
          {activeTab === 'inventory' && <InventoryPanel />}
          {activeTab === 'customer-profile-stocks' && <InventoryPanel section="customer" />}
          {activeTab === 'olx-stocks' && <InventoryPanel section="olx" />}
          {activeTab === 'dealer-profile-leads' && <InventoryPanel section="dealer-leads" />}
          {activeTab === 'enquiries' && <EnquiriesPanel staffMembers={staffMembers} />}
          {activeTab === 'office-enquiry' && (
            <EnquiriesPanel section="office" staffMembers={staffMembers} />
          )}
          {activeTab === 'olx-enquiry' && (
            <EnquiriesPanel section="olx" staffMembers={staffMembers} />
          )}
          {activeTab === 'purchasing-dealers' && <DealerDirectoryPanel kind="purchase" dateFirst />}
          {activeTab === 'dealer-catalogs' && <DealerDirectoryPanel kind="catalog" dateFirst />}
          {activeTab === 'trichy-dealers' && <DealerDirectoryPanel kind="trichy" dateFirst />}
          {activeTab === 'sales-followups' && <SalesFollowUpsPanel />}
          {activeTab === 'users' && (
            <StaffUsersPanel users={usersList} onRefreshUsers={refreshUsers} mode="users" />
          )}
          {activeTab === 'staff' && isAdmin && (
            <StaffUsersPanel users={usersList} onRefreshUsers={refreshUsers} mode="staff" />
          )}
          {activeTab === 'cms' && canEditSite && (
            <SiteCmsPanel onOpenStorefrontPreview={onOpenStorefront} />
          )}
          {activeTab === 'theme' && canEditSite && (
            <ThemeStudioPanel onOpenStorefrontPreview={onOpenStorefront} />
          )}
          {activeTab === 'logo' && canEditSite && (
            <div className="rounded-2xl border p-6" style={{ backgroundColor: 'var(--site-surface)', borderColor: 'var(--site-border)' }}>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-medium" style={{ color: 'var(--site-accent-bright)' }}>Branding</p>
                  <h2 className="mt-1 font-display text-xl font-bold">Website Logo</h2>
                  <p className="mt-1 text-xs" style={{ color: 'var(--site-muted)' }}>
                    Upload a new logo or paste an image URL, then publish it to the site.
                  </p>
                </div>
                <label
                  className="inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold cursor-pointer"
                  style={{ borderColor: 'var(--site-border)', color: 'var(--site-text)' }}
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>{logoUploading ? 'Uploading…' : 'Upload Logo'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    disabled={logoUploading || !canEditSite}
                    onChange={(e) => void handleLogoUpload(e)}
                  />
                </label>
              </div>
              <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
                <div className="space-y-3">
                  <label className="block text-xs font-semibold">Logo Image URL</label>
                  <input
                    value={logoUrl}
                    onChange={(e) => setLogoUrl(e.target.value)}
                    placeholder="/uploads/logo.jpg"
                    className="w-full rounded-xl border px-3.5 py-2.5 text-xs font-mono-tabular outline-none"
                    style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                  />
                  <p className="text-[11px]" style={{ color: 'var(--site-muted)' }}>
                    JPG, PNG or WebP up to 4 MB. Uploaded images are served from /uploads.
                  </p>
                  <button
                    type="button"
                    disabled={!logoUrl.trim() || logoSaving}
                    onClick={() => void handleSaveLogo()}
                    className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold disabled:opacity-60"
                    style={{ backgroundColor: 'var(--site-accent)', color: 'var(--site-accent-contrast)' }}
                  >
                    {logoSaving ? 'Publishing…' : 'Save Logo'}
                  </button>
                </div>
                <div className="rounded-xl border p-5" style={{ borderColor: 'var(--site-border)' }}>
                  <p className="text-xs font-semibold mb-3">Preview</p>
                  <div
                    className="flex items-center gap-3 rounded-xl border p-4"
                    style={{ backgroundColor: 'var(--site-bg)', borderColor: 'var(--site-border)' }}
                  >
                    {logoUrl ? (
                      <img
                        src={logoUrl}
                        alt="Website logo preview"
                        referrerPolicy="no-referrer"
                        className="h-24 max-w-[360px] rounded-md border object-contain"
                        style={{ borderColor: 'var(--site-accent)' }}
                      />
                    ) : (
                      <span className="text-xs" style={{ color: 'var(--site-muted)' }}>
                        No logo set
                      </span>
                    )}
                    <span className="font-display text-xl font-bold">{siteContent?.brandName}</span>
                  </div>
                </div>
              </div>
            </div>
          )}
          {activeTab === 'notifications' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-xs" style={{ color: 'var(--site-muted)' }}>
                  Real-time WebSocket updates for enquiries, inventory mutations, user signups, and CMS edits.
                </p>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void markAllNotificationsRead()}
                    className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold"
                    style={{
                      backgroundColor: 'var(--site-surface)',
                      borderColor: 'var(--site-border)',
                      color: 'var(--site-text)',
                    }}
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    <span>Mark All Read</span>
                  </button>
                )}
              </div>

              {notifications.length === 0 ? (
                <div
                  className="rounded-2xl border p-10 text-center text-sm"
                  style={{
                    backgroundColor: 'var(--site-surface)',
                    borderColor: 'var(--site-border)',
                    color: 'var(--site-muted)',
                  }}
                >
                  No notifications yet.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {notifications.map((n) => {
                    const isRead = n.readBy.includes(user.id);
                    return (
                      <div
                        key={n.id}
                        className="flex items-start justify-between gap-4 rounded-2xl border p-4"
                        style={{
                          backgroundColor: 'var(--site-surface)',
                          borderColor: isRead ? 'var(--site-border)' : 'var(--site-accent)',
                        }}
                      >
                        <div>
                          <div className="flex items-center gap-2 text-xs">
                            <span className="font-display text-sm font-semibold">{n.title}</span>
                            <span aria-hidden="true" style={{ color: 'var(--site-muted)' }}>·</span>
                            <span className="uppercase text-[11px]" style={{ color: 'var(--site-accent-bright)' }}>
                              {n.type}
                            </span>
                            <span aria-hidden="true" style={{ color: 'var(--site-muted)' }}>·</span>
                            <span className="font-mono-tabular text-[11px]" style={{ color: 'var(--site-muted)' }}>
                              {formatRelativeTime(n.createdAt)}
                            </span>
                          </div>
                          <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--site-muted)' }}>
                            {n.message}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {!isRead && (
                            <button
                              type="button"
                              onClick={() => void markNotificationRead(n.id)}
                              className="rounded-lg border px-2.5 py-1 text-[11px] font-semibold"
                              style={{ borderColor: 'var(--site-border)', color: 'var(--site-text)' }}
                            >
                              Mark Read
                            </button>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteNotification(n)}
                              aria-label={`Delete notification ${n.title}`}
                              className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold"
                              style={{ borderColor: 'var(--site-border)', color: '#f87171' }}
                            >
                              <Trash2 className="h-3 w-3" />
                              Delete
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
