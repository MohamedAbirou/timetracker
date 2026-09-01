import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  PORT: z.coerce.number().default(3020),

  // JWT
  JWT_SECRET: z.string().min(32),
  JWT_EXPIRES_IN: z.string().default("15m"),
  JWT_REFRESH_EXPIRES_IN: z.string().default("30d"),
  JWT_REFRESH_COOKIE_NAME: z.string().default("tracker_refresh_token"),
  LEGACY_DESKTOP_TOKEN_GRACE_ENABLED: z
    .string()
    .default("false")
    .transform((value) => value.toLowerCase() === "true"),
  LEGACY_DESKTOP_TOKEN_GRACE_PERIOD_DAYS: z.coerce
    .number()
    .int()
    .positive()
    .default(30),

  // AWS S3
  AWS_ACCESS_KEY_ID: z.string().optional().default(""),
  AWS_SECRET_ACCESS_KEY: z.string().optional().default(""),
  AWS_REGION: z.string().optional().default("us-east-1"),
  AWS_S3_BUCKET: z.string().optional().default(""),
  AWS_BUCKET_NAME: z.string().optional().default(""),
  AWS_ENDPOINT: z.string().optional().default(""),

  // Stripe
  STRIPE_SECRET_KEY: z.string().default(""),
  STRIPE_WEBHOOK_SECRET: z.string().default(""),
  STRIPE_PUBLISHABLE_KEY: z.string().default(""),

  // App
  APP_URL: z.string().default("http://localhost:5174"),
  CORS_ORIGIN: z.string().default("http://localhost:5174"),

  // SMTP (optional — invitations fall back to console log if not configured)
  SMTP_HOST: z.string().optional().default(""),
  SMTP_PORT: z.string().optional().default("587"),
  SMTP_USER: z.string().optional().default(""),
  SMTP_PASS: z.string().optional().default(""),
  SMTP_FROM: z.string().optional().default("Azora Tracker <noreply@azora.app>"),
});

function loadEnv() {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    console.error(
      "❌ Invalid environment variables:",
      parsed.error.flatten().fieldErrors,
    );
    process.exit(1);
  }
  return parsed.data;
}

export const env = loadEnv();
