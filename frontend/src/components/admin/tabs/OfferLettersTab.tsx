import React, { useState, useEffect, useCallback } from "react";
import {
  FileBadge2,
  Eye,
  Trash2,
  Loader2,
  RefreshCw,
  FileSpreadsheet,
  X,
  CheckCircle2,
  FileText,
  ExternalLink,
  Code2,
  Globe,
  MapPin,
  Building2,
  User,
  Download,
  Send,
  AlertTriangle,
  Plus,
} from "lucide-react";
import { OfferLetterRequestItem, PaginatedResult } from "@/types";
import { apiRequest, getImageUrl } from "@/lib/api-client";
import { FadeIn } from "@/components/animations/FadeIn";
import Pagination from "../common/Pagination";
import AdminSearchBar from "../common/AdminSearchBar";
import OfferLetterPreviewModal from "./OfferLetterPreviewModal";
import IssueOfferLetterModal from "./IssueOfferLetterModal";

interface OfferLettersTabProps {
  onPreviewResume: (url: string, name: string) => void;
  onZoomImage: (url: string) => void;
  getResumeUrl: (filename?: string | null) => string;
  onStatusUpdated?: () => void;
}

const STATUS_BADGE_MAP: Record<string, { label: string; cls: string }> = {
  pending: {
    label: "Pending",
    cls: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30",
  },
  verified: {
    label: "Verified",
    cls: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30",
  },
  issued: {
    label: "Issued",
    cls: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30",
  },
  needs_correction: {
    label: "Needs Correction",
    cls: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30",
  },
  rejected: {
    label: "Rejected",
    cls: "bg-red-50 text-red-700 border-red-200 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/30",
  },
};

export default function OfferLettersTab({
  onPreviewResume,
  onZoomImage,
  getResumeUrl,
  onStatusUpdated,
}: OfferLettersTabProps) {
  const [data, setData] = useState<PaginatedResult<OfferLetterRequestItem>>({
    total: 0,
    page: 1,
    limit: 10,
    total_pages: 1,
    items: [],
  });
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [durationFilter, setDurationFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  const [selected, setSelected] = useState<OfferLetterRequestItem | null>(null);
  const [previewPdfRecord, setPreviewPdfRecord] = useState<OfferLetterRequestItem | null>(null);
  const [issueModalOpen, setIssueModalOpen] = useState(false);
  const [editStatus, setEditStatus] = useState("pending");
  const [editOfferNumber, setEditOfferNumber] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [resendingId, setResendingId] = useState<number | null>(null);
  const [statusFeedback, setStatusFeedback] = useState<{ type: "success" | "warning"; text: string } | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const fetchRecords = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: page.toString(),
        limit: "10",
      });
      if (search.trim()) params.set("q", search.trim());
      if (statusFilter !== "all") params.set("status", statusFilter);
      if (durationFilter !== "all") params.set("duration", durationFilter);

      const res = await apiRequest<PaginatedResult<OfferLetterRequestItem>>(
        `/admin/offer-letters?${params.toString()}`
      );
      setData(
        res && Array.isArray(res.items)
          ? res
          : { total: 0, page: 1, limit: 10, total_pages: 1, items: [] }
      );
    } catch (err) {
      console.error("Failed to fetch offer letter requests", err);
      setData({ total: 0, page: 1, limit: 10, total_pages: 1, items: [] });
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, durationFilter]);

  useEffect(() => {
    fetchRecords();
  }, [fetchRecords]);

  const openModal = (item: OfferLetterRequestItem) => {
    setSelected(item);
    setEditStatus(item.status || "pending");
    setEditOfferNumber(item.offer_letter_number || "");
    setEditNotes(item.admin_notes || "");
    setStatusFeedback(
      item.email_error
        ? { type: "warning", text: `Last email attempt failed: ${item.email_error}` }
        : null
    );
  };

  const handleSaveStatus = async () => {
    if (!selected) return;
    setSaving(true);
    setStatusFeedback(null);
    try {
      const updated = await apiRequest<OfferLetterRequestItem>(
        `/admin/offer-letters/${selected.id}/status`,
        {
          method: "PATCH",
          body: JSON.stringify({
            status: editStatus,
            admin_notes: editNotes,
          }),
        }
      );
      setSelected(updated);
      setEditOfferNumber(updated.offer_letter_number || "");
      setData((prev) => ({
        ...prev,
        items: prev.items.map((it) => (it.id === updated.id ? updated : it)),
      }));
      if (updated.email_warning || updated.email_error) {
        setStatusFeedback({
          type: "warning",
          text: updated.email_warning || `Email failed: ${updated.email_error}`,
        });
      } else {
        setStatusFeedback({
          type: "success",
          text: updated.offer_letter_number
            ? `Saved (${updated.status}). Offer Letter No: ${updated.offer_letter_number}`
            : `Verification status saved (${updated.status}).`,
        });
      }
      onStatusUpdated?.();
    } catch (err: any) {
      console.error("Failed to update offer letter request", err);
      alert(err?.message || "Failed to update offer letter status.");
    } finally {
      setSaving(false);
    }
  };

  const handleResendEmail = async (id: number) => {
    setResendingId(id);
    try {
      const updated = await apiRequest<OfferLetterRequestItem>(
        `/admin/offer-letters/${id}/resend-email`,
        { method: "POST" }
      );
      if (selected?.id === updated.id) setSelected(updated);
      if (previewPdfRecord?.id === updated.id) setPreviewPdfRecord(updated);
      setData((prev) => ({
        ...prev,
        items: prev.items.map((it) => (it.id === updated.id ? updated : it)),
      }));
      if (updated.email_warning || updated.email_error) {
        setStatusFeedback({
          type: "warning",
          text: updated.email_warning || `Resend failed: ${updated.email_error}`,
        });
      } else {
        setStatusFeedback({
          type: "success",
          text: `Notification email resent to ${updated.email_recipients || updated.email}.`,
        });
      }
    } catch (err: any) {
      console.error("Failed to resend offer letter email", err);
      setStatusFeedback({
        type: "warning",
        text: err?.message || "Failed to resend email notification.",
      });
    } finally {
      setResendingId(null);
    }
  };

  const handleDelete = async (id: number, name: string) => {
    if (!confirm(`Delete Offer Letter record for "${name}"?`)) return;
    setDeletingId(id);
    try {
      await apiRequest(`/admin/offer-letters/${id}`, { method: "DELETE" });
      if (selected?.id === id) setSelected(null);
      if (previewPdfRecord?.id === id) setPreviewPdfRecord(null);
      setData((prev) => ({
        ...prev,
        total: Math.max(0, prev.total - 1),
        items: prev.items.filter((it) => it.id !== id),
      }));
      onStatusUpdated?.();
    } catch (err) {
      console.error("Failed to delete offer letter record", err);
      alert("Failed to delete offer letter record.");
    } finally {
      setDeletingId(null);
    }
  };

  const handleExportExcel = async () => {
    setExporting(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("q", search.trim());
      if (statusFilter !== "all") params.set("status", statusFilter);
      if (durationFilter !== "all") params.set("duration", durationFilter);

      const API_BASE_URL = (
        process.env.NEXT_PUBLIC_API_URL ||
        process.env.NEXT_PUBLIC_API_BASE_URL ||
        "http://localhost:8000/api"
      ).replace(/\/$/, "");
      const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const qs = params.toString();
      const res = await fetch(`${API_BASE_URL}/admin/export/offer-letters${qs ? `?${qs}` : ""}`, {
        method: "GET",
        headers,
      });
      if (!res.ok) throw new Error("Export failed");

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `internvision_offer_letter_requests_${new Date().toISOString().split("T")[0]}.xlsx`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err) {
      console.error("Failed to export offer letters Excel", err);
      alert("Failed to export Excel file.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <FadeIn delay={0.15} direction="up">
      <div className="space-y-4 pt-1">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
              <FileBadge2 className="w-5 h-5 text-blue-600 dark:text-blue-400" /> Offer Letter Student Details
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              Review student College UIDs, college & residential addresses, passport photos, and resumes for Offer Letter issuance.
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={() => setIssueModalOpen(true)}
              className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm transition"
            >
              <Plus className="w-3.5 h-3.5" /> Issue Offer Letter
            </button>
            <AdminSearchBar
              placeholder="Search name, UID, college..."
              value={search}
              onChange={(val) => {
                setSearch(val);
                setPage(1);
              }}
            />

            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-gray-300 dark:border-[#2E2E33] bg-white dark:bg-[#1F1F23] text-gray-800 dark:text-gray-200 focus:outline-none"
            >
              <option value="all">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="verified">Verified</option>
              <option value="issued">Issued</option>
              <option value="needs_correction">Needs Correction</option>
            </select>

            <select
              value={durationFilter}
              onChange={(e) => {
                setDurationFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-gray-300 dark:border-[#2E2E33] bg-white dark:bg-[#1F1F23] text-gray-800 dark:text-gray-200 focus:outline-none"
            >
              <option value="all">All Durations</option>
              <option value="1 Month">1 Month</option>
              <option value="2 Months">2 Months</option>
              <option value="3 Months">3 Months</option>
              <option value="6 Months">6 Months</option>
            </select>

            <button
              type="button"
              onClick={handleExportExcel}
              disabled={exporting || data.total === 0}
              className="px-3 py-1.5 text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-300 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:border-emerald-700/60 dark:text-emerald-300 rounded-lg flex items-center gap-1.5 transition disabled:opacity-50"
            >
              {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileSpreadsheet className="w-3.5 h-3.5" />}
              <span>{exporting ? "Exporting..." : "Export Excel"}</span>
            </button>

            <button
              type="button"
              onClick={fetchRecords}
              className="p-2 bg-white dark:bg-[#1F1F23] border border-gray-300 dark:border-[#2E2E33] rounded-lg text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-[#2A2A30] transition"
              title="Refresh"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="border border-gray-200 dark:border-[#27272A] rounded-xl overflow-hidden bg-white dark:bg-[#18181B] shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm whitespace-nowrap">
              <thead className="bg-gray-50 dark:bg-[#151518] text-gray-700 dark:text-gray-300 font-semibold border-b border-gray-200 dark:border-[#27272A] text-xs uppercase tracking-wider">
                <tr>
                  <th className="px-5 py-3.5">Student & Photo</th>
                  <th className="px-5 py-3.5">College & UID</th>
                  <th className="px-5 py-3.5">Domain & Tenure</th>
                  <th className="px-5 py-3.5">Resume</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-[#27272A]">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="text-center py-12">
                      <Loader2 className="w-5 h-5 animate-spin mx-auto text-blue-600 dark:text-blue-400" />
                    </td>
                  </tr>
                ) : data.items.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-12 text-gray-500 dark:text-gray-400 text-sm">
                      No Offer Letter information submissions yet.
                    </td>
                  </tr>
                ) : (
                  data.items.map((item) => {
                    const badge = STATUS_BADGE_MAP[item.status] || STATUS_BADGE_MAP.pending;
                    const photoUrl = getImageUrl(item.passport_photo_url);
                    return (
                      <tr key={item.id} className="hover:bg-gray-50/80 dark:hover:bg-[#1F1F23]/60 transition-colors">
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => onZoomImage(photoUrl)}
                              className="w-10 h-12 rounded-lg overflow-hidden border border-gray-200 dark:border-[#2E2E33] shrink-0 bg-gray-100 dark:bg-[#222226]"
                              title="Click to enlarge passport photo"
                            >
                              <img
                                src={photoUrl}
                                alt={item.full_name}
                                className="w-full h-full object-cover"
                              />
                            </button>
                            <div>
                              <div className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
                                {item.full_name}
                                <span className="text-[10px] font-mono text-blue-600 dark:text-blue-400">
                                  {item.reference_code}
                                </span>
                              </div>
                              <div className="text-xs text-gray-500 dark:text-gray-400">{item.email}</div>
                              <div className="text-[11px] text-gray-400 dark:text-gray-500">{item.phone}</div>
                            </div>
                          </div>
                        </td>

                        <td className="px-5 py-4 max-w-[240px]">
                          <div className="font-semibold text-gray-800 dark:text-gray-200 truncate">
                            {item.college_name}
                          </div>
                          <div className="text-xs font-mono text-blue-600 dark:text-blue-400">
                            UID: {item.college_uid}
                          </div>
                          <div className="text-[11px] text-gray-500 dark:text-gray-400 truncate">
                            {item.degree_branch} · {item.year_of_study}
                          </div>
                        </td>

                        <td className="px-5 py-4">
                          <div className="text-xs font-semibold text-gray-800 dark:text-gray-200">
                            {item.internship_domain}
                          </div>
                          <div className="text-[11px] text-gray-500 dark:text-gray-400">
                            {item.duration} • {item.start_date} → {item.end_date}
                          </div>
                        </td>

                        <td className="px-5 py-4">
                          {item.resume_filename ? (
                            <button
                              type="button"
                              onClick={() => onPreviewResume(getResumeUrl(item.resume_filename), item.full_name)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 dark:bg-blue-500/20 dark:hover:bg-blue-500/30 dark:border-blue-500/40 dark:text-blue-300 rounded text-xs font-semibold transition"
                            >
                              <Eye className="w-3.5 h-3.5" /> View
                            </button>
                          ) : (
                            <span className="text-xs text-gray-400 italic">None</span>
                          )}
                        </td>

                        <td className="px-5 py-4">
                          <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </td>

                        <td className="px-5 py-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setPreviewPdfRecord(item)}
                              className="px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:hover:bg-blue-500/25 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30 rounded-lg text-xs font-semibold transition flex items-center gap-1"
                              title="Preview & download official A4 Offer Letter PDF"
                              aria-label={`Preview Offer Letter PDF for ${item.full_name}`}
                            >
                              <FileBadge2 className="w-3.5 h-3.5" /> PDF
                            </button>
                            <button
                              type="button"
                              onClick={() => openModal(item)}
                              className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-800 dark:bg-[#222226] dark:hover:bg-[#2A2A30] dark:text-gray-200 border border-gray-300 dark:border-[#2E2E33] rounded-lg text-xs font-semibold transition"
                            >
                              Inspect
                            </button>
                            <button
                              type="button"
                              disabled={deletingId === item.id}
                              onClick={() => handleDelete(item.id, item.full_name)}
                              className="p-1.5 text-gray-400 hover:text-red-600 dark:hover:text-red-400 rounded-lg hover:bg-red-50 dark:hover:bg-red-500/10 transition"
                              title="Delete record"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <Pagination
            currentPage={data.page}
            totalPages={data.total_pages}
            totalItems={data.total}
            itemName="offer letter records"
            onPageChange={(p) => setPage(p)}
          />
        </div>

        {/* Detail & Verification Modal */}
        {selected && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
            onClick={() => setSelected(null)}
          >
            <div
              className="relative w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-white dark:bg-[#18181B] border border-gray-200 dark:border-[#27272A] p-6 sm:p-8 shadow-2xl space-y-6 rounded-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="absolute top-5 right-5 p-2 text-gray-400 hover:text-gray-700 dark:hover:text-white rounded-lg hover:bg-gray-100 dark:hover:bg-white/5"
              >
                <X className="w-5 h-5" />
              </button>

              {/* Header with Passport Photo */}
              <div className="flex flex-col sm:flex-row gap-5 border-b border-gray-200 dark:border-[#27272A] pb-5">
                <button
                  type="button"
                  onClick={() => onZoomImage(getImageUrl(selected.passport_photo_url))}
                  className="w-24 h-32 rounded-xl overflow-hidden border-2 border-blue-500/30 shrink-0 bg-gray-100 dark:bg-[#222226]"
                  title="Click to enlarge passport photo"
                >
                  <img
                    src={getImageUrl(selected.passport_photo_url)}
                    alt={selected.full_name}
                    className="w-full h-full object-cover"
                  />
                </button>
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-blue-50 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30 font-mono">
                      {selected.reference_code || `#${selected.id}`}
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-gray-100 dark:bg-[#27272A] text-gray-700 dark:text-gray-300">
                      {selected.duration} • {selected.internship_mode}
                    </span>
                  </div>
                  <h3 className="text-2xl font-bold text-gray-900 dark:text-white">{selected.full_name}</h3>
                  <div className="text-xs text-gray-500 dark:text-gray-400 font-mono flex flex-wrap gap-2">
                    <span>{selected.email}</span>
                    <span>•</span>
                    <span>{selected.phone}</span>
                    {selected.alternate_phone && (
                      <>
                        <span>•</span>
                        <span>Alt: {selected.alternate_phone}</span>
                      </>
                    )}
                  </div>
                  {(selected.date_of_birth || selected.gender) && (
                    <div className="text-xs text-gray-500 dark:text-gray-400">
                      {selected.date_of_birth && <span>DOB: {selected.date_of_birth} </span>}
                      {selected.gender && <span>• Gender: {selected.gender}</span>}
                    </div>
                  )}
                </div>
              </div>

              {/* Addresses & College Info */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="p-4 rounded-xl bg-gray-50 dark:bg-[#1F1F23] border border-gray-200 dark:border-[#2E2E33] space-y-1.5">
                  <div className="font-bold uppercase tracking-wider text-[10px] text-gray-500 dark:text-gray-400 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5" /> Student Residential Address
                  </div>
                  <p className="text-gray-800 dark:text-gray-200 leading-relaxed">{selected.student_address}</p>
                  <p className="text-gray-600 dark:text-gray-400 font-medium">
                    {selected.city}, {selected.state} - {selected.pincode}
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-gray-50 dark:bg-[#1F1F23] border border-gray-200 dark:border-[#2E2E33] space-y-1.5">
                  <div className="font-bold uppercase tracking-wider text-[10px] text-gray-500 dark:text-gray-400 flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5" /> College & UID Details
                  </div>
                  <div className="font-semibold text-gray-900 dark:text-white">{selected.college_name}</div>
                  <div className="font-mono text-blue-600 dark:text-blue-400 font-bold">
                    UID: {selected.college_uid}
                  </div>
                  <div className="text-gray-600 dark:text-gray-300">
                    {selected.degree_branch} ({selected.year_of_study}) {selected.cgpa ? `• ${selected.cgpa}` : ""}
                  </div>
                  <p className="text-gray-500 dark:text-gray-400 leading-relaxed">{selected.college_address}</p>
                  {(selected.tpo_name || selected.tpo_email) && (
                    <div className="text-[11px] text-gray-500 dark:text-gray-400 pt-1 border-t border-gray-200 dark:border-[#2E2E33]">
                      TPO/HOD: {selected.tpo_name || "—"} {selected.tpo_email ? `(${selected.tpo_email})` : ""}
                    </div>
                  )}
                </div>
              </div>

              {/* Internship & Links */}
              <div className="p-4 rounded-xl bg-gray-50 dark:bg-[#1F1F23] border border-gray-200 dark:border-[#2E2E33] text-xs space-y-2">
                <div className="font-bold uppercase tracking-wider text-[10px] text-gray-500 dark:text-gray-400 flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5" /> Offer Letter Specifications
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <span className="text-gray-500 dark:text-gray-400 block">Domain / Role</span>
                    <span className="font-semibold text-gray-900 dark:text-white">{selected.internship_domain}</span>
                  </div>
                  <div>
                    <span className="text-gray-500 dark:text-gray-400 block">Tenure Dates</span>
                    <span className="font-mono text-gray-900 dark:text-white">
                      {selected.start_date} → {selected.end_date}
                    </span>
                  </div>
                  <div>
                    <span className="text-gray-500 dark:text-gray-400 block">Program Category</span>
                    <span className="text-gray-800 dark:text-gray-200">
                      {selected.program_type || "Standard Virtual Internship"}
                    </span>
                  </div>
                </div>
                {selected.skills && (
                  <div>
                    <span className="text-gray-500 dark:text-gray-400">Skills: </span>
                    <span className="text-gray-800 dark:text-gray-200">{selected.skills}</span>
                  </div>
                )}
                {selected.additional_notes && (
                  <div className="p-2.5 rounded-lg bg-white dark:bg-[#18181B] border border-gray-200 dark:border-[#2E2E33]">
                    <span className="text-gray-500 dark:text-gray-400 font-semibold">Student Note: </span>
                    <span className="text-gray-800 dark:text-gray-200">{selected.additional_notes}</span>
                  </div>
                )}
              </div>

              {/* Files & Profiles */}
              <div className="flex items-center gap-2 flex-wrap">
                {selected.resume_filename && (
                  <button
                    type="button"
                    onClick={() => onPreviewResume(getResumeUrl(selected.resume_filename), selected.full_name)}
                    className="px-3 py-1.5 bg-blue-50 dark:bg-blue-500/10 hover:bg-blue-100 dark:hover:bg-blue-500/20 border border-blue-200 dark:border-blue-500/30 text-blue-600 dark:text-blue-400 rounded-lg text-xs font-semibold flex items-center gap-1.5"
                  >
                    <FileText className="w-3.5 h-3.5" /> View Resume PDF
                  </button>
                )}
                {selected.linkedin_url && (
                  <a
                    href={selected.linkedin_url}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-1.5 bg-gray-100 dark:bg-[#1F1F23] border border-gray-200 dark:border-[#2E2E33] text-blue-600 dark:text-blue-400 rounded-lg text-xs font-semibold flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> LinkedIn
                  </a>
                )}
                {selected.github_url && (
                  <a
                    href={selected.github_url}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-1.5 bg-gray-100 dark:bg-[#1F1F23] border border-gray-200 dark:border-[#2E2E33] text-gray-900 dark:text-white rounded-lg text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Code2 className="w-3.5 h-3.5" /> GitHub
                  </a>
                )}
                {selected.portfolio_url && (
                  <a
                    href={selected.portfolio_url}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-1.5 bg-gray-100 dark:bg-[#1F1F23] border border-gray-200 dark:border-[#2E2E33] text-emerald-600 dark:text-emerald-400 rounded-lg text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Globe className="w-3.5 h-3.5" /> Portfolio
                  </a>
                )}
              </div>

              {/* Admin Verification Controls */}
              <div className="pt-4 border-t border-gray-200 dark:border-[#27272A] space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div className="space-y-1">
                    <label className="font-semibold text-gray-700 dark:text-gray-300">Verification Status</label>
                    <select
                      value={editStatus}
                      onChange={(e) => setEditStatus(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-[#2E2E33] bg-white dark:bg-[#1F1F23] text-gray-900 dark:text-white"
                    >
                      <option value="pending">Pending Verification</option>
                      <option value="verified">Details Verified</option>
                      <option value="issued">Offer Letter Issued</option>
                      <option value="needs_correction">Needs Correction</option>
                      <option value="rejected">Rejected</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="font-semibold text-gray-700 dark:text-gray-300">
                      Official Offer Letter Number
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={editOfferNumber || "Auto-assigned on first 'Issued' save (IVT/OL/YYYY/NNNN)"}
                      className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-[#2E2E33] bg-gray-100 dark:bg-[#141417] text-gray-700 dark:text-gray-300 font-mono cursor-not-allowed"
                    />
                  </div>
                </div>

                <div className="space-y-1 text-xs">
                  <label className="font-semibold text-gray-700 dark:text-gray-300">HR / Admin Notes</label>
                  <textarea
                    rows={2}
                    placeholder="Optional notes or correction feedback for the student..."
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-[#2E2E33] bg-white dark:bg-[#1F1F23] text-gray-900 dark:text-white"
                  />
                </div>

                {statusFeedback && (
                  <div
                    className={`p-3 rounded-lg text-xs flex items-center justify-between gap-3 border ${
                      statusFeedback.type === "warning"
                        ? "bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-300"
                        : "bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-300"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      {statusFeedback.type === "warning" ? (
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                      )}
                      <span>{statusFeedback.text}</span>
                    </div>
                  </div>
                )}

                {selected.email_sent_at && !selected.email_error && (
                  <div className="text-[11px] text-emerald-700 dark:text-emerald-400">
                    Notification delivered to {selected.email_recipients || selected.email} at{" "}
                    {new Date(selected.email_sent_at).toLocaleString()}.
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleDelete(selected.id, selected.full_name)}
                      className="px-3 py-2 bg-red-50 hover:bg-red-100 dark:bg-rose-500/10 dark:hover:bg-rose-500/20 text-red-600 dark:text-rose-400 border border-red-200 dark:border-rose-500/30 rounded-lg text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete
                    </button>

                    <button
                      type="button"
                      onClick={() => setPreviewPdfRecord(selected)}
                      className="px-3 py-2 bg-blue-50 hover:bg-blue-100 dark:bg-blue-500/15 dark:hover:bg-blue-500/25 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30 rounded-lg text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" /> Preview / PDF
                    </button>

                    {(selected.status === "issued" || selected.status === "needs_correction") && (
                      <button
                        type="button"
                        disabled={resendingId === selected.id}
                        onClick={() => handleResendEmail(selected.id)}
                        className="px-3 py-2 bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 rounded-lg text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                      >
                        {resendingId === selected.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                        Resend Email
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSaveStatus}
                    className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm disabled:opacity-50"
                  >
                    {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                    Save Verification Status
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        <OfferLetterPreviewModal
          record={previewPdfRecord}
          onClose={() => setPreviewPdfRecord(null)}
          onResendEmail={handleResendEmail}
          resendingId={resendingId}
        />

        <IssueOfferLetterModal
          isOpen={issueModalOpen}
          onClose={() => setIssueModalOpen(false)}
          onIssued={(created) => {
            setData((prev) => ({
              ...prev,
              total: prev.total + 1,
              items: [created, ...prev.items],
            }));
            setPreviewPdfRecord(created);
            onStatusUpdated?.();
          }}
        />
      </div>
    </FadeIn>
  );
}
