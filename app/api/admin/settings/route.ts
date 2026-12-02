import { NextResponse } from 'next/server';
import { requireAdminSession } from '@/lib/auth';
import { getStoreSettings, updateStoreSettings } from '@/lib/settings';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await requireAdminSession();
    const settings = await getStoreSettings();
    return NextResponse.json({ settings });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const message = error instanceof Error ? error.message : 'Failed to load settings';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    await requireAdminSession();
    const body = await request.json();
    const settings = await updateStoreSettings({
      storeName: body.storeName,
      deliveryFee:
        body.deliveryFee !== undefined ? Number(body.deliveryFee) : undefined,
      freeShippingThreshold:
        body.freeShippingThreshold !== undefined
          ? Number(body.freeShippingThreshold)
          : undefined,
      adminAlertEmail: body.adminAlertEmail,
      sendStatusEmails: body.sendStatusEmails,
      paymentMethods: Array.isArray(body.paymentMethods)
        ? body.paymentMethods
        : undefined,
    });
    return NextResponse.json({ success: true, settings });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const message = error instanceof Error ? error.message : 'Failed to update settings';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
