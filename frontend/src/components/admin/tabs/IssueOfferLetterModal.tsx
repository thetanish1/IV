"use client";

import React, { useEffect, useState } from "react";
import { X, Send, Loader2, UserCheck, FileBadge2, AlertTriangle } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { OfferLetterRequestItem } from "@/types";

interface ApplicantSummary {
  id: number;
  full_name: string;
  email: string;
  phone?: string;
  college: string;
  degree: string;
  year_of_study: string;
  duration: string;
  role_preference?: string | null;
  resume_filename?: string | null;
}

interface IssueOfferLetterModalProps {
  isOpen: boolean;
  onClose: () => void;
  onIssued: (created: OfferLetterRequestItem) => void;
}

export default function IssueOfferLetterModal({
  isOpen,
  onClose,
  onIssued,
}: IssueOfferLetterModalProps) {
  const [applicants, setApplicants] = useState<ApplicantSummary[]>([]);
  const [loadingApplicants, setLoadingApplicants] = useState(false);
  const [selectedAppId, setSelectedAppId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const todayStr = new Date().toISOString().split("T")[0];
  const twoMonthsLater = new Date(Date.now() + 60 * 86400 * 1000).toISOString().split("T")[0];

  const [form, setForm] = useState({
    full_name: "",
    email: "",
    phone: "",
    college_name: "",
    college_uid: "",
    degree_branch: "",
    year_of_study: "3rd Year",
    college_address: "",
    student_address: "",
    tpo_email: "",
    internship_domain: "Full Stack Web Development",
    duration: "2 Months",
    start_date: todayStr,
    end_date: twoMonthsLater,
    internship_mode: "Virtual / Remote",
    program_type: "Pre-Hire Virtual Internship",
    resume_filename: "",
    admin_notes: "",
  });

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setLoadingApplicants(true);
    apiRequest<{ items?: ApplicantSummary[] }>("/admin/applications?limit=50", {}, 15000, 0)
      .then((res) => {
        setApplicants(Array.isArray(res?.items) ? res.items : []);
      })
      .catch(() => setApplicants([]))
      .finally(() => setLoadingApplicants(false));
  }, [isOpen]);

  const handleSelectApplicant = (appId: string) => {
    setSelectedAppId(appId);
    const found = applicants.find((a) => String(a.id) === appId);
    if (!found) return;
    setForm((prev) => ({
      ...prev,
      full_name: found.full_name || "",
      email: found.email || "",
      phone: found.phone || "",
      college_name: found.college || "",
      degree_branch: found.degree || "",
      year_of_study: found.year_of_study || "3rd Year",
      internship_domain: found.role_preference || prev.internship_domain,
      duration: found.duration || "2 Months",
      resume_filename: found.resume_filename || "",
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const created = await apiRequest<OfferLetterRequestItem>("/admin/offer-letters/issue", {
        method: "POST",
        body: JSON.stringify({
          ...form,
          college_uid: form.college_uid.trim() || "N/A",
          college_address: form.college_address.trim() || "On Record",
          student_address: form.student_address.trim() || "On Record",
          tpo_email: form.tpo_email.trim() || null,
          admin_notes: form.admin_notes.trim() || null,
          send_immediately: true,
        }),
      });
      onIssued(created);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to generate and issue Offer Letter.");
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white dark:bg-[#18181B] border border-gray-200 dark:border-[#27272A] rounded-2xl p-6 shadow-2xl space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-gray-200 dark:border-[#27272A] pb-3.5">
          <div className="flex items-center gap-2.5">
            <FileBadge2 className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <div>
              <h3 className="text-base font-bold text-gray-900 dark:text-white">
                Prepare &amp; Issue Official Offer Letter
              </h3>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Assign official tenure details, generate PDF (IVT/OL/...), and email directly to the student.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-gray-400 hover:text-gray-700 dark:hover:text-white rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Auto-fill from existing Internship Applicant */}
        <div className="p-3.5 rounded-xl bg-blue-50/70 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/20 space-y-1.5 text-xs">
          <label className="font-semibold text-blue-800 dark:text-blue-300 flex items-center gap-1.5">
            <UserCheck className="w-4 h-4" /> Auto-fill from Internship Applicant (Optional)
          </label>
          <select
            value={selectedAppId}
            onChange={(e) => handleSelectApplicant(e.target.value)}
            disabled={loadingApplicants}
            className="w-full px-3 py-2 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-white dark:bg-[#141417] text-gray-900 dark:text-white"
          >
            <option value="">
              {loadingApplicants ? "Loading applicants..." : "Select an applicant or enter manually below..."}
            </option>
            {applicants.map((a) => (
              <option key={a.id} value={String(a.id)}>
                {a.full_name} ({a.email}) — {a.role_preference || "Internship"} ({a.duration})
              </option>
            ))}
          </select>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1">
              <label className="font-semibold text-gray-700 dark:text-gray-300">Student Full Name *</label>
              <input
                type="text"
                required
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-[#2E2E33] bg-white dark:bg-[#1F1F23] text-gray-900 dark:text-white"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-gray-700 dark:text-gray-300">Student Email *</label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-[#2E2E33] bg-white dark:bg-[#1F1F23] text-gray-900 dark:text-white"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-gray-700 dark:text-gray-300">Phone</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-[#2E2E33] bg-white dark:bg-[#1F1F23] text-gray-900 dark:text-white"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-gray-700 dark:text-gray-300">College Name *</label>
              <input
                type="text"
                required
                value={form.college_name}
                onChange={(e) => setForm({ ...form, college_name: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-[#2E2E33] bg-white dark:bg-[#1F1F23] text-gray-900 dark:text-white"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-gray-700 dark:text-gray-300">Internship Role / Domain *</label>
              <input
                type="text"
                required
                value={form.internship_domain}
                onChange={(e) => setForm({ ...form, internship_domain: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-[#2E2E33] bg-white dark:bg-[#1F1F23] text-gray-900 dark:text-white"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-gray-700 dark:text-gray-300">Duration *</label>
              <select
                value={form.duration}
                onChange={(e) => setForm({ ...form, duration: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-[#2E2E33] bg-white dark:bg-[#1F1F23] text-gray-900 dark:text-white"
              >
                <option value="1 Month">1 Month</option>
                <option value="2 Months">2 Months</option>
                <option value="3 Months">3 Months</option>
                <option value="6 Months">6 Months</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-gray-700 dark:text-gray-300">Start Date *</label>
              <input
                type="date"
                required
                value={form.start_date}
                onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-[#2E2E33] bg-white dark:bg-[#1F1F23] text-gray-900 dark:text-white"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-gray-700 dark:text-gray-300">End Date *</label>
              <input
                type="date"
                required
                value={form.end_date}
                onChange={(e) => setForm({ ...form, end_date: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-[#2E2E33] bg-white dark:bg-[#1F1F23] text-gray-900 dark:text-white"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-gray-700 dark:text-gray-300">Internship Mode *</label>
              <select
                value={form.internship_mode}
                onChange={(e) => setForm({ ...form, internship_mode: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-[#2E2E33] bg-white dark:bg-[#1F1F23] text-gray-900 dark:text-white"
              >
                <option value="Virtual / Remote">Virtual / Remote</option>
                <option value="Hybrid">Hybrid</option>
                <option value="On-Site">On-Site</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-gray-700 dark:text-gray-300">Program / Stipend Track</label>
              <select
                value={form.program_type}
                onChange={(e) => setForm({ ...form, program_type: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-[#2E2E33] bg-white dark:bg-[#1F1F23] text-gray-900 dark:text-white"
              >
                <option value="Pre-Hire Virtual Internship">Pre-Hire Virtual Internship (Unpaid / Training)</option>
                <option value="Performance-Based Stipend">Performance-Based Stipend Track</option>
                <option value="Academic Credit / College NOC">Academic Credit / College NOC</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-gray-700 dark:text-gray-300">College UID (Optional)</label>
              <input
                type="text"
                placeholder="e.g. 22BCS10452"
                value={form.college_uid}
                onChange={(e) => setForm({ ...form, college_uid: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-[#2E2E33] bg-white dark:bg-[#1F1F23] text-gray-900 dark:text-white font-mono"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-gray-700 dark:text-gray-300">TPO Email CC (Optional)</label>
              <input
                type="email"
                placeholder="tpo@college.edu"
                value={form.tpo_email}
                onChange={(e) => setForm({ ...form, tpo_email: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-[#2E2E33] bg-white dark:bg-[#1F1F23] text-gray-900 dark:text-white"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-gray-200 dark:border-[#27272A]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-gray-100 hover:bg-gray-200 dark:bg-[#222226] dark:hover:bg-[#2A2A30] text-gray-700 dark:text-gray-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white flex items-center gap-1.5 shadow-sm disabled:opacity-50"
            >
              {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              Generate &amp; Send Offer Letter PDF
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
