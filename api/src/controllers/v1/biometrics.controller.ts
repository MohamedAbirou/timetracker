import { Request, Response } from "express";
import prisma from "../../lib/prisma";
import { z } from "zod";

// ── Validation schemas ───────────────────────────────────────

const registerBiometricSchema = z.object({
  provider: z.string().min(1).optional(),
  externalBiometricRef: z.string().min(1).optional(),
  type: z.string().min(1).optional(),
  signature: z.string().min(1).optional(),
  metadata: z.record(z.unknown()).optional(),
});

// ── Endpoints ────────────────────────────────────────────────

/**
 * GET /client/v1/users/:id/biometrics
 * List biometric registrations for a user.
 */
export async function listBiometrics(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.apiKey!.orgId;
    const userId = parseInt(req.params.id as string, 10);

    const registrations = await prisma.biometricRegistration.findMany({
      where: { userId, orgId },
      orderBy: { createdAt: "desc" },
    });

    res.json({
      biometrics: registrations.map((registration) => ({
        id: registration.id,
        biometricId: registration.id,
        type: registration.provider,
        provider: registration.provider,
        signature: registration.externalBiometricRef,
        externalBiometricRef: registration.externalBiometricRef,
        metadata: registration.metadata,
        deviceId: null,
        createdAt: registration.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error("v1 listBiometrics error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * POST /client/v1/users/:id/biometrics
 * Register a new biometric reference for a user.
 */
export async function registerBiometric(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.apiKey!.orgId;
    const userId = parseInt(req.params.id as string, 10);

    const parsed = registerBiometricSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ message: "Validation error", errors: parsed.error.flatten() });
      return;
    }

    // Verify user belongs to org
    const membership = await prisma.membership.findUnique({
      where: { userId_orgId: { userId, orgId } },
    });
    if (!membership) {
      res.status(404).json({ message: "User not found in this organization" });
      return;
    }

    const provider = parsed.data.provider ?? parsed.data.type;
    const externalBiometricRef =
      parsed.data.externalBiometricRef ?? parsed.data.signature;

    if (!provider || !externalBiometricRef) {
      res.status(400).json({
        message: "provider/externalBiometricRef or type/signature are required",
      });
      return;
    }

    const { metadata } = parsed.data;

    const registration = await prisma.biometricRegistration.create({
      data: {
        userId,
        orgId,
        provider,
        externalBiometricRef,
        metadata: (metadata || undefined) as any,
      },
    });

    res.status(201).json({
      status: "success",
      biometricId: registration.id,
      enrolledAt: registration.createdAt.toISOString(),
      biometric: {
        id: registration.id,
        type: registration.provider,
        provider: registration.provider,
        signature: registration.externalBiometricRef,
        externalBiometricRef: registration.externalBiometricRef,
        metadata: registration.metadata,
        createdAt: registration.createdAt.toISOString(),
      },
    });
  } catch (error: any) {
    if (error.code === "P2002") {
      res.status(409).json({
        message: "Biometric reference already registered for this org/provider",
      });
      return;
    }
    console.error("v1 registerBiometric error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * DELETE /client/v1/users/:id/biometrics/:bioId
 * Remove a biometric registration.
 */
export async function removeBiometric(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.apiKey!.orgId;
    const bioId = req.params.bioId as string;

    const registration = await prisma.biometricRegistration.findFirst({
      where: { id: bioId, orgId },
    });

    if (!registration) {
      res.status(404).json({ message: "Biometric registration not found" });
      return;
    }

    await prisma.biometricRegistration.delete({ where: { id: bioId } });

    res.json({ message: "Biometric registration removed" });
  } catch (error) {
    console.error("v1 removeBiometric error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * PATCH /client/v1/users/:id/biometrics/:bioId
 * Update a biometric registration (metadata, provider, or ref).
 */
export async function updateBiometric(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.apiKey!.orgId;
    const bioId = req.params.bioId as string;

    const registration = await prisma.biometricRegistration.findFirst({
      where: { id: bioId, orgId },
    });

    if (!registration) {
      res.status(404).json({ message: "Biometric registration not found" });
      return;
    }

    const updated = await prisma.biometricRegistration.update({
      where: { id: bioId },
      data: req.body,
    });

    res.json(updated);
  } catch (error: any) {
    if (error.code === "P2002") {
      res.status(409).json({
        message: "Biometric reference already registered for this org/provider",
      });
      return;
    }
    console.error("v1 updateBiometric error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}
