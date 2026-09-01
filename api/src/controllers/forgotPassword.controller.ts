import { Request, Response } from "express";
import { z } from "zod";
import prisma from "../lib/prisma";
import { sendPasswordSetEmail } from "../lib/email";
import { env } from "../config/env";

const schema = z.object({
  email: z.string().email("A valid email is required"),
});

// Cooldown: only 1 token per user every 10 minutes
const COOLDOWN_MINUTES = 10;
// Token valid for 48 hours
const EXPIRES_HOURS = 48;

/**
 * POST /api/auth/forgot-password
 *
 * Works for two cases:
 *   1. CRM-migrated employees — passwordHash is null, no local password has ever been set.
 *      These users see "No password set" on login. This endpoint lets them claim their account.
 *
 *   2. Existing users who forgot their password.
 *
 * Always returns the same success message regardless of whether the email exists
 * (security: don't leak whether an account exists).
 *
 * If SMTP is not configured, the link is printed to the server console so the
 * admin can share it manually (Slack / WhatsApp / email).
 */
export async function forgotPassword(
  req: Request,
  res: Response,
): Promise<void> {
  // Always return the same response — don't leak whether email exists
  const SAFE_RESPONSE = {
    message:
      "If that email is registered, a password setup link has been sent. Check your inbox (and spam folder).",
  };

  try {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ message: parsed.error.errors[0]?.message || "Invalid email" });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();

    const user = await prisma.localUser.findUnique({ where: { email } });

    if (!user) {
      // Silently succeed — don't reveal that the account doesn't exist
      res.json(SAFE_RESPONSE);
      return;
    }

    // ── Rate-limit: one token per user per COOLDOWN_MINUTES ──────────────────
    const cooldownSince = new Date(Date.now() - COOLDOWN_MINUTES * 60 * 1000);
    const recentToken = await prisma.passwordSetToken.findFirst({
      where: {
        userId: user.id,
        usedAt: null,
        createdAt: { gte: cooldownSince },
      },
    });

    if (recentToken) {
      // Still return success — don't reveal timing info to bad actors
      res.json(SAFE_RESPONSE);
      return;
    }

    // ── Create token ──────────────────────────────────────────────────────────
    const expiresAt = new Date(Date.now() + EXPIRES_HOURS * 60 * 60 * 1000);
    const record = await prisma.passwordSetToken.create({
      data: { userId: user.id, expiresAt },
    });

    // ── Get org name for the email ────────────────────────────────────────────
    const membership = await prisma.membership.findFirst({
      where: { userId: user.id, isActive: true },
      include: { org: { select: { name: true } } },
    });
    const orgName = membership?.org?.name ?? "Azora Tracker";

    const setPasswordUrl = `${env.APP_URL}/set-password/${record.token}`;

    // ── Send (falls back to console.log if SMTP not configured) ──────────────
    const { sent } = await sendPasswordSetEmail(email, orgName, setPasswordUrl);

    if (!sent) {
      // SMTP not configured — also print a clear admin notice
      console.log(
        `\n[FORGOT PASSWORD] No SMTP configured.\n` +
          `  User: ${user.fullName} <${email}>\n` +
          `  Set-password URL (valid ${EXPIRES_HOURS}h): ${setPasswordUrl}\n`,
      );
    }

    res.json(SAFE_RESPONSE);
  } catch (error) {
    console.error("Forgot password error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}
