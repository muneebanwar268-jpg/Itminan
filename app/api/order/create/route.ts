import type { Filter } from 'mongodb';
import { NextResponse } from 'next/server';
import { getDb, isMongoConfigured } from '@/lib/mongodb';
import { getStoreSettings } from '@/lib/settings';
import { sendMetaCapiEvent } from '@/lib/meta-capi';
import {
  sendAdminNewOrderAlertEmail,
  sendCustomerOrderConfirmationEmail,
} from '@/lib/email';
import type { OrderLineItem, OrderRecord, ProductVariant } from '@/lib/types';

function normalizePakistaniPhone(phone: string): string {
  const cleaned = phone.trim().replace(/[^\d+]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('+92')) return cleaned;
  if (cleaned.startsWith('0092')) return `+92${cleaned.slice(4)}`;
  if (cleaned.startsWith('92') && cleaned.length >= 11) return `+${cleaned}`;
  if (cleaned.startsWith('0')) return `+92${cleaned.slice(1)}`;
  if (cleaned.startsWith('3') && cleaned.length === 10) return `+92${cleaned}`;
  if (cleaned.startsWith('+')) return cleaned;
  return `+92${cleaned}`;
}

async function generateNextOrderNumber(): Promise<string> {
  const db = await getDb();
  const counterResult = await db.collection('counters').findOneAndUpdate(
    { _id: 'order_number' } as unknown as Filter<Record<string, unknown>>,
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: 'after' }
  );

  const seq = typeof counterResult?.seq === 'number' ? counterResult.seq : 1;
  return `ITM-${1000 + seq}`;
}

export async function POST(request: Request) {
  try {
    if (!isMongoConfigured()) {
      return NextResponse.json(
        { error: 'Database is not configured. Please set MONGODB_URI.' },
        { status: 500 }
      );
    }

    const body = await request.json();
    const {
      customer,
      shippingAddress,
      items,
      note,
      paymentMethod,
      eventId,
      fbp,
      fbc,
      eventSourceUrl,
    } = body;

    if (!customer || !customer.firstName || !customer.phone) {
      return NextResponse.json(
        { error: 'Please provide full customer name and phone number.' },
        { status: 400 }
      );
    }

    if (!shippingAddress || !shippingAddress.address1 || !shippingAddress.city) {
      return NextResponse.json(
        { error: 'Please provide a valid street address and city.' },
        { status: 400 }
      );
    }

    if (!items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { error: 'Cart is empty. Please add items before checking out.' },
        { status: 400 }
      );
    }

    const db = await getDb();
    const settings = await getStoreSettings();
    const deliveryPrice = settings.deliveryFee;

    // Fetch active products to validate variant prices/availability when present in DB
    const dbProducts = await db.collection('products').find({ active: { $ne: false } }).toArray();
    const variantLookup = new Map<string, { productId: string; productTitle: string; variant: ProductVariant }>();
    for (const prod of dbProducts) {
      for (const v of prod.variants || []) {
        if (v.id) {
          variantLookup.set(String(v.id), {
            productId: prod._id.toString(),
            productTitle: String(prod.title || 'Handcrafted Handbag'),
            variant: v,
          });
        }
      }
    }

    const normalizedItems: OrderLineItem[] = [];
    for (const item of items) {
      const quantity = Math.max(1, Number(item.quantity) || 1);
      const variantId = String(item.variantId || item.id || '');
      const matched = variantLookup.get(variantId);

      if (matched) {
        const stock = typeof matched.variant.stock === 'number' ? matched.variant.stock : 100;
        const available = matched.variant.availableForSale !== false && stock > 0;
        if (!available) {
          return NextResponse.json(
            { error: `"${matched.productTitle} (${matched.variant.title})" is currently out of stock.` },
            { status: 400 }
          );
        }
        normalizedItems.push({
          productId: matched.productId,
          variantId,
          title: matched.variant.title
            ? `${matched.productTitle} (${matched.variant.title})`
            : matched.productTitle,
          variantTitle: matched.variant.title,
          quantity,
          price: Number(matched.variant.price) || Number(item.price) || 1300,
          image: matched.variant.image || item.image,
        });
      } else {
        const baseName = item.name || item.title || 'Handcrafted Handbag';
        normalizedItems.push({
          variantId: variantId || undefined,
          title: item.variantTitle ? `${baseName} (${item.variantTitle})` : baseName,
          variantTitle: item.variantTitle,
          quantity,
          price: Number(item.price) || 1300,
          image: item.image,
        });
      }
    }

    const subtotal = normalizedItems.reduce((sum, it) => sum + it.price * it.quantity, 0);
    const effectiveDeliveryFee =
      settings.freeShippingThreshold > 0 && subtotal >= settings.freeShippingThreshold
        ? 0
        : deliveryPrice;
    const totalPrice = subtotal + effectiveDeliveryFee;
    const formattedPhone = normalizePakistaniPhone(String(customer.phone));
    const orderNumber = await generateNextOrderNumber();
    const now = new Date();

    const orderDoc = {
      orderNumber,
      customer: {
        firstName: String(customer.firstName).trim(),
        lastName: String(customer.lastName || '').trim() || String(customer.firstName).trim(),
        email: customer.email ? String(customer.email).trim() : undefined,
        phone: formattedPhone,
      },
      shippingAddress: {
        address1: String(shippingAddress.address1).trim(),
        address2: shippingAddress.address2 ? String(shippingAddress.address2).trim() : '',
        city: String(shippingAddress.city).trim(),
        province: shippingAddress.province ? String(shippingAddress.province).trim() : '',
        zip: shippingAddress.zip ? String(shippingAddress.zip).trim() : '00000',
        country: shippingAddress.country ? String(shippingAddress.country).trim() : 'Pakistan',
        phone: formattedPhone,
      },
      items: normalizedItems,
      subtotal,
      shippingFee: effectiveDeliveryFee,
      totalPrice,
      paymentMethod: paymentMethod || 'Cash On Delivery (COD)',
      status: 'Pending' as const,
      note: note ? String(note).trim() : '',
      adminNote: '',
      createdAt: now,
      updatedAt: now,
    };

    const insertResult = await db.collection('orders').insertOne(orderDoc);
    const orderId = insertResult.insertedId.toString();

    // Decrement variant stock where applicable
    for (const item of normalizedItems) {
      if (item.productId && item.variantId) {
        const prod = dbProducts.find((p) => p._id.toString() === item.productId);
        if (prod && Array.isArray(prod.variants)) {
          const updatedVariants = (prod.variants as ProductVariant[]).map((v) => {
            if (String(v.id) !== item.variantId) return v;
            const currentStock = typeof v.stock === 'number' ? v.stock : 100;
            const nextStock = Math.max(0, currentStock - item.quantity);
            return {
              ...v,
              stock: nextStock,
              availableForSale: nextStock > 0,
            };
          });
          await db
            .collection('products')
            .updateOne({ _id: prod._id }, { $set: { variants: updatedVariants, updatedAt: new Date() } });
        }
      }
    }

    const createdOrder: OrderRecord = {
      id: orderId,
      orderNumber: orderDoc.orderNumber,
      customer: orderDoc.customer,
      shippingAddress: orderDoc.shippingAddress,
      items: orderDoc.items,
      subtotal: orderDoc.subtotal,
      shippingFee: orderDoc.shippingFee,
      totalPrice: orderDoc.totalPrice,
      paymentMethod: orderDoc.paymentMethod,
      status: orderDoc.status,
      note: orderDoc.note,
      adminNote: orderDoc.adminNote,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    // Dispatch Meta Conversions API (CAPI) Purchase Event
    try {
      const forwardedFor = request.headers.get('x-forwarded-for');
      const clientIpAddress = forwardedFor
        ? forwardedFor.split(',')[0].trim()
        : request.headers.get('x-real-ip') || undefined;
      const clientUserAgent = request.headers.get('user-agent') || undefined;

      const cookieHeader = request.headers.get('cookie') || '';
      const fbpCookie = fbp || cookieHeader.match(/(^|;\s*)_fbp=([^;]*)/)?.[2];
      const fbcCookie = fbc || cookieHeader.match(/(^|;\s*)_fbc=([^;]*)/)?.[2];
      const purchaseEventId = eventId || `order_${orderNumber}`;

      await sendMetaCapiEvent({
        eventName: 'Purchase',
        eventId: purchaseEventId,
        eventTime: Math.floor(Date.now() / 1000),
        eventSourceUrl: eventSourceUrl || 'https://itminaan.pk/checkout',
        userData: {
          email: createdOrder.customer.email,
          phone: createdOrder.customer.phone,
          firstName: createdOrder.customer.firstName,
          lastName: createdOrder.customer.lastName,
          city: createdOrder.shippingAddress.city,
          province: createdOrder.shippingAddress.province,
          zip: createdOrder.shippingAddress.zip,
          country: 'pk',
          clientIpAddress,
          clientUserAgent,
          fbp: fbpCookie,
          fbc: fbcCookie,
        },
        customData: {
          value: createdOrder.totalPrice,
          currency: 'PKR',
          content_type: 'product',
          content_ids: createdOrder.items.map((it) => String(it.variantId || it.title)),
          contents: createdOrder.items.map((it) => ({
            id: String(it.variantId || it.title),
            quantity: it.quantity,
            item_price: it.price,
            title: it.title,
          })),
          num_items: createdOrder.items.reduce((acc, it) => acc + it.quantity, 0),
          order_id: createdOrder.orderNumber,
        },
      });
    } catch (capiErr) {
      console.warn('[API Order Create] Meta CAPI Purchase dispatch non-fatal error:', capiErr);
    }

    // Dispatch Resend emails (customer confirmation if email provided + admin alert)
    await Promise.allSettled([
      sendCustomerOrderConfirmationEmail(createdOrder),
      sendAdminNewOrderAlertEmail(createdOrder, settings.adminAlertEmail),
    ]);

    return NextResponse.json({
      success: true,
      order: {
        orderId: createdOrder.id,
        orderNumber: createdOrder.orderNumber,
        totalPrice: String(createdOrder.totalPrice),
        subtotal: createdOrder.subtotal,
        shippingFee: createdOrder.shippingFee,
        status: createdOrder.status,
      },
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : 'Failed to place order. Please try again or contact support.';
    console.error('[API Order Create] Error creating order:', error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
