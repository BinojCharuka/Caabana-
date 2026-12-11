'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BarChart3,
  CalendarDays,
  ClipboardList,
  ExternalLink,
  Image as ImageIcon,
  LayoutDashboard,
  LogOut,
  Settings,
} from 'lucide-react';
import { useState } from 'react';

interface AdminShellProps {
  username: string;
  csrfToken: string;
  title: string;
  subtitle: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}

const navItems = [
  { href: '/admin/dashboard', label: 'Overview', icon: LayoutDashboard },
  { href: '/admin/calendar', label: 'Calendar', icon: CalendarDays },
  { href: '/admin/bookings', label: 'Bookings', icon: ClipboardList },
  { href: '/admin/content', label: 'Content', icon: ImageIcon },
  { href: '/admin/reports', label: 'Reports', icon: BarChart3 },
  { href: '/admin/settings', label: 'Settings', icon: Settings },
];

export default function AdminShell({
  username,
  csrfToken,
  title,
  subtitle,
  actions,
  children,
}: AdminShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch('/api/admin/logout', {
        method: 'POST',
        headers: { 'X-CSRF-Token': csrfToken },
      });
    } finally {
      router.push('/admin/login');
      router.refresh();
    }
  }

  const isItemActive = (href: string) =>
    pathname === href || (href !== '/admin/dashboard' && pathname.startsWith(href));

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar" aria-label="Admin navigation">
        <div className="admin-sidebar-top">
          <Link href="/admin/dashboard" className="admin-brand">
            <span className="admin-brand-mark" aria-hidden="true">Λ</span>
            <span>caabana.</span>
          </Link>

          <div className="admin-mobile-header-actions">
            <span className="admin-mobile-user" title={`Signed in as ${username}`}>
              {username}
            </span>
            <Link
              href="/"
              target="_blank"
              rel="noopener noreferrer"
              className="admin-mobile-icon-btn"
              aria-label="Open public site"
              title="Open public site"
            >
              <ExternalLink size={17} aria-hidden="true" />
            </Link>
            <button
              type="button"
              className="admin-mobile-signout-btn"
              onClick={handleLogout}
              disabled={loggingOut}
              aria-label="Sign out"
            >
              <LogOut size={16} aria-hidden="true" />
              <span>{loggingOut ? '…' : 'Sign out'}</span>
            </button>
          </div>
        </div>

        <nav className="admin-nav" aria-label="Desktop navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={isItemActive(item.href) ? 'active' : undefined}
              >
                <Icon size={17} aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
          <Link href="/" target="_blank" rel="noopener noreferrer">
            <ExternalLink size={17} aria-hidden="true" />
            <span>Public Site</span>
          </Link>
        </nav>

        <div className="admin-sidebar-foot">
          <div className="admin-user-pill">
            Signed in as <strong>{username}</strong>
          </div>
          <button
            type="button"
            className="admin-logout-btn"
            onClick={handleLogout}
            disabled={loggingOut}
          >
            <LogOut size={15} aria-hidden="true" />
            <span>{loggingOut ? 'Signing out…' : 'Sign out'}</span>
          </button>
        </div>
      </aside>

      <main className="admin-main">
        <header className="admin-topbar">
          <div>
            <h1>{title}</h1>
            <p>{subtitle}</p>
          </div>
          {actions && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{actions}</div>}
        </header>
        {children}
      </main>

      <nav className="admin-mobile-dock" aria-label="Mobile navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = isItemActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={active ? 'active' : undefined}
              aria-current={active ? 'page' : undefined}
            >
              <Icon size={19} strokeWidth={active ? 2.25 : 1.85} aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
