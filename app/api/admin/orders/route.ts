import { NextResponse } from 'next/server';
import { getDb } from '@/lib/mongodb';
import { requireAdminSession } from '@/lib/auth';
import type { OrderRecord } from '@/lib/types';

export const dynamic = 'force-dynamic';

function mapDocToOrder(doc: Record<string, unknown>): OrderRecord {
  return {
    id: String((doc._id as { toString(): string })?.toString() || ''),
    orderNumber: String(doc.orderNumber || ''),
    customer: (doc.customer as OrderRecord['customer']) || { firstName: '', lastName: '', phone: '' },
    shippingAddress: (doc.shippingAddress as OrderRecord['shippingAddress']) || {
      address1: '',
      city: '',
      country: 'Pakistan',
      phone: '',
    },
    items: Array.isArray(doc.items) ? (doc.items as OrderRecord['items']) : [],
    subtotal: Number(doc.subtotal) || 0,
    shippingFee: Number(doc.shippingFee) || 0,
    totalPrice: Number(doc.totalPrice) || 0,
    paymentMethod: String(doc.paymentMethod || 'Cash On Delivery (COD)'),
    paymentMethodId: doc.paymentMethodId as OrderRecord['paymentMethodId'],
    paymentReceipt: doc.paymentReceipt as OrderRecord['paymentReceipt'],
    status: (doc.status as OrderRecord['status']) || 'Pending',
    note: doc.note ? String(doc.note) : '',
    adminNote: doc.adminNote ? String(doc.adminNote) : '',
    createdAt: doc.createdAt ? new Date(doc.createdAt as string | Date).toISOString() : new Date().toISOString(),
    updatedAt: doc.updatedAt ? new Date(doc.updatedAt as string | Date).toISOString() : new Date().toISOString(),
  };
}

export async function GET(request: Request) {
  try {
    await requireAdminSession();

    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status');
    const q = searchParams.get('q')?.trim();
    const since = searchParams.get('since');
    const limit = Math.min(200, Math.max(1, Number(searchParams.get('limit')) || 100));

    const db = await getDb();
    const filter: Record<string, unknown> = {};

    if (status && status !== 'All') {
      filter.status = status;
    }

    if (since) {
      const sinceDate = new Date(since);
      if (!Number.isNaN(sinceDate.getTime())) {
        filter.createdAt = { $gt: sinceDate };
      }
    }

    if (q) {
      const regex = { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
      filter.$or = [
        { orderNumber: regex },
        { 'customer.firstName': regex },
        { 'customer.lastName': regex },
        { 'customer.phone': regex },
        { 'customer.email': regex },
        { 'shippingAddress.city': regex },
      ];
    }

    const [docs, totalOrders, pendingCount, revenueAgg] = await Promise.all([
      db.collection('orders').find(filter).sort({ createdAt: -1 }).limit(limit).toArray(),
      db.collection('orders').countDocuments({}),
      db.collection('orders').countDocuments({ status: 'Pending' }),
      db
        .collection('orders')
        .aggregate([
          { $match: { status: { $ne: 'Cancelled' } } },
          { $group: { _id: null, total: { $sum: '$totalPrice' } } },
        ])
        .toArray(),
    ]);

    const totalRevenue = revenueAgg[0]?.total ? Number(revenueAgg[0].total) : 0;

    return NextResponse.json({
      orders: docs.map(mapDocToOrder),
      summary: {
        totalOrders,
        pendingCount,
        totalRevenue,
      },
      serverTime: new Date().toISOString(),
    });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const message = error instanceof Error ? error.message : 'Failed to load orders';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
