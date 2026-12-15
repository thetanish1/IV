"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  User,
  Mail,
  Phone,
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
  Globe,
  Code2,
  Link2,
  ShieldCheck,
  Briefcase,
} from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { FadeIn } from "@/components/animations/FadeIn";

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

const DURATION_OPTIONS = ["1 Month", "2 Months", "3 Months"] as const;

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
  embedded?: boolean;
}

export default function StudentInternshipApplyForm({
  initialRole,
  embedded = false,
}: StudentInternshipApplyFormProps) {
  const resumeInputRef = useRef<HTMLInputElement>(null);
  const initialMatch = resolveInitialDomain(initialRole);

  const [formData, setFormData] = useState({
    full_name: "",
    email: "",
    phone: "",
    college: "",
    degree: "",
    year_of_study: "3rd Year",
    role_preference: initialMatch.domain,
    custom_domain: initialMatch.custom,
    duration: "2 Months",
    skills: "",
    resume_filename: "",
    resume_original_name: "",
    linkedin_url: "",
    github_url: "",
    portfolio_url: "",
  });

  const [declarationAccepted, setDeclarationAccepted] = useState(false);
  const [uploadingResume, setUploadingResume] = useState(false);
  const [resumeError, setResumeError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [submittedInfo, setSubmittedInfo] = useState<{
    full_name: string;
    email: string;
    college: string;
    role_preference: string;
    duration: string;
  } | null>(null);

  const apiBase = (
    process.env.NEXT_PUBLIC_API_URL ||
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    "http://localhost:8000/api"
  ).replace(/\/$/, "");

  useEffect(() => {
    if (initialRole) {
      const matched = resolveInitialDomain(initialRole);
      setFormData((prev) => ({
        ...prev,
        role_preference: matched.domain,
        custom_domain: matched.custom,
      }));
    }
  }, [initialRole]);

  useEffect(() => {
    const savedEmail = typeof window !== "undefined" ? localStorage.getItem("user_email") : null;
    const savedName = typeof window !== "undefined" ? localStorage.getItem("user_name") : null;
    if (savedEmail) {
      setFormData((prev) => ({
        ...prev,
        email: prev.email || savedEmail,
        full_name: prev.full_name || savedName || "",
      }));
    }
  }, []);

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

      const res = await fetch(`${apiBase}/applications/upload-resume`, {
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

    const resolvedDomain =
      formData.role_preference === "Other"
        ? formData.custom_domain.trim()
        : formData.role_preference.trim();

    if (!resolvedDomain) {
      setErrorMsg("Please select your preferred Internship Track / Domain.");
      return;
    }
    if (!formData.skills.trim()) {
      setErrorMsg("Please enter your key technical skills.");
      return;
    }
    if (!formData.resume_filename) {
      setErrorMsg("Please upload your Resume (PDF, DOC, or DOCX) before applying.");
      return;
    }
    if (!declarationAccepted) {
      setErrorMsg("Please confirm the accuracy declaration before submitting.");
      return;
    }

    setSubmitting(true);
    try {
      const cleanEmail = formData.email.trim().toLowerCase();
      const skillsArray = formData.skills
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const savedUserEmail =
        (typeof window !== "undefined" && localStorage.getItem("user_email")) || cleanEmail;

      await apiRequest("/applications", {
        method: "POST",
        body: JSON.stringify({
          google_email: savedUserEmail,
          full_name: formData.full_name.trim(),
          email: cleanEmail,
          phone: formData.phone.trim(),
          college: formData.college.trim(),
          degree: formData.degree.trim(),
          year_of_study: formData.year_of_study,
          skills: skillsArray.length > 0 ? skillsArray : [resolvedDomain],
          duration: formData.duration,
          role_preference: resolvedDomain,
          linkedin_url: formData.linkedin_url.trim() || undefined,
          github_url: formData.github_url.trim() || undefined,
          portfolio_url: formData.portfolio_url.trim() || undefined,
          resume_filename: formData.resume_filename,
        }),
      });

      const summary = {
        full_name: formData.full_name.trim(),
        email: cleanEmail,
        college: formData.college.trim(),
        role_preference: resolvedDomain,
        duration: formData.duration,
      };
      if (typeof window !== "undefined") {
        localStorage.setItem(
          "internship_application_submitted",
          JSON.stringify({
            ...summary,
            submitted_at: new Date().toISOString(),
            status: "pending",
          })
        );
      }
      setSubmittedInfo(summary);
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to submit internship application. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className={
        embedded
          ? "max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8"
          : "max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-8"
      }
    >
      {/* Header */}
      <FadeIn direction="up">
        <div className="text-center space-y-3">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-brand-500/10 border border-brand-500/30 text-brand-400 text-xs font-bold uppercase tracking-wider">
            <Briefcase className="w-4 h-4" />
            Free Virtual Internship Application
          </div>

          <h2 className="text-3xl sm:text-5xl font-extrabold text-white tracking-tight">
            Student Internship <span className="gradient-text">Apply Form</span>
          </h2>

          <p className="text-sm sm:text-base text-ink-400 max-w-2xl mx-auto leading-relaxed">
            Share your basic academic and skill details along with your resume to apply.
            Once reviewed and approved, your official Offer Letter is issued and sent directly by our HR Admin team.
          </p>
        </div>
      </FadeIn>

      {/* Confirmation Card */}
      {submittedInfo && (
        <FadeIn direction="up">
          <div className="glass-card border-2 border-emerald-500/50 bg-emerald-950/20 p-6 sm:p-8 rounded-2xl space-y-5 shadow-2xl">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <div className="space-y-1">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                  Internship Application Submitted Successfully
                </span>
                <h3 className="text-2xl font-extrabold text-white">
                  Thank you, {submittedInfo.full_name}!
                </h3>
                <p className="text-xs text-ink-300 leading-relaxed">
                  A confirmation email has been sent to{" "}
                  <span className="font-mono text-white">{submittedInfo.email}</span>.
                  Our admin team will review your profile for{" "}
                  <strong className="text-white">{submittedInfo.role_preference}</strong> (
                  {submittedInfo.duration}) and send your official Offer Letter directly from the Admin Console once approved.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-emerald-500/20">
              <button
                type="button"
                onClick={() => setSubmittedInfo(null)}
                className="px-4 py-2 text-xs font-bold bg-ink-900 hover:bg-ink-800 text-ink-200 border border-ink-700 rounded-lg transition"
              >
                Submit Another Application
              </button>
              <Link
                href="/portal"
                className="px-5 py-2.5 text-xs font-bold bg-brand-600 hover:bg-brand-500 text-white rounded-lg flex items-center gap-1.5 transition"
              >
                Open Student Portal <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </FadeIn>
      )}

      {/* Student Basic Application Form */}
      {!submittedInfo && (
        <FadeIn delay={0.05} direction="up">
          <form
            onSubmit={handleSubmit}
            className="bg-ink-950 border border-ink-800 rounded-2xl p-6 sm:p-10 space-y-8 shadow-2xl"
          >
            {errorMsg && (
              <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-sm font-medium flex items-center gap-2.5">
                <AlertCircle className="w-5 h-5 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* 1. Student Personal & Academic Details */}
            <div className="space-y-5">
              <h3 className="text-sm font-bold uppercase tracking-wider text-brand-400 border-b border-ink-800 pb-2.5 flex items-center gap-2">
                <User className="w-4 h-4" /> 1. Student Basic Details
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="space-y-1.5">
                  <label className="text-xs text-ink-300 font-medium flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-brand-400" /> Full Name *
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
                    <Building2 className="w-3.5 h-3.5 text-brand-400" /> College / University Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Pune Institute of Computer Technology"
                    value={formData.college}
                    onChange={(e) => setFormData({ ...formData, college: e.target.value })}
                    className="w-full bg-ink-900 border border-ink-700 rounded-lg px-4 py-2.5 text-sm text-white placeholder-ink-500 focus:outline-none focus:border-brand-500 transition"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs text-ink-300 font-medium flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5 text-brand-400" /> Degree &amp; Branch *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. B.Tech Computer Science & Engineering"
                    value={formData.degree}
                    onChange={(e) => setFormData({ ...formData, degree: e.target.value })}
                    className="w-full bg-ink-900 border border-ink-700 rounded-lg px-4 py-2.5 text-sm text-white placeholder-ink-500 focus:outline-none focus:border-brand-500 transition"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs text-ink-300 font-medium flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-brand-400" /> Year of Study *
                  </label>
                  <select
                    value={formData.year_of_study}
                    onChange={(e) => setFormData({ ...formData, year_of_study: e.target.value })}
                    className="w-full bg-ink-900 border border-ink-700 rounded-lg px-4 py-2.5 text-sm text-white focus:outline-none focus:border-brand-500 transition cursor-pointer"
                  >
                    <option value="1st Year">1st Year</option>
                    <option value="2nd Year">2nd Year</option>
                    <option value="3rd Year">3rd Year</option>
                    <option value="4th Year">4th Year</option>
                    <option value="Final Year">Final Year</option>
                    <option value="Graduated">Graduated</option>
                  </select>
                </div>
              </div>
            </div>

            {/* 2. Internship Track & Skills */}
            <div className="space-y-5 pt-6 border-t border-ink-800/80">
              <h3 className="text-sm font-bold uppercase tracking-wider text-brand-400 border-b border-ink-800 pb-2.5 flex items-center gap-2">
                <GraduationCap className="w-4 h-4" /> 2. Track &amp; Technical Skills
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="space-y-1.5">
                  <label className="text-xs text-ink-300 font-medium flex items-center gap-1.5">
                    <Code2 className="w-3.5 h-3.5 text-brand-400" /> Preferred Internship Domain *
                  </label>
                  <select
                    required
                    value={formData.role_preference}
                    onChange={(e) => setFormData({ ...formData, role_preference: e.target.value })}
                    className="w-full bg-ink-900 border border-ink-700 rounded-lg px-4 py-2.5 text-sm text-white focus:outline-none focus:border-brand-500 transition cursor-pointer"
                  >
                    <option value="" disabled>Select your internship track...</option>
                    {DOMAIN_OPTIONS.map((dom) => (
                      <option key={dom} value={dom}>{dom}</option>
                    ))}
                  </select>
                </div>

                {formData.role_preference === "Other" ? (
                  <div className="space-y-1.5">
                    <label className="text-xs text-ink-300 font-medium">Specify Domain / Track *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Embedded Systems / Blockchain"
                      value={formData.custom_domain}
                      onChange={(e) => setFormData({ ...formData, custom_domain: e.target.value })}
                      className="w-full bg-ink-900 border border-ink-700 rounded-lg px-4 py-2.5 text-sm text-white placeholder-ink-500 focus:outline-none focus:border-brand-500 transition"
                    />
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <label className="text-xs text-ink-300 font-medium">Key Technical Skills *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. React, Python, SQL, Git"
                      value={formData.skills}
                      onChange={(e) => setFormData({ ...formData, skills: e.target.value })}
                      className="w-full bg-ink-900 border border-ink-700 rounded-lg px-4 py-2.5 text-sm text-white placeholder-ink-500 focus:outline-none focus:border-brand-500 transition"
                    />
                  </div>
                )}

                {formData.role_preference === "Other" && (
                  <div className="space-y-1.5 md:col-span-2">
                    <label className="text-xs text-ink-300 font-medium">Key Technical Skills *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. React, Python, SQL, Git"
                      value={formData.skills}
                      onChange={(e) => setFormData({ ...formData, skills: e.target.value })}
                      className="w-full bg-ink-900 border border-ink-700 rounded-lg px-4 py-2.5 text-sm text-white placeholder-ink-500 focus:outline-none focus:border-brand-500 transition"
                    />
                  </div>
                )}

                <div className="space-y-2 md:col-span-2">
                  <label className="text-xs text-ink-300 font-medium flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-brand-400" /> Preferred Duration *
                  </label>
                  <div className="grid grid-cols-3 gap-3">
                    {DURATION_OPTIONS.map((dur) => (
                      <button
                        key={dur}
                        type="button"
                        onClick={() => setFormData({ ...formData, duration: dur })}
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
              </div>
            </div>

            {/* 3. Resume & Profiles */}
            <div className="space-y-5 pt-6 border-t border-ink-800/80">
              <h3 className="text-sm font-bold uppercase tracking-wider text-brand-400 border-b border-ink-800 pb-2.5 flex items-center gap-2">
                <UploadCloud className="w-4 h-4" /> 3. Resume &amp; Links
              </h3>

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
                    title="Remove resume"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div
                  onClick={() => resumeInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition ${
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
                    <div className="space-y-2 flex flex-col items-center">
                      <Loader2 className="w-7 h-7 animate-spin text-brand-400" />
                      <p className="text-sm font-semibold text-white">Uploading resume...</p>
                    </div>
                  ) : (
                    <div className="space-y-2 flex flex-col items-center">
                      <div className="w-11 h-11 rounded-full bg-ink-800 border border-ink-700 text-brand-400 flex items-center justify-center">
                        <UploadCloud className="w-5 h-5" />
                      </div>
                      <p className="text-sm font-bold text-white">Upload Resume (PDF / DOC / DOCX) *</p>
                      <p className="text-xs text-ink-400">Max file size: 10MB</p>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs text-ink-300 font-medium flex items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5 text-brand-400" /> LinkedIn (Optional)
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
                    <Code2 className="w-3.5 h-3.5 text-brand-400" /> GitHub (Optional)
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
                    <Globe className="w-3.5 h-3.5 text-brand-400" /> Portfolio (Optional)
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
            </div>

            {/* 4. Declaration & Submit */}
            <div className="space-y-5 pt-4 border-t border-ink-800/80">
              <label className="flex items-start gap-3 cursor-pointer p-4 rounded-xl bg-ink-900/80 border border-ink-800 hover:border-brand-500/50 transition">
                <input
                  type="checkbox"
                  checked={declarationAccepted}
                  onChange={(e) => setDeclarationAccepted(e.target.checked)}
                  required
                  className="mt-0.5 w-4 h-4 rounded border-ink-700 text-brand-600 focus:ring-brand-500 bg-ink-950 cursor-pointer shrink-0"
                />
                <span className="text-xs text-ink-300 leading-relaxed">
                  I confirm that all details and the uploaded resume are accurate. My official Offer Letter
                  will be reviewed and issued solely by InternVision Tech administrators upon selection.
                </span>
              </label>

              <button
                type="submit"
                disabled={submitting || uploadingResume}
                className="w-full py-4 font-black text-sm sm:text-base uppercase tracking-wider bg-brand-600 hover:bg-brand-500 text-white rounded-xl flex items-center justify-center gap-3 transition shadow-[6px_6px_0px_#ffffff] disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" /> Submitting Application...
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-5 h-5" /> Apply for Internship <ArrowRight className="w-5 h-5" />
                  </>
                )}
              </button>
            </div>
          </form>
        </FadeIn>
      )}
    </div>
  );
}
