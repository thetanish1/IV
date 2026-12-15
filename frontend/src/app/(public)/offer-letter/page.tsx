"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  FileBadge2,
  Search,
  Loader2,
  AlertCircle,
  Download,
  ShieldCheck,
  ArrowRight,
} from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { FadeIn } from "@/components/animations/FadeIn";
import UserAuthModal from "@/components/UserAuthModal";
import { OfferLetterRequestItem, UserAuthData } from "@/types";

export default function OfferLetterPortalPage() {
  const [lookupEmail, setLookupEmail] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [myRequests, setMyRequests] = useState<OfferLetterRequestItem[]>([]);
  const [lookupSearched, setLookupSearched] = useState(false);
  const [downloadingOfferId, setDownloadingOfferId] = useState<number | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [pendingDownloadItem, setPendingDownloadItem] = useState<OfferLetterRequestItem | null>(null);

  const apiBase = (
    process.env.NEXT_PUBLIC_API_URL ||
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    "http://localhost:8000/api"
  ).replace(/\/$/, "");

  const fetchMyRequests = async (emailToFetch: string) => {
    if (!emailToFetch.trim()) return;
    setLookupLoading(true);
    setLookupSearched(true);
    setDownloadError(null);
    try {
      const data = await apiRequest<OfferLetterRequestItem[]>(
        `/offer-letters/my?email=${encodeURIComponent(emailToFetch.trim())}`
      );
      setMyRequests(Array.isArray(data) ? data : []);
    } catch {
      setMyRequests([]);
    } finally {
      setLookupLoading(false);
    }
  };

  useEffect(() => {
    const savedEmail = localStorage.getItem("user_email");
    if (savedEmail) {
      setLookupEmail(savedEmail);
      fetchMyRequests(savedEmail);
    }
  }, []);

  const handleDownloadOwnOfferLetter = async (
    item: OfferLetterRequestItem,
    explicitToken?: string
  ) => {
    setDownloadError(null);
    if ((item.status || "").toLowerCase() !== "issued") {
      setDownloadError("Your Offer Letter PDF becomes downloadable once issued by an administrator.");
      return;
    }

    const token =
      explicitToken ||
      (typeof window !== "undefined" ? localStorage.getItem("user_token") : null);
    if (!token) {
      setPendingDownloadItem(item);
      setAuthModalOpen(true);
      return;
    }

    setDownloadingOfferId(item.id);
    try {
      const res = await fetch(`${apiBase}/offer-letters/${item.id}/pdf`, {
        method: "GET",
        headers: { Authorization: `Bearer ${token}` },
      });

      if (res.status === 401) {
        localStorage.removeItem("user_token");
        setPendingDownloadItem(item);
        setAuthModalOpen(true);
        return;
      }

      if (!res.ok) {
        let msg = "Unable to download your official Offer Letter PDF.";
        try {
          const errJson = await res.json();
          if (errJson?.detail) msg = errJson.detail;
        } catch {}
        throw new Error(msg);
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const safeRef = (item.offer_letter_number || `Offer_Letter_${item.id}`).replace(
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
      setDownloadError(err?.message || "Failed to download Offer Letter PDF.");
    } finally {
      setDownloadingOfferId(null);
    }
  };

  const handleStudentAuthSuccess = (authData: UserAuthData) => {
    localStorage.setItem("user_token", authData.access_token);
    if (authData.user_email) localStorage.setItem("user_email", authData.user_email);
    if (authData.user_name) localStorage.setItem("user_name", authData.user_name);
    if (authData.user_picture) localStorage.setItem("user_picture", authData.user_picture);
    setAuthModalOpen(false);
    const nextItem = pendingDownloadItem;
    setPendingDownloadItem(null);
    if (nextItem) {
      handleDownloadOwnOfferLetter(nextItem, authData.access_token);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-8">
      <FadeIn direction="up">
        <div className="text-center space-y-3">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-brand-500/10 border border-brand-500/30 text-brand-400 text-xs font-bold uppercase tracking-wider">
            <FileBadge2 className="w-4 h-4" /> Admin-Issued Offer Letters
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">
            Download Issued Offer Letter
          </h1>
          <p className="text-sm text-ink-400 max-w-xl mx-auto">
            Official Internship Offer Letters are prepared and issued directly from the Admin Console
            and sent to your email once approved. Haven&apos;t applied yet?{" "}
            <Link href="/#apply-internship" className="text-brand-400 hover:underline font-semibold inline-flex items-center gap-1">
              Apply for an Internship <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </p>
        </div>
      </FadeIn>

      <FadeIn delay={0.05} direction="up">
        <div className="glass-card border border-ink-800 rounded-2xl p-6 sm:p-8 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Search className="w-4 h-4 text-brand-400" /> Check Issued Offer Letter
              </h2>
              <p className="text-xs text-ink-400 mt-0.5">
                Enter your registered student email ID to access any Offer Letter issued by Admin.
              </p>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <input
                type="email"
                placeholder="Enter student email..."
                value={lookupEmail}
                onChange={(e) => setLookupEmail(e.target.value)}
                className="flex-1 sm:w-64 bg-ink-900 border border-ink-700 rounded-lg px-3.5 py-2 text-xs text-white placeholder-ink-500 focus:outline-none focus:border-brand-500"
              />
              <button
                type="button"
                disabled={lookupLoading || !lookupEmail.trim()}
                onClick={() => fetchMyRequests(lookupEmail)}
                className="px-4 py-2 rounded-lg bg-brand-600 hover:bg-brand-500 text-white text-xs font-bold transition disabled:opacity-50"
              >
                {lookupLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Lookup"}
              </button>
            </div>
          </div>

          {downloadError && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{downloadError}</span>
            </div>
          )}

          {lookupSearched && (
            <div className="space-y-3 pt-2">
              {myRequests.length === 0 ? (
                <p className="text-xs text-ink-500 italic">
                  No issued offer letters found for {lookupEmail}.
                </p>
              ) : (
                myRequests.map((item) => (
                  <div
                    key={item.id}
                    className="p-4 rounded-xl bg-ink-900/70 border border-ink-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-white font-bold">{item.full_name}</span>
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-brand-500/15 text-brand-300 border border-brand-500/30 uppercase">
                          {item.status}
                        </span>
                      </div>
                      <div className="text-ink-400">
                        {item.college_name} • {item.internship_domain} ({item.duration})
                      </div>
                      {item.offer_letter_number && (
                        <div className="text-emerald-400 font-mono">
                          Official Offer Letter No: {item.offer_letter_number}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-col sm:items-end gap-2 shrink-0">
                      <div className="text-ink-500 font-mono">
                        {item.start_date} → {item.end_date}
                      </div>
                      {item.status?.toLowerCase() === "issued" && (
                        <button
                          type="button"
                          disabled={downloadingOfferId === item.id}
                          onClick={() => handleDownloadOwnOfferLetter(item)}
                          className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 transition"
                        >
                          {downloadingOfferId === item.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                          Download Offer Letter (PDF)
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          <div className="pt-2 border-t border-ink-800/80 text-[11px] text-ink-500 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            Protected by account email ownership verification.
          </div>
        </div>
      </FadeIn>

      <UserAuthModal
        isOpen={authModalOpen}
        onClose={() => {
          setAuthModalOpen(false);
          setPendingDownloadItem(null);
        }}
        onSuccess={handleStudentAuthSuccess}
        title="Verify Your Student Account"
        subtitle="Sign in with your registered email address to download your issued Offer Letter PDF."
      />
    </div>
  );
}
