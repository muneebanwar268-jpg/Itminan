import { NextResponse } from 'next/server';
import { getDb, isMongoConfigured } from '@/lib/mongodb';
import { getAdminCookieOptions, signAdminSession, verifyPassword } from '@/lib/auth';

export async function POST(request: Request) {
  try {
    if (!isMongoConfigured()) {
      return NextResponse.json({ error: 'MongoDB is not configured.' }, { status: 500 });
    }

    const body = await request.json();
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');

    if (!email || !password) {
      return NextResponse.json({ error: 'Email and password are required.' }, { status: 400 });
    }

    const db = await getDb();
    const admin = await db.collection('admins').findOne({ email });
    if (!admin || !admin.passwordHash || !verifyPassword(password, String(admin.passwordHash))) {
      return NextResponse.json({ error: 'Invalid email or password.' }, { status: 401 });
    }

    const token = signAdminSession({
      adminId: admin._id.toString(),
      email: String(admin.email),
      name: String(admin.name || 'Admin'),
    });

    const response = NextResponse.json({
      success: true,
      admin: {
        id: admin._id.toString(),
        email: String(admin.email),
        name: String(admin.name || 'Admin'),
      },
    });
    response.cookies.set({
      ...getAdminCookieOptions(),
      value: token,
    });
    return response;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Login failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
