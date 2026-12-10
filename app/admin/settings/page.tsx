import { redirect } from 'next/navigation';
import { getServerAdminSession } from '@/lib/auth/session';
import '@/app/admin/admin.css';
import SettingsClient from './SettingsClient';

export const dynamic = 'force-dynamic';

export default async function AdminSettingsPage() {
  const session = await getServerAdminSession();
  if (!session) {
    redirect('/admin/login');
  }

  return (
    <SettingsClient
      username={session.username}
      csrfToken={session.csrfSecret}
    />
  );
}
