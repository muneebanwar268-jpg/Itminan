"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { 
  ArrowLeft, 
  ShieldCheck, 
  Truck, 
  CheckCircle2, 
  ShoppingBag,
  ArrowRight,
  Upload,
  X
} from "lucide-react";
import { useCartStore } from "@/store/cartStore";
import { trackMetaEvent, generateEventId, getCookie } from "@/lib/pixel";
import type { PaymentMethodConfig } from "@/lib/types";
import styles from "./Checkout.module.css";

function formatPakistaniPhone(input: string): string {
  let cleaned = input.trim().replace(/[^\d+]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('+92')) {
    return cleaned;
  }
  if (cleaned.startsWith('0092')) {
    return `+92${cleaned.slice(4)}`;
  }
  if (cleaned.startsWith('92') && cleaned.length >= 11) {
    return `+${cleaned}`;
  }
  if (cleaned.startsWith('0')) {
    return `+92${cleaned.slice(1)}`;
  }
  if (cleaned.startsWith('3') && cleaned.length === 10) {
    return `+92${cleaned}`;
  }
  if (cleaned.startsWith('+')) {
    return cleaned;
  }
  return `+92${cleaned}`;
}

const DEFAULT_DELIVERY_FEE = 200;
const MAX_RECEIPT_SIZE = 8 * 1024 * 1024; // 8MB
const ALLOWED_RECEIPT_TYPES = [
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
];

const FALLBACK_PAYMENT_METHODS: PaymentMethodConfig[] = [
  {
    id: "cod",
    label: "Cash On Delivery (COD)",
    enabled: true,
    fee: DEFAULT_DELIVERY_FEE,
    instructions: "Pay in cash when your parcel is delivered to your doorstep.",
  },
];

export function CheckoutClient() {
  const { items, getTotalPrice, clearCart } = useCartStore();
  const [deliveryFee, setDeliveryFee] = useState(DEFAULT_DELIVERY_FEE);
  const [freeShippingThreshold, setFreeShippingThreshold] = useState(0);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodConfig[]>(FALLBACK_PAYMENT_METHODS);
  const [selectedPaymentId, setSelectedPaymentId] = useState<PaymentMethodConfig["id"]>("cod");
  const [paymentRef, setPaymentRef] = useState<string>("");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string | null>(null);
  const subtotal = getTotalPrice();
  const selectedPaymentMethod = paymentMethods.find((m) => m.id === selectedPaymentId);
  const methodBaseFee =
    typeof selectedPaymentMethod?.fee === "number" ? selectedPaymentMethod.fee : deliveryFee;
  const effectiveDeliveryFee =
    items.length === 0
      ? 0
      : freeShippingThreshold > 0 && subtotal >= freeShippingThreshold
        ? 0
        : methodBaseFee;
  const totalAmount = items.length > 0 ? subtotal + effectiveDeliveryFee : 0;
  const [mounted, setMounted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [orderResult, setOrderResult] = useState<any | null>(null);

  // Form states
  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "+92 ",
    address: "",
    apartment: "",
    city: "",
    province: "Sindh",
    postalCode: "",
    note: "",
  });

  useEffect(() => {
    setMounted(true);

    fetch("/api/settings")
      .then((res) => res.json())
      .then((data) => {
        if (typeof data.deliveryFee === "number" && data.deliveryFee >= 0) {
          setDeliveryFee(data.deliveryFee);
        }
        if (typeof data.freeShippingThreshold === "number" && data.freeShippingThreshold >= 0) {
          setFreeShippingThreshold(data.freeShippingThreshold);
        }
        if (Array.isArray(data.paymentMethods) && data.paymentMethods.length > 0) {
          setPaymentMethods(data.paymentMethods);
          setSelectedPaymentId(data.paymentMethods[0].id);
        }
      })
      .catch(() => {});

    if (items.length > 0) {
      trackMetaEvent("InitiateCheckout", {
        content_type: "product",
        content_ids: items.map((i) => i.id),
        contents: items.map((i) => ({
          id: i.id,
          quantity: i.quantity,
          item_price: i.price,
          title: i.name,
        })),
        value: getTotalPrice(),
        currency: "PKR",
        num_items: items.reduce((acc, item) => acc + item.quantity, 0),
      });
    }
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    if (name === "phone") {
      setForm((prev) => ({
        ...prev,
        phone: value,
      }));
    } else {
      setForm((prev) => ({
        ...prev,
        [name]: value,
      }));
    }
  };

  const handlePhoneBlur = () => {
    if (form.phone.trim()) {
      setForm((prev) => ({
        ...prev,
        phone: formatPakistaniPhone(prev.phone),
      }));
    }
  };

  useEffect(() => {
    return () => {
      if (receiptPreviewUrl) {
        URL.revokeObjectURL(receiptPreviewUrl);
      }
    };
  }, [receiptPreviewUrl]);

  const handleReceiptChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_RECEIPT_TYPES.includes(file.type.toLowerCase())) {
      setErrorMessage("Unsupported image format. Please upload JPG, PNG, WEBP, or HEIC.");
      e.target.value = "";
      return;
    }

    if (file.size > MAX_RECEIPT_SIZE) {
      setErrorMessage("Receipt image exceeds the 8MB limit. Please upload a smaller image.");
      e.target.value = "";
      return;
    }

    setErrorMessage(null);
    if (receiptPreviewUrl) {
      URL.revokeObjectURL(receiptPreviewUrl);
    }
    setReceiptFile(file);
    setReceiptPreviewUrl(URL.createObjectURL(file));
  };

  const clearReceipt = () => {
    if (receiptPreviewUrl) {
      URL.revokeObjectURL(receiptPreviewUrl);
    }
    setReceiptFile(null);
    setReceiptPreviewUrl(null);
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!form.firstName.trim() || !form.phone.trim() || !form.address.trim()) {
      setErrorMessage("Please fill in your name, phone number, and complete delivery address.");
      return;
    }

    if (items.length === 0) {
      setErrorMessage("Your cart is empty. Please select products to purchase.");
      return;
    }

    if (selectedPaymentId !== "cod" && !receiptFile) {
      setErrorMessage(
        "Please upload a screenshot or photo of your payment receipt before placing the order."
      );
      return;
    }

    setSubmitting(true);

    // Generate shared event ID for 100% CAPI & Pixel deduplication
    const purchaseEventId = generateEventId("purchase");
    const fbp = getCookie("_fbp");
    const fbc = getCookie("_fbc");
    const currentUrl = typeof window !== "undefined" ? window.location.href : "https://itminaan.pk/checkout";

    try {
      const payload = {
        customer: {
          firstName: form.firstName,
          lastName: form.lastName || form.firstName,
          email: form.email,
          phone: form.phone,
        },
        shippingAddress: {
          address1: form.address,
          address2: form.apartment,
          city: form.city,
          province: form.province,
          zip: form.postalCode || "00000",
          country: "Pakistan",
          phone: form.phone,
        },
        items: items.map((item) => ({
          id: item.id,
          name: item.name,
          variantTitle: item.variantTitle,
          price: item.price,
          quantity: item.quantity,
          variantId: item.id,
        })),
        shippingFee: effectiveDeliveryFee,
        note: paymentRef.trim()
          ? `${form.note ? form.note + " | " : ""}Payment Ref: ${paymentRef.trim()}`
          : form.note,
        paymentMethodId: selectedPaymentId,
        paymentMethod: selectedPaymentMethod?.label || "Cash On Delivery (COD)",
        eventId: purchaseEventId,
        fbp,
        fbc,
        eventSourceUrl: currentUrl,
      };

      const formData = new FormData();
      formData.append("payload", JSON.stringify(payload));
      if (selectedPaymentId !== "cod" && receiptFile) {
        formData.append("receipt", receiptFile);
      }

      const response = await fetch("/api/order/create", {
        method: "POST",
        body: formData,
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Failed to place order. Please try again.");
      }

      // Track browser Purchase event with identical event ID for perfect deduplication
      trackMetaEvent(
        "Purchase",
        {
          content_type: "product",
          content_ids: items.map((i) => i.id),
          contents: items.map((i) => ({
            id: i.id,
            quantity: i.quantity,
            item_price: i.price,
            title: i.variantTitle ? `${i.name} (${i.variantTitle})` : i.name,
          })),
          value: data.order?.totalPrice ? Number(data.order.totalPrice) : totalAmount,
          currency: "PKR",
          num_items: items.reduce((acc, item) => acc + item.quantity, 0),
          order_id: data.order?.orderNumber || data.order?.orderId,
        },
        {
          email: form.email,
          phone: form.phone,
          firstName: form.firstName,
          lastName: form.lastName || form.firstName,
          city: form.city,
          province: form.province,
          zip: form.postalCode,
          country: "PK",
        },
        purchaseEventId
      );

      // Order placed successfully
      setOrderResult(data.order);
      clearCart();
    } catch (err: any) {
      console.error("Order creation error:", err);
      setErrorMessage(err.message || "Failed to place order. Please check your details and retry.");
    } finally {
      setSubmitting(false);
    }
  };

  if (!mounted) return null;

  // ── Success Confirmation Screen ──
  if (orderResult) {
    return (
      <div className={styles.checkoutPage}>
        <div className={styles.container}>
          <motion.div 
            className={styles.successCard}
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          >
            <div className={styles.successIconCircle}>
              <CheckCircle2 size={36} strokeWidth={2} />
            </div>

            <h1 className={styles.successTitle}>Order Confirmed</h1>
            <p className={styles.successSub}>
              Thank you, {orderResult.customerName || form.firstName}. Your order has been placed directly with Itminaan.
            </p>

            <div className={styles.orderDetailsBox}>
              <div className={styles.orderNumberRow}>
                <span className={styles.orderNumberLabel}>Order Reference</span>
                <span className={styles.orderNumberValue}>{orderResult.orderNumber}</span>
              </div>

              <div className={styles.costRow} style={{ marginBottom: "10px" }}>
                <span>Payment Method</span>
                <span style={{ color: "var(--ink, #20201D)", fontWeight: 600 }}>
                  {orderResult.paymentMethod || "Cash On Delivery (COD)"}
                </span>
              </div>

              <div className={styles.costRow} style={{ marginBottom: "10px" }}>
                <span>Delivery Address</span>
                <span style={{ color: "var(--ink, #20201D)", maxWidth: "60%", textAlign: "right" }}>
                  {form.address}, {form.city}
                </span>
              </div>

              <div className={styles.costRow} style={{ marginBottom: "10px" }}>
                <span>Estimated Delivery</span>
                <span style={{ color: "#15803d", fontWeight: 700 }}>3–5 Working Days</span>
              </div>

              <div className={styles.costRow} style={{ marginBottom: "10px" }}>
                <span>Delivery Charges</span>
                <span style={{ color: "var(--ink, #20201D)", fontWeight: 600 }}>
                  {Number(orderResult.shippingFee ?? 0) === 0
                    ? "FREE"
                    : `Rs. ${Number(orderResult.shippingFee).toLocaleString()}`}
                </span>
              </div>

              <div className={styles.costRow} style={{ marginTop: "16px", paddingTop: "14px", borderTop: "1px solid rgba(32,32,29,0.08)" }}>
                <span style={{ fontSize: "1rem", fontWeight: 600, color: "var(--ink, #20201D)" }}>
                  {orderResult.paymentMethodId && orderResult.paymentMethodId !== "cod"
                    ? "Total Paid"
                    : "Total Due on Delivery"}
                </span>
                <span style={{ fontSize: "1.2rem", fontWeight: 800, color: "var(--ink, #20201D)" }}>
                  Rs. {Number(orderResult.totalPrice).toLocaleString()}
                </span>
              </div>
            </div>

            <Link href="/" className={styles.confirmationBtn}>
              Return to Store <ArrowRight size={16} />
            </Link>
          </motion.div>
        </div>
      </div>
    );
  }

  // ── Checkout Form & Summary ──
  return (
    <div className={styles.checkoutPage}>
      <div className={styles.container}>
        
        {/* Top Bar */}
        <div className={styles.topBar}>
          <Link href="/" className={styles.backLink}>
            <ArrowLeft size={16} /> Return to Store
          </Link>
          <div className={styles.brandLogo}>ITMINAAN</div>
          {/* <div className={styles.secureBadge}>
            <Lock size={12} /> Secure Checkout
          </div> */}
        </div>

        {errorMessage && (
          <div className={styles.errorBanner}>
            {errorMessage}
          </div>
        )}

        <form onSubmit={handlePlaceOrder} className={styles.grid}>
          
          {/* Left: Customer Information & Delivery Address */}
          <div className={styles.formSection}>
            
            <h2 className={styles.sectionTitle}>1. Contact Information</h2>
            <div className={styles.formGroup}>
              <div className={styles.formRow}>
                <div className={styles.field}>
                  <label className={styles.label}>First Name *</label>
                  <input
                    type="text"
                    name="firstName"
                    required
                    placeholder="e.g. Fatima"
                    value={form.firstName}
                    onChange={handleChange}
                    className={styles.input}
                  />
                </div>
                <div className={styles.field}>
                  <label className={styles.label}>Last Name</label>
                  <input
                    type="text"
                    name="lastName"
                    placeholder="e.g. Khan"
                    value={form.lastName}
                    onChange={handleChange}
                    className={styles.input}
                  />
                </div>
              </div>

              <div className={styles.formRow}>
                <div className={styles.field}>
                  <label className={styles.label}>Phone Number (For Delivery) *</label>
                  <input
                    type="tel"
                    name="phone"
                    required
                    placeholder="+92 300 1234567"
                    value={form.phone}
                    onChange={handleChange}
                    onBlur={handlePhoneBlur}
                    className={styles.input}
                  />
                </div>
                <div className={styles.field}>
                  <label className={styles.label}>Email Address (Optional)</label>
                  <input
                    type="email"
                    name="email"
                    placeholder="fatima@example.com"
                    value={form.email}
                    onChange={handleChange}
                    className={styles.input}
                  />
                </div>
              </div>
            </div>

            <h2 className={styles.sectionTitle} style={{ marginTop: "36px" }}>2. Delivery Address</h2>
            <div className={styles.formGroup}>
              <div className={styles.field}>
                <label className={styles.label}>Street Address &amp; House/Building *</label>
                <input
                  type="text"
                  name="address"
                  required
                  placeholder="House #, Street name, Area"
                  value={form.address}
                  onChange={handleChange}
                  className={styles.input}
                />
              </div>

              <div className={styles.field}>
                <label className={styles.label}>Apartment, Suite, Unit (Optional)</label>
                <input
                  type="text"
                  name="apartment"
                  placeholder="Apartment or Floor #"
                  value={form.apartment}
                  onChange={handleChange}
                  className={styles.input}
                />
              </div>

              <div className={styles.formRow}>
                <div className={styles.field}>
                  <label className={styles.label}>City *</label>
                  <input
                    type="text"
                    name="city"
                    required
                    placeholder="Enter your city (e.g. Lahore, Karachi, Multan)"
                    value={form.city}
                    onChange={handleChange}
                    className={styles.input}
                  />
                </div>
                <div className={styles.field}>
                  <label className={styles.label}>Province</label>
                  <select
                    name="province"
                    value={form.province}
                    onChange={handleChange}
                    className={styles.select}
                  >
                    <option value="Sindh">Sindh</option>
                    <option value="Punjab">Punjab</option>
                    <option value="Islamabad Capital Territory">Islamabad Capital Territory</option>
                    <option value="Khyber Pakhtunkhwa">Khyber Pakhtunkhwa</option>
                    <option value="Balochistan">Balochistan</option>
                    <option value="Gilgit-Baltistan">Gilgit-Baltistan</option>
                    <option value="Azad Kashmir">Azad Kashmir</option>
                  </select>
                </div>
              </div>

              <div className={styles.field}>
                <label className={styles.label}>Special Delivery Instructions (Optional)</label>
                <textarea
                  name="note"
                  placeholder="Nearby landmark, gate code, or delivery instructions..."
                  value={form.note}
                  onChange={handleChange}
                  className={styles.textarea}
                />
              </div>
            </div>

            <h2 className={styles.sectionTitle} style={{ marginTop: "36px" }}>3. Payment Method</h2>
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              {paymentMethods.map((method) => {
                const isSelected = selectedPaymentId === method.id;
                const rawMethodFee = typeof method.fee === "number" ? method.fee : deliveryFee;
                const displayMethodFee =
                  freeShippingThreshold > 0 && subtotal >= freeShippingThreshold
                    ? 0
                    : rawMethodFee;
                return (
                  <div
                    key={method.id}
                    className={styles.paymentCard}
                    onClick={() => setSelectedPaymentId(method.id)}
                    style={{
                      cursor: "pointer",
                      borderColor: isSelected ? "var(--gold, #c8943a)" : undefined,
                      flexDirection: "column",
                      alignItems: "stretch",
                      gap: "12px",
                    }}
                  >
                    <div className={styles.paymentHeaderRow}>
                      <div className={styles.paymentInfo}>
                        <div
                          className={styles.radioSelected}
                          style={{
                            opacity: isSelected ? 1 : 0.25,
                            borderColor: isSelected ? undefined : "#999",
                          }}
                        />
                        <div>
                          <div className={styles.paymentTitle}>{method.label}</div>
                          <div className={styles.paymentSubtitle}>
                            {method.instructions || "Pay securely for your order."}
                          </div>
                        </div>
                      </div>
                      <span className={styles.tagPill}>
                        {displayMethodFee === 0
                          ? "Free Delivery"
                          : `Rs. ${displayMethodFee.toLocaleString()}`}
                      </span>
                    </div>

                    {isSelected && method.id !== "cod" && (
                      <div
                        className={styles.paymentDetailsBox}
                        onClick={(e) => e.stopPropagation()}
                      >
                        {method.bankName && <div><strong>Bank:</strong> {method.bankName}</div>}
                        {method.accountTitle && <div><strong>Account Title:</strong> {method.accountTitle}</div>}
                        {method.accountNumber && <div><strong>Account / IBAN:</strong> {method.accountNumber}</div>}

                        <div style={{ marginTop: "10px" }}>
                          <label className={styles.label} style={{ display: "block", marginBottom: "6px" }}>
                            Transaction / Reference ID (Optional)
                          </label>
                          <input
                            type="text"
                            className={styles.input}
                            placeholder="e.g. TRX-123456789"
                            value={paymentRef}
                            onChange={(e) => setPaymentRef(e.target.value)}
                          />
                        </div>

                        <div style={{ marginTop: "12px" }}>
                          <label className={styles.label} style={{ display: "block", marginBottom: "6px" }}>
                            Upload Payment Receipt / Screenshot *
                          </label>
                          {!receiptPreviewUrl ? (
                            <label className={styles.receiptUploadLabel}>
                              <Upload size={16} />
                              <span>Choose Receipt Image (JPG, PNG, WEBP, max 8MB)</span>
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
                                onChange={handleReceiptChange}
                                style={{ display: "none" }}
                              />
                            </label>
                          ) : (
                            <div className={styles.receiptPreviewCard}>
                              <img
                                src={receiptPreviewUrl}
                                alt="Payment receipt preview"
                                className={styles.receiptThumb}
                              />
                              <div style={{ minWidth: 0 }}>
                                <div
                                  style={{
                                    fontWeight: 600,
                                    fontSize: "13px",
                                    whiteSpace: "nowrap",
                                    overflow: "hidden",
                                    textOverflow: "ellipsis",
                                    maxWidth: "200px",
                                  }}
                                >
                                  {receiptFile?.name || "Receipt uploaded"}
                                </div>
                                <div style={{ fontSize: "11px", color: "#15803d", fontWeight: 600 }}>
                                  Ready to submit
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={clearReceipt}
                                className={styles.receiptRemoveBtn}
                              >
                                <X size={13} /> Remove
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

          </div>

          {/* Right: Order Summary */}
          <div className={styles.summaryCard}>
            <h2 className={styles.summaryTitle}>Order Summary</h2>

            {items.length === 0 ? (
              <div style={{ textAlign: "center", padding: "30px 0", color: "#a3a29e" }}>
                <ShoppingBag size={40} style={{ opacity: 0.5, marginBottom: "12px" }} />
                <p>Your cart is empty.</p>
                <Link href="/product" style={{ color: "#c5a880", marginTop: "8px", display: "inline-block" }}>
                  Browse Handcrafted Collection
                </Link>
              </div>
            ) : (
              <>
                <div className={styles.itemsList}>
                  {items.map((item) => (
                    <div key={item.id} className={styles.itemRow}>
                      <div className={styles.itemImageWrapper}>
                        <img src={item.image} alt={item.name} className={styles.itemImage} />
                        <span className={styles.itemBadge}>{item.quantity}</span>
                      </div>
                      <div className={styles.itemDetails}>
                        <div className={styles.itemName}>{item.name}</div>
                        <div className={styles.itemSub}>{item.variantTitle || "Handcrafted Heritage Edition"}</div>
                      </div>
                      <div className={styles.itemPrice}>
                        Rs. {(item.price * item.quantity).toLocaleString()}
                      </div>
                    </div>
                  ))}
                </div>

                <div className={styles.costBreakdown}>
                  <div className={styles.costRow}>
                    <span>Subtotal</span>
                    <span>Rs. {subtotal.toLocaleString()}</span>
                  </div>
                  <div className={styles.costRow}>
                    <span>Delivery Charges</span>
                    <span className={styles.deliveryFee}>
                      {effectiveDeliveryFee === 0 ? "FREE" : `Rs. ${effectiveDeliveryFee.toLocaleString()}`}
                    </span>
                  </div>
                </div>

                <div className={styles.totalRow}>
                  <span className={styles.totalLabel}>Total Due</span>
                  <span className={styles.totalAmount}>Rs. {totalAmount.toLocaleString()}</span>
                </div>

                <button
                  type="submit"
                  disabled={submitting || items.length === 0}
                  className={styles.submitBtn}
                >
                  {submitting
                    ? "Placing Order..."
                    : `Confirm & Place Order (${paymentMethods.find((m) => m.id === selectedPaymentId)?.label || "COD"})`}
                </button>

                <div className={styles.guaranteeRow}>
                  <Truck size={14} /> Insured 3–5 Day Delivery across Pakistan ({effectiveDeliveryFee === 0 ? "Free" : `Rs. ${effectiveDeliveryFee}`})
                </div>
                <div className={styles.guaranteeRow}>
                  <ShieldCheck size={14} /> 100% Quality Inspected before dispatch
                </div>
              </>
            )}

          </div>

        </form>
      </div>
    </div>
  );
}
