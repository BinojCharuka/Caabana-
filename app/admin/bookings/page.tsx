import { redirect } from 'next/navigation';
import { getServerAdminSession } from '@/lib/auth/session';
import '@/app/admin/admin.css';
import BookingsClient from './BookingsClient';

export const dynamic = 'force-dynamic';

export default async function AdminBookingsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const session = await getServerAdminSession();
  if (!session) {
    redirect('/admin/login');
  }
  const sp = await searchParams;
  return (
    <BookingsClient
      username={session.username}
      csrfToken={session.csrfSecret}
      initialStatus={sp.status || 'ALL'}
    />
  );
}
