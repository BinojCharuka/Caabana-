import { redirect } from 'next/navigation';
import { getServerAdminSession } from '@/lib/auth/session';
import '@/app/admin/admin.css';
import CalendarClient from './CalendarClient';

export const dynamic = 'force-dynamic';

export default async function AdminCalendarPage() {
  const session = await getServerAdminSession();
  if (!session) {
    redirect('/admin/login');
  }

  return (
    <CalendarClient
      username={session.username}
      csrfToken={session.csrfSecret}
    />
  );
}
