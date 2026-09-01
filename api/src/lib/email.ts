import nodemailer from "nodemailer";
import { env } from "../config/env";

function createTransporter() {
  if (!env.SMTP_HOST) {
    return null;
  }
  return nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: parseInt(env.SMTP_PORT || "587"),
    secure: env.SMTP_PORT === "465",
    auth: {
      user: env.SMTP_USER,
      pass: env.SMTP_PASS,
    },
  });
}

const transporter = createTransporter();

function buildInvitationHtml(
  orgName: string,
  inviterName: string,
  acceptUrl: string,
): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>You're invited to join ${orgName}</title>
</head>
<body style="margin:0;padding:0;background:#f4f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5f7;padding:40px 0;">
    <tr>
      <td align="center">
        <table width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:8px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
          <tr>
            <td style="background:#1a1a2e;padding:24px 32px;">
              <h1 style="margin:0;color:#ffffff;font-size:20px;font-weight:700;">Azora Tracker</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:40px 32px;">
              <h2 style="margin:0 0 16px;color:#111827;font-size:22px;font-weight:600;">
                You've been invited to join ${orgName}
              </h2>
              <p style="margin:0 0 8px;color:#6b7280;font-size:15px;line-height:1.6;">
                <strong style="color:#374151;">${inviterName}</strong> has invited you to join their organization on Azora Tracker.
              </p>
              <p style="margin:0 0 32px;color:#6b7280;font-size:15px;line-height:1.6;">
                Click the button below to accept your invitation and get started.
              </p>
              <a href="${acceptUrl}"
                 style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;padding:12px 28px;border-radius:6px;font-size:15px;font-weight:600;">
                Accept Invitation
              </a>
              <p style="margin:32px 0 0;color:#9ca3af;font-size:13px;">
                This invitation expires in 7 days. If you didn't expect this, you can ignore this email.
              </p>
              <hr style="margin:24px 0;border:none;border-top:1px solid #e5e7eb;" />
              <p style="margin:0;color:#9ca3af;font-size:12px;">
                Or copy this link: <a href="${acceptUrl}" style="color:#4f46e5;">${acceptUrl}</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function buildPasswordSetHtml(orgName: string, setPasswordUrl: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Set your password — ${orgName}</title>
</head>
<body style="margin:0;padding:0;background:#f4f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5f7;padding:40px 0;">
    <tr>
      <td align="center">
        <table width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:8px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
          <tr>
            <td style="background:#1a1a2e;padding:24px 32px;">
              <h1 style="margin:0;color:#ffffff;font-size:20px;font-weight:700;">Azora Tracker</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:40px 32px;">
              <h2 style="margin:0 0 16px;color:#111827;font-size:22px;font-weight:600;">
                Welcome to ${orgName}!
              </h2>
              <p style="margin:0 0 8px;color:#6b7280;font-size:15px;line-height:1.6;">
                Your account has been created. Click the button below to set your password and access your dashboard.
              </p>
              <p style="margin:0 0 32px;color:#6b7280;font-size:15px;line-height:1.6;">
                This link expires in <strong style="color:#374151;">48 hours</strong>.
              </p>
              <a href="${setPasswordUrl}"
                 style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;padding:12px 28px;border-radius:6px;font-size:15px;font-weight:600;">
                Set Your Password
              </a>
              <p style="margin:32px 0 0;color:#9ca3af;font-size:13px;">
                If you didn't sign up for Azora Tracker, you can safely ignore this email.
              </p>
              <hr style="margin:24px 0;border:none;border-top:1px solid #e5e7eb;" />
              <p style="margin:0;color:#9ca3af;font-size:12px;">
                Or copy this link: <a href="${setPasswordUrl}" style="color:#4f46e5;">${setPasswordUrl}</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Send a "set your password" email after account creation via onboarding.
 * Returns { sent: true } on success, { sent: false } on failure or if SMTP not configured.
 * Never throws — email failure must not break the API.
 */
export async function sendPasswordSetEmail(
  to: string,
  orgName: string,
  setPasswordUrl: string,
): Promise<{ sent: boolean }> {
  if (!transporter) {
    console.log(
      `[EMAIL] SMTP not configured. Set-password URL for ${to}:\n  ${setPasswordUrl}`,
    );
    return { sent: false };
  }

  try {
    await transporter.sendMail({
      from: env.SMTP_FROM,
      to,
      subject: `Set your password — ${orgName} on Azora Tracker`,
      html: buildPasswordSetHtml(orgName, setPasswordUrl),
      text: `Welcome to ${orgName} on Azora Tracker!\n\nSet your password here: ${setPasswordUrl}\n\nThis link expires in 48 hours.`,
    });
    return { sent: true };
  } catch (err) {
    console.error(`[EMAIL] Failed to send set-password email to ${to}:`, err);
    console.log(
      `[EMAIL] Set-password URL for ${to} (send failed):\n  ${setPasswordUrl}`,
    );
    return { sent: false };
  }
}

/**
 * Send an invitation email.
 * Returns { sent: true } on success, { sent: false } on failure or if SMTP not configured.
 * Never throws — email failure must not break the API.
 */
export async function sendInvitationEmail(
  to: string,
  orgName: string,
  inviterName: string,
  acceptUrl: string,
): Promise<{ sent: boolean }> {
  if (!transporter) {
    console.log(
      `[EMAIL] SMTP not configured. Invitation URL for ${to}:\n  ${acceptUrl}`,
    );
    return { sent: false };
  }

  try {
    await transporter.sendMail({
      from: env.SMTP_FROM,
      to,
      subject: `You've been invited to join ${orgName} on Azora Tracker`,
      html: buildInvitationHtml(orgName, inviterName, acceptUrl),
      text: `${inviterName} has invited you to join ${orgName} on Azora Tracker.\n\nAccept your invitation: ${acceptUrl}\n\nThis invitation expires in 7 days.`,
    });
    return { sent: true };
  } catch (err) {
    console.error(`[EMAIL] Failed to send invitation to ${to}:`, err);
    console.log(
      `[EMAIL] Invitation URL for ${to} (send failed):\n  ${acceptUrl}`,
    );
    return { sent: false };
  }
}
