import { NextResponse } from 'next/server';
import { getDb } from '@/lib/mongodb';
import { requireAdminSession } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await requireAdminSession();
    const db = await getDb();
    const docs = await db.collection('reviews').find({}).sort({ createdAt: -1 }).limit(200).toArray();

    const reviews = docs.map((r) => ({
      id: r._id.toString(),
      name: r.name || 'Anonymous',
      rating: typeof r.rating === 'number' ? r.rating : 5,
      title: r.title || '',
      comment: r.comment || '',
      images: Array.isArray(r.images) ? r.images : [],
      verified: Boolean(r.verified),
      createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString(),
    }));

    return NextResponse.json({ reviews });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const message = error instanceof Error ? error.message : 'Failed to load reviews';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
