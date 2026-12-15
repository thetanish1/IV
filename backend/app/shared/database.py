import socket
import time
from urllib.parse import urlparse
from sqlalchemy import create_engine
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
    connect_args = {"check_same_thread": False}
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
        "pool_size": 10,
        "max_overflow": 20,
        "pool_timeout": 15,
        "pool_recycle": 180,
    })

engine = create_engine(
    db_url,
    connect_args=connect_args,
    **engine_kwargs
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
