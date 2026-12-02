import { NextResponse } from 'next/server';
import { getDb, isMongoConfigured } from '@/lib/mongodb';
import { getAdminCookieOptions, hashPassword, signAdminSession } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!isMongoConfigured()) {
    return NextResponse.json({ needsSetup: false, error: 'MongoDB is not configured.' }, { status: 500 });
  }
  const db = await getDb();
  const count = await db.collection('admins').countDocuments();
  return NextResponse.json({ needsSetup: count === 0 });
}

export async function POST(request: Request) {
  try {
    if (!isMongoConfigured()) {
      return NextResponse.json({ error: 'MongoDB is not configured.' }, { status: 500 });
    }

    const db = await getDb();
    const existingCount = await db.collection('admins').countDocuments();
    if (existingCount > 0) {
      return NextResponse.json(
        { error: 'Admin setup is already complete. Please sign in.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const name = String(body.name || 'Admin').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');

    if (!email || !email.includes('@')) {
      return NextResponse.json({ error: 'Please provide a valid email address.' }, { status: 400 });
    }
    if (password.length < 6) {
      return NextResponse.json(
        { error: 'Password must be at least 6 characters long.' },
        { status: 400 }
      );
    }

    const now = new Date();
    const result = await db.collection('admins').insertOne({
      name,
      email,
      passwordHash: hashPassword(password),
      createdAt: now,
      updatedAt: now,
    });

    const token = signAdminSession({
      adminId: result.insertedId.toString(),
      email,
      name,
    });

    const response = NextResponse.json({
      success: true,
      admin: { id: result.insertedId.toString(), email, name },
    });
    response.cookies.set({
      ...getAdminCookieOptions(),
      value: token,
    });
    return response;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to create admin account';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
