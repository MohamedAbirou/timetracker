/**
 * Seed billing plans into the database.
 * Run: npx tsx scripts/seed-plans.ts
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const plans = [
  {
    name: "Starter",
    slug: "starter",
    stripePriceId: "price_starter_placeholder",
    maxSeats: 3,
    pricePerSeatCents: 0,
    features: {
      list: [
        "Up to 3 users",
        "Activity tracking",
        "Screenshots",
        "Attendance",
        "7-day data retention",
      ],
    },
    trialDays: 0,
  },
  {
    name: "Pro",
    slug: "pro",
    stripePriceId: "price_pro_placeholder",
    maxSeats: 50,
    pricePerSeatCents: 500,
    features: {
      list: [
        "Up to 50 users",
        "Activity tracking",
        "Screenshots",
        "Attendance",
        "API access",
        "Biometric integration",
        "90-day data retention",
        "Priority support",
      ],
    },
    trialDays: 0,
  },
  {
    name: "Enterprise",
    slug: "enterprise",
    stripePriceId: "price_enterprise_placeholder",
    maxSeats: 10000,
    pricePerSeatCents: 900,
    features: {
      list: [
        "Unlimited users",
        "Activity tracking",
        "Screenshots",
        "Attendance",
        "API access",
        "Biometric integration",
        "Unlimited data retention",
        "SSO (coming soon)",
        "Dedicated support",
        "Custom integrations",
      ],
    },
    trialDays: 0,
  },
];

async function main() {
  if (process.env.NODE_ENV === "production") {
    console.warn("[seed-plans] Production guard: plan seeding is disabled.");
    return;
  }

  console.log("Seeding plans...");

  for (const plan of plans) {
    const existing = await prisma.plan.findUnique({
      where: { slug: plan.slug },
    });

    if (existing) {
      await prisma.plan.update({
        where: { slug: plan.slug },
        data: plan,
      });

      console.log(`  Updated: ${plan.name}`);
    } else {
      await prisma.plan.create({
        data: plan,
      });

      console.log(`  Created: ${plan.name}`);
    }
  }

  console.log(
    "Done! Update stripePriceId values after creating Stripe prices.",
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
