import { redirect } from 'next/navigation';
import { getServerAdminSession } from '@/lib/auth/session';
import '@/app/admin/admin.css';
import LoginForm from './LoginForm';

export const dynamic = 'force-dynamic';

export default async function AdminLoginPage() {
  const session = await getServerAdminSession();
  if (session) {
    redirect('/admin/dashboard');
  }

  return <LoginForm />;
}
