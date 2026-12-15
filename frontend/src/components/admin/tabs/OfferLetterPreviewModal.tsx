"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  X,
  Download,
  RefreshCw,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  Send,
  FileBadge2,
} from "lucide-react";
import { OfferLetterRequestItem } from "@/types";

interface OfferLetterPreviewModalProps {
  record: OfferLetterRequestItem | null;
  onClose: () => void;
  onResendEmail: (id: number) => Promise<void>;
  resendingId: number | null;
}

function getApiBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_API_URL ||
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    "http://localhost:8000/api"
  ).replace(/\/$/, "");
}

export default function OfferLetterPreviewModal({
  record,
  onClose,
  onResendEmail,
  resendingId,
}: OfferLetterPreviewModalProps) {
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  const loadPdf = useCallback(async (targetId: number) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch(`${getApiBaseUrl()}/admin/offer-letters/${targetId}/pdf`, {
        method: "GET",
        headers,
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `Failed to load PDF preview (${res.status})`);
      }

      const blob = await res.blob();
      const nextUrl = URL.createObjectURL(blob);
      setPdfUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });
    } catch (err: any) {
      setErrorMsg(err?.message || "Unable to render Offer Letter PDF preview.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!record) {
      setPdfUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setErrorMsg(null);
      return;
    }
    loadPdf(record.id);
    return () => {
      setPdfUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
    };
  }, [record?.id, record?.status, record?.offer_letter_number, loadPdf]);

  useEffect(() => {
    if (!record) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [record, onClose]);

  if (!record) return null;

  const handleDownloadPdf = async () => {
    setDownloading(true);
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch(
        `${getApiBaseUrl()}/admin/offer-letters/${record.id}/pdf?download=true`,
        { method: "GET", headers }
      );
      if (!res.ok) throw new Error("Failed to download Offer Letter PDF.");

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const safeRef = (record.offer_letter_number || `Offer_Letter_${record.id}`).replace(
        /[^A-Za-z0-9._-]+/g,
        "_"
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = `InternVision_${safeRef}.pdf`;
      document.body.appendChild(a);
      a.click();
      URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err: any) {
      alert(err?.message || "Failed to download PDF.");
    } finally {
      setDownloading(false);
    }
  };

  const canResend = record.status === "issued" || record.status === "needs_correction";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Offer Letter PDF Preview for ${record.full_name}`}
    >
      <div
        className="relative w-full max-w-4xl h-[90vh] flex flex-col bg-white dark:bg-[#18181B] border border-gray-200 dark:border-[#27272A] rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-gray-200 dark:border-[#27272A] bg-gray-50 dark:bg-[#141417]">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileBadge2 className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-gray-900 dark:text-white truncate">
                {record.full_name} — Official Offer Letter Preview
              </h3>
              <p className="text-[11px] font-mono text-gray-500 dark:text-gray-400 truncate">
                {record.offer_letter_number || "DRAFT PREVIEW (number auto-assigned on issue)"} • Status:{" "}
                <span className="uppercase font-semibold">{record.status}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {canResend && (
              <button
                type="button"
                disabled={resendingId === record.id}
                onClick={() => onResendEmail(record.id)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 dark:text-amber-300 dark:border-amber-500/30 flex items-center gap-1.5 disabled:opacity-50"
                aria-label="Resend status notification email"
              >
                {resendingId === record.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                Resend Email
              </button>
            )}

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={downloading}
              className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white flex items-center gap-1.5 shadow-sm disabled:opacity-50"
              aria-label="Download Offer Letter PDF"
            >
              {downloading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              Download PDF
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-gray-400 hover:text-gray-700 dark:hover:text-white rounded-lg hover:bg-gray-200 dark:hover:bg-white/10"
              aria-label="Close PDF preview modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Email Delivery Telemetry Strip */}
        {(record.email_error || record.email_sent_at) && (
          <div
            className={`px-5 py-2 text-xs flex items-center justify-between gap-3 border-b ${
              record.email_error
                ? "bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-300"
                : "bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-300"
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {record.email_error ? (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              )}
              <span className="truncate">
                {record.email_error
                  ? `Email delivery failed: ${record.email_error}`
                  : `Email sent to ${record.email_recipients || record.email} (${new Date(
                      record.email_sent_at as string
                    ).toLocaleString()})`}
              </span>
            </div>
          </div>
        )}

        {/* PDF Canvas Area */}
        <div className="flex-1 bg-gray-100 dark:bg-[#0B0B0E] relative overflow-hidden">
          {loading ? (
            <div className="w-full h-full flex flex-col items-center justify-center gap-3 text-gray-500 dark:text-gray-400">
              <Loader2 className="w-7 h-7 animate-spin text-blue-600 dark:text-blue-400" />
              <span className="text-xs font-medium">Rendering official A4 Offer Letter PDF...</span>
            </div>
          ) : errorMsg ? (
            <div className="w-full h-full flex flex-col items-center justify-center gap-3 p-6 text-center">
              <AlertTriangle className="w-8 h-8 text-red-500" />
              <p className="text-sm text-red-600 dark:text-red-400 max-w-md">{errorMsg}</p>
              <button
                type="button"
                onClick={() => loadPdf(record.id)}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-gray-900 dark:bg-white text-white dark:text-gray-900 flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Retry Preview
              </button>
            </div>
          ) : pdfUrl ? (
            <iframe
              src={pdfUrl}
              title={`Offer Letter PDF - ${record.full_name}`}
              className="w-full h-full border-0"
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}
