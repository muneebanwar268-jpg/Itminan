import type { Filter } from 'mongodb';
import { getDb, isMongoConfigured } from './mongodb';
import type { PaymentMethodConfig, StoreSettings } from './types';

const SETTINGS_DOC_ID = 'store_settings';
const SETTINGS_FILTER = { _id: SETTINGS_DOC_ID } as unknown as Filter<Record<string, unknown>>;

export const DEFAULT_PAYMENT_METHODS: PaymentMethodConfig[] = [
  {
    id: 'cod',
    label: 'Cash On Delivery (COD)',
    enabled: true,
    instructions: 'Pay in cash to the rider when your order arrives.',
  },
  {
    id: 'bank_transfer',
    label: 'Bank Transfer',
    enabled: false,
    bankName: '',
    accountTitle: '',
    accountNumber: '',
    instructions: 'Transfer the total amount to our bank account and share the reference ID below.',
  },
  {
    id: 'easypaisa',
    label: 'Easypaisa',
    enabled: false,
    accountTitle: '',
    accountNumber: '',
    instructions: 'Send payment via Easypaisa and enter the transaction ID below.',
  },
  {
    id: 'jazzcash',
    label: 'JazzCash',
    enabled: false,
    accountTitle: '',
    accountNumber: '',
    instructions: 'Send payment via JazzCash and enter the transaction ID below.',
  },
];

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  storeName: 'ITMINAAN',
  deliveryFee: 200,
  freeShippingThreshold: 0,
  adminAlertEmail: process.env.ADMIN_ALERT_EMAIL || '',
  sendStatusEmails: true,
  paymentMethods: DEFAULT_PAYMENT_METHODS,
};

function mergePaymentMethods(raw: unknown): PaymentMethodConfig[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_PAYMENT_METHODS;
  }
  const byId = new Map<string, PaymentMethodConfig>();
  for (const item of raw) {
    if (item && typeof item === 'object' && 'id' in item) {
      const m = item as PaymentMethodConfig;
      byId.set(m.id, m);
    }
  }
  return DEFAULT_PAYMENT_METHODS.map((def) => {
    const saved = byId.get(def.id);
    return saved ? { ...def, ...saved } : def;
  });
}

export async function getStoreSettings(): Promise<StoreSettings> {
  if (!isMongoConfigured()) {
    return DEFAULT_STORE_SETTINGS;
  }

  try {
    const db = await getDb();
    const doc = await db.collection('settings').findOne(SETTINGS_FILTER);
    if (!doc) {
      return DEFAULT_STORE_SETTINGS;
    }

    return {
      storeName:
        typeof doc.storeName === 'string' && doc.storeName.trim() ? doc.storeName : 'ITMINAAN',
      deliveryFee:
        typeof doc.deliveryFee === 'number' && doc.deliveryFee >= 0 ? doc.deliveryFee : 200,
      freeShippingThreshold:
        typeof doc.freeShippingThreshold === 'number' && doc.freeShippingThreshold >= 0
          ? doc.freeShippingThreshold
          : 0,
      adminAlertEmail:
        typeof doc.adminAlertEmail === 'string'
          ? doc.adminAlertEmail
          : process.env.ADMIN_ALERT_EMAIL || '',
      sendStatusEmails:
        typeof doc.sendStatusEmails === 'boolean' ? doc.sendStatusEmails : true,
      paymentMethods: mergePaymentMethods(doc.paymentMethods),
      updatedAt: doc.updatedAt ? new Date(doc.updatedAt as string | Date).toISOString() : undefined,
    };
  } catch (error) {
    console.warn('[Settings] Failed to read settings from MongoDB, using defaults:', error);
    return DEFAULT_STORE_SETTINGS;
  }
}

export async function updateStoreSettings(
  updates: Partial<StoreSettings>
): Promise<StoreSettings> {
  const db = await getDb();
  const current = await getStoreSettings();

  const nextSettings: StoreSettings = {
    storeName:
      typeof updates.storeName === 'string' && updates.storeName.trim()
        ? updates.storeName.trim()
        : current.storeName,
    deliveryFee:
      typeof updates.deliveryFee === 'number' &&
      !Number.isNaN(updates.deliveryFee) &&
      updates.deliveryFee >= 0
        ? Math.round(updates.deliveryFee)
        : current.deliveryFee,
    freeShippingThreshold:
      typeof updates.freeShippingThreshold === 'number' &&
      !Number.isNaN(updates.freeShippingThreshold) &&
      updates.freeShippingThreshold >= 0
        ? Math.round(updates.freeShippingThreshold)
        : current.freeShippingThreshold,
    adminAlertEmail:
      typeof updates.adminAlertEmail === 'string'
        ? updates.adminAlertEmail.trim()
        : current.adminAlertEmail,
    sendStatusEmails:
      typeof updates.sendStatusEmails === 'boolean'
        ? updates.sendStatusEmails
        : current.sendStatusEmails,
    paymentMethods: updates.paymentMethods
      ? mergePaymentMethods(updates.paymentMethods)
      : current.paymentMethods,
    updatedAt: new Date().toISOString(),
  };

  await db.collection('settings').updateOne(
    SETTINGS_FILTER,
    {
      $set: {
        ...nextSettings,
        updatedAt: new Date(),
      },
    },
    { upsert: true }
  );

  return nextSettings;
}
