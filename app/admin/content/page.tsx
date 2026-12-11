import { redirect } from 'next/navigation';
import { getServerAdminSession } from '@/lib/auth/session';
import '@/app/admin/admin.css';
import ContentClient from './ContentClient';

export const dynamic = 'force-dynamic';

export default async function AdminContentPage() {
  const session = await getServerAdminSession();
  if (!session) {
    redirect('/admin/login');
  }

  return (
    <ContentClient
      username={session.username}
      csrfToken={session.csrfSecret}
    />
  );
}
