import { NextResponse } from 'next/server';
import { getPublicProduct, getPublicProducts } from '@/lib/products';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
  Pragma: 'no-cache',
  Expires: '0',
};

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const handle = searchParams.get('handle');

    if (handle) {
      const product = await getPublicProduct(handle);
      return NextResponse.json({ product }, { headers: NO_CACHE_HEADERS });
    }

    const products = await getPublicProducts(20);
    return NextResponse.json(
      { products, product: products[0] },
      { headers: NO_CACHE_HEADERS }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch products';
    console.error('[API Products] Failed to retrieve products:', error);
    return NextResponse.json(
      { error: message },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }
}
