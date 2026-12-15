from typing import List, Union
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    PROJECT_NAME: str = "InternVision Tech API"
    VERSION: str = "1.0.0"
    ENVIRONMENT: str = "development"
    
    # Database Settings
    DATABASE_URL: str = "sqlite:///./sql_app.db"
    
    # JWT Auth & Admin Settings
    SECRET_KEY: str = "super-secret-key-internvision-tech-2026-production-ready"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24 # 24 hours
    ADMIN_EMAIL: str = "admin@internvision.tech"
    ADMIN_PASSWORD: str = "Admin@123456"
    
    # Cashfree Payment Gateway Settings (Sandbox / Production)
    CASHFREE_APP_ID: str = "TEST_CF_APP_ID_DEMO"
    CASHFREE_SECRET_KEY: str = "TEST_CF_SECRET_KEY_DEMO"
    CASHFREE_ENVIRONMENT: str = "sandbox"  # 'sandbox' or 'production'
    CASHFREE_API_VERSION: str = "2023-08-01"

    # Google OAuth (Identity Services)
    GOOGLE_CLIENT_ID: str = ""  # Set this in .env — e.g. "xxxxx.apps.googleusercontent.com"

    # SMTP / Email Notification Settings (Brevo SMTP Relay)
    SMTP_HOST: str = "smtp-relay.brevo.com"
    SMTP_PORT: int = 587
    SMTP_USER: str = "b06485001@smtp-brevo.com"
    SMTP_PASSWORD: str = ""
    SMTP_FROM_EMAIL: str = "internvisiontechhr@gmail.com"
    SMTP_FROM_NAME: str = "InternVision Tech HR"
    SMTP_TLS: bool = True

    # Offer Letter Generator & Public Portal URLs
    FRONTEND_BASE_URL: str = "http://localhost:3000"
    OFFER_LETTER_SIGNATORY_NAME: str = "Authorized Signatory"
    OFFER_LETTER_SIGNATORY_TITLE: str = "Director, Human Resources & Internships"

    # Security, Rate Limiting & Brute-Force Protection
    SECURITY_HEADERS_ENABLED: bool = True
    RATE_LIMIT_ENABLED: bool = True
    RATE_LIMIT_AUTH_PER_MIN: int = 120
    RATE_LIMIT_WRITE_PER_MIN: int = 180
    RATE_LIMIT_GLOBAL_PER_MIN: int = 1000
    AUTH_LOCKOUT_THRESHOLD: int = 8
    AUTH_LOCKOUT_SECONDS: int = 300
    MAX_REQUEST_BODY_BYTES: int = 16 * 1024 * 1024
    TRUSTED_PROXY_HEADERS: bool = True

    # Network, Connection Pool & High-Scalability Caching
    DB_POOL_SIZE: int = 15
    DB_MAX_OVERFLOW: int = 30
    DB_POOL_TIMEOUT: int = 15
    DB_POOL_RECYCLE: int = 180
    DB_STATEMENT_TIMEOUT_MS: int = 15000
    RESPONSE_CACHE_ENABLED: bool = True
    RESPONSE_CACHE_TTL_SECONDS: int = 30
    RESPONSE_CACHE_MAX_ITEMS: int = 512
    GZIP_MIN_BYTES: int = 500

    # Background Automation Scheduler
    AUTOMATION_ENABLED: bool = True
    AUTOMATION_TICK_SECONDS: int = 60
    # Cloudinary Object Storage Settings (for Resumes & Assets)
    CLOUDINARY_CLOUD_NAME: str = ""
    CLOUDINARY_API_KEY: str = ""
    CLOUDINARY_API_SECRET: str = ""
    CLOUDINARY_URL: str = ""

    # CORS Origins
    CORS_ORIGINS: Union[List[str], str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]

    @field_validator("CORS_ORIGINS", mode="before")
    def assemble_cors_origins(cls, v: Union[str, List[str]]) -> List[str]:
        if isinstance(v, str) and not v.startswith("["):
            return [i.strip() for i in v.split(",") if i.strip()]
        elif isinstance(v, (list, str)):
            return v
        raise ValueError(v)

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore"
    )

settings = Settings()

