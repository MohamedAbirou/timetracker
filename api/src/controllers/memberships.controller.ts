import { Request, Response } from "express";
import prisma from "../lib/prisma";
import { OrgRole } from "@prisma/client";
import {
  getUserVisibilityMode,
  getVisibleTrackedUserIds,
} from "../lib/trackedUserAccess";
import { z } from "zod";

// ── Validation schemas ───────────────────────────────────────

const updateMemberSchema = z.object({
  role: z.enum(["ADMIN", "MANAGER", "MEMBER"]).optional(),
  isActive: z.boolean().optional(),
  jobTitle: z.string().optional().nullable(),
});

// ── Endpoints ────────────────────────────────────────────────

/**
 * GET /api/organizations/:orgId/members
 * List all members of the organization.
 */
export async function listMembers(req: Request, res: Response): Promise<void> {
  try {
    const orgId = req.params.orgId as string;

    const visibilityMode = getUserVisibilityMode(req);
    const visibleTrackedUserIds =
      visibilityMode === "all"
        ? null
        : await getVisibleTrackedUserIds(req, orgId);
    const visibleUserIds =
      visibilityMode === "all"
        ? undefined
        : Array.from(
            new Set<number>([req.user!.id, ...(visibleTrackedUserIds ?? [])]),
          );

    const members = await prisma.membership.findMany({
      where: {
        orgId,
        ...(visibleUserIds ? { userId: { in: visibleUserIds } } : {}),
      },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            fullName: true,
            avatarUrl: true,
          },
        },
      },
      orderBy: [
        { role: "asc" }, // OWNER first
        { createdAt: "asc" },
      ],
    });

    res.json({
      members: members.map((m) => ({
        id: m.id,
        userId: m.userId,
        email: m.user.email,
        fullName: m.user.fullName,
        avatarUrl: m.user.avatarUrl,
        role: m.role,
        jobTitle: m.jobTitle,
        isActive: m.isActive,
        joinedAt: m.createdAt,
      })),
    });
  } catch (error) {
    console.error("List members error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * PATCH /api/organizations/:orgId/members/:userId
 * Update a member's role, status, or job title.
 * Cannot change OWNER role. Cannot demote yourself if OWNER.
 */
export async function updateMember(req: Request, res: Response): Promise<void> {
  try {
    const orgId = req.params.orgId as string;
    const targetUserId = parseInt(req.params.userId as string, 10);

    const parsed = updateMemberSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ message: "Validation error", errors: parsed.error.flatten() });
      return;
    }

    // Fetch target membership
    const target = await prisma.membership.findUnique({
      where: { userId_orgId: { userId: targetUserId, orgId } },
    });

    if (!target) {
      res.status(404).json({ message: "Member not found" });
      return;
    }

    // Cannot change OWNER
    if (target.role === "OWNER") {
      res.status(403).json({ message: "Cannot modify the organization owner" });
      return;
    }

    const updated = await prisma.membership.update({
      where: { id: target.id },
      data: parsed.data,
      include: {
        user: {
          select: { id: true, email: true, fullName: true },
        },
      },
    });

    res.json({
      message: "Member updated",
      member: {
        userId: updated.userId,
        email: updated.user.email,
        fullName: updated.user.fullName,
        role: updated.role,
        jobTitle: updated.jobTitle,
        isActive: updated.isActive,
      },
    });
  } catch (error) {
    console.error("Update member error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * DELETE /api/organizations/:orgId/members/:userId
 * Remove a member from the organization.
 * Cannot remove the OWNER.
 */
export async function removeMember(req: Request, res: Response): Promise<void> {
  try {
    const orgId = req.params.orgId as string;
    const targetUserId = parseInt(req.params.userId as string, 10);

    const target = await prisma.membership.findUnique({
      where: { userId_orgId: { userId: targetUserId, orgId } },
    });

    if (!target) {
      res.status(404).json({ message: "Member not found" });
      return;
    }

    if (target.role === "OWNER") {
      res.status(403).json({ message: "Cannot remove the organization owner" });
      return;
    }

    await prisma.membership.delete({ where: { id: target.id } });

    res.json({ message: "Member removed" });
  } catch (error) {
    console.error("Remove member error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}
