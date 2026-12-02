import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/mongodb';
import { requireAdminSession } from '@/lib/auth';
import { deleteImageFromCloudinary } from '@/lib/cloudinary';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdminSession();
    const { id } = await context.params;
    if (!ObjectId.isValid(id)) {
      return NextResponse.json({ error: 'Invalid review ID.' }, { status: 400 });
    }

    const body = await request.json();
    const db = await getDb();
    await db
      .collection('reviews')
      .updateOne({ _id: new ObjectId(id) }, { $set: { verified: Boolean(body.verified) } });

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const message = error instanceof Error ? error.message : 'Failed to update review';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdminSession();
    const { id } = await context.params;
    if (!ObjectId.isValid(id)) {
      return NextResponse.json({ error: 'Invalid review ID.' }, { status: 400 });
    }

    const db = await getDb();
    const existing = await db.collection('reviews').findOne({ _id: new ObjectId(id) });
    if (!existing) {
      return NextResponse.json({ error: 'Review not found.' }, { status: 404 });
    }

    await db.collection('reviews').deleteOne({ _id: new ObjectId(id) });

    if (Array.isArray(existing.images)) {
      await Promise.allSettled(
        existing.images
          .filter((img): img is { publicId: string } => Boolean(img && typeof img === 'object' && 'publicId' in img && img.publicId))
          .map((img) => deleteImageFromCloudinary(String(img.publicId)))
      );
    }

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const message = error instanceof Error ? error.message : 'Failed to delete review';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
