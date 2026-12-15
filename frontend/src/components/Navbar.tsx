"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useState, useEffect, useRef } from "react";
import { Sparkles, BookOpen, GraduationCap, Phone, Shield, ShieldCheck, Menu, X, Home, Briefcase, User, LogOut, LogIn, Video, Trophy, ChevronDown, Building2, MapPin, Mail, Info, ArrowRight, Globe, FileBadge2 } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import UserAuthModal from "@/components/UserAuthModal";
import { apiRequest } from "@/lib/api-client";

export default function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isContactDropdownOpen, setIsContactDropdownOpen] = useState(false);
  const contactDropdownRef = useRef<HTMLDivElement | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [userName, setUserName] = useState<string | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);

  const [settings, setSettings] = useState<{ show_courses: boolean; show_careers: boolean; show_sessions: boolean }>({
    show_courses: false,
    show_careers: false,
    show_sessions: true,
  });

  const fetchSettings = async () => {
    if (typeof window !== "undefined") {
      const cachedCourses = localStorage.getItem("show_courses");
      const cachedCareers = localStorage.getItem("show_careers");
      const cachedSessions = localStorage.getItem("show_sessions");
      if (cachedCourses !== null || cachedCareers !== null || cachedSessions !== null) {
        setSettings({
          show_courses: cachedCourses === "true",
          show_careers: cachedCareers === "true",
          show_sessions: cachedSessions !== "false",
        });
      }
    }
    try {
      const data = await apiRequest<{
        show_courses?: boolean | string;
        show_careers?: boolean | string;
        show_sessions?: boolean | string;
      }>(
        `/settings?_t=${Date.now()}`
      );
      if (data) {
        const cVal = data.show_courses === true || data.show_courses === "true";
        const carVal = data.show_careers === true || data.show_careers === "true";
        const sVal = data.show_sessions !== false && data.show_sessions !== "false";
        setSettings({
          show_courses: cVal,
          show_careers: carVal,
          show_sessions: sVal,
        });
        if (typeof window !== "undefined") {
          try {
            localStorage.setItem("show_courses", String(cVal));
            localStorage.setItem("show_careers", String(carVal));
            localStorage.setItem("show_sessions", String(sVal));
          } catch {}
        }
      }
    } catch {
      // fallback defaults
    }
  };

  useEffect(() => {
    fetchSettings();
    const handleSettingsEvent = (e: any) => {
      if (e?.detail) {
        setSettings((prev) => ({
          show_courses: typeof e.detail.show_courses !== "undefined" ? Boolean(e.detail.show_courses) : prev.show_courses,
          show_careers: typeof e.detail.show_careers !== "undefined" ? Boolean(e.detail.show_careers) : prev.show_careers,
          show_sessions: typeof e.detail.show_sessions !== "undefined" ? Boolean(e.detail.show_sessions) : prev.show_sessions,
        }));
      } else {
        fetchSettings();
      }
    };
    window.addEventListener("site-settings-changed", handleSettingsEvent);
    window.addEventListener("storage", fetchSettings);
    return () => {
      window.removeEventListener("site-settings-changed", handleSettingsEvent);
      window.removeEventListener("storage", fetchSettings);
    };
  }, [pathname]);

  const checkAuth = () => {
    // Check for Admin authentication
    const adminToken = localStorage.getItem("token") || localStorage.getItem("admin_token");
    const adminEmail = localStorage.getItem("admin_email") || "";
    
    let isUserAdmin = false;
    if (adminToken) {
      try {
        const parts = adminToken.split(".");
        if (parts.length === 3) {
          const payload = JSON.parse(atob(parts[1]));
          if (payload.role === "admin" || payload.role === "super_admin" || adminEmail) {
            isUserAdmin = true;
          }
        } else if (adminEmail) {
          isUserAdmin = true;
        }
      } catch {
        if (adminEmail) isUserAdmin = true;
      }
    }
    setIsAdmin(isUserAdmin);

    // Check for Public User authentication
    const publicUserEmail = localStorage.getItem("user_email");
    const publicUserName = localStorage.getItem("user_name");
    setUserEmail(publicUserEmail);
    setUserName(publicUserName);
  };

  useEffect(() => {
    checkAuth();
    // Listen for custom login/logout events across tabs and modals
    window.addEventListener("storage", checkAuth);
    window.addEventListener("user-auth-change", checkAuth);

    return () => {
      window.removeEventListener("storage", checkAuth);
      window.removeEventListener("user-auth-change", checkAuth);
    };
  }, []);

  // 30-Second Automatic Login Popup if not logged in (strictly disabled on all /admin routes)
  useEffect(() => {
    if (pathname.startsWith("/admin")) {
      setShowAuthModal(false);
      return;
    }

    const timer = setTimeout(() => {
      if (pathname.startsWith("/admin")) return;
      const token = localStorage.getItem("user_token");
      const email = localStorage.getItem("user_email");
      const dismissed = sessionStorage.getItem("auth_popup_dismissed");
      if (!token && !email && !dismissed) {
        setShowAuthModal(true);
      }
    }, 30000);

    return () => clearTimeout(timer);
  }, [pathname]);

  useEffect(() => {
    // Ensure scrolling is always enabled and any lingering payment gateway backdrop is cleaned up on route change
    document.body.style.overflow = "";
    document.documentElement.style.overflow = "";
    document.querySelectorAll(".razorpay-container, [id^='cf-checkout'], [id*='cashfree']").forEach((el) => el.remove());
    if (pathname.startsWith("/admin")) {
      setShowAuthModal(false);
    }
    checkAuth();
  }, [pathname]);

  const handleUserLogout = () => {
    localStorage.removeItem("user_token");
    localStorage.removeItem("user_email");
    localStorage.removeItem("user_name");
    localStorage.removeItem("user_picture");
    setUserEmail(null);
    setUserName(null);
    window.dispatchEvent(new Event("user-auth-change"));
    router.refresh();
  };

  const handleCloseAuthModal = () => {
    sessionStorage.setItem("auth_popup_dismissed", "true");
    setShowAuthModal(false);
  };

  const isActive = (path: string) => pathname === path;

  return (
    <>
      {!pathname.startsWith("/admin") && (
        <UserAuthModal
          isOpen={showAuthModal}
          onClose={handleCloseAuthModal}
          title="Sign In to InternVision Tech"
          subtitle="Sign in with Google or Email & Password to apply for Virtual Internships & access your student task portal."
          onSuccess={(userData) => {
            setUserEmail(userData.user_email);
            setUserName(userData.user_name);
            setShowAuthModal(false);
            if (pathname === "/" || pathname === "/apply") {
              router.push("/portal");
            }
          }}
        />
      )}

      <motion.header
        initial={{ y: -100 }}
        animate={{ y: 0 }}
        transition={{ duration: 0.5, ease: "easeOut" }}
        className="sticky top-0 z-50 glass-card border-b border-ink-800"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5 font-bold text-xl tracking-tight group">
            <div className="relative flex items-center justify-center shrink-0">
              <Image
                src="/logo.png"
                alt="InternVision Tech Logo"
                width={36}
                height={36}
                className="h-8 w-8 object-contain drop-shadow-md group-hover:scale-105 transition-transform duration-200"
                priority
              />
            </div>
            <span className="text-white tracking-wide text-lg sm:text-xl font-bold flex items-center gap-1.5">
              InternVision <span className="text-brand-400">Tech</span>
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            <Link
              href="/"
              className={`flex items-center gap-1.5 transition-colors ${
                isActive("/") ? "text-brand-400 font-semibold" : "text-ink-300 hover:text-white"
              }`}
            >
              <Home className="w-4 h-4" />
              Home
            </Link>

            <Link
              href="/apply"
              className={`flex items-center gap-1.5 transition-colors ${
                isActive("/apply") ? "text-brand-400 font-semibold" : "text-ink-300 hover:text-white"
              }`}
            >
              <GraduationCap className="w-4 h-4" />
              Internships
            </Link>

            <Link
              href="/offer-letter"
              className={`flex items-center gap-1.5 transition-colors ${
                isActive("/offer-letter") ? "text-brand-400 font-semibold" : "text-ink-300 hover:text-white"
              }`}
            >
              <FileBadge2 className="w-4 h-4 text-brand-400" />
              Offer Letter
            </Link>

            {settings.show_sessions && (
              <Link
                href="/sessions"
                className={`flex items-center gap-1.5 transition-colors ${
                  isActive("/sessions") ? "text-brand-400 font-semibold" : "text-ink-300 hover:text-white"
                }`}
              >
                <Video className="w-4 h-4 text-brand-400" />
                <span>Book Session</span>
              </Link>
            )}

            {/* Student Portal Link (Prominent when logged in) */}
            {userEmail && (
              <Link
                href="/portal"
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded transition-colors ${
                  isActive("/portal")
                    ? "bg-brand-500/20 text-brand-300 font-bold border border-brand-500/40"
                    : "text-brand-400 hover:text-brand-300 font-semibold"
                }`}
              >
                <Sparkles className="w-4 h-4 text-brand-400" />
                My Portal
              </Link>
            )}

            {/* Courses link shown ONLY if enabled in site_settings */}
            {settings.show_courses && (
              <Link
                href="/courses"
                className={`flex items-center gap-1.5 transition-colors ${
                  isActive("/courses") ? "text-brand-400 font-semibold" : "text-ink-300 hover:text-white"
                }`}
              >
                <BookOpen className="w-4 h-4" />
                Courses
              </Link>
            )}

            {/* Careers link shown ONLY if enabled in site_settings */}
            {settings.show_careers && (
              <Link
                href="/careers"
                className={`flex items-center gap-1.5 transition-colors ${
                  isActive("/careers") ? "text-brand-400 font-semibold" : "text-ink-300 hover:text-white"
                }`}
              >
                <Briefcase className="w-4 h-4" />
                Careers
              </Link>
            )}

            <Link
              href="/verify-certificate"
              className={`flex items-center gap-1.5 transition-colors ${
                isActive("/verify-certificate") ? "text-brand-400 font-semibold" : "text-ink-300 hover:text-white"
              }`}
            >
              <ShieldCheck className="w-4 h-4 text-brand-400" />
              Verify Certificate
            </Link>

            {/* Contact & About Us Dropdown */}
            <div
              className="relative"
              ref={contactDropdownRef}
              onMouseEnter={() => setIsContactDropdownOpen(true)}
              onMouseLeave={() => setIsContactDropdownOpen(false)}
            >
              <button
                type="button"
                onClick={() => setIsContactDropdownOpen((prev) => !prev)}
                className={`flex items-center gap-1.5 py-1.5 transition-colors cursor-pointer ${
                  isActive("/contact") || isActive("/about")
                    ? "text-brand-400 font-semibold"
                    : "text-ink-300 hover:text-white"
                }`}
              >
                <Phone className="w-4 h-4" />
                <span>Contact</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-200 ${
                    isContactDropdownOpen ? "rotate-180 text-brand-400" : "text-ink-400"
                  }`}
                />
              </button>

              <AnimatePresence>
                {isContactDropdownOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 8, scale: 0.96 }}
                    transition={{ duration: 0.15 }}
                    className="absolute right-0 top-full mt-1.5 w-80 rounded-2xl bg-ink-950/95 border border-ink-800 shadow-2xl p-2.5 backdrop-blur-xl z-50 space-y-1.5"
                  >
                    {/* Item 1: About Us */}
                    <Link
                      href="/about"
                      onClick={() => setIsContactDropdownOpen(false)}
                      className="flex items-start gap-3 p-2.5 rounded-xl hover:bg-ink-900 transition group border border-transparent hover:border-brand-500/30"
                    >
                      <div className="w-9 h-9 rounded-lg bg-brand-500/20 text-brand-400 flex items-center justify-center shrink-0 mt-0.5 group-hover:scale-105 transition-transform">
                        <Building2 className="w-4 h-4" />
                      </div>
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-white group-hover:text-brand-300 transition-colors">
                            About Us
                          </span>
                          <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-brand-500/20 text-brand-300 border border-brand-500/30">
                            Est. 2025
                          </span>
                        </div>
                        <p className="text-[11px] text-ink-400 leading-tight">
                          Child company of InternVision. Task sprints & client tech.
                        </p>
                      </div>
                    </Link>

                    {/* Item 2: Contact Support Desk */}
                    <Link
                      href="/contact"
                      onClick={() => setIsContactDropdownOpen(false)}
                      className="flex items-start gap-3 p-2.5 rounded-xl hover:bg-ink-900 transition group border border-transparent hover:border-emerald-500/30"
                    >
                      <div className="w-9 h-9 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0 mt-0.5 group-hover:scale-105 transition-transform">
                        <Mail className="w-4 h-4" />
                      </div>
                      <div className="space-y-0.5">
                        <span className="text-xs font-bold text-white group-hover:text-emerald-300 transition-colors block">
                          Contact & Support Desk
                        </span>
                        <p className="text-[11px] text-ink-400 leading-tight">
                          Student queries, HR email & inquiries form.
                        </p>
                      </div>
                    </Link>

                    {/* Dropdown Footer */}
                    <div className="pt-2 px-2 border-t border-ink-900 flex items-center justify-between text-[10px] text-ink-500">
                      <span className="flex items-center gap-1">
                        <Globe className="w-3 h-3 text-brand-400" />
                        Virtual Engineering Platform
                      </span>
                      <span className="text-emerald-400 font-semibold">100% Online</span>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </nav>

          <div className="hidden md:flex items-center gap-3">
            {/* Admin Portal is visible when logged in as admin */}
            {isAdmin && (
              <Link
                href="/admin/dashboard"
                className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-brand-600/20 hover:bg-brand-600/30 text-brand-400 border border-brand-500/40 transition rounded shadow-sm"
                title="Admin Dashboard Portal"
              >
                <Shield className="w-3.5 h-3.5 text-brand-400" />
                Admin Portal
              </Link>
            )}

            {/* User status badge or Login */}
            {userEmail ? (
              <div className="flex items-center gap-2">
                <Link
                  href="/portal"
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-ink-900 hover:bg-ink-800 border border-ink-700 text-ink-300 hover:text-white text-xs font-medium transition rounded"
                  title="View Student Portal"
                >
                  <User className="w-3.5 h-3.5 text-brand-400" />
                  <span className="max-w-[120px] truncate">{userName || userEmail.split("@")[0]}</span>
                </Link>
                <button
                  onClick={handleUserLogout}
                  title="Sign Out"
                  className="p-1.5 bg-ink-900 hover:bg-ink-800 text-ink-400 hover:text-white border border-ink-700 transition rounded"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowAuthModal(true)}
                className="flex items-center gap-2 px-5 py-2 text-sm font-bold uppercase tracking-wider bg-brand-600 hover:bg-brand-500 text-white transition hover:-translate-y-0.5 shadow-[2px_2px_0px_#ffffff]"
              >
                <LogIn className="w-4 h-4" />
                Login
              </button>
            )}
          </div>

          {/* Mobile Menu Toggle */}
          <button
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            className="md:hidden p-2 text-ink-300 hover:text-white transition"
            aria-label="Toggle mobile menu"
          >
            {isMobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>

        {/* Mobile Menu Dropdown */}
        <AnimatePresence>
          {isMobileMenuOpen && (
            <motion.div
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              transition={{ duration: 0.2 }}
              className="md:hidden absolute top-16 left-0 w-full bg-ink-950 border-b border-ink-800 shadow-2xl p-4 flex flex-col gap-3"
            >
              <Link
                href="/"
                onClick={() => setIsMobileMenuOpen(false)}
                className={`px-4 py-3 border border-ink-800 transition-colors ${
                  isActive("/")
                    ? "bg-brand-500/10 text-brand-400 font-semibold border-brand-500/20"
                    : "bg-ink-900 text-ink-300 hover:text-white"
                }`}
              >
                Home
              </Link>
              <Link
                href="/apply"
                onClick={() => setIsMobileMenuOpen(false)}
                className={`flex items-center gap-2 px-4 py-3 border border-ink-800 transition-colors ${
                  isActive("/apply")
                    ? "bg-brand-500/10 text-brand-400 font-semibold border-brand-500/20"
                    : "bg-ink-900 text-ink-300 hover:text-white"
                }`}
              >
                <GraduationCap className="w-4 h-4" />
                Internships
              </Link>

              <Link
                href="/offer-letter"
                onClick={() => setIsMobileMenuOpen(false)}
                className={`flex items-center gap-2 px-4 py-3 border border-ink-800 transition-colors ${
                  isActive("/offer-letter")
                    ? "bg-brand-500/10 text-brand-400 font-semibold border-brand-500/20"
                    : "bg-ink-900 text-ink-300 hover:text-white"
                }`}
              >
                <FileBadge2 className="w-4 h-4 text-brand-400" />
                Offer Letter Form
              </Link>

              {settings.show_sessions && (
                <Link
                  href="/sessions"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className={`flex items-center gap-2 px-4 py-3 border border-ink-800 transition-colors ${
                    isActive("/sessions")
                      ? "bg-brand-500/10 text-brand-400 font-semibold border-brand-500/20"
                      : "bg-ink-900 text-ink-300 hover:text-white"
                  }`}
                >
                  <Video className="w-4 h-4 text-brand-400" />
                  <span>Book Session</span>
                </Link>
              )}

              {userEmail && (
                <Link
                  href="/portal"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className={`flex items-center gap-2 px-4 py-3 border border-ink-800 transition-colors ${
                    isActive("/portal")
                      ? "bg-brand-500/20 text-brand-300 font-bold border-brand-500/40"
                      : "bg-ink-900 text-brand-400 font-semibold hover:text-brand-300"
                  }`}
                >
                  <Sparkles className="w-4 h-4 text-brand-400" />
                  My Internship Portal
                </Link>
              )}

              {settings.show_courses && (
                <Link
                  href="/courses"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className={`flex items-center gap-2 px-4 py-3 border border-ink-800 transition-colors ${
                    isActive("/courses")
                      ? "bg-brand-500/10 text-brand-400 font-semibold border-brand-500/20"
                      : "bg-ink-900 text-ink-300 hover:text-white"
                  }`}
                >
                  <BookOpen className="w-4 h-4" />
                  Courses
                </Link>
              )}

              {settings.show_careers && (
                <Link
                  href="/careers"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className={`flex items-center gap-2 px-4 py-3 border border-ink-800 transition-colors ${
                    isActive("/careers")
                      ? "bg-brand-500/10 text-brand-400 font-semibold border-brand-500/20"
                      : "bg-ink-900 text-ink-300 hover:text-white"
                  }`}
                >
                  <Briefcase className="w-4 h-4" />
                  Careers
                </Link>
              )}
              <Link
                href="/verify-certificate"
                onClick={() => setIsMobileMenuOpen(false)}
                className={`flex items-center gap-2 px-4 py-3 border border-ink-800 transition-colors ${
                  isActive("/verify-certificate")
                    ? "bg-brand-500/10 text-brand-400 font-semibold border-brand-500/20"
                    : "bg-ink-900 text-ink-300 hover:text-white"
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                Verify Certificate
              </Link>
              <Link
                href="/about"
                onClick={() => setIsMobileMenuOpen(false)}
                className={`flex items-center gap-2 px-4 py-3 border border-ink-800 transition-colors ${
                  isActive("/about")
                    ? "bg-brand-500/10 text-brand-400 font-semibold border-brand-500/20"
                    : "bg-ink-900 text-ink-300 hover:text-white"
                }`}
              >
                <Building2 className="w-4 h-4 text-brand-400" />
                <span>About Us (Est. 2025)</span>
              </Link>
              <Link
                href="/contact"
                onClick={() => setIsMobileMenuOpen(false)}
                className={`flex items-center gap-2 px-4 py-3 border border-ink-800 transition-colors ${
                  isActive("/contact")
                    ? "bg-brand-500/10 text-brand-400 font-semibold border-brand-500/20"
                    : "bg-ink-900 text-ink-300 hover:text-white"
                }`}
              >
                <Phone className="w-4 h-4" />
                <span>Contact & Support</span>
              </Link>

              <div className="grid grid-cols-1 gap-3 pt-1">
                {/* Admin dashboard link on mobile for authenticated administrators */}
                {isAdmin && (
                  <Link
                    href="/admin/dashboard"
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="flex items-center justify-center gap-1.5 px-3.5 py-3 text-sm font-semibold bg-brand-600/20 text-brand-400 border border-brand-500/40 transition"
                  >
                    <Shield className="w-4 h-4 text-brand-400" />
                    Admin Dashboard
                  </Link>
                )}
                {userEmail ? (
                  <button
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      handleUserLogout();
                    }}
                    className="px-4 py-3 flex items-center justify-center gap-2 text-sm font-semibold bg-ink-900 text-ink-300 hover:text-white border border-ink-800 transition"
                  >
                    <LogOut className="w-4 h-4" />
                    Sign Out ({userName || userEmail.split("@")[0]})
                  </button>
                ) : (
                  <button
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      setShowAuthModal(true);
                    }}
                    className="px-4 py-3 flex items-center justify-center gap-2 text-sm font-bold uppercase bg-brand-600 text-white transition"
                  >
                    <LogIn className="w-4 h-4" />
                    Login / Apply
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.header>
    </>
  );
}


