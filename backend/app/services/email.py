# ruff: noqa: E501
import html
import logging
from typing import Any

import httpx

from app.core.config import settings

logger = logging.getLogger("sms.email")

RESEND_EMAILS_URL = "https://api.resend.com/emails"


def _format_php(centavos: int) -> str:
    return f"₱{centavos / 100:,.2f}"


def _wrap_html(*, title: str, body_html: str) -> str:
    safe_title = html.escape(title)
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{safe_title}</title>
</head>
<body style="margin:0;padding:0;background-color:#F6F8FB;font-family:'Work Sans',Arial,sans-serif;color:#0B1F33;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F6F8FB;padding:28px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#FFFFFF;border:1px solid #DDE4EE;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="background-color:#0B1F33;padding:22px 28px;">
              <p style="margin:0;font-size:18px;font-weight:600;color:#FFFFFF;">Mind&rsquo;s Nest Review Center</p>
              <p style="margin:4px 0 0;font-size:12px;color:#E0C178;">Est. 2009 &middot; Davao</p>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <h1 style="margin:0 0 14px;font-size:22px;line-height:28px;color:#0B1F33;">{safe_title}</h1>
              {body_html}
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px;background-color:#F6F8FB;border-top:1px solid #DDE4EE;font-size:12px;color:#455C74;">
              Mind&rsquo;s Nest Review Center &ndash; Davao &middot; Student Portal:
              <a href="{html.escape(settings.portal_base_url)}" style="color:#8A691F;text-decoration:none;">student.mnrcdavao.com</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>"""


def render_outbox_email(job_type: str, payload: dict[str, Any]) -> tuple[str, str, str]:
    """Return `(subject, html_body, text_body)` for a Mind's Nest transactional email."""
    student_name = str(payload.get("student_name") or "Student")
    safe_name = html.escape(student_name)
    ref_no = str(payload.get("reference_number") or "")
    safe_ref = html.escape(ref_no)
    batch_name = str(payload.get("batch_name") or "Mind's Nest Review Program")
    safe_batch = html.escape(batch_name)

    if job_type == "email.pre_reg_pending":
        subject = f"Pre-Registration Received — {ref_no} | Mind's Nest Davao"
        body_html = f"""
<p style="margin:0 0 14px;font-size:15px;line-height:22px;">Hi {safe_name},</p>
<p style="margin:0 0 14px;font-size:15px;line-height:22px;">
  We have received your pre-registration for <strong>{safe_batch}</strong>.
</p>
<div style="background:#F6F8FB;border-radius:12px;padding:16px;margin:16px 0;">
  <p style="margin:0;font-size:12px;color:#455C74;">Pre-Registration Reference Number</p>
  <p style="margin:4px 0 0;font-size:20px;font-weight:700;color:#0B1F33;">{safe_ref}</p>
</div>
<p style="margin:0 0 10px;font-size:14px;line-height:21px;color:#455C74;">
  <strong>Step 3:</strong> To secure your slot, please pay the <strong>₱5,000.00</strong> Registration Fee
  (deductible &amp; non-refundable) via our official channels (BDO: 006760007491, GCash: 09177018590,
  Security Bank: 0000019983809 — Nestor S. Arce Jr.) or at MNRC &ndash; Davao Main Office, then complete the Pink Form.
</p>
<p style="margin:14px 0 0;font-size:13px;color:#455C74;">
  Enrollment is deemed official upon receipt of payment by MNRC &ndash; Davao and completion of the Pink Form.
</p>"""
        text_body = (
            f"Hi {student_name},\n\n"
            f"We have received your pre-registration for {batch_name}.\n"
            f"Reference Number: {ref_no}\n\n"
            "Step 3: Pay the ₱5,000.00 Registration Fee (deductible & non-refundable) via BDO "
            "(006760007491), GCash (09177018590), Security Bank (0000019983809) — Nestor S. Arce Jr., "
            "or at MNRC - Davao Main Office, then complete the Pink Form.\n"
        )
        return subject, _wrap_html(title="Pre-Registration Received", body_html=body_html), text_body

    if job_type == "email.payment_verified":
        amount = _format_php(int(payload.get("payment_amount_centavos", 0)))
        total_paid = _format_php(int(payload.get("total_paid_centavos", 0)))
        balance = _format_php(int(payload.get("balance_centavos", 0)))
        pay_ref = html.escape(str(payload.get("payment_reference") or ""))
        synapse_unlocked = bool(payload.get("synapse_unlocked"))
        synapse_url = html.escape(str(payload.get("synapse_url") or settings.synapse_app_url))

        synapse_cta = (
            f"""
<p style="margin:20px 0 0;">
  <a href="{synapse_url}" style="display:inline-block;background-color:#C9A148;color:#071525;font-weight:600;font-size:14px;padding:12px 22px;border-radius:9999px;text-decoration:none;">
    Open Synapse Adaptive Review &rarr;
  </a>
</p>"""
            if synapse_unlocked
            else ""
        )
        subject = f"Payment Verified ({amount}) — {ref_no} | Mind's Nest Davao"
        body_html = f"""
<p style="margin:0 0 14px;font-size:15px;line-height:22px;">Hi {safe_name},</p>
<p style="margin:0 0 14px;font-size:15px;line-height:22px;">
  Your payment for <strong>{safe_batch}</strong> ({safe_ref}) has been verified by Mind&rsquo;s Nest &ndash; Davao.
</p>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F6F8FB;border-radius:12px;padding:14px 16px;font-size:14px;">
  <tr><td style="padding:4px 0;color:#455C74;">Verified Amount</td><td align="right" style="padding:4px 0;font-weight:700;color:#15734E;">{amount}</td></tr>
  <tr><td style="padding:4px 0;color:#455C74;">OR / Reference No.</td><td align="right" style="padding:4px 0;font-weight:600;">{pay_ref}</td></tr>
  <tr><td style="padding:4px 0;color:#455C74;">Total Paid</td><td align="right" style="padding:4px 0;font-weight:600;">{total_paid}</td></tr>
  <tr><td style="padding:4px 0;color:#455C74;">Remaining Balance</td><td align="right" style="padding:4px 0;font-weight:700;">{balance}</td></tr>
</table>
{synapse_cta}"""
        text_body = (
            f"Hi {student_name},\n\n"
            f"Your payment of {amount} (Ref: {payload.get('payment_reference', '')}) for {batch_name} "
            f"({ref_no}) has been verified.\n"
            f"Total Paid: {total_paid}\nRemaining Balance: {balance}\n"
            + (
                f"\nOpen Synapse Adaptive Review: {settings.synapse_app_url}\n"
                if synapse_unlocked
                else ""
            )
        )
        return subject, _wrap_html(title="Payment Verified", body_html=body_html), text_body

    if job_type == "email.payment_flagged":
        reason = str(
            payload.get("flag_reason") or "Please verify your payment details with our office."
        )
        safe_reason = html.escape(reason)
        subject = f"Action Needed on Payment Submission — {ref_no}"
        body_html = f"""
<p style="margin:0 0 14px;font-size:15px;line-height:22px;">Hi {safe_name},</p>
<p style="margin:0 0 14px;font-size:15px;line-height:22px;">
  Our Davao registrar flagged a payment submission for <strong>{safe_batch}</strong> ({safe_ref}):
</p>
<div style="background:#FEF3F2;border-radius:12px;padding:14px 16px;color:#B42318;font-size:14px;line-height:20px;">
  {safe_reason}
</div>
<p style="margin:14px 0 0;font-size:14px;color:#455C74;">
  Please coordinate with MNRC &ndash; Davao via our official Facebook Page or visit our Main Office.
</p>"""
        text_body = (
            f"Hi {student_name},\n\n"
            f"Our Davao registrar flagged your payment submission for {batch_name} ({ref_no}):\n"
            f"{reason}\n\n"
            "Please coordinate with MNRC - Davao Main Office or our official Facebook Page.\n"
        )
        return subject, _wrap_html(title="Payment Needs Review", body_html=body_html), text_body

    if job_type == "email.honors_updated":
        decision = str(payload.get("decision") or "updated")
        discount = _format_php(int(payload.get("discount_centavos", 0)))
        balance = _format_php(int(payload.get("balance_centavos", 0)))
        note = str(payload.get("note") or "")
        safe_note = html.escape(note)
        subject = f"Academic Honors Claim {decision.title()} — {ref_no}"
        note_block = (
            f'<p style="margin:12px 0 0;font-size:13px;color:#455C74;"><strong>Registrar Note:</strong> {safe_note}</p>'
            if note
            else ""
        )
        body_html = f"""
<p style="margin:0 0 14px;font-size:15px;line-height:22px;">Hi {safe_name},</p>
<p style="margin:0 0 14px;font-size:15px;line-height:22px;">
  Your academic honors discount claim for <strong>{safe_batch}</strong> ({safe_ref}) has been
  <strong>{html.escape(decision)}</strong>.
</p>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F6F8FB;border-radius:12px;padding:14px 16px;font-size:14px;">
  <tr><td style="padding:4px 0;color:#455C74;">Applied Discount</td><td align="right" style="padding:4px 0;font-weight:700;">{discount}</td></tr>
  <tr><td style="padding:4px 0;color:#455C74;">Updated Balance</td><td align="right" style="padding:4px 0;font-weight:700;">{balance}</td></tr>
</table>
{note_block}"""
        text_body = (
            f"Hi {student_name},\n\n"
            f"Your academic honors claim for {batch_name} ({ref_no}) has been {decision}.\n"
            f"Applied Discount: {discount}\nUpdated Balance: {balance}\n"
            + (f"Note: {note}\n" if note else "")
        )
        return subject, _wrap_html(title=f"Honors Claim {decision.title()}", body_html=body_html), text_body

    if job_type == "email.access_changed":
        new_status = str(payload.get("new_status") or "updated")
        reason = str(payload.get("reason") or "")
        safe_reason = html.escape(reason)
        subject = f"Enrollment Status Updated ({new_status.title()}) — {ref_no}"
        body_html = f"""
<p style="margin:0 0 14px;font-size:15px;line-height:22px;">Hi {safe_name},</p>
<p style="margin:0 0 14px;font-size:15px;line-height:22px;">
  Your enrollment status for <strong>{safe_batch}</strong> ({safe_ref}) is now
  <strong>{html.escape(new_status.upper())}</strong>.
</p>
<div style="background:#F6F8FB;border-radius:12px;padding:14px 16px;font-size:14px;color:#0B1F33;">
  <strong>Registrar Note:</strong> {safe_reason}
</div>"""
        text_body = (
            f"Hi {student_name},\n\n"
            f"Your enrollment status for {batch_name} ({ref_no}) is now {new_status.upper()}.\n"
            f"Note: {reason}\n"
        )
        return subject, _wrap_html(title="Enrollment Access Updated", body_html=body_html), text_body

    raise ValueError(f"Unsupported email outbox job_type: {job_type}")


def send_outbox_email(job_type: str, payload: dict[str, Any]) -> None:
    """Render and dispatch an email job via Resend (or log safely in dry-run mode)."""
    to_email = str(payload.get("to_email") or "").strip()
    if not to_email:
        raise ValueError("Outbox email payload is missing required 'to_email' field.")

    subject, html_body, text_body = render_outbox_email(job_type, payload)

    if settings.email_dry_run:
        logger.info(
            "[DRY-RUN] Email %s -> %s | Subject: %s",
            job_type,
            to_email,
            subject,
        )
        return

    if not settings.resend_api_key:
        raise RuntimeError("EMAIL_DRY_RUN is False but RESEND_API_KEY is not configured.")

    with httpx.Client(timeout=15.0) as client:
        response = client.post(
            RESEND_EMAILS_URL,
            headers={
                "Authorization": f"Bearer {settings.resend_api_key}",
                "Content-Type": "application/json",
            },
            json={
                "from": settings.email_from,
                "to": [to_email],
                "reply_to": settings.email_reply_to,
                "subject": subject,
                "html": html_body,
                "text": text_body,
            },
        )
        response.raise_for_status()
        logger.info(
            "Sent email %s -> %s via Resend (status=%s)",
            job_type,
            to_email,
            response.status_code,
        )
