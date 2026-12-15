import socket
import time
from urllib.parse import urlparse
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker, declarative_base
from app.core.config import settings

DATABASE_URL = settings.DATABASE_URL

db_url = DATABASE_URL
if db_url.startswith("postgres://"):
    db_url = db_url.replace("postgres://", "postgresql://", 1)


def _fastest_ipv4_hostaddr(hostname: str, port: int) -> str | None:
    """Resolve IPv4 addresses and pick the fastest reachable one to bypass broken NAT64 IPv6 routes."""
    try:
        ips = list(dict.fromkeys(
            info[4][0]
            for info in socket.getaddrinfo(hostname, port, socket.AF_INET, socket.SOCK_STREAM)
        ))
        best_ip = None
        best_ms = float("inf")
        for ip in ips:
            sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            try:
                sock.settimeout(2.0)
                t0 = time.perf_counter()
                if sock.connect_ex((ip, port)) == 0:
                    elapsed = (time.perf_counter() - t0) * 1000
                    if elapsed < best_ms:
                        best_ms = elapsed
                        best_ip = ip
            finally:
                sock.close()
        return best_ip or (ips[0] if ips else None)
    except Exception:
        return None


connect_args = {}
if db_url.startswith("sqlite"):
    connect_args = {"check_same_thread": False, "timeout": 15}
else:
    connect_args = {
        "connect_timeout": 8,
        "keepalives": 1,
        "keepalives_idle": 30,
        "keepalives_interval": 10,
        "keepalives_count": 5,
    }
    try:
        parsed_db = urlparse(db_url)
        if parsed_db.hostname:
            ipv4 = _fastest_ipv4_hostaddr(parsed_db.hostname, parsed_db.port or 5432)
            if ipv4:
                connect_args["hostaddr"] = ipv4
    except Exception:
        pass

engine_kwargs = {
    "pool_pre_ping": True,
}
if not db_url.startswith("sqlite"):
    engine_kwargs.update({
        "pool_size": int(getattr(settings, "DB_POOL_SIZE", 15)),
        "max_overflow": int(getattr(settings, "DB_MAX_OVERFLOW", 30)),
        "pool_timeout": int(getattr(settings, "DB_POOL_TIMEOUT", 15)),
        "pool_recycle": int(getattr(settings, "DB_POOL_RECYCLE", 180)),
    })

engine = create_engine(
    db_url,
    connect_args=connect_args,
    **engine_kwargs
)


@event.listens_for(engine, "connect")
def _configure_db_connection(dbapi_connection, _connection_record):
    """Apply high-concurrency connection tuning per backend dialect."""
    if db_url.startswith("sqlite"):
        cursor = dbapi_connection.cursor()
        try:
            cursor.execute("PRAGMA journal_mode=WAL;")
            cursor.execute("PRAGMA synchronous=NORMAL;")
            cursor.execute("PRAGMA busy_timeout=15000;")
            cursor.execute("PRAGMA temp_store=MEMORY;")
            cursor.execute("PRAGMA cache_size=-32000;")
            cursor.execute("PRAGMA foreign_keys=ON;")
        finally:
            cursor.close()
    else:
        stmt_timeout_ms = int(getattr(settings, "DB_STATEMENT_TIMEOUT_MS", 15000))
        if stmt_timeout_ms > 0:
            cursor = dbapi_connection.cursor()
            try:
                cursor.execute(f"SET statement_timeout = {stmt_timeout_ms};")
            except Exception:
                pass
            finally:
                cursor.close()


SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_pool_metrics() -> dict:
    """Return live SQLAlchemy pool utilization metrics without leaking DSN credentials."""
    pool = engine.pool
    metrics = {
        "dialect": engine.dialect.name,
        "pool_class": type(pool).__name__,
    }
    for attr in ("size", "checkedin", "checkedout", "overflow"):
        fn = getattr(pool, attr, None)
        if callable(fn):
            try:
                metrics[attr] = int(fn())
            except Exception:
                pass
    return metrics


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
