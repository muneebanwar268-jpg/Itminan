"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Star, Trash2 } from "lucide-react";
import styles from "./Admin.module.css";

interface AdminReview {
  id: string;
  name: string;
  rating: number;
  title?: string;
  comment: string;
  images: { url: string; publicId?: string }[];
  verified: boolean;
  createdAt: string;
}

export function ReviewsPanel() {
  const [reviews, setReviews] = useState<AdminReview[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/reviews", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.reviews) setReviews(data.reviews);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const toggleVerified = async (review: AdminReview) => {
    const res = await fetch(`/api/admin/reviews/${review.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ verified: !review.verified }),
    });
    if (res.ok) {
      setReviews((prev) =>
        prev.map((r) => (r.id === review.id ? { ...r, verified: !r.verified } : r))
      );
    }
  };

  const deleteReview = async (id: string) => {
    if (!confirm("Delete this review permanently?")) return;
    const res = await fetch(`/api/admin/reviews/${id}`, { method: "DELETE" });
    if (res.ok) {
      setReviews((prev) => prev.filter((r) => r.id !== id));
    }
  };

  return (
    <div className={styles.panelCard}>
      <div className={styles.panelHeader}>
        <h2 className={styles.panelTitle}>Customer Reviews ({reviews.length})</h2>
      </div>

      {loading ? (
        <p style={{ color: "#6b6560", padding: 20 }}>Loading reviews...</p>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Customer</th>
                <th>Rating</th>
                <th>Review</th>
                <th>Photos</th>
                <th>Verified</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {reviews.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: "center", padding: 32, color: "#6b6560" }}>
                    No reviews yet.
                  </td>
                </tr>
              ) : (
                reviews.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{r.name}</div>
                      <div style={{ fontSize: 11, color: "#6b6560" }}>
                        {new Date(r.createdAt).toLocaleDateString()}
                      </div>
                    </td>
                    <td>
                      <div style={{ display: "inline-flex", alignItems: "center", gap: 4, fontWeight: 700 }}>
                        <Star size={14} fill="#c8943a" color="#c8943a" />
                        <span>{r.rating}</span>
                      </div>
                    </td>
                    <td style={{ maxWidth: 320 }}>
                      {r.title && <div style={{ fontWeight: 600, marginBottom: 2 }}>{r.title}</div>}
                      <div style={{ fontSize: 12, color: "#4a4843" }}>{r.comment}</div>
                    </td>
                    <td>
                      <div style={{ display: "flex", gap: 4 }}>
                        {r.images.slice(0, 3).map((img, i) => (
                          <img
                            key={i}
                            src={img.url}
                            alt="Review"
                            style={{ width: 36, height: 36, objectFit: "cover", borderRadius: 6 }}
                          />
                        ))}
                      </div>
                    </td>
                    <td>
                      <button
                        type="button"
                        className={styles.secondaryBtn}
                        onClick={() => toggleVerified(r)}
                      >
                        <CheckCircle2 size={13} color={r.verified ? "#16a34a" : "#9ca3af"} />
                        <span>{r.verified ? "Verified" : "Unverified"}</span>
                      </button>
                    </td>
                    <td>
                      <button
                        type="button"
                        className={styles.dangerBtn}
                        onClick={() => deleteReview(r.id)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
