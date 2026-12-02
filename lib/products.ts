import { ObjectId } from 'mongodb';
import { getDb, isMongoConfigured } from './mongodb';
import type { ProductImage, ProductVariant, StoreProduct } from './types';

export const DEFAULT_PRODUCT: StoreProduct = {
  id: 'default-crafted-handbag',
  title: 'Crafted Handbag',
  description:
    'Handcrafted handbag featuring traditional block printing and premium mirror work. Designed to add a unique touch to weddings, parties and special occasions.',
  handle: 'crafted-handbag',
  price: 1300,
  compareAtPrice: 1884,
  active: true,
  images: [
    { url: '/images/bag-front.jpg', altText: 'Crafted Handbag — Front View' },
    { url: '/images/bag-top.jpg', altText: 'Crafted Handbag — Top View' },
    { url: '/images/bag-collection.jpg', altText: 'Crafted Handbag — Collection' },
    { url: '/images/handbag-detail.jpg', altText: 'Crafted Handbag — Detail' },
  ],
  variants: [
    {
      id: 'bag-1',
      title: '1 Bag',
      sku: 'ITM-BAG-1',
      price: 1300,
      compareAtPrice: 1884,
      stock: 100,
      availableForSale: true,
      image: '/images/bag-front.jpg',
    },
    {
      id: 'bag-2',
      title: '2 Bags',
      sku: 'ITM-BAG-2',
      price: 1999,
      compareAtPrice: 2999,
      stock: 100,
      availableForSale: true,
      image: '/images/bag-front.jpg',
    },
    {
      id: 'bag-3',
      title: '3 Bags',
      sku: 'ITM-BAG-3',
      price: 2499,
      compareAtPrice: 4199,
      stock: 100,
      availableForSale: true,
      image: '/images/bag-front.jpg',
    },
    {
      id: 'bag-5',
      title: '5 Bags',
      sku: 'ITM-BAG-5',
      price: 3399,
      compareAtPrice: 5999,
      stock: 100,
      availableForSale: true,
      image: '/images/bag-front.jpg',
    },
  ],
};

function mapDocToProduct(doc: Record<string, unknown>): StoreProduct {
  const images: ProductImage[] = Array.isArray(doc.images)
    ? doc.images.map((raw) => {
        const img = raw as Record<string, unknown>;
        return {
          url: String(img.url || ''),
          publicId: img.publicId ? String(img.publicId) : undefined,
          altText: img.altText ? String(img.altText) : String(doc.title || ''),
        };
      })
    : [];

  const variants: ProductVariant[] = Array.isArray(doc.variants)
    ? doc.variants.map((raw, idx: number) => {
        const v = raw as Record<string, unknown>;
        const stock = typeof v.stock === 'number' ? v.stock : 100;
        const availableForSale =
          typeof v.availableForSale === 'boolean' ? v.availableForSale && stock > 0 : stock > 0;
        return {
          id: String(v.id || `var-${idx + 1}`),
          title: String(v.title || `Option ${idx + 1}`),
          sku: v.sku ? String(v.sku) : undefined,
          price: Number(v.price) || 0,
          compareAtPrice: v.compareAtPrice ? Number(v.compareAtPrice) : undefined,
          stock,
          availableForSale,
          image: v.image ? String(v.image) : images[0]?.url,
        };
      })
    : [];

  const primaryPrice = variants[0]?.price ?? (Number(doc.price) || 0);
  const primaryCompareAt = variants[0]?.compareAtPrice ?? (doc.compareAtPrice ? Number(doc.compareAtPrice) : undefined);

  return {
    id: String((doc._id as { toString(): string })?.toString() || ''),
    title: String(doc.title || 'Untitled Product'),
    description: String(doc.description || ''),
    handle: String(doc.handle || 'product'),
    price: primaryPrice,
    compareAtPrice: primaryCompareAt,
    active: doc.active !== false,
    images: images.length > 0 ? images : DEFAULT_PRODUCT.images,
    variants: variants.length > 0 ? variants : DEFAULT_PRODUCT.variants,
    createdAt: doc.createdAt ? new Date(doc.createdAt as string | Date).toISOString() : undefined,
    updatedAt: doc.updatedAt ? new Date(doc.updatedAt as string | Date).toISOString() : undefined,
  };
}

let seededOnce = false;

export async function ensureDefaultProductSeeded(): Promise<void> {
  if (!isMongoConfigured() || seededOnce) return;

  try {
    const db = await getDb();
    const count = await db.collection('products').countDocuments();
    if (count === 0) {
      const now = new Date();
      await db.collection('products').insertOne({
        title: DEFAULT_PRODUCT.title,
        description: DEFAULT_PRODUCT.description,
        handle: DEFAULT_PRODUCT.handle,
        price: DEFAULT_PRODUCT.price,
        compareAtPrice: DEFAULT_PRODUCT.compareAtPrice,
        active: true,
        images: DEFAULT_PRODUCT.images,
        variants: DEFAULT_PRODUCT.variants,
        createdAt: now,
        updatedAt: now,
      });
    }
    seededOnce = true;
  } catch (error) {
    console.warn('[Products] Failed to seed default product:', error);
  }
}

export async function getPublicProducts(limit = 20): Promise<StoreProduct[]> {
  if (!isMongoConfigured()) {
    return [DEFAULT_PRODUCT];
  }

  try {
    await ensureDefaultProductSeeded();
    const db = await getDb();
    const docs = await db
      .collection('products')
      .find({ active: { $ne: false } })
      .sort({ createdAt: 1 })
      .limit(limit)
      .toArray();

    if (docs.length === 0) {
      return [DEFAULT_PRODUCT];
    }

    return docs.map(mapDocToProduct);
  } catch (error) {
    console.error('[Products] Failed to fetch public products:', error);
    return [DEFAULT_PRODUCT];
  }
}

export async function getPublicProduct(handle?: string): Promise<StoreProduct> {
  if (!isMongoConfigured()) {
    return DEFAULT_PRODUCT;
  }

  try {
    await ensureDefaultProductSeeded();
    const db = await getDb();
    const query = handle
      ? { handle, active: { $ne: false } }
      : { active: { $ne: false } };

    const doc = await db.collection('products').findOne(query, { sort: { createdAt: 1 } });
    if (!doc) {
      const firstDoc = await db.collection('products').findOne({ active: { $ne: false } });
      return firstDoc ? mapDocToProduct(firstDoc) : DEFAULT_PRODUCT;
    }

    return mapDocToProduct(doc);
  } catch (error) {
    console.error('[Products] Failed to fetch public product:', error);
    return DEFAULT_PRODUCT;
  }
}

export async function getAllAdminProducts(): Promise<StoreProduct[]> {
  await ensureDefaultProductSeeded();
  const db = await getDb();
  const docs = await db.collection('products').find({}).sort({ createdAt: -1 }).toArray();
  return docs.map(mapDocToProduct);
}

export async function getProductById(id: string): Promise<StoreProduct | null> {
  if (!ObjectId.isValid(id)) return null;
  const db = await getDb();
  const doc = await db.collection('products').findOne({ _id: new ObjectId(id) });
  return doc ? mapDocToProduct(doc) : null;
}

export function slugifyHandle(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || `product-${Date.now()}`;
}
