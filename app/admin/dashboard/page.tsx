import { redirect } from 'next/navigation';
import { getServerAdminSession } from '@/lib/auth/session';
import '@/app/admin/admin.css';
import DashboardClient from './DashboardClient';

export const dynamic = 'force-dynamic';

export default async function AdminDashboardPage() {
  const session = await getServerAdminSession();
  if (!session) {
    redirect('/admin/login');
  }

  return (
    <DashboardClient
      username={session.username}
      csrfToken={session.csrfSecret}
    />
  );
}
