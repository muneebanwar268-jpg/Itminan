import { NextResponse } from 'next/server';
import { getDb } from '@/lib/mongodb';
import { requireAdminSession } from '@/lib/auth';
import { getAllAdminProducts, slugifyHandle } from '@/lib/products';
import type { ProductImage, ProductVariant } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await requireAdminSession();
    const products = await getAllAdminProducts();
    return NextResponse.json({ products });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const message = error instanceof Error ? error.message : 'Failed to load products';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    await requireAdminSession();
    const body = await request.json();

    const title = String(body.title || '').trim();
    if (!title) {
      return NextResponse.json({ error: 'Product title is required.' }, { status: 400 });
    }

    const db = await getDb();
    const baseHandle = slugifyHandle(String(body.handle || title));
    const existingHandle = await db.collection('products').findOne({ handle: baseHandle });
    const handle = existingHandle ? `${baseHandle}-${Date.now().toString().slice(-4)}` : baseHandle;

    const images: ProductImage[] = Array.isArray(body.images)
      ? body.images
          .filter((img: unknown): img is Record<string, unknown> => Boolean(img && typeof img === 'object' && 'url' in img && img.url))
          .map((img: Record<string, unknown>) => ({
            url: String(img.url),
            publicId: img.publicId ? String(img.publicId) : undefined,
            altText: img.altText ? String(img.altText) : title,
          }))
      : [];

    const variants: ProductVariant[] = Array.isArray(body.variants) && body.variants.length > 0
      ? body.variants.map((raw: unknown, idx: number) => {
          const v = (raw || {}) as Record<string, unknown>;
          const stock = Math.max(0, Number(v.stock ?? 100));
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
      : [
          {
            id: `var-${Date.now()}-1`,
            title: 'Default',
            price: Math.max(0, Number(body.price) || 1300),
            compareAtPrice: body.compareAtPrice ? Math.max(0, Number(body.compareAtPrice)) : undefined,
            stock: 100,
            availableForSale: true,
            image: images[0]?.url,
          },
        ];

    const now = new Date();
    const doc = {
      title,
      handle,
      description: String(body.description || '').trim(),
      price: variants[0].price,
      compareAtPrice: variants[0].compareAtPrice,
      active: body.active !== false,
      images,
      variants,
      createdAt: now,
      updatedAt: now,
    };

    const result = await db.collection('products').insertOne(doc);

    return NextResponse.json({
      success: true,
      product: {
        id: result.insertedId.toString(),
        ...doc,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      },
    });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const message = error instanceof Error ? error.message : 'Failed to create product';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
