import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/mongodb';
import { requireAdminSession } from '@/lib/auth';
import { getStoreSettings } from '@/lib/settings';
import { sendOrderStatusUpdateEmail } from '@/lib/email';
import { ORDER_STATUSES, type OrderRecord, type OrderStatus } from '@/lib/types';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdminSession();
    const { id } = await context.params;
    if (!ObjectId.isValid(id)) {
      return NextResponse.json({ error: 'Invalid order ID.' }, { status: 400 });
    }

    const db = await getDb();
    const existing = await db.collection('orders').findOne({ _id: new ObjectId(id) });
    if (!existing) {
      return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
    }

    const body = await request.json();
    const nextStatus = body.status as OrderStatus | undefined;
    if (nextStatus && !ORDER_STATUSES.includes(nextStatus)) {
      return NextResponse.json({ error: 'Invalid order status.' }, { status: 400 });
    }

    const updateFields: Record<string, unknown> = {
      updatedAt: new Date(),
    };

    if (nextStatus) {
      updateFields.status = nextStatus;
    }
    if (typeof body.adminNote === 'string') {
      updateFields.adminNote = body.adminNote.trim();
    }

    await db.collection('orders').updateOne({ _id: new ObjectId(id) }, { $set: updateFields });
    const updated = await db.collection('orders').findOne({ _id: new ObjectId(id) });

    const orderRecord: OrderRecord = {
      id: updated!._id.toString(),
      orderNumber: String(updated!.orderNumber || ''),
      customer: updated!.customer,
      shippingAddress: updated!.shippingAddress,
      items: updated!.items || [],
      subtotal: Number(updated!.subtotal) || 0,
      shippingFee: Number(updated!.shippingFee) || 0,
      totalPrice: Number(updated!.totalPrice) || 0,
      paymentMethod: String(updated!.paymentMethod || 'Cash On Delivery (COD)'),
      paymentMethodId: updated!.paymentMethodId as OrderRecord['paymentMethodId'],
      paymentReceipt: updated!.paymentReceipt as OrderRecord['paymentReceipt'],
      status: updated!.status,
      note: updated!.note || '',
      adminNote: updated!.adminNote || '',
      createdAt: updated!.createdAt ? new Date(updated!.createdAt).toISOString() : new Date().toISOString(),
      updatedAt: updated!.updatedAt ? new Date(updated!.updatedAt).toISOString() : new Date().toISOString(),
    };

    if (nextStatus && nextStatus !== existing.status) {
      const settings = await getStoreSettings();
      if (settings.sendStatusEmails) {
        await sendOrderStatusUpdateEmail(orderRecord, nextStatus);
      }
    }

    return NextResponse.json({ success: true, order: orderRecord });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const message = error instanceof Error ? error.message : 'Failed to update order';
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
      return NextResponse.json({ error: 'Invalid order ID.' }, { status: 400 });
    }

    const db = await getDb();
    const result = await db.collection('orders').deleteOne({ _id: new ObjectId(id) });
    if (result.deletedCount === 0) {
      return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const message = error instanceof Error ? error.message : 'Failed to delete order';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
