import { redirect } from 'next/navigation';
import { getServerAdminSession } from '@/lib/auth/session';
import '@/app/admin/admin.css';
import ReportsClient from './ReportsClient';

export const dynamic = 'force-dynamic';

export default async function AdminReportsPage() {
  const session = await getServerAdminSession();
  if (!session) {
    redirect('/admin/login');
  }

  return (
    <ReportsClient
      username={session.username}
      csrfToken={session.csrfSecret}
    />
  );
}
