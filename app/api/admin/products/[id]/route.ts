import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/mongodb';
import { requireAdminSession } from '@/lib/auth';
import { deleteImageFromCloudinary } from '@/lib/cloudinary';
import { slugifyHandle } from '@/lib/products';
import type { ProductImage, ProductVariant } from '@/lib/types';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdminSession();
    const { id } = await context.params;
    if (!ObjectId.isValid(id)) {
      return NextResponse.json({ error: 'Invalid product ID.' }, { status: 400 });
    }

    const db = await getDb();
    const existing = await db.collection('products').findOne({ _id: new ObjectId(id) });
    if (!existing) {
      return NextResponse.json({ error: 'Product not found.' }, { status: 404 });
    }

    const body = await request.json();
    const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : existing.title;
    const handle =
      typeof body.handle === 'string' && body.handle.trim()
        ? slugifyHandle(body.handle)
        : existing.handle;

    const images: ProductImage[] = Array.isArray(body.images)
      ? body.images
          .filter((img: unknown): img is Record<string, unknown> => Boolean(img && typeof img === 'object' && 'url' in img && img.url))
          .map((img: Record<string, unknown>) => ({
            url: String(img.url),
            publicId: img.publicId ? String(img.publicId) : undefined,
            altText: img.altText ? String(img.altText) : title,
          }))
      : existing.images || [];

    const variants: ProductVariant[] = Array.isArray(body.variants)
      ? body.variants.map((raw: unknown, idx: number) => {
          const v = (raw || {}) as Record<string, unknown>;
          const stock = Math.max(0, Number(v.stock ?? 0));
          return {
            id: String(v.id || `var-${Date.now()}-${idx + 1}`),
            title: String(v.title || `Option ${idx + 1}`).trim(),
            sku: v.sku ? String(v.sku).trim() : undefined,
            price: Math.max(0, Number(v.price) || 0),
            compareAtPrice: v.compareAtPrice ? Math.max(0, Number(v.compareAtPrice)) : undefined,
            stock,
            availableForSale: v.availableForSale !== false && stock > 0,
            image: v.image ? String(v.image) : images[0]?.url,
          };
        })
      : existing.variants || [];

    const now = new Date();
    const updateDoc = {
      title,
      handle,
      description:
        typeof body.description === 'string' ? body.description.trim() : existing.description || '',
      active: typeof body.active === 'boolean' ? body.active : existing.active !== false,
      images,
      variants,
      price: variants[0]?.price ?? existing.price ?? 0,
      compareAtPrice: variants[0]?.compareAtPrice ?? existing.compareAtPrice,
      updatedAt: now,
    };

    await db.collection('products').updateOne({ _id: new ObjectId(id) }, { $set: updateDoc });

    return NextResponse.json({
      success: true,
      product: {
        id,
        ...updateDoc,
        createdAt: existing.createdAt ? new Date(existing.createdAt).toISOString() : now.toISOString(),
        updatedAt: now.toISOString(),
      },
    });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const message = error instanceof Error ? error.message : 'Failed to update product';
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
      return NextResponse.json({ error: 'Invalid product ID.' }, { status: 400 });
    }

    const db = await getDb();
    const existing = await db.collection('products').findOne({ _id: new ObjectId(id) });
    if (!existing) {
      return NextResponse.json({ error: 'Product not found.' }, { status: 404 });
    }

    await db.collection('products').deleteOne({ _id: new ObjectId(id) });

    // Clean up Cloudinary images associated with this product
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
    const message = error instanceof Error ? error.message : 'Failed to delete product';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
