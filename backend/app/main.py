import logging
import re
from datetime import datetime, timezone
from contextlib import asynccontextmanager
from fastapi import FastAPI, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from sqlalchemy import text
from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)

from app.core.config import settings
from app.core.automation import automation_scheduler
from app.core.cache import response_cache
from app.core.middleware import LoggingAndRequestIDMiddleware
from app.core.security_middleware import SecurityHeadersAndRateLimitMiddleware
from app.core.system_router import router as system_router
from app.auth.models import Admin
from app.auth.user_models import SiteUser  # ensures site_users table is created

from app.shared.security import get_password_hash
from app.shared.database import Base, engine, get_db, SessionLocal
from app.shared.dependencies import get_current_admin
from app.auth.router import router as auth_router
from app.courses.router import router as courses_router
from app.internship.router import router as internship_router
from app.internship.admin_router import router as internship_admin_router
from app.internship.portal_router import router as portal_router
from app.payments.router import router as payments_router
from app.dashboard.router import router as dashboard_router
from app.export.router import router as export_router
from app.certificates.router import router as certificates_router
from app.mailer.router import router as mailer_router
from app.sessions.router import router as sessions_router
from app.certificates.models import Certificate
from app.mailer.models import SentEmail
from app.sessions.models import LiveSession, SessionBooking
from app.best_interns.models import BestIntern
from app.best_interns.router import router as best_interns_router
from app.shared.contact_models import ContactQuery
from app.shared.contact_router import router as contact_router
from app.shared.settings_router import router as settings_router
from app.offer_letters.models import OfferLetterRequest, OfferLetterSequence
from app.offer_letters.migrations import run_offer_letter_migrations
from app.offer_letters.router import router as offer_letters_router
from app.offer_letters.generator_router import router as offer_letter_generator_router
from fastapi.staticfiles import StaticFiles
import os

Base.metadata.create_all(bind=engine)
run_offer_letter_migrations(engine)

@asynccontextmanager
async def lifespan(app: FastAPI):
    db = SessionLocal()
    try:
        # Check / add missing IAM columns to admins table for existing SQLite/Postgres DBs
        for col_def in [
            "ALTER TABLE admins ADD COLUMN role VARCHAR(50) DEFAULT 'super_admin'",
            "ALTER TABLE admins ADD COLUMN permissions JSON DEFAULT '[]'",
            "ALTER TABLE admins ADD COLUMN created_by VARCHAR(255)",
            "ALTER TABLE payments ADD COLUMN gateway_name VARCHAR(50) DEFAULT 'cashfree'",
            "ALTER TABLE payments ADD COLUMN cf_order_id VARCHAR(255)",
            "ALTER TABLE payments ADD COLUMN cf_payment_id VARCHAR(255)",
            "ALTER TABLE payments ADD COLUMN payment_session_id VARCHAR(500)",
            "ALTER TABLE payments ALTER COLUMN razorpay_order_id DROP NOT NULL",
            "ALTER TABLE site_users ADD COLUMN welcome_email_sent BOOLEAN DEFAULT FALSE",
            "ALTER TABLE site_users ADD COLUMN login_count INTEGER DEFAULT 0",
        ]:
            try:
                db.execute(text(col_def))
                db.commit()
            except Exception:
                db.rollback()

        all_modules = [
            "overview", "applications", "submissions", "unlocks", "doubts",
            "users", "enrollments", "payments", "certificates", "contacts",
            "mailer", "settings"
        ]

        admins_to_seed = [
            ("admin@internvisiontech.me", "InternVision Super Admin"),
            ("admin@internvision.tech", "InternVision Super Admin"),
            ("internvisiontechhr@gmail.com", "InternVision HR & Super Admin"),
            ("hr@internvisiontech.me", "InternVision HR & Super Admin"),
            ("support@internvisiontech.me", "InternVision Support & Super Admin"),
            ("info@internvisiontech.me", "InternVision Info & Super Admin"),
            ("billing@internvisiontech.me", "InternVision Billing & Super Admin"),
            ("contact@internvisiontech.me", "InternVision Contact & Super Admin"),
        ]
        if settings.ADMIN_EMAIL:
            admins_to_seed.append((settings.ADMIN_EMAIL, "InternVision Super Admin"))

        from sqlalchemy import func
        for email, name in admins_to_seed:
            email_clean = email.strip().lower()
            admin = db.query(Admin).filter(func.lower(Admin.email) == email_clean).first()
            if not admin:
                new_admin = Admin(
                    email=email_clean,
                    hashed_password=get_password_hash("Admin@123456"),
                    full_name=name,
                    is_active=True,
                    role="super_admin",
                    permissions=all_modules,
                )
                db.add(new_admin)
            else:
                admin.is_active = True
                admin.role = "super_admin"
                admin.permissions = all_modules

        # Ensure all existing admins without role default to super_admin (preserving sub-admins)
        existing_admins = db.query(Admin).all()
        for a in existing_admins:
            if not getattr(a, "role", None):
                a.role = "super_admin"
            if getattr(a, "role", "") == "super_admin" and (not getattr(a, "permissions", None) or len(a.permissions) == 0):
                a.permissions = all_modules
        db.commit()

        # Update all existing courses to ₹1 (INR 1)
        try:
            db.execute(text("UPDATE courses SET price_inr = 1"))
            db.commit()
        except Exception:
            db.rollback()

        # Remove any previously seeded mock/personal records from best_interns table in database
        try:
            db.execute(text("DELETE FROM best_interns WHERE student_name IN ('Neha Mahule', 'Tanish Dewase', 'Aarav Sharma', 'Jay Doble', 'Paridhi Kshirsagar', 'Alice', 'Bob')"))
            db.commit()
        except Exception:
            db.rollback()

        # Seed all 7 standard bootcamps if not in database
        from app.courses.models import Course
        all_bootcamps = [
            Course(
                title="Full Stack Web Development Bootcamp",
                slug="full-stack-web-development",
                description="Master modern web development using Next.js 15, React 19, TypeScript, FastAPI, and PostgreSQL. Build production applications from scratch.",
                price_inr=1,
                duration="8 Weeks",
                level="Intermediate",
                technologies=["Next.js", "React", "TypeScript", "FastAPI", "PostgreSQL"],
                is_published=True
            ),
            Course(
                title="Data Science & AI Bootcamp",
                slug="data-science-ai",
                description="Master statistical modeling, Exploratory Data Analysis (EDA), machine learning pipelines, Scikit-Learn, deep learning with TensorFlow, and data visualization.",
                price_inr=1,
                duration="10 Weeks",
                level="Intermediate",
                technologies=["Python", "Pandas", "NumPy", "Scikit-Learn", "TensorFlow", "Tableau"],
                is_published=True
            ),
            Course(
                title="Java Programming & Core Engineering",
                slug="java-programming",
                description="Master Core Java 21, Object-Oriented Programming (OOP), Data Structures & Algorithms (DSA), multithreading, and enterprise Spring Boot microservices.",
                price_inr=1,
                duration="8 Weeks",
                level="Beginner",
                technologies=["Java 21", "Spring Boot", "OOP", "DSA", "Hibernate", "MySQL"],
                is_published=True
            ),
            Course(
                title="Android App Development Bootcamp",
                slug="android-app-development",
                description="Build high-performance native Android apps with Kotlin, declarative Jetpack Compose UI, MVVM architecture, Coroutines, Retrofit, and Firebase.",
                price_inr=1,
                duration="8 Weeks",
                level="Intermediate",
                technologies=["Kotlin", "Jetpack Compose", "Android Studio", "Coroutines", "Retrofit", "Firebase"],
                is_published=True
            ),
            Course(
                title="AI & Machine Learning Engineering",
                slug="ai-machine-learning-engineering",
                description="Deep dive into Neural Networks, LLMs, LangChain, RAG architecture, PyTorch, and fine-tuning open-source models for enterprise AI systems.",
                price_inr=1,
                duration="12 Weeks",
                level="Advanced",
                technologies=["Python", "PyTorch", "OpenAI API", "LangChain", "Vector DBs"],
                is_published=True
            ),
            Course(
                title="Cloud DevOps & Kubernetes Mastery",
                slug="cloud-devops-kubernetes-mastery",
                description="Architect high-availability infrastructure with Docker, Kubernetes, Terraform, AWS, and production CI/CD automation pipelines.",
                price_inr=1,
                duration="10 Weeks",
                level="Intermediate",
                technologies=["Docker", "Kubernetes", "AWS", "Terraform", "GitHub Actions"],
                is_published=True
            ),
            Course(
                title="Cyber Security & Ethical Hacking",
                slug="cyber-security-ethical-hacking",
                description="Understand network security, penetration testing, cryptography, web vulnerability assessment, and defensive security strategies.",
                price_inr=1,
                duration="8 Weeks",
                level="Beginner",
                technologies=["Linux", "Metasploit", "Wireshark", "Burp Suite", "Python"],
                is_published=True
            )
        ]
        for course_item in all_bootcamps:
            existing = db.query(Course).filter(Course.slug == course_item.slug).first()
            if not existing:
                db.add(course_item)
            else:
                existing.price_inr = 1

        # Standardize live session and certificate mentor/instructor names
        try:
            db.execute(text("UPDATE live_sessions SET instructor_name = 'InternVision Mentorship Team'"))
            db.commit()
        except Exception:
            db.rollback()

        try:
            db.execute(text("UPDATE certificates SET instructor_name = 'InternVision Mentorship Team' WHERE instructor_name ILIKE '%tanish%' OR instructor_name ILIKE '%suraj%'"))
            db.commit()
        except Exception:
            db.rollback()

        db.commit()
        response_cache.delete_prefix("courses:")
    finally:
        db.close()

    automation_scheduler.start()
    try:
        yield
    finally:
        await automation_scheduler.stop()

app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    openapi_url="/api/openapi.json",
    lifespan=lifespan
)

from fastapi import Request
from fastapi.responses import JSONResponse, Response

# Innermost -> Outermost middleware execution stack:
# LoggingAndRequestID -> SecurityHeadersAndRateLimit -> GZip -> CORSMiddleware (outermost)
app.add_middleware(LoggingAndRequestIDMiddleware)
app.add_middleware(SecurityHeadersAndRateLimitMiddleware)
app.add_middleware(GZipMiddleware, minimum_size=int(getattr(settings, "GZIP_MIN_BYTES", 500)))

origins = list(dict.fromkeys([
    *(settings.CORS_ORIGINS if isinstance(settings.CORS_ORIGINS, list) else []),
    "https://internvisiontech.me",
    "https://www.internvisiontech.me",
    "https://apply.internvisiontech.me",
    "https://iv-theta.vercel.app",
    "https://internvision.tech",
    "https://www.internvision.tech",
    "http://localhost:3000",
    "http://localhost:3001",
    "http://127.0.0.1:3000",
    "http://127.0.0.1:3001",
]))

TRUSTED_ORIGIN_REGEX = (
    r"^https://([a-z0-9-]+\.)?internvisiontech\.me$"
    r"|^https://([a-z0-9-]+\.)?internvision\.tech$"
    r"|^https://iv[a-z0-9-]*\.vercel\.app$"
    r"|^https?://(localhost|127\.0\.0\.1)(:\d+)?$"
)
_TRUSTED_ORIGIN_PATTERN = re.compile(TRUSTED_ORIGIN_REGEX)


def _cors_headers_for_request(request: Request) -> dict[str, str]:
    origin = request.headers.get("origin")
    if origin and (origin in origins or _TRUSTED_ORIGIN_PATTERN.match(origin)):
        allowed_origin = origin
    else:
        allowed_origin = origins[0] if origins else "https://internvision.tech"
    return {
        "Access-Control-Allow-Origin": allowed_origin,
        "Access-Control-Allow-Credentials": "true",
        "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "*",
    }


app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_origin_regex=TRUSTED_ORIGIN_REGEX,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Request-ID", "X-Response-Time-Ms", "X-RateLimit-Limit", "X-RateLimit-Remaining", "Retry-After", "X-Cache", "ETag"],
)

from fastapi.exceptions import HTTPException as FastAPIHTTPException
from starlette.exceptions import HTTPException as StarletteHTTPException

@app.exception_handler(StarletteHTTPException)
async def http_exception_handler(request: Request, exc: StarletteHTTPException):
    headers = _cors_headers_for_request(request)
    if exc.headers:
        headers.update(exc.headers)
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.detail},
        headers=headers
    )

@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    """Ensure CORS headers are attached while masking internal stack info in production."""
    headers = _cors_headers_for_request(request)
    if isinstance(exc, (FastAPIHTTPException, StarletteHTTPException)):
        if exc.headers:
            headers.update(exc.headers)
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": exc.detail},
            headers=headers
        )
    logger.exception("Unhandled application error on %s", request.url.path)
    detail_msg = (
        "Internal Server Error"
        if settings.ENVIRONMENT.lower() == "production"
        else f"Internal Server Error: {str(exc)}"
    )
    return JSONResponse(
        status_code=500,
        content={"detail": detail_msg},
        headers=headers
    )

# Feature Routers mounted under /api and root for total path compatibility
for r in [
    auth_router,
    courses_router,
    sessions_router,
    best_interns_router,
    internship_router,
    internship_admin_router,
    portal_router,
    payments_router,
    dashboard_router,
    export_router,
    certificates_router,
    mailer_router,
    contact_router,
    settings_router,
    offer_letters_router,
    offer_letter_generator_router,
    system_router,
]:
    app.include_router(r, prefix="/api")
    app.include_router(r)

# Mount local uploads static files
uploads_path = os.path.join(os.path.dirname(__file__), "..", "uploads")
os.makedirs(uploads_path, exist_ok=True)
os.makedirs(os.path.join(uploads_path, "sessions"), exist_ok=True)
os.makedirs(os.path.join(uploads_path, "interns"), exist_ok=True)
os.makedirs(os.path.join(uploads_path, "passports"), exist_ok=True)
app.mount("/uploads", StaticFiles(directory=uploads_path), name="uploads")

# Direct fallback route aliases for admin profile & legacy requests
@app.get("/api/admin/me")
@app.get("/admin/me")
def get_admin_me(current_admin: Admin = Depends(get_current_admin)):
    return current_admin

@app.get("/api/admin/admins")
@app.get("/admin/admins")
def get_admins_legacy():
    return {"admins": []}



@app.get("/")
def root():
    return {
        "name": settings.PROJECT_NAME,
        "version": settings.VERSION,
        "environment": settings.ENVIRONMENT,
        "status": "online",
        "docs": "/docs",
        "health": "/health"
    }

from fastapi.responses import JSONResponse, Response

@app.get("/settings")
@app.get("/api/settings")
def get_public_settings(response: Response, db: Session = Depends(get_db)):
    from app.shared.settings_router import get_site_settings
    return get_site_settings(response, db)

@app.get("/health/live")
@app.get("/api/health/live")
def health_live():
    """Liveness probe: verifies process is alive and responsive."""
    return {
        "status": "alive",
        "timestamp": datetime.now(timezone.utc).isoformat()
    }

@app.get("/health/ready")
@app.get("/api/health/ready")
def health_ready(db: Session = Depends(get_db)):
    """Readiness probe: verifies database connectivity and returns 503 if unavailable."""
    try:
        db.execute(text("SELECT 1"))
        return {
            "status": "ready",
            "database": "connected",
            "timestamp": datetime.now(timezone.utc).isoformat()
        }
    except Exception as e:
        logger.error(f"Readiness check failed: {e}")
        return JSONResponse(
            status_code=503,
            content={
                "status": "unready",
                "database": "disconnected",
                "detail": "Database connection unavailable",
                "timestamp": datetime.now(timezone.utc).isoformat()
            }
        )

@app.get("/health")
@app.get("/api/health")
def health_check(db: Session = Depends(get_db)):
    """Overview health endpoint."""
    db_status = "connected"
    is_healthy = True
    try:
        db.execute(text("SELECT 1"))
    except Exception as e:
        db_status = f"unhealthy: {str(e)}"
        is_healthy = False
        
    status_code = 200 if is_healthy else 503
    return JSONResponse(
        status_code=status_code,
        content={
            "status": "healthy" if is_healthy else "degraded",
            "database": db_status,
            "version": settings.VERSION,
            "environment": settings.ENVIRONMENT,
            "timestamp": datetime.now(timezone.utc).isoformat()
        }
    )

if __name__ == "__main__":
    import uvicorn
    import os
    port = int(os.getenv("PORT", 8000))
    is_dev = settings.ENVIRONMENT.lower() == "development" and os.getenv("RENDER") is None
    uvicorn.run("app.main:app", host="0.0.0.0", port=port, reload=is_dev)

