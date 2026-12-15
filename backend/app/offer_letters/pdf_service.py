"""Official Branded A4 Offer Letter PDF Generator using ReportLab and Pillow.

Generates a single-page A4 (when content fits normal lengths, wrapping cleanly
for unusually long addresses without overflow) official internship offer letter
embedding company logo, candidate details, validated passport photograph,
sequential offer letter reference number (IVT/OL/YYYY/NNNN), tenure summary,
and signatory/official seal block.
"""

from __future__ import annotations

import io
import ipaddress
import logging
import math
import os
import socket
from datetime import datetime
from typing import Any, Optional
from urllib.parse import urlparse
from xml.sax.saxutils import escape

import requests
from PIL import Image, ImageOps
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.platypus import (
    Flowable,
    Image as RLImage,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from app.core.config import settings

logger = logging.getLogger("offer_letter_pdf")

ASSETS_DIR = os.path.join(os.path.dirname(__file__), "assets")
COMPANY_LOGO_PATH = os.path.join(ASSETS_DIR, "logo.png")
PASSPORT_DIR = os.path.realpath(
    os.path.join(os.path.dirname(__file__), "..", "..", "uploads", "passports")
)

MAX_PASSPORT_IMAGE_BYTES = 5 * 1024 * 1024  # 5 MB
ALLOWED_PIL_FORMATS = {"PNG", "JPEG", "JPG", "WEBP", "MPO"}

NAVY = colors.HexColor("#0F172A")
BRAND_BLUE = colors.HexColor("#1D4ED8")
SOFT_BLUE_BG = colors.HexColor("#EFF6FF")
SOFT_BLUE_BORDER = colors.HexColor("#BFDBFE")
SLATE_50 = colors.HexColor("#F8FAFC")
SLATE_200 = colors.HexColor("#E2E8F0")
SLATE_400 = colors.HexColor("#94A3B8")
SLATE_600 = colors.HexColor("#475569")
SLATE_700 = colors.HexColor("#334155")
DARK_TEXT = colors.HexColor("#0F172A")


def _safe_text(value: Any, fallback: str = "N/A") -> str:
    """Return XML-escaped text safe for ReportLab Paragraph markup."""
    if value is None:
        return escape(fallback)
    cleaned = " ".join(str(value).strip().split())
    if not cleaned:
        return escape(fallback)
    return escape(cleaned)


def _format_student_address(record: Any) -> str:
    """Combine street, city, state, and pincode cleanly without duplicates."""
    street = str(getattr(record, "student_address", "") or "").strip()
    city = str(getattr(record, "city", "") or "").strip()
    state = str(getattr(record, "state", "") or "").strip()
    pincode = str(getattr(record, "pincode", "") or "").strip()

    parts = [p for p in [street, city] if p]
    state_pin = " - ".join([p for p in [state, pincode] if p])
    if state_pin:
        parts.append(state_pin)
    return ", ".join(parts) if parts else "Address Not Provided"


def _format_issue_date(record: Any) -> str:
    issued_at = getattr(record, "issued_at", None) or getattr(record, "updated_at", None) or datetime.utcnow()
    if isinstance(issued_at, str):
        try:
            issued_at = datetime.fromisoformat(issued_at)
        except ValueError:
            return issued_at
    if isinstance(issued_at, datetime):
        return issued_at.strftime("%d %B %Y")
    return datetime.utcnow().strftime("%d %B %Y")


def _is_public_hostname(hostname: str) -> bool:
    """Reject loopback, link-local, private, or reserved targets for SSRF safety."""
    if not hostname:
        return False
    lowered = hostname.strip().lower()
    if lowered in {"localhost", "127.0.0.1", "::1"} or lowered.endswith(".local"):
        return False
    try:
        infos = socket.getaddrinfo(hostname, None)
    except OSError:
        return False
    for info in infos:
        addr = info[4][0].split("%")[0]
        try:
            ip = ipaddress.ip_address(addr)
        except ValueError:
            return False
        if (
            ip.is_private
            or ip.is_loopback
            or ip.is_link_local
            or ip.is_reserved
            or ip.is_multicast
            or ip.is_unspecified
        ):
            return False
    return True


def _download_validated_remote_image(url: str) -> Optional[bytes]:
    """Fetch a remote passport photo over HTTP(S) with strict SSRF and size limits."""
    parsed = urlparse(url.strip())
    if parsed.scheme not in {"https", "http"} or not parsed.hostname:
        return None
    if not _is_public_hostname(parsed.hostname):
        logger.warning("Blocked remote passport image fetch from non-public host")
        return None

    try:
        with requests.get(
            url.strip(),
            timeout=(4, 8),
            stream=True,
            allow_redirects=False,
        ) as resp:
            if resp.status_code != 200:
                return None
            content_type = (resp.headers.get("Content-Type") or "").lower()
            if content_type and not content_type.startswith("image/"):
                return None
            declared_len = resp.headers.get("Content-Length")
            if declared_len and declared_len.isdigit() and int(declared_len) > MAX_PASSPORT_IMAGE_BYTES:
                return None

            chunks = []
            total = 0
            for chunk in resp.iter_content(chunk_size=65536):
                if not chunk:
                    continue
                total += len(chunk)
                if total > MAX_PASSPORT_IMAGE_BYTES:
                    return None
                chunks.append(chunk)
            return b"".join(chunks)
    except Exception:
        return None


def _load_local_passport_bytes(photo_ref: str) -> Optional[bytes]:
    """Read local passport file strictly confined within PASSPORT_DIR."""
    cleaned = photo_ref.strip()
    for prefix in (
        "/api/offer-letters/passport/",
        "/offer-letters/passport/",
        "/uploads/passports/",
        "uploads/passports/",
    ):
        if cleaned.startswith(prefix):
            cleaned = cleaned[len(prefix):]
            break

    filename = os.path.basename(cleaned)
    if not filename:
        return None

    candidate = os.path.realpath(os.path.join(PASSPORT_DIR, filename))
    if not candidate.startswith(PASSPORT_DIR + os.sep):
        return None
    if not os.path.isfile(candidate):
        return None
    if os.path.getsize(candidate) > MAX_PASSPORT_IMAGE_BYTES or os.path.getsize(candidate) == 0:
        return None

    with open(candidate, "rb") as f:
        return f.read()


def _load_and_validate_passport_png(photo_ref: Optional[str]) -> Optional[tuple[io.BytesIO, float, float]]:
    """Validate uploaded passport photo type/size and normalize it to an in-memory PNG."""
    if not photo_ref or not str(photo_ref).strip():
        return None

    raw_bytes: Optional[bytes] = None
    ref_str = str(photo_ref).strip()
    if ref_str.startswith(("https://", "http://")):
        raw_bytes = _download_validated_remote_image(ref_str)
    else:
        raw_bytes = _load_local_passport_bytes(ref_str)

    if not raw_bytes or len(raw_bytes) > MAX_PASSPORT_IMAGE_BYTES:
        return None

    try:
        with Image.open(io.BytesIO(raw_bytes)) as verify_img:
            if (verify_img.format or "").upper() not in ALLOWED_PIL_FORMATS:
                return None
            verify_img.verify()

        with Image.open(io.BytesIO(raw_bytes)) as img:
            img = ImageOps.exif_transpose(img)
            if img.mode in ("RGBA", "LA", "P"):
                bg = Image.new("RGB", img.size, (255, 255, 255))
                rgba = img.convert("RGBA")
                bg.paste(rgba, mask=rgba.split()[-1])
                img = bg
            elif img.mode != "RGB":
                img = img.convert("RGB")

            img.thumbnail((600, 750), Image.Resampling.LANCZOS)
            out_buf = io.BytesIO()
            img.save(out_buf, format="PNG", optimize=True)
            out_buf.seek(0)
            w, h = img.size
            return out_buf, float(w), float(h)
    except Exception:
        logger.warning("Passport photograph failed image validation; using placeholder")
        return None


class _PhotoPlaceholderFlowable(Flowable):
    """Crisp bordered placeholder rendered when no valid passport photo is available."""

    def __init__(self, width: float = 26 * mm, height: float = 32 * mm):
        super().__init__()
        self.width = width
        self.height = height

    def draw(self) -> None:
        c = self.canv
        c.saveState()
        c.setFillColor(SLATE_50)
        c.setStrokeColor(SLATE_400)
        c.setLineWidth(0.9)
        c.roundRect(0, 0, self.width, self.height, 3, stroke=1, fill=1)

        # Subtle avatar silhouette
        c.setStrokeColor(colors.HexColor("#CBD5E1"))
        c.setFillColor(colors.HexColor("#E2E8F0"))
        cx = self.width / 2.0
        c.circle(cx, self.height * 0.65, 8.5, stroke=1, fill=1)
        c.roundRect(cx - 14, self.height * 0.34, 28, 12, 5, stroke=1, fill=1)

        c.setFillColor(SLATE_600)
        c.setFont("Helvetica-Bold", 6.5)
        c.drawCentredString(cx, self.height * 0.19, "PASSPORT PHOTO")
        c.setFont("Helvetica", 6)
        c.drawCentredString(cx, self.height * 0.10, "Not Available")
        c.restoreState()


class _OfficialSealFlowable(Flowable):
    """Vector circular official company seal for InternVision Tech."""

    def __init__(self, size: float = 26 * mm):
        super().__init__()
        self.width = size
        self.height = size

    def _draw_curved_text(
        self,
        canvas,
        text_str: str,
        cx: float,
        cy: float,
        radius: float,
        center_angle: float,
        step_rad: float,
        clockwise: bool,
        font_size: float,
    ) -> None:
        canvas.setFont("Helvetica-Bold", font_size)
        n = len(text_str)
        if n == 0:
            return
        half_span = ((n - 1) / 2.0) * step_rad
        for idx, ch in enumerate(text_str):
            if clockwise:
                alpha = center_angle + half_span - idx * step_rad
                rot_deg = math.degrees(alpha) - 90.0
            else:
                alpha = center_angle - half_span + idx * step_rad
                rot_deg = math.degrees(alpha) + 90.0
            x = cx + radius * math.cos(alpha)
            y = cy + radius * math.sin(alpha)
            canvas.saveState()
            canvas.translate(x, y)
            canvas.rotate(rot_deg)
            canvas.drawCentredString(0, -font_size * 0.35, ch)
            canvas.restoreState()

    def draw(self) -> None:
        c = self.canv
        c.saveState()
        outer_r = min(self.width, self.height) / 2.0 - 1.5
        mid_r = outer_r - 2.6
        inner_r = outer_r * 0.62
        text_r = (mid_r + inner_r) / 2.0
        cx = self.width / 2.0
        cy = self.height / 2.0

        c.setStrokeColor(BRAND_BLUE)
        c.setLineWidth(1.5)
        c.circle(cx, cy, outer_r, stroke=1, fill=0)

        c.setLineWidth(0.6)
        c.circle(cx, cy, mid_r, stroke=1, fill=0)
        c.circle(cx, cy, inner_r, stroke=1, fill=0)

        c.setFillColor(BRAND_BLUE)
        self._draw_curved_text(
            c,
            "INTERNVISION TECH",
            cx,
            cy,
            text_r,
            math.pi / 2.0,
            0.155,
            clockwise=True,
            font_size=5.3,
        )
        self._draw_curved_text(
            c,
            "OFFICIAL SEAL",
            cx,
            cy,
            text_r,
            -math.pi / 2.0,
            0.175,
            clockwise=False,
            font_size=5.3,
        )

        c.setFont("Helvetica-Bold", 6.5)
        c.drawCentredString(cx, cy + 1.8, "VERIFIED")
        c.setFont("Helvetica", 4.9)
        c.drawCentredString(cx, cy - 5.5, "OFFER DESK")
        c.restoreState()


def _draw_page_chrome(canvas, doc, offer_number: str) -> None:
    """Render top brand accent bars and bottom legal footer on every page."""
    canvas.saveState()
    page_w, page_h = A4

    # Top dual-tone letterhead strip
    canvas.setFillColor(NAVY)
    canvas.rect(0, page_h - 6 * mm, page_w * 0.68, 6 * mm, stroke=0, fill=1)
    canvas.setFillColor(BRAND_BLUE)
    canvas.rect(page_w * 0.68, page_h - 6 * mm, page_w * 0.32, 6 * mm, stroke=0, fill=1)

    # Bottom thin footer rule & disclaimer
    footer_y = 11 * mm
    canvas.setStrokeColor(SLATE_200)
    canvas.setLineWidth(0.7)
    canvas.line(15 * mm, footer_y + 3.5 * mm, page_w - 15 * mm, footer_y + 3.5 * mm)

    canvas.setFillColor(SLATE_600)
    canvas.setFont("Helvetica", 7.2)
    canvas.drawString(
        15 * mm,
        footer_y,
        "InternVision Tech  •  https://internvision.tech  •  Electronically issued official offer letter.",
    )
    canvas.drawRightString(
        page_w - 15 * mm,
        footer_y,
        f"Ref: {offer_number or 'DRAFT'}  |  Page {doc.page}",
    )
    canvas.restoreState()


def build_offer_letter_pdf_bytes(record: Any, offer_number_override: Optional[str] = None) -> bytes:
    """Generate an official branded A4 Offer Letter PDF in memory as bytes."""
    buffer = io.BytesIO()
    margin_x = 15 * mm
    content_width = A4[0] - (2 * margin_x)

    offer_number = str(
        offer_number_override
        or getattr(record, "offer_letter_number", None)
        or "DRAFT / PREVIEW"
    ).strip()
    issue_date_str = _format_issue_date(record)

    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=margin_x,
        rightMargin=margin_x,
        topMargin=11 * mm,
        bottomMargin=17 * mm,
        title=f"InternVision Offer Letter - {offer_number}",
        author="InternVision Tech HR",
    )

    styles = {
        "brand_title": ParagraphStyle(
            "brand_title",
            fontName="Helvetica-Bold",
            fontSize=15,
            leading=18,
            textColor=NAVY,
        ),
        "brand_sub": ParagraphStyle(
            "brand_sub",
            fontName="Helvetica",
            fontSize=8.2,
            leading=11,
            textColor=SLATE_600,
        ),
        "doc_badge": ParagraphStyle(
            "doc_badge",
            fontName="Helvetica-Bold",
            fontSize=10.5,
            leading=13,
            textColor=BRAND_BLUE,
            alignment=TA_RIGHT,
        ),
        "meta_right": ParagraphStyle(
            "meta_right",
            fontName="Helvetica",
            fontSize=8.5,
            leading=11.5,
            textColor=SLATE_700,
            alignment=TA_RIGHT,
        ),
        "label": ParagraphStyle(
            "label",
            fontName="Helvetica-Bold",
            fontSize=8.3,
            leading=11,
            textColor=SLATE_600,
        ),
        "candidate_name": ParagraphStyle(
            "candidate_name",
            fontName="Helvetica-Bold",
            fontSize=11.5,
            leading=14,
            textColor=NAVY,
        ),
        "candidate_detail": ParagraphStyle(
            "candidate_detail",
            fontName="Helvetica",
            fontSize=8.5,
            leading=11.5,
            textColor=SLATE_700,
            wordWrap="CJK",
        ),
        "subject": ParagraphStyle(
            "subject",
            fontName="Helvetica-Bold",
            fontSize=9.6,
            leading=13,
            textColor=NAVY,
            alignment=TA_LEFT,
        ),
        "body": ParagraphStyle(
            "body",
            fontName="Helvetica",
            fontSize=9.0,
            leading=13.0,
            textColor=DARK_TEXT,
            alignment=TA_JUSTIFY,
        ),
        "table_key": ParagraphStyle(
            "table_key",
            fontName="Helvetica-Bold",
            fontSize=8.3,
            leading=10.8,
            textColor=SLATE_600,
        ),
        "table_val": ParagraphStyle(
            "table_val",
            fontName="Helvetica",
            fontSize=8.6,
            leading=11.2,
            textColor=NAVY,
        ),
        "section_heading": ParagraphStyle(
            "section_heading",
            fontName="Helvetica-Bold",
            fontSize=9.2,
            leading=12,
            textColor=NAVY,
        ),
        "term_item": ParagraphStyle(
            "term_item",
            fontName="Helvetica",
            fontSize=8.2,
            leading=11.3,
            textColor=SLATE_700,
            alignment=TA_JUSTIFY,
        ),
        "sign_name": ParagraphStyle(
            "sign_name",
            fontName="Helvetica-Bold",
            fontSize=9.0,
            leading=12,
            textColor=NAVY,
            alignment=TA_RIGHT,
        ),
        "sign_title": ParagraphStyle(
            "sign_title",
            fontName="Helvetica",
            fontSize=8.0,
            leading=10.5,
            textColor=SLATE_600,
            alignment=TA_RIGHT,
        ),
        "seal_caption": ParagraphStyle(
            "seal_caption",
            fontName="Helvetica",
            fontSize=7.5,
            leading=10,
            textColor=SLATE_600,
            alignment=TA_CENTER,
        ),
    }

    story = []

    # 1. Company Letterhead Header
    logo_cell: Any = ""
    if os.path.isfile(COMPANY_LOGO_PATH):
        try:
            with Image.open(COMPANY_LOGO_PATH) as limg:
                lw, lh = limg.size
            max_h = 13 * mm
            aspect = (lw / float(lh)) if lh else 1.0
            logo_cell = RLImage(COMPANY_LOGO_PATH, width=max_h * aspect, height=max_h)
        except Exception:
            logo_cell = ""

    company_block = [
        Paragraph("INTERNVISION TECH", styles["brand_title"]),
        Paragraph(
            "Software Engineering, AI &amp; Technical Training Program<br/>"
            "Web: https://internvision.tech &nbsp;|&nbsp; Email: "
            + _safe_text(settings.SMTP_FROM_EMAIL, "internvisiontechhr@gmail.com"),
            styles["brand_sub"],
        ),
    ]

    meta_block = [
        Paragraph("INTERNSHIP OFFER LETTER", styles["doc_badge"]),
        Paragraph(
            f"<b>Offer Letter No:</b> {_safe_text(offer_number)}<br/>"
            f"<b>Issue Date:</b> {_safe_text(issue_date_str)}",
            styles["meta_right"],
        ),
    ]

    logo_col_w = 18 * mm if logo_cell else 0.1 * mm
    header_table = Table(
        [[logo_cell, company_block, meta_block]],
        colWidths=[logo_col_w, content_width - logo_col_w - 58 * mm, 58 * mm],
    )
    header_table.setStyle(
        TableStyle(
            [
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                ("TOPPADDING", (0, 0), (-1, -1), 0),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ("LINEBELOW", (0, 0), (-1, 0), 1.0, SLATE_200),
            ]
        )
    )
    story.append(header_table)
    story.append(Spacer(1, 3.5 * mm))

    # 2. Candidate Identity, Addresses & Passport Photograph
    full_name = _safe_text(getattr(record, "full_name", None))
    college_uid = _safe_text(getattr(record, "college_uid", None))
    college_name = _safe_text(getattr(record, "college_name", None))
    college_address = _safe_text(getattr(record, "college_address", None))
    student_address = _safe_text(_format_student_address(record))
    degree_branch = _safe_text(getattr(record, "degree_branch", None))
    year_of_study = _safe_text(getattr(record, "year_of_study", None))
    email = _safe_text(getattr(record, "email", None))
    phone = _safe_text(getattr(record, "phone", None))

    candidate_lines = [
        Paragraph("ISSUED TO", styles["label"]),
        Paragraph(full_name, styles["candidate_name"]),
        Spacer(1, 1.2 * mm),
        Paragraph(
            f"<b>College UID / Enrollment ID:</b> {college_uid}<br/>"
            f"<b>Institution:</b> {college_name} ({degree_branch}, {year_of_study})<br/>"
            f"<b>College Address:</b> {college_address}<br/>"
            f"<b>Student Address:</b> {student_address}<br/>"
            f"<b>Contact:</b> {email} &nbsp;|&nbsp; {phone}",
            styles["candidate_detail"],
        ),
    ]

    photo_box_w = 27 * mm
    photo_box_h = 33 * mm
    loaded_photo = _load_and_validate_passport_png(
        getattr(record, "passport_photo_url", None)
    )
    if loaded_photo is not None:
        img_buf, pw, ph = loaded_photo
        scale = min((photo_box_w - 2) / pw, (photo_box_h - 2) / ph)
        photo_flowable: Flowable = RLImage(img_buf, width=pw * scale, height=ph * scale)
    else:
        photo_flowable = _PhotoPlaceholderFlowable(width=photo_box_w, height=photo_box_h)

    photo_wrapper = Table(
        [[photo_flowable]],
        colWidths=[photo_box_w],
        rowHeights=[photo_box_h],
    )
    photo_wrapper.setStyle(
        TableStyle(
            [
                ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("BOX", (0, 0), (-1, -1), 0.9, SLATE_400),
                ("BACKGROUND", (0, 0), (-1, -1), colors.white),
                ("LEFTPADDING", (0, 0), (-1, -1), 1.5),
                ("RIGHTPADDING", (0, 0), (-1, -1), 1.5),
                ("TOPPADDING", (0, 0), (-1, -1), 1.5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 1.5),
            ]
        )
    )

    candidate_table = Table(
        [[candidate_lines, photo_wrapper]],
        colWidths=[content_width - 31 * mm, 31 * mm],
    )
    candidate_table.setStyle(
        TableStyle(
            [
                ("VALIGN", (0, 0), (0, 0), "TOP"),
                ("VALIGN", (1, 0), (1, 0), "TOP"),
                ("ALIGN", (1, 0), (1, 0), "RIGHT"),
                ("BACKGROUND", (0, 0), (-1, -1), SLATE_50),
                ("BOX", (0, 0), (-1, -1), 0.7, SLATE_200),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                ("TOPPADDING", (0, 0), (-1, -1), 7),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
            ]
        )
    )
    story.append(candidate_table)
    story.append(Spacer(1, 3.5 * mm))

    # 3. Subject Banner
    domain = _safe_text(getattr(record, "internship_domain", None), "Technical Internship")
    mode = _safe_text(getattr(record, "internship_mode", None), "Virtual / Remote")
    subject_box = Table(
        [[Paragraph(f"Subject: Official Offer of Internship — {domain} ({mode})", styles["subject"])]],
        colWidths=[content_width],
    )
    subject_box.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), SOFT_BLUE_BG),
                ("LINEBEFORE", (0, 0), (0, -1), 3.0, BRAND_BLUE),
                ("BOX", (0, 0), (-1, -1), 0.5, SOFT_BLUE_BORDER),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(subject_box)
    story.append(Spacer(1, 3.2 * mm))

    # 4. Formal Salutation & Welcome Text
    story.append(Paragraph(f"Dear <b>{full_name}</b>,", styles["body"]))
    story.append(Spacer(1, 1.8 * mm))
    story.append(
        Paragraph(
            f"Following the review of your academic credentials and application, <b>InternVision Tech</b> "
            f"is pleased to offer you an internship position as an <b>{domain} Intern</b>. "
            f"During your engagement, you will collaborate with our engineering mentors on structured "
            f"industry-grade modules, architecture reviews, and project milestones aligned with your university curriculum.",
            styles["body"],
        )
    )
    story.append(Spacer(1, 3 * mm))

    # 5. Structured Internship Schedule & Reference Table
    duration = _safe_text(getattr(record, "duration", None))
    start_date = _safe_text(getattr(record, "start_date", None))
    end_date = _safe_text(getattr(record, "end_date", None))
    program_type = _safe_text(getattr(record, "program_type", None), "Industrial Training & Project")

    details_rows = [
        [
            Paragraph("Role / Domain", styles["table_key"]),
            Paragraph(domain, styles["table_val"]),
            Paragraph("Official Offer Ref.", styles["table_key"]),
            Paragraph(_safe_text(offer_number), styles["table_val"]),
        ],
        [
            Paragraph("Tenure Start Date", styles["table_key"]),
            Paragraph(start_date, styles["table_val"]),
            Paragraph("Tenure End Date", styles["table_key"]),
            Paragraph(end_date, styles["table_val"]),
        ],
        [
            Paragraph("Duration &amp; Mode", styles["table_key"]),
            Paragraph(f"{duration} ({mode})", styles["table_val"]),
            Paragraph("Program Track", styles["table_key"]),
            Paragraph(program_type, styles["table_val"]),
        ],
    ]
    col_key_w = 34 * mm
    col_val_w = (content_width - 2 * col_key_w) / 2.0
    details_table = Table(
        details_rows,
        colWidths=[col_key_w, col_val_w, col_key_w, col_val_w],
    )
    details_table.setStyle(
        TableStyle(
            [
                ("GRID", (0, 0), (-1, -1), 0.6, SLATE_200),
                ("BACKGROUND", (0, 0), (0, -1), SLATE_50),
                ("BACKGROUND", (2, 0), (2, -1), SLATE_50),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LEFTPADDING", (0, 0), (-1, -1), 6),
                ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                ("TOPPADDING", (0, 0), (-1, -1), 4.5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4.5),
            ]
        )
    )
    story.append(details_table)
    story.append(Spacer(1, 3.2 * mm))

    # 6. Terms & Expectations
    story.append(Paragraph("Key Internship Terms &amp; Guidelines", styles["section_heading"]))
    story.append(Spacer(1, 1.2 * mm))
    terms = [
        "1. <b>Mentorship &amp; Deliverables:</b> You are expected to participate in scheduled mentor checkpoints, maintain clean code/documentation standards, and complete assigned sprint deliverables within the tenure dates stated above.",
        "2. <b>Confidentiality &amp; Conduct:</b> Proprietary source code, internal datasets, and client architecture shared during the internship must remain strictly confidential and be used solely for authorized program tasks.",
        "3. <b>Academic Verification &amp; Certification:</b> Upon satisfactory completion of deliverables and final evaluation, InternVision Tech will issue your verified Internship Completion Certificate cross-referenced to this Offer Letter number.",
    ]
    for item in terms:
        story.append(Paragraph(item, styles["term_item"]))
        story.append(Spacer(1, 1.1 * mm))

    story.append(Spacer(1, 4.5 * mm))

    # 7. Official Seal & Authorized Signatory Block
    signatory_name = _safe_text(settings.OFFER_LETTER_SIGNATORY_NAME, "Authorized Signatory")
    signatory_title = _safe_text(
        settings.OFFER_LETTER_SIGNATORY_TITLE,
        "Director, Human Resources & Internships",
    )

    seal_block = Table(
        [
            [_OfficialSealFlowable(size=26 * mm)],
            [Paragraph("Official Company Seal", styles["seal_caption"])],
        ],
        colWidths=[34 * mm],
    )
    seal_block.setStyle(
        TableStyle(
            [
                ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                ("TOPPADDING", (0, 0), (-1, -1), 1),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 1),
            ]
        )
    )

    sig_block = [
        Paragraph("For <b>InternVision Tech</b>", styles["sign_title"]),
        Spacer(1, 8.5 * mm),
        Paragraph("____________________________________", styles["sign_title"]),
        Paragraph(signatory_name, styles["sign_name"]),
        Paragraph(signatory_title, styles["sign_title"]),
        Paragraph(f"Issued on {_safe_text(issue_date_str)}", styles["sign_title"]),
    ]

    signoff_table = Table(
        [[seal_block, "", sig_block]],
        colWidths=[34 * mm, content_width - 104 * mm, 70 * mm],
    )
    signoff_table.setStyle(
        TableStyle(
            [
                ("VALIGN", (0, 0), (-1, -1), "BOTTOM"),
                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                ("TOPPADDING", (0, 0), (-1, -1), 2),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
            ]
        )
    )
    story.append(signoff_table)

    doc.build(
        story,
        onFirstPage=lambda c, d: _draw_page_chrome(c, d, offer_number),
        onLaterPages=lambda c, d: _draw_page_chrome(c, d, offer_number),
    )
    pdf_bytes = buffer.getvalue()
    buffer.close()
    return pdf_bytes
