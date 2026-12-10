'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BarChart3,
  CalendarDays,
  ClipboardList,
  ExternalLink,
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
  { href: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/admin/calendar', label: 'Calendar', icon: CalendarDays },
  { href: '/admin/bookings', label: 'Bookings & Payments', icon: ClipboardList },
  { href: '/admin/reports', label: 'Revenue Reports', icon: BarChart3 },
  { href: '/admin/settings', label: 'Settings & Security', icon: Settings },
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

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar" aria-label="Admin navigation">
        <div>
          <Link href="/admin/dashboard" className="admin-brand">
            <span className="admin-brand-mark" aria-hidden="true">Λ</span>
            <span>caabana.</span>
          </Link>
          <div style={{ paddingLeft: 8, marginTop: 6 }}>
            <span className="admin-badge">Single Admin</span>
          </div>
        </div>

        <nav className="admin-nav">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              pathname === item.href ||
              (item.href !== '/admin/dashboard' && pathname.startsWith(item.href));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={active ? 'active' : undefined}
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
          {actions && <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>{actions}</div>}
        </header>
        {children}
      </main>
    </div>
  );
}
