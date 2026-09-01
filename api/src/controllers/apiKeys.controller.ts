import { Request, Response } from "express";
import prisma from "../lib/prisma";
import { generateApiKey } from "../lib/apiKey";
import { z } from "zod";

const VALID_SCOPES = [
  "users:read",
  "users:write",
  "activities:read",
  "screenshots:read",
  "attendance:read",
  "attendance:write",
  "biometrics:read",
  "biometrics:write",
  "events:read",
  "all:read",
  "all:write",
] as const;

const createKeySchema = z.object({
  name: z.string().min(1, "Key name is required"),
  scopes: z.array(z.enum(VALID_SCOPES)).min(1, "At least one scope required"),
});

const updateKeySchema = z.object({
  name: z.string().min(1).optional(),
  scopes: z.array(z.enum(VALID_SCOPES)).min(1).optional(),
  isActive: z.boolean().optional(),
});

/**
 * POST /api/organizations/:orgId/api-keys
 * Create a new API key. Returns the raw key ONCE.
 */
export async function createApiKey(req: Request, res: Response): Promise<void> {
  try {
    const orgId = req.params.orgId as string;

    const parsed = createKeySchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ message: "Validation error", errors: parsed.error.flatten() });
      return;
    }

    const { name, scopes } = parsed.data;
    const { raw, hash, hint } = generateApiKey();

    const apiKey = await prisma.apiKey.create({
      data: {
        orgId,
        name,
        keyHash: hash,
        hint,
        scopes,
        createdByUserId: req.user!.id,
      },
    });

    res.status(201).json({
      message:
        "API key created. Store the key securely — it won't be shown again.",
      rawKey: raw,
      apiKey: {
        id: apiKey.id,
        name: apiKey.name,
        hint: `azora_...${apiKey.hint}`,
        scopes: apiKey.scopes,
        isActive: true,
        lastUsedAt: null,
        createdBy: req.user!.fullName || req.user!.email,
        createdAt: apiKey.createdAt,
      },
    });
  } catch (error) {
    console.error("Create API key error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * GET /api/organizations/:orgId/api-keys
 * List all API keys for the organization.
 */
export async function listApiKeys(req: Request, res: Response): Promise<void> {
  try {
    const orgId = req.params.orgId as string;

    const keys = await prisma.apiKey.findMany({
      where: { orgId },
      include: {
        createdBy: { select: { fullName: true, email: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    res.json({
      apiKeys: keys.map((k) => ({
        id: k.id,
        name: k.name,
        hint: `azora_...${k.hint}`,
        scopes: k.scopes,
        isActive: k.isActive,
        lastUsedAt: k.lastUsedAt,
        createdBy: k.createdBy.fullName,
        createdAt: k.createdAt,
      })),
    });
  } catch (error) {
    console.error("List API keys error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * PATCH /api/organizations/:orgId/api-keys/:keyId
 * Update an API key's name, scopes, or active status.
 */
export async function updateApiKey(req: Request, res: Response): Promise<void> {
  try {
    const orgId = req.params.orgId as string;
    const keyId = req.params.keyId as string;

    const parsed = updateKeySchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ message: "Validation error", errors: parsed.error.flatten() });
      return;
    }

    const key = await prisma.apiKey.findFirst({
      where: { id: keyId, orgId },
    });

    if (!key) {
      res.status(404).json({ message: "API key not found" });
      return;
    }

    const updated = await prisma.apiKey.update({
      where: { id: keyId },
      data: parsed.data,
    });

    res.json({
      message: "API key updated",
      apiKey: {
        id: updated.id,
        name: updated.name,
        hint: `azora_...${updated.hint}`,
        scopes: updated.scopes,
        isActive: updated.isActive,
      },
    });
  } catch (error) {
    console.error("Update API key error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * DELETE /api/organizations/:orgId/api-keys/:keyId
 * Revoke (soft-delete) an API key.
 */
export async function revokeApiKey(req: Request, res: Response): Promise<void> {
  try {
    const orgId = req.params.orgId as string;
    const keyId = req.params.keyId as string;

    const key = await prisma.apiKey.findFirst({
      where: { id: keyId, orgId },
    });

    if (!key) {
      res.status(404).json({ message: "API key not found" });
      return;
    }

    await prisma.apiKey.update({
      where: { id: keyId },
      data: { isActive: false },
    });

    res.json({ message: "API key revoked" });
  } catch (error) {
    console.error("Revoke API key error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}
