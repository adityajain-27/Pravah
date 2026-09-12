import { env } from "../../config/env.js";
import { logger } from "../../config/logger.js";

let warned = false;

// Brevo (Sendinblue) transactional email — REST API, no SDK, same shape as
// sms.client.js: swap the fetch call below if the provider ever changes;
// callers only care about the true/false return value.
export async function sendEmail({ to, subject, html }) {
  if (!env.BREVO_API_KEY) {
    if (!warned) {
      logger.warn("BREVO_API_KEY not set — email delivery disabled");
      warned = true;
    }
    return false;
  }
  if (!to) return false;

  try {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "api-key": env.BREVO_API_KEY,
      },
      body: JSON.stringify({
        sender: { name: env.BREVO_SENDER_NAME, email: env.BREVO_SENDER_EMAIL },
        to: [{ email: to }],
        subject,
        htmlContent: html,
      }),
    });
    if (!res.ok) {
      logger.error(`Brevo responded ${res.status}`);
      return false;
    }
    return true;
  } catch (err) {
    logger.error({ err }, "Email send failed");
    return false;
  }
}

// Table layout + fully inlined styles, no <style> block or flex/grid — the
// only markup subset Outlook's Word-based renderer and Gmail's stripped-down
// <head> handling both render consistently.
function otpEmailLayout({ title, intro, otp }) {
  return `<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:0;background-color:#f3f4f6;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f3f4f6;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="480" cellpadding="0" cellspacing="0" style="max-width:480px;width:100%;background-color:#ffffff;border-radius:8px;overflow:hidden;">
          <tr>
            <td style="background-color:#0f172a;padding:20px 32px;">
              <span style="color:#ffffff;font-size:18px;font-weight:700;letter-spacing:0.5px;">PRAVAH</span>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;">
              <h1 style="margin:0 0 12px;font-size:18px;color:#0f172a;">${title}</h1>
              <p style="margin:0 0 24px;font-size:14px;line-height:1.5;color:#475569;">${intro}</p>
              <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 24px;">
                <tr>
                  <td style="background-color:#f1f5f9;border-radius:6px;padding:16px 24px;">
                    <span style="font-size:32px;font-weight:700;letter-spacing:8px;color:#0f172a;">${otp}</span>
                  </td>
                </tr>
              </table>
              <p style="margin:0;font-size:13px;line-height:1.5;color:#94a3b8;">This code expires in 5 minutes. If you didn't request this, you can safely ignore this email.</p>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 32px;border-top:1px solid #e2e8f0;">
              <span style="font-size:12px;color:#94a3b8;">PRAVAH &mdash; Northeast Region logistics &amp; disruption tracking</span>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

// Two intents, one layout — mirrors the login-vs-recovery split
// auth.service.js already keeps separate for the same reason: a compromised
// account's OTP request looks the same either way, so the copy is the only
// thing that tells the user which one they're looking at.
export function buildOtpEmail({ otp, purpose }) {
  const isReset = purpose === "password_reset";
  const subject = isReset ? "PRAVAH password reset code" : "PRAVAH login code";
  const title = isReset ? "Reset your password" : "Log in to PRAVAH";
  const intro = isReset
    ? "Use this code to reset your PRAVAH password."
    : "Use this code to log in to PRAVAH.";
  const html = otpEmailLayout({ title, intro, otp });
  return { subject, html };
}
