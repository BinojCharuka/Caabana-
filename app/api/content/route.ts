import { NextResponse } from 'next/server';
import { getActiveCabins, getSiteContent } from '@/lib/booking/settings';

export const dynamic = 'force-dynamic';

export async function GET() {
  const [cabins, content] = await Promise.all([
    getActiveCabins(),
    getSiteContent(),
  ]);

  return NextResponse.json(
    {
      cabins: cabins.filter((c) => c.isActive),
      content,
    },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}
