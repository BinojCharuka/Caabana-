import { redirect } from 'next/navigation';
import { getServerAdminSession } from '@/lib/auth/session';
import '@/app/admin/admin.css';
import BookingDetailClient from './BookingDetailClient';

export const dynamic = 'force-dynamic';

export default async function AdminBookingDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getServerAdminSession();
  if (!session) {
    redirect('/admin/login');
  }
  const { id } = await params;

  return (
    <BookingDetailClient
      bookingId={id}
      username={session.username}
      csrfToken={session.csrfSecret}
    />
  );
}
