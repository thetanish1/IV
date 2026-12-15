"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  FileBadge2,
  User,
  Mail,
  Phone,
  MapPin,
  Building2,
  BookOpen,
  Calendar,
  Clock,
  GraduationCap,
  UploadCloud,
  FileCheck,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowRight,
  Camera,
  IdCard,
  Globe,
  Code2,
  Link2,
  Sparkles,
  Search,
  ShieldCheck,
  Briefcase,
  FileText,
  Download,
} from "lucide-react";
import { apiRequest, getImageUrl } from "@/lib/api-client";
import { FadeIn } from "@/components/animations/FadeIn";
import UserAuthModal from "@/components/UserAuthModal";
import { OfferLetterRequestItem, UserAuthData } from "@/types";

const DOMAIN_OPTIONS = [
  "Full Stack Web Development",
  "AI & Machine Learning Engineering",
  "Python Development & Automation",
  "Java & Enterprise Spring Boot",
  "Native Android App Development",
  "Data Science & Visual Analytics",
  "Cloud DevOps & Kubernetes",
  "Cyber Security & Ethical Hacking",
  "Backend Engineering",
  "Frontend Engineering",
  "UI/UX Design & Frontend",
  "Other",
];

const DURATION_OPTIONS = ["1 Month", "2 Months", "3 Months", "6 Months"];

function computeSuggestedEndDate(startDate: string, duration: string): string {
  if (!startDate) return "";
  const parsed = new Date(startDate);
  if (Number.isNaN(parsed.getTime())) return "";
  const monthsMap: Record<string, number> = {
    "1 Month": 1,
    "2 Months": 2,
    "3 Months": 3,
    "6 Months": 6,
  };
  const months = monthsMap[duration] || 1;
  const end = new Date(parsed);
  end.setMonth(end.getMonth() + months);
  return end.toISOString().split("T")[0];
}

function resolveInitialDomain(role?: string | null): { domain: string; custom: string } {
  const raw = (role || "").trim();
  if (!raw) return { domain: "", custom: "" };
  const exact = DOMAIN_OPTIONS.find((d) => d.toLowerCase() === raw.toLowerCase());
  if (exact) return { domain: exact, custom: "" };
  const firstWord = raw.toLowerCase().split(/\s+/)[0];
  if (firstWord && firstWord.length >= 3) {
    const partial = DOMAIN_OPTIONS.find(
      (d) => d !== "Other" && d.toLowerCase().includes(firstWord)
    );
    if (partial) return { domain: partial, custom: "" };
  }
  return { domain: "Other", custom: raw };
}

interface StudentInternshipApplyFormProps {
  initialRole?: string | null;
}

export default function StudentInternshipApplyForm({
  initialRole,
}: StudentInternshipApplyFormProps) {
  const passportInputRef = useRef<HTMLInputElement>(null);
  const resumeInputRef = useRef<HTMLInputElement>(null);

  const initialMatch = resolveInitialDomain(initialRole);

  const [formData, setFormData] = useState({
    full_name: "",
    email: "",
    phone: "",
    alternate_phone: "",
    date_of_birth: "",
    gender: "",
    student_address: "",
    city: "",
    state: "",
    pincode: "",
    passport_photo_url: "",
    passport_photo_original_name: "",
    college_uid: "",
    college_name: "",
    college_address: "",
    degree_branch: "",
    year_of_study: "3rd Year",
    cgpa: "",
    tpo_name: "",
    tpo_email: "",
    internship_domain: initialMatch.domain,
    custom_domain: initialMatch.custom,
    duration: "2 Months",
    start_date: "",
    end_date: "",
    internship_mode: "Virtual / Remote",
    program_type: "Pre-Hire Virtual Internship",
    application_ref: "",
    resume_filename: "",
    resume_original_name: "",
    linkedin_url: "",
    github_url: "",
    portfolio_url: "",
    skills: "",
    additional_notes: "",
  });

  const [declarationAccepted, setDeclarationAccepted] = useState(false);

  // Upload states
  const [uploadingPassport, setUploadingPassport] = useState(false);
  const [passportError, setPassportError] = useState("");
  const [passportPreviewLocal, setPassportPreviewLocal] = useState<string | null>(null);

  const [uploadingResume, setUploadingResume] = useState(false);
  const [resumeError, setResumeError] = useState("");

  // Form submit & lookup states
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [submittedRecord, setSubmittedRecord] = useState<OfferLetterRequestItem | null>(null);

  // Status tracker & student PDF download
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

  const handleDownloadOwnOfferLetter = async (
    item: OfferLetterRequestItem,
    explicitToken?: string
  ) => {
    setDownloadError(null);
    if ((item.status || "").toLowerCase() !== "issued") {
      setDownloadError("Your Offer Letter PDF becomes downloadable once its status is 'issued'.");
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

  useEffect(() => {
    if (initialRole) {
      const matched = resolveInitialDomain(initialRole);
      setFormData((prev) => ({
        ...prev,
        internship_domain: prev.internship_domain || matched.domain,
        custom_domain: prev.custom_domain || matched.custom,
      }));
    }
  }, [initialRole]);

  useEffect(() => {
    const savedEmail = localStorage.getItem("user_email");
    const savedName = localStorage.getItem("user_name");
    if (savedEmail) {
      setFormData((prev) => ({
        ...prev,
        email: prev.email || savedEmail,
        full_name: prev.full_name || savedName || "",
      }));
      setLookupEmail(savedEmail);
      fetchMyRequests(savedEmail);
    }
  }, []);

  const handleStartDateChange = (newStartDate: string) => {
    const suggestedEnd = computeSuggestedEndDate(newStartDate, formData.duration);
    setFormData((prev) => ({
      ...prev,
      start_date: newStartDate,
      end_date: suggestedEnd || prev.end_date,
    }));
  };

  const handleDurationChange = (newDuration: string) => {
    const suggestedEnd = computeSuggestedEndDate(formData.start_date, newDuration);
    setFormData((prev) => ({
      ...prev,
      duration: newDuration,
      end_date: suggestedEnd || prev.end_date,
    }));
  };

  const handlePassportUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPassportError("");

    const validTypes = ["image/png", "image/jpeg", "image/jpg", "image/webp"];
    const validExt = /\.(png|jpg|jpeg|webp)$/i.test(file.name);
    if (!validTypes.includes(file.type) && !validExt) {
      setPassportError("Please upload a valid image file (PNG, JPG, JPEG, or WEBP).");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setPassportError("Passport photo size must be under 5MB.");
      return;
    }

    const localObjUrl = URL.createObjectURL(file);
    setPassportPreviewLocal(localObjUrl);
    setUploadingPassport(true);

    try {
      const payload = new FormData();
      payload.append("file", file);

      const res = await fetch(`${apiBase}/offer-letters/upload-passport`, {
        method: "POST",
        body: payload,
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Passport photo upload failed.");
      }

      const data = await res.json();
      setFormData((prev) => ({
        ...prev,
        passport_photo_url: data.url || data.filename,
        passport_photo_original_name: data.original_name || file.name,
      }));
    } catch (err: any) {
      setPassportError(err.message || "Failed to upload passport photo.");
      setPassportPreviewLocal(null);
    } finally {
      setUploadingPassport(false);
    }
  };

  const handleRemovePassport = () => {
    if (passportPreviewLocal) URL.revokeObjectURL(passportPreviewLocal);
    setPassportPreviewLocal(null);
    setFormData((prev) => ({
      ...prev,
      passport_photo_url: "",
      passport_photo_original_name: "",
    }));
    if (passportInputRef.current) passportInputRef.current.value = "";
  };

  const handleResumeUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setResumeError("");

    const lower = file.name.toLowerCase();
    if (!lower.endsWith(".pdf") && !lower.endsWith(".doc") && !lower.endsWith(".docx")) {
      setResumeError("Only PDF, DOC, or DOCX files are accepted for resume upload.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setResumeError("Resume file size exceeds maximum allowed limit of 10MB.");
      return;
    }

    setUploadingResume(true);
    try {
      const payload = new FormData();
      payload.append("file", file);

      const res = await fetch(`${apiBase}/offer-letters/upload-resume`, {
        method: "POST",
        body: payload,
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Resume upload failed.");
      }

      const data = await res.json();
      setFormData((prev) => ({
        ...prev,
        resume_filename: data.filename || data.url,
        resume_original_name: data.original_name || file.name,
      }));
    } catch (err: any) {
      setResumeError(err.message || "Failed to upload resume.");
    } finally {
      setUploadingResume(false);
    }
  };

  const handleRemoveResume = () => {
    setFormData((prev) => ({
      ...prev,
      resume_filename: "",
      resume_original_name: "",
    }));
    if (resumeInputRef.current) resumeInputRef.current.value = "";
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");

    if (!formData.passport_photo_url) {
      setErrorMsg("Please upload your Professional Passport Size Photo before submitting.");
      return;
    }
    if (!formData.resume_filename) {
      setErrorMsg("Please upload your Resume (PDF, DOC, or DOCX) before submitting.");
      return;
    }
    const resolvedDomain =
      formData.internship_domain === "Other"
        ? formData.custom_domain.trim()
        : formData.internship_domain.trim();

    if (!resolvedDomain) {
      setErrorMsg("Please select or specify your Internship Domain / Role.");
      return;
    }
    if (!declarationAccepted) {
      setErrorMsg("Please accept the declaration confirming your details are accurate.");
      return;
    }

    setSubmitting(true);
    try {
      const cleanEmail = formData.email.trim();
      const created = await apiRequest<OfferLetterRequestItem>("/offer-letters", {
        method: "POST",
        body: JSON.stringify({
          full_name: formData.full_name.trim(),
          email: cleanEmail,
          phone: formData.phone.trim(),
          alternate_phone: formData.alternate_phone.trim() || null,
          date_of_birth: formData.date_of_birth || null,
          gender: formData.gender || null,
          student_address: formData.student_address.trim(),
          city: formData.city.trim(),
          state: formData.state.trim(),
          pincode: formData.pincode.trim(),
          passport_photo_url: formData.passport_photo_url,
          passport_photo_original_name: formData.passport_photo_original_name || null,
          college_uid: formData.college_uid.trim(),
          college_name: formData.college_name.trim(),
          college_address: formData.college_address.trim(),
          degree_branch: formData.degree_branch.trim(),
          year_of_study: formData.year_of_study,
          cgpa: formData.cgpa.trim() || null,
          tpo_name: formData.tpo_name.trim() || null,
          tpo_email: formData.tpo_email.trim() || null,
          internship_domain: resolvedDomain,
          duration: formData.duration,
          start_date: formData.start_date,
          end_date: formData.end_date,
          internship_mode: formData.internship_mode,
          program_type: formData.program_type || null,
          application_ref: formData.application_ref.trim() || null,
          resume_filename: formData.resume_filename,
          resume_original_name: formData.resume_original_name || null,
          linkedin_url: formData.linkedin_url.trim() || null,
          github_url: formData.github_url.trim() || null,
          portfolio_url: formData.portfolio_url.trim() || null,
          skills: formData.skills.trim() || null,
          additional_notes: formData.additional_notes.trim() || null,
          declaration_accepted: declarationAccepted,
        }),
      });

      // Keep student portal (/portal) and Internship Applicants queue synchronized without sending duplicate email
      const normalizedSkills = (formData.skills || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const mappedDuration = ["1 Month", "2 Months", "3 Months"].includes(formData.duration)
        ? formData.duration
        : "3 Months";
      const savedUserEmail =
        (typeof window !== "undefined" && localStorage.getItem("user_email")) || cleanEmail;

      apiRequest("/applications?sync_only=true", {
        method: "POST",
        body: JSON.stringify({
          google_email: savedUserEmail,
          full_name: formData.full_name.trim(),
          email: cleanEmail,
          phone: formData.phone.trim(),
          college: formData.college_name.trim(),
          degree: formData.degree_branch.trim(),
          year_of_study: formData.year_of_study,
          skills: normalizedSkills.length > 0 ? normalizedSkills : [resolvedDomain],
          duration: mappedDuration,
          role_preference: resolvedDomain,
          linkedin_url: formData.linkedin_url.trim() || undefined,
          github_url: formData.github_url.trim() || undefined,
          portfolio_url: formData.portfolio_url.trim() || undefined,
          resume_filename: formData.resume_filename,
        }),
      }).catch(() => {});

      localStorage.setItem(
        "internship_application_submitted",
        JSON.stringify({
          full_name: created.full_name,
          email: created.email,
          duration: created.duration,
          role_preference: created.internship_domain,
          college: created.college_name,
          submitted_at: new Date().toISOString(),
          status: created.status || "pending",
        })
      );

      setSubmittedRecord(created);
      setLookupEmail(created.email);
      fetchMyRequests(created.email);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to submit internship application. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const renderStatusBadge = (status: string) => {
    const s = status.toLowerCase();
    if (s === "issued") {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
          Offer Letter Issued
        </span>
      );
    }
    if (s === "verified") {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-500/15 text-blue-400 border border-blue-500/30">
          Details Verified
        </span>
      );
    }
    if (s === "needs_correction" || s === "rejected") {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-500/15 text-rose-400 border border-rose-500/30">
          {s === "needs_correction" ? "Needs Correction" : "Declined"}
        </span>
      );
    }
    return (
      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-400 border border-amber-500/30">
        Pending Review
      </span>
    );
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-10">
      {/* Page Header */}
      <FadeIn direction="up">
        <div className="text-center space-y-4">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-brand-500/10 border border-brand-500/30 text-brand-400 text-xs font-bold uppercase tracking-wider">
            <FileBadge2 className="w-4 h-4" />
            InternVision Tech Internship Desk
          </div>

          <h1 className="text-3xl sm:text-5xl font-extrabold text-white tracking-tight">
            Student Internship <span className="gradient-text">Apply Form</span>
          </h1>

          <p className="text-sm sm:text-base text-ink-400 max-w-2xl mx-auto leading-relaxed">
            Submit your personal, academic, College UID, passport photograph, and resume details in one place
            to apply for your internship and receive your verified official Offer Letter.
          </p>
        </div>
      </FadeIn>

      {/* Success Confirmation Banner after submission */}
      {submittedRecord && (
        <FadeIn direction="up">
          <div className="glass-card border-2 border-emerald-500/50 bg-emerald-950/20 p-6 sm:p-8 rounded-2xl space-y-6 shadow-2xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-emerald-500/20 pb-5">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
                  <CheckCircle2 className="w-7 h-7" />
                </div>
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                    Internship Application Submitted Successfully
                  </span>
                  <h2 className="text-2xl font-extrabold text-white mt-0.5">
                    Thank you, {submittedRecord.full_name}!
                  </h2>
                  <p className="text-xs text-ink-300 mt-1">
                    Confirmation sent to <span className="font-mono text-white">{submittedRecord.email}</span>
                  </p>
                </div>
              </div>

              <div className="px-4 py-2.5 rounded-xl bg-ink-950 border border-emerald-500/30 text-right shrink-0">
                <span className="text-[10px] uppercase tracking-wider text-ink-400 block">Reference Code</span>
                <span className="font-mono font-bold text-base text-emerald-400">
                  {submittedRecord.reference_code || `#${submittedRecord.id}`}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div className="p-3.5 rounded-xl bg-ink-900/70 border border-ink-800 space-y-1">
                <span className="text-ink-500 uppercase font-bold text-[10px]">College & UID</span>
                <div className="text-white font-semibold">{submittedRecord.college_name}</div>
                <div className="text-brand-400 font-mono">UID: {submittedRecord.college_uid}</div>
              </div>
              <div className="p-3.5 rounded-xl bg-ink-900/70 border border-ink-800 space-y-1">
                <span className="text-ink-500 uppercase font-bold text-[10px]">Track & Duration</span>
                <div className="text-white font-semibold">{submittedRecord.internship_domain}</div>
                <div className="text-ink-300">{submittedRecord.duration} ({submittedRecord.internship_mode})</div>
              </div>
              <div className="p-3.5 rounded-xl bg-ink-900/70 border border-ink-800 space-y-1">
                <span className="text-ink-500 uppercase font-bold text-[10px]">Tenure</span>
                <div className="text-white font-semibold">
                  {submittedRecord.start_date} → {submittedRecord.end_date}
                </div>
                <div className="pt-1">{renderStatusBadge(submittedRecord.status)}</div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={() => setSubmittedRecord(null)}
                className="px-4 py-2 text-xs font-bold bg-ink-900 hover:bg-ink-800 text-ink-200 border border-ink-700 rounded-lg transition"
              >
                Submit Another Application
              </button>
              <Link
                href="/portal"
                className="px-5 py-2.5 text-xs font-bold bg-brand-600 hover:bg-brand-500 text-white rounded-lg flex items-center gap-1.5 transition"
              >
                Go to Student Portal <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </FadeIn>
      )}

      {/* Main Student Internship Apply Form */}
      {!submittedRecord && (
        <FadeIn delay={0.05} direction="up">
          <form
            onSubmit={handleSubmit}
            className="bg-ink-950 border border-ink-800 rounded-2xl p-6 sm:p-10 space-y-10 shadow-2xl"
          >
            {errorMsg && (
              <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-sm font-medium flex items-center gap-2.5">
                <AlertCircle className="w-5 h-5 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* SECTION 1: PERSONAL DETAILS & STUDENT ADDRESS */}
            <div className="space-y-5">
              <h2 className="text-sm font-bold uppercase tracking-wider text-brand-400 border-b border-ink-800 pb-2.5 flex items-center gap-2">
                <User className="w-4 h-4" /> 1. Student Personal & Residential Address Details
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="space-y-1.5">
                  <label className="text-xs text-ink-300 font-medium flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-brand-400" /> Full Name (As printed on Offer Letter) *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Aarav Rajesh Sharma"
                    value={formData.full_name}
                    onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
                    className="w-full bg-ink-900 border border-ink-700 rounded-lg px-4 py-2.5 text-sm text-white placeholder-ink-500 focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500 transition"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs text-ink-300 font-medium flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-brand-400" /> Email ID *
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="student@example.com"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-full bg-ink-900 border border-ink-700 rounded-lg px-4 py-2.5 text-sm text-white placeholder-ink-500 focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500 transition"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs text-ink-300 font-medium flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-brand-400" /> Phone Number (WhatsApp / Calling) *
                  </label>
                  <input
                    type="tel"
                    required
                    placeholder="+91 9876543210"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full bg-ink-900 border border-ink-700 rounded-lg px-4 py-2.5 text-sm text-white placeholder-ink-500 focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500 transition"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs text-ink-300 font-medium flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-ink-400" /> Alternate / Guardian Phone (Optional)
                  </label>
                  <input
                    type="tel"
                    placeholder="+91 9876501234"
                    value={formData.alternate_phone}
                    onChange={(e) => setFormData({ ...formData, alternate_phone: e.target.value })}
                    className="w-full bg-ink-900 border border-ink-700 rounded-lg px-4 py-2.5 text-sm text-white placeholder-ink-500 focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500 transition"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs text-ink-300 font-medium flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-brand-400" /> Date of Birth
                  </label>
                  <input
                    type="date"
                    value={formData.date_of_birth}
                    onChange={(e) => setFormData({ ...formData, date_of_birth: e.target.value })}
                    className="w-full bg-ink-900 border border-ink-700 rounded-lg px-4 py-2.5 text-sm text-white focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500 transition"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs text-ink-300 font-medium flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-brand-400" /> Gender
                  </label>
                  <select
                    value={formData.gender}
                    onChange={(e) => setFormData({ ...formData, gender: e.target.value })}
                    className="w-full bg-ink-900 border border-ink-700 rounded-lg px-4 py-2.5 text-sm text-white focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500 transition cursor-pointer"
                  >
                    <option value="">Select Gender (Optional)</option>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Non-Binary / Other">Non-Binary / Other</option>
                    <option value="Prefer not to say">Prefer not to say</option>
                  </select>
                </div>

                <div className="space-y-1.5 md:col-span-2">
                  <label className="text-xs text-ink-300 font-medium flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-brand-400" /> Student Residential / Permanent Address *
                  </label>
                  <textarea
                    rows={2}
                    required
                    placeholder="House / Flat No., Street, Locality / Area, Landmark"
                    value={formData.student_address}
                    onChange={(e) => setFormData({ ...formData, student_address: e.target.value })}
                    className="w-full bg-ink-900 border border-ink-700 rounded-lg px-4 py-2.5 text-sm text-white placeholder-ink-500 focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500 transition"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 md:col-span-2">
                  <div className="space-y-1.5">
                    <label className="text-xs text-ink-300 font-medium">City *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Pune"
                      value={formData.city}
                      onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                      className="w-full bg-ink-900 border border-ink-700 rounded-lg px-4 py-2.5 text-sm text-white placeholder-ink-500 focus:outline-none focus:border-brand-500 transition"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs text-ink-300 font-medium">State *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Maharashtra"
                      value={formData.state}
                      onChange={(e) => setFormData({ ...formData, state: e.target.value })}
                      className="w-full bg-ink-900 border border-ink-700 rounded-lg px-4 py-2.5 text-sm text-white placeholder-ink-500 focus:outline-none focus:border-brand-500 transition"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs text-ink-300 font-medium">PIN / Postal Code *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. 411001"
                      value={formData.pincode}
                      onChange={(e) => setFormData({ ...formData, pincode: e.target.value })}
                      className="w-full bg-ink-900 border border-ink-700 rounded-lg px-4 py-2.5 text-sm text-white placeholder-ink-500 focus:outline-none focus:border-brand-500 transition"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* SECTION 2: PROFESSIONAL PASSPORT PHOTO */}
            <div className="space-y-5 pt-6 border-t border-ink-800/80">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-ink-800 pb-2.5">
                <h2 className="text-sm font-bold uppercase tracking-wider text-brand-400 flex items-center gap-2">
                  <Camera className="w-4 h-4" /> 2. Professional Passport Size Photograph *
                </h2>
                <span className="text-[11px] text-ink-400">
                  Used on Official Intern ID Card &amp; Offer Letter Record
                </span>
              </div>

              {passportError && (
                <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-medium">
                  {passportError}
                </div>
              )}

              <div className="flex flex-col sm:flex-row items-center gap-6 p-5 rounded-xl bg-ink-900/50 border border-ink-800">
                <div className="w-32 h-40 rounded-xl border-2 border-dashed border-ink-700 bg-ink-950 flex flex-col items-center justify-center overflow-hidden shrink-0 relative">
                  {passportPreviewLocal || formData.passport_photo_url ? (
                    <img
                      src={passportPreviewLocal || getImageUrl(formData.passport_photo_url)}
                      alt="Passport Preview"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="text-center p-3 space-y-1.5">
                      <Camera className="w-7 h-7 text-ink-500 mx-auto" />
                      <span className="text-[10px] text-ink-500 block leading-tight">
                        Passport Photo (3.5 × 4.5 cm)
                      </span>
                    </div>
                  )}
                  {uploadingPassport && (
                    <div className="absolute inset-0 bg-black/70 flex items-center justify-center">
                      <Loader2 className="w-6 h-6 animate-spin text-brand-400" />
                    </div>
                  )}
                </div>

                <div className="flex-1 space-y-3 text-center sm:text-left">
                  <div>
                    <h3 className="text-sm font-bold text-white">
                      Upload Recent Formal / Professional Passport Photograph
                    </h3>
                    <p className="text-xs text-ink-400 mt-1 leading-relaxed">
                      Please upload a clear front-facing photo with a plain/light background and formal attire.
                      Accepted formats: <span className="text-ink-200 font-semibold">JPG, JPEG, PNG, WEBP</span> (Max 5MB).
                    </p>
                  </div>

                  <input
                    ref={passportInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/jpg,image/webp,.png,.jpg,.jpeg,.webp"
                    onChange={handlePassportUpload}
                    className="hidden"
                  />

                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3">
                    <button
                      type="button"
                      disabled={uploadingPassport}
                      onClick={() => passportInputRef.current?.click()}
                      className="px-4 py-2 rounded-lg bg-brand-600 hover:bg-brand-500 text-white text-xs font-bold flex items-center gap-2 transition disabled:opacity-50"
                    >
                      <UploadCloud className="w-4 h-4" />
                      {formData.passport_photo_url ? "Change Passport Photo" : "Upload Passport Photo"}
                    </button>

                    {formData.passport_photo_url && (
                      <>
                        <span className="text-xs text-emerald-400 font-semibold flex items-center gap-1">
                          <CheckCircle2 className="w-4 h-4" />
                          {formData.passport_photo_original_name || "Photo Uploaded"}
                        </span>
                        <button
                          type="button"
                          onClick={handleRemovePassport}
                          className="p-1.5 text-ink-400 hover:text-red-400 transition"
                          title="Remove passport photo"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* SECTION 3: COLLEGE / UNIVERSITY DETAILS */}
            <div className="space-y-5 pt-6 border-t border-ink-800/80">
              <h2 className="text-sm font-bold uppercase tracking-wider text-brand-400 border-b border-ink-800 pb-2.5 flex items-center gap-2">
                <Building2 className="w-4 h-4" /> 3. College / University &amp; Academic Verification
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="space-y-1.5">
                  <label className="text-xs text-ink-300 font-medium flex items-center gap-1.5">
                    <IdCard className="w-3.5 h-3.5 text-brand-400" /> College UID / Roll Number / Enrollment ID *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 22BCS10452 / PRN2023001"
                    value={formData.college_uid}
                    onChange={(e) => setFormData({ ...formData, college_uid: e.target.value })}
                    className="w-full bg-ink-900 border border-ink-700 rounded-lg px-4 py-2.5 text-sm text-white font-mono placeholder-ink-500 focus:outline-none focus:border-brand-500 transition"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs text-ink-300 font-medium flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-brand-400" /> College / University Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Vellore Institute of Technology / Pune University"
                    value={formData.college_name}
                    onChange={(e) => setFormData({ ...formData, college_name: e.target.value })}
                    className="w-full bg-ink-900 border border-ink-700 rounded-lg px-4 py-2.5 text-sm text-white placeholder-ink-500 focus:outline-none focus:border-brand-500 transition"
                  />
                </div>

                <div className="space-y-1.5 md:col-span-2">
                  <label className="text-xs text-ink-300 font-medium flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-brand-400" /> College / University Full Address *
                  </label>
                  <textarea
                    rows={2}
                    required
                    placeholder="Campus Street, Sector / Area, City, State, PIN Code"
                    value={formData.college_address}
                    onChange={(e) => setFormData({ ...formData, college_address: e.target.value })}
                    className="w-full bg-ink-900 border border-ink-700 rounded-lg px-4 py-2.5 text-sm text-white placeholder-ink-500 focus:outline-none focus:border-brand-500 transition"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs text-ink-300 font-medium flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5 text-brand-400" /> Degree &amp; Branch / Specialization *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. B.Tech Computer Science & Engineering"
                    value={formData.degree_branch}
                    onChange={(e) => setFormData({ ...formData, degree_branch: e.target.value })}
                    className="w-full bg-ink-900 border border-ink-700 rounded-lg px-4 py-2.5 text-sm text-white placeholder-ink-500 focus:outline-none focus:border-brand-500 transition"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs text-ink-300 font-medium flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-brand-400" /> Year / Semester *
                    </label>
                    <select
                      value={formData.year_of_study}
                      onChange={(e) => setFormData({ ...formData, year_of_study: e.target.value })}
                      className="w-full bg-ink-900 border border-ink-700 rounded-lg px-3 py-2.5 text-sm text-white focus:outline-none focus:border-brand-500 transition cursor-pointer"
                    >
                      <option value="1st Year">1st Year</option>
                      <option value="2nd Year">2nd Year</option>
                      <option value="3rd Year">3rd Year</option>
                      <option value="4th Year">4th Year</option>
                      <option value="Final Year">Final Year</option>
                      <option value="Graduated">Graduated</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs text-ink-300 font-medium flex items-center gap-1.5">
                      <GraduationCap className="w-3.5 h-3.5 text-brand-400" /> CGPA / %
                    </label>
                    <input
                      type="text"
                      placeholder="8.6 CGPA"
                      value={formData.cgpa}
                      onChange={(e) => setFormData({ ...formData, cgpa: e.target.value })}
                      className="w-full bg-ink-900 border border-ink-700 rounded-lg px-3 py-2.5 text-sm text-white placeholder-ink-500 focus:outline-none focus:border-brand-500 transition"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs text-ink-300 font-medium flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-ink-400" /> College TPO / HOD Name (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="If Offer Letter should address your Placement Officer / HOD"
                    value={formData.tpo_name}
                    onChange={(e) => setFormData({ ...formData, tpo_name: e.target.value })}
                    className="w-full bg-ink-900 border border-ink-700 rounded-lg px-4 py-2.5 text-sm text-white placeholder-ink-500 focus:outline-none focus:border-brand-500 transition"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs text-ink-300 font-medium flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-ink-400" /> College Placement Cell / TPO Email (Optional)
                  </label>
                  <input
                    type="email"
                    placeholder="tpo@college.edu.in"
                    value={formData.tpo_email}
                    onChange={(e) => setFormData({ ...formData, tpo_email: e.target.value })}
                    className="w-full bg-ink-900 border border-ink-700 rounded-lg px-4 py-2.5 text-sm text-white placeholder-ink-500 focus:outline-none focus:border-brand-500 transition"
                  />
                </div>
              </div>
            </div>

            {/* SECTION 4: INTERNSHIP DETAILS */}
            <div className="space-y-5 pt-6 border-t border-ink-800/80">
              <h2 className="text-sm font-bold uppercase tracking-wider text-brand-400 border-b border-ink-800 pb-2.5 flex items-center gap-2">
                <Briefcase className="w-4 h-4" /> 4. Internship Track &amp; Tenure Details
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="space-y-1.5">
                  <label className="text-xs text-ink-300 font-medium flex items-center gap-1.5">
                    <Code2 className="w-3.5 h-3.5 text-brand-400" /> Internship Domain / Role Title *
                  </label>
                  <select
                    required
                    value={formData.internship_domain}
                    onChange={(e) => setFormData({ ...formData, internship_domain: e.target.value })}
                    className="w-full bg-ink-900 border border-ink-700 rounded-lg px-4 py-2.5 text-sm text-white focus:outline-none focus:border-brand-500 transition cursor-pointer"
                  >
                    <option value="" disabled>Select your internship domain...</option>
                    {DOMAIN_OPTIONS.map((dom) => (
                      <option key={dom} value={dom}>{dom}</option>
                    ))}
                  </select>
                </div>

                {formData.internship_domain === "Other" ? (
                  <div className="space-y-1.5">
                    <label className="text-xs text-ink-300 font-medium">Specify Custom Domain / Role *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Embedded Systems / Blockchain Intern"
                      value={formData.custom_domain}
                      onChange={(e) => setFormData({ ...formData, custom_domain: e.target.value })}
                      className="w-full bg-ink-900 border border-ink-700 rounded-lg px-4 py-2.5 text-sm text-white placeholder-ink-500 focus:outline-none focus:border-brand-500 transition"
                    />
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <label className="text-xs text-ink-300 font-medium flex items-center gap-1.5">
                      <Globe className="w-3.5 h-3.5 text-brand-400" /> Internship Mode *
                    </label>
                    <select
                      required
                      value={formData.internship_mode}
                      onChange={(e) => setFormData({ ...formData, internship_mode: e.target.value })}
                      className="w-full bg-ink-900 border border-ink-700 rounded-lg px-4 py-2.5 text-sm text-white focus:outline-none focus:border-brand-500 transition cursor-pointer"
                    >
                      <option value="Virtual / Remote">Virtual / Remote (100% Online)</option>
                      <option value="Hybrid">Hybrid</option>
                      <option value="On-Site">On-Site</option>
                    </select>
                  </div>
                )}

                <div className="space-y-2 md:col-span-2">
                  <label className="text-xs text-ink-300 font-medium flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-brand-400" /> Internship Duration *
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {DURATION_OPTIONS.map((dur) => (
                      <button
                        key={dur}
                        type="button"
                        onClick={() => handleDurationChange(dur)}
                        className={`py-2.5 px-4 text-xs font-bold rounded-lg border transition ${
                          formData.duration === dur
                            ? "bg-brand-600 text-white border-brand-500 shadow-[2px_2px_0px_#ffffff]"
                            : "bg-ink-900 text-ink-400 border-ink-800 hover:text-white"
                        }`}
                      >
                        {dur}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs text-ink-300 font-medium flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-brand-400" /> Internship Start Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={formData.start_date}
                    onChange={(e) => handleStartDateChange(e.target.value)}
                    className="w-full bg-ink-900 border border-ink-700 rounded-lg px-4 py-2.5 text-sm text-white focus:outline-none focus:border-brand-500 transition"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs text-ink-300 font-medium flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-brand-400" /> Expected End Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={formData.end_date}
                    onChange={(e) => setFormData({ ...formData, end_date: e.target.value })}
                    className="w-full bg-ink-900 border border-ink-700 rounded-lg px-4 py-2.5 text-sm text-white focus:outline-none focus:border-brand-500 transition"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs text-ink-300 font-medium flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-brand-400" /> Program / Stipend Category
                  </label>
                  <select
                    value={formData.program_type}
                    onChange={(e) => setFormData({ ...formData, program_type: e.target.value })}
                    className="w-full bg-ink-900 border border-ink-700 rounded-lg px-4 py-2.5 text-sm text-white focus:outline-none focus:border-brand-500 transition cursor-pointer"
                  >
                    <option value="Pre-Hire Virtual Internship">Pre-Hire Virtual Internship (Unpaid / Training)</option>
                    <option value="Performance-Based Stipend">Performance-Based Stipend Track</option>
                    <option value="Academic Credit / College NOC">Academic Credit / College NOC Internship</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs text-ink-300 font-medium flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-ink-400" /> Existing Reference ID (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. APP-1024 (if re-applying)"
                    value={formData.application_ref}
                    onChange={(e) => setFormData({ ...formData, application_ref: e.target.value })}
                    className="w-full bg-ink-900 border border-ink-700 rounded-lg px-4 py-2.5 text-sm text-white placeholder-ink-500 focus:outline-none focus:border-brand-500 transition"
                  />
                </div>
              </div>
            </div>

            {/* SECTION 5: RESUME UPLOAD & PROFESSIONAL PROFILES */}
            <div className="space-y-5 pt-6 border-t border-ink-800/80">
              <h2 className="text-sm font-bold uppercase tracking-wider text-brand-400 border-b border-ink-800 pb-2.5 flex items-center gap-2">
                <UploadCloud className="w-4 h-4" /> 5. Resume Upload &amp; Professional Profiles
              </h2>

              {resumeError && (
                <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-medium">
                  {resumeError}
                </div>
              )}

              {formData.resume_filename ? (
                <div className="p-4 bg-ink-900 border border-brand-500/50 rounded-xl flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-brand-500/20 text-brand-400 rounded-lg flex items-center justify-center">
                      <FileCheck className="w-6 h-6" />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-white">
                        {formData.resume_original_name || "Uploaded Resume"}
                      </div>
                      <div className="text-xs text-brand-400 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Resume uploaded &amp; attached
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleRemoveResume}
                    className="p-2 text-ink-400 hover:text-red-400 transition"
                    title="Remove and upload a different resume"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div
                  onClick={() => resumeInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition ${
                    uploadingResume
                      ? "border-brand-500 bg-brand-500/5"
                      : "border-ink-700 bg-ink-900/40 hover:border-brand-500 hover:bg-ink-900"
                  }`}
                >
                  <input
                    ref={resumeInputRef}
                    type="file"
                    accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    onChange={handleResumeUpload}
                    className="hidden"
                  />

                  {uploadingResume ? (
                    <div className="space-y-3 flex flex-col items-center">
                      <Loader2 className="w-8 h-8 animate-spin text-brand-400" />
                      <p className="text-sm font-semibold text-white">Uploading resume securely...</p>
                    </div>
                  ) : (
                    <div className="space-y-3 flex flex-col items-center">
                      <div className="w-12 h-12 rounded-full bg-ink-800 border border-ink-700 text-brand-400 flex items-center justify-center">
                        <UploadCloud className="w-6 h-6" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-white">Upload Resume (Required) *</p>
                        <p className="text-xs text-ink-400 mt-1">
                          Accepted formats: PDF, DOC, DOCX (Max 10MB)
                        </p>
                      </div>
                      <span className="px-3.5 py-1.5 bg-ink-800 text-brand-400 text-xs font-semibold rounded-lg border border-ink-700">
                        Browse Resume File
                      </span>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
                <div className="space-y-1.5">
                  <label className="text-xs text-ink-300 font-medium flex items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5 text-brand-400" /> LinkedIn URL (Optional)
                  </label>
                  <input
                    type="url"
                    placeholder="https://linkedin.com/in/username"
                    value={formData.linkedin_url}
                    onChange={(e) => setFormData({ ...formData, linkedin_url: e.target.value })}
                    className="w-full bg-ink-900 border border-ink-700 rounded-lg px-4 py-2.5 text-sm text-white placeholder-ink-500 focus:outline-none focus:border-brand-500 transition"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-ink-300 font-medium flex items-center gap-1.5">
                    <Code2 className="w-3.5 h-3.5 text-brand-400" /> GitHub URL (Optional)
                  </label>
                  <input
                    type="url"
                    placeholder="https://github.com/username"
                    value={formData.github_url}
                    onChange={(e) => setFormData({ ...formData, github_url: e.target.value })}
                    className="w-full bg-ink-900 border border-ink-700 rounded-lg px-4 py-2.5 text-sm text-white placeholder-ink-500 focus:outline-none focus:border-brand-500 transition"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-ink-300 font-medium flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5 text-brand-400" /> Portfolio URL (Optional)
                  </label>
                  <input
                    type="url"
                    placeholder="https://portfolio.dev"
                    value={formData.portfolio_url}
                    onChange={(e) => setFormData({ ...formData, portfolio_url: e.target.value })}
                    className="w-full bg-ink-900 border border-ink-700 rounded-lg px-4 py-2.5 text-sm text-white placeholder-ink-500 focus:outline-none focus:border-brand-500 transition"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs text-ink-300 font-medium">Key Technical Skills (Optional)</label>
                  <input
                    type="text"
                    placeholder="e.g. React, Python, FastAPI, SQL, Docker"
                    value={formData.skills}
                    onChange={(e) => setFormData({ ...formData, skills: e.target.value })}
                    className="w-full bg-ink-900 border border-ink-700 rounded-lg px-4 py-2.5 text-sm text-white placeholder-ink-500 focus:outline-none focus:border-brand-500 transition"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-ink-300 font-medium">
                    Special College / Offer Letter Notes (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Include university roll no. & college NOC details"
                    value={formData.additional_notes}
                    onChange={(e) => setFormData({ ...formData, additional_notes: e.target.value })}
                    className="w-full bg-ink-900 border border-ink-700 rounded-lg px-4 py-2.5 text-sm text-white placeholder-ink-500 focus:outline-none focus:border-brand-500 transition"
                  />
                </div>
              </div>
            </div>

            {/* SECTION 6: DECLARATION & SUBMIT */}
            <div className="space-y-5 pt-6 border-t border-ink-800/80">
              <label className="flex items-start gap-3.5 cursor-pointer p-4 rounded-xl bg-ink-900/80 border border-ink-800 hover:border-brand-500/50 transition">
                <input
                  type="checkbox"
                  checked={declarationAccepted}
                  onChange={(e) => setDeclarationAccepted(e.target.checked)}
                  required
                  className="mt-0.5 w-4 h-4 rounded border-ink-700 text-brand-600 focus:ring-brand-500 bg-ink-950 cursor-pointer shrink-0"
                />
                <span className="text-xs text-ink-300 leading-relaxed">
                  I hereby certify that all details submitted above — including my full name, College UID,
                  college address, residential address, professional passport photograph, and resume — are
                  authentic and accurate for my InternVision Tech internship application and official Offer Letter.
                </span>
              </label>

              <button
                type="submit"
                disabled={submitting || uploadingPassport || uploadingResume}
                className="w-full py-4 font-black text-sm sm:text-base uppercase tracking-wider bg-brand-600 hover:bg-brand-500 text-white rounded-xl flex items-center justify-center gap-3 transition shadow-[6px_6px_0px_#ffffff] disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" /> Submitting Internship Application...
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-5 h-5" /> Submit Internship Application <ArrowRight className="w-5 h-5" />
                  </>
                )}
              </button>
            </div>
          </form>
        </FadeIn>
      )}

      {/* STATUS CHECKER SECTION */}
      <FadeIn delay={0.1} direction="up">
        <div className="glass-card border border-ink-800 rounded-2xl p-6 sm:p-8 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Search className="w-4 h-4 text-brand-400" /> Track Your Application &amp; Offer Letter Status
              </h3>
              <p className="text-xs text-ink-400 mt-0.5">
                Enter your registered student email ID to check review status and download your issued Offer Letter.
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
                {lookupLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Check Status"}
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
                  No applications found for {lookupEmail}.
                </p>
              ) : (
                myRequests.map((item) => (
                  <div
                    key={item.id}
                    className="p-4 rounded-xl bg-ink-900/70 border border-ink-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-brand-400">
                          {item.reference_code || `#${item.id}`}
                        </span>
                        <span className="text-white font-bold">{item.full_name}</span>
                        {renderStatusBadge(item.status)}
                      </div>
                      <div className="text-ink-400">
                        {item.college_name} (UID: <span className="font-mono text-ink-300">{item.college_uid}</span>) •{" "}
                        {item.internship_domain} ({item.duration})
                      </div>
                      {item.offer_letter_number && (
                        <div className="text-emerald-400 font-mono">
                          Official Offer Letter No: {item.offer_letter_number}
                        </div>
                      )}
                      {item.admin_notes && (
                        <div className="text-amber-300 bg-amber-500/10 border border-amber-500/20 px-2.5 py-1 rounded mt-1">
                          HR Note: {item.admin_notes}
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
                          className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 transition shadow-sm disabled:opacity-50"
                          aria-label={`Download Official Offer Letter PDF for ${item.offer_letter_number || item.full_name}`}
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
        subtitle="Sign in with your registered email address to securely download your issued Offer Letter PDF."
      />
    </div>
  );
}
