import { NextResponse } from 'next/server';
import { getStoreSettings } from '@/lib/settings';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET() {
  const settings = await getStoreSettings();
  return NextResponse.json({
    storeName: settings.storeName,
    deliveryFee: settings.deliveryFee,
    freeShippingThreshold: settings.freeShippingThreshold,
    paymentMethods: settings.paymentMethods.filter((m) => m.enabled),
  });
}
