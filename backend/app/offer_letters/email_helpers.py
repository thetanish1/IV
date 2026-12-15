"""Email notification helpers for Offer Letter status transitions.

Reuses existing SMTP configuration, password resolution, and HTML layout
helpers from app.shared.email_service so there is only a single email
subsystem across the backend. All user-supplied values are HTML-escaped, and
sensitive PII (UIDs, addresses, photo URLs) is excluded from logs.
"""

from __future__ import annotations

import html
import logging
import re
import smtplib
from email import encoders
from email.mime.base import MIMEBase
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from typing import Any, Optional

from app.core.config import settings
from app.shared.email_service import _build_base_email_template, _get_smtp_password

logger = logging.getLogger("offer_letter_email")

EMAIL_PATTERN = re.compile(
    r"^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$"
)


def is_valid_email_address(value: Optional[str]) -> bool:
    """Validate email syntax and block CR/LF header injection."""
    if not value:
        return False
    candidate = str(value).strip()
    if any(ch in candidate for ch in ("\r", "\n", "\x00")):
        return False
    return bool(EMAIL_PATTERN.match(candidate)) and len(candidate) <= 254


def _escape(value: Any, fallback: str = "") -> str:
    if value is None:
        return html.escape(fallback)
    text_val = str(value).strip()
    return html.escape(text_val if text_val else fallback)


def _send_mime_message(
    recipients: list[str],
    subject: str,
    html_body: str,
    plain_body: str,
    attachment_bytes: Optional[bytes] = None,
    attachment_filename: Optional[str] = None,
) -> None:
    """Deliver multipart email (with optional PDF attachment) over configured SMTP."""
    smtp_password = _get_smtp_password()
    if not smtp_password:
        raise RuntimeError("SMTP password is not configured.")

    sender_email = settings.SMTP_FROM_EMAIL
    sender_name = settings.SMTP_FROM_NAME
    safe_subject = " ".join(subject.replace("\r", " ").replace("\n", " ").split())

    msg = MIMEMultipart("mixed")
    msg["Subject"] = safe_subject
    msg["From"] = f"{sender_name} <{sender_email}>"
    msg["To"] = recipients[0]
    if len(recipients) > 1:
        msg["Cc"] = ", ".join(recipients[1:])

    alt = MIMEMultipart("alternative")
    alt.attach(MIMEText(plain_body, "plain", "utf-8"))
    alt.attach(MIMEText(html_body, "html", "utf-8"))
    msg.attach(alt)

    if attachment_bytes is not None and attachment_filename:
        part = MIMEBase("application", "pdf")
        part.set_payload(attachment_bytes)
        encoders.encode_base64(part)
        safe_fname = re.sub(r"[^A-Za-z0-9._-]", "_", attachment_filename)
        part.add_header(
            "Content-Disposition",
            "attachment",
            filename=safe_fname,
        )
        msg.attach(part)

    port = int(settings.SMTP_PORT or 587)
    if port == 465:
        with smtplib.SMTP_SSL(settings.SMTP_HOST, port, timeout=20) as server:
            server.login(settings.SMTP_USER, smtp_password)
            server.sendmail(sender_email, recipients, msg.as_string())
    else:
        with smtplib.SMTP(settings.SMTP_HOST, port, timeout=20) as server:
            server.ehlo()
            if settings.SMTP_TLS:
                server.starttls()
                server.ehlo()
            server.login(settings.SMTP_USER, smtp_password)
            server.sendmail(sender_email, recipients, msg.as_string())


def send_offer_letter_issued_email(
    record: Any,
    pdf_bytes: bytes,
) -> tuple[list[str], Optional[str]]:
    """Email student (and valid tpo_email if present) with the official PDF attached."""
    student_email = (getattr(record, "email", "") or "").strip()
    if not is_valid_email_address(student_email):
        return [], "Student email address is invalid."

    recipients = [student_email]
    raw_tpo_email = (getattr(record, "tpo_email", "") or "").strip()
    if is_valid_email_address(raw_tpo_email) and raw_tpo_email.lower() != student_email.lower():
        recipients.append(raw_tpo_email)

    offer_no = _escape(getattr(record, "offer_letter_number", None), "Assigned")
    full_name = _escape(getattr(record, "full_name", None), "Candidate")
    domain = _escape(getattr(record, "internship_domain", None), "Internship")
    start_date = _escape(getattr(record, "start_date", None))
    end_date = _escape(getattr(record, "end_date", None))
    portal_url = f"{settings.FRONTEND_BASE_URL.rstrip('/')}/offer-letter"

    body_html = f"""
    <p style="margin:0 0 14px;font-size:15px;color:#334155;">
      Dear <strong>{full_name}</strong>,
    </p>
    <p style="margin:0 0 14px;font-size:15px;color:#334155;">
      Congratulations! Your internship documentation has been verified and your official
      <strong>InternVision Tech Offer Letter</strong> is attached to this email as a PDF document.
    </p>
    <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:16px;margin:16px 0;">
      <p style="margin:0 0 6px;font-size:14px;color:#0f172a;">
        <strong>Offer Letter No:</strong> {offer_no}
      </p>
      <p style="margin:0 0 6px;font-size:14px;color:#0f172a;">
        <strong>Domain / Role:</strong> {domain}
      </p>
      <p style="margin:0;font-size:14px;color:#0f172a;">
        <strong>Internship Tenure:</strong> {start_date} to {end_date}
      </p>
    </div>
    <p style="margin:0;font-size:14px;color:#475569;">
      You can also sign in to the student Offer Letter portal at any time to download another copy.
    </p>
    """

    html_body = _build_base_email_template(
        badge_text="Offer Letter Issued",
        badge_color="#059669",
        title="Official Internship Offer Letter",
        body_content_html=body_html,
        cta_text="View Student Portal",
        cta_url=portal_url,
        accent_color="#059669",
    )

    plain_offer = str(getattr(record, "offer_letter_number", "") or "").strip()
    plain_body = (
        f"Dear {getattr(record, 'full_name', 'Candidate')},\n\n"
        f"Congratulations! Your official InternVision Tech Offer Letter ({plain_offer}) "
        f"for {getattr(record, 'internship_domain', 'Internship')} is attached as a PDF.\n"
        f"Tenure: {getattr(record, 'start_date', '')} to {getattr(record, 'end_date', '')}\n\n"
        f"Portal: {portal_url}\n"
    )

    subject = f"Official Internship Offer Letter ({plain_offer}) - InternVision Tech"
    filename = f"Offer_Letter_{plain_offer or getattr(record, 'id', 'letter')}.pdf"

    try:
        _send_mime_message(
            recipients=recipients,
            subject=subject,
            html_body=html_body,
            plain_body=plain_body,
            attachment_bytes=pdf_bytes,
            attachment_filename=filename,
        )
        logger.info("Sent issued offer letter email for record id=%s", getattr(record, "id", None))
        return recipients, None
    except Exception as exc:
        logger.error(
            "Failed to send issued offer letter email for record id=%s: %s",
            getattr(record, "id", None),
            exc,
        )
        return recipients, str(exc)


def send_offer_letter_correction_email(record: Any) -> tuple[list[str], Optional[str]]:
    """Email the student with admin correction notes and a link back to /offer-letter."""
    student_email = (getattr(record, "email", "") or "").strip()
    if not is_valid_email_address(student_email):
        return [], "Student email address is invalid."

    recipients = [student_email]
    full_name = _escape(getattr(record, "full_name", None), "Candidate")
    domain = _escape(getattr(record, "internship_domain", None), "Internship")
    raw_notes = (getattr(record, "admin_notes", None) or "").strip()
    escaped_notes = (
        _escape(raw_notes).replace("\n", "<br/>")
        if raw_notes
        else "Please review your submitted college, personal, or document details and resubmit."
    )
    correction_url = f"{settings.FRONTEND_BASE_URL.rstrip('/')}/offer-letter"

    body_html = f"""
    <p style="margin:0 0 14px;font-size:15px;color:#334155;">
      Dear <strong>{full_name}</strong>,
    </p>
    <p style="margin:0 0 14px;font-size:15px;color:#334155;">
      Our review team checked your Offer Letter submission for <strong>{domain}</strong> and
      requires a small correction before your official letter can be issued.
    </p>
    <div style="background:#fffbeb;border:1px solid #fde68a;border-left:4px solid #d97706;border-radius:8px;padding:16px;margin:16px 0;">
      <p style="margin:0 0 6px;font-size:12px;font-weight:700;text-transform:uppercase;color:#92400e;">
        Reviewer Correction Note
      </p>
      <p style="margin:0;font-size:14px;color:#78350f;line-height:1.5;">
        {escaped_notes}
      </p>
    </div>
    <p style="margin:0;font-size:14px;color:#475569;">
      Please use the button below to return to the Offer Letter form and submit the corrected information.
    </p>
    """

    html_body = _build_base_email_template(
        badge_text="Action Required",
        badge_color="#d97706",
        title="Correction Requested on Offer Letter Info",
        body_content_html=body_html,
        cta_text="Update Offer Letter Info",
        cta_url=correction_url,
        accent_color="#d97706",
    )

    plain_body = (
        f"Dear {getattr(record, 'full_name', 'Candidate')},\n\n"
        f"Our team reviewed your Offer Letter submission and requested corrections:\n"
        f"{raw_notes or 'Please review your submitted details and resubmit.'}\n\n"
        f"Update your details here: {correction_url}\n"
    )
    subject = "Action Required: Update Your Internship Offer Letter Details - InternVision Tech"

    try:
        _send_mime_message(
            recipients=recipients,
            subject=subject,
            html_body=html_body,
            plain_body=plain_body,
        )
        logger.info("Sent correction offer letter email for record id=%s", getattr(record, "id", None))
        return recipients, None
    except Exception as exc:
        logger.error(
            "Failed to send correction offer letter email for record id=%s: %s",
            getattr(record, "id", None),
            exc,
        )
        return recipients, str(exc)
