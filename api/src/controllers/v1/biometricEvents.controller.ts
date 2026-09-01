import { Request, Response } from "express";
import prisma from "../../lib/prisma";
import { AttendanceType } from "@prisma/client";
import z from "zod";

// ── Validation schemas ───────────────────────────────────────

const createEventSchema = z.object({
  provider: z.string().min(1),
  externalDeviceId: z.string().min(1),
  externalBiometricRef: z.string().min(1),
  actionType: z.string().min(1),
  timestamp: z.string().datetime(),
  rawPayload: z.record(z.unknown()).optional(),
});

const updateEventSchema = z.object({
  actionType: z.string().optional(),
  status: z.string().optional(),
  userId: z.number().int().optional(),
  attendanceLogId: z.number().int().optional(),
  timestamp: z.string().datetime().optional(),
  rawPayload: z.record(z.unknown()).optional(),
});

// ── Endpoints ────────────────────────────────────────────────

/**
 * GET /client/v1/biometric-events
 * List raw biometric event logs (org-scoped).
 *
 * Query: ?status, ?provider, ?from, ?to, ?limit, ?offset
 */
export async function listBiometricEvents(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.apiKey!.orgId;
    const query = req.query as Record<string, string>;
    const {
      status,
      provider,
      from = query.startDate,
      to = query.endDate,
      userId,
      limit = "100",
      offset = "0",
    } = query;

    const where: any = { orgId };
    if (status) where.status = status;
    if (provider) where.provider = provider;
    if (userId) where.userId = parseInt(userId, 10);
    if (from || to) {
      where.timestamp = {};
      if (from) where.timestamp.gte = new Date(from);
      if (to) where.timestamp.lte = new Date(to);
    }

    const events = await prisma.biometricEvent.findMany({
      where,
      take: Math.min(parseInt(limit, 10), 500),
      skip: parseInt(offset, 10),
      orderBy: { timestamp: "desc" },
    });

    res.json({
      events: events.map((event) => ({
        id: event.id,
        userId: event.userId,
        type: event.actionType.toUpperCase(),
        result: event.status.toUpperCase(),
        device: event.externalDeviceId,
        provider: event.provider,
        externalDeviceId: event.externalDeviceId,
        externalBiometricRef: event.externalBiometricRef,
        actionType: event.actionType,
        timestamp: event.timestamp.toISOString(),
        status: event.status,
        attendanceLogId: event.attendanceLogId,
        createdAt: event.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error("v1 listBiometricEvents error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * POST /client/v1/biometric-event
 * Log a biometric attendance event from hardware.
 *
 * Logic:
 * 1. Insert raw event into BiometricEvent
 * 2. Try to find BiometricRegistration matching ref + provider
 * 3. If found → create AttendanceLog for that user
 * 4. Update BiometricEvent with userId + attendanceLogId + status
 */
export async function createBiometricEvent(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.apiKey!.orgId;
    const body = req.body as Record<string, unknown>;

    const provider = String(body.provider ?? body.type ?? "manual").trim();
    const externalDeviceId = String(
      body.externalDeviceId ?? body.location ?? "manual-device",
    ).trim();
    const actionTypeRaw = String(body.actionType ?? body.type ?? "verified")
      .trim()
      .toLowerCase();
    const timestamp = String(body.timestamp ?? new Date().toISOString()).trim();
    const rawPayload =
      (body.rawPayload as Record<string, unknown> | undefined) ??
      (body.metadata as Record<string, unknown> | undefined);
    const userId =
      body.userId !== undefined && body.userId !== null
        ? Number(body.userId)
        : undefined;
    const externalBiometricRef = String(
      body.externalBiometricRef ??
        body.signature ??
        (userId ? `direct-user-${userId}` : ""),
    ).trim();

    if (!provider || !externalDeviceId || !externalBiometricRef) {
      res.status(400).json({
        message:
          "provider/type, externalDeviceId/location, and externalBiometricRef/signature are required",
      });
      return;
    }

    const parsedTimestamp = new Date(timestamp);
    if (Number.isNaN(parsedTimestamp.getTime())) {
      res
        .status(400)
        .json({ message: "timestamp must be a valid ISO datetime" });
      return;
    }

    // Step 1: Insert raw event
    const event = await prisma.biometricEvent.create({
      data: {
        orgId,
        provider,
        externalDeviceId,
        externalBiometricRef,
        actionType: actionTypeRaw,
        timestamp: parsedTimestamp,
        status: "pending",
        rawPayload: (rawPayload || undefined) as any,
      },
    });

    let resolvedUserId: number | null = null;

    if (userId !== undefined && !Number.isNaN(userId)) {
      const membership = await prisma.membership.findUnique({
        where: { userId_orgId: { userId, orgId } },
        select: { userId: true, isActive: true },
      });

      if (!membership || !membership.isActive) {
        await prisma.biometricEvent.update({
          where: { id: event.id },
          data: { status: "failed" },
        });

        res.status(404).json({
          status: "failed",
          eventId: event.id,
          message: "User not found in this organization",
        });
        return;
      }

      resolvedUserId = membership.userId;
    }

    // Step 2: Try to resolve user from biometric ref when not passed directly
    if (resolvedUserId === null) {
      const registration = await prisma.biometricRegistration.findUnique({
        where: {
          orgId_provider_externalBiometricRef: {
            orgId,
            provider,
            externalBiometricRef,
          },
        },
      });

      if (!registration) {
        await prisma.biometricEvent.update({
          where: { id: event.id },
          data: { status: "unregistered_ref" },
        });

        res.json({
          eventId: event.id,
          status: "unregistered_ref",
          message: "Biometric reference not registered to any user",
        });
        return;
      }

      resolvedUserId = registration.userId;
    }

    // Step 3: Map actionType to AttendanceType
    const attendanceTypeMap: Record<string, AttendanceType> = {
      clock_in: "clock_in",
      clock_out: "clock_out",
      break_start: "break_start",
      break_end: "break_end",
    };

    const attendanceType = attendanceTypeMap[actionTypeRaw];
    if (!attendanceType) {
      await prisma.biometricEvent.update({
        where: { id: event.id },
        data: {
          status: "success",
          userId: resolvedUserId,
        },
      });

      res.json({
        status: "success",
        eventId: event.id,
        timestamp: parsedTimestamp.toISOString(),
        userId: resolvedUserId,
        message:
          "Biometric event recorded without an attendance mutation. Use actionType/type clock_in, clock_out, break_start, or break_end to create attendance logs.",
      });
      return;
    }

    // Step 4: Create attendance log + update event
    const attendanceLog = await prisma.attendanceLog.create({
      data: {
        userId: resolvedUserId,
        orgId,
        type: attendanceType,
        timestamp: parsedTimestamp,
        note: `Biometric: ${provider} / ${externalDeviceId}`,
      },
    });

    await prisma.biometricEvent.update({
      where: { id: event.id },
      data: {
        status: "success",
        userId: resolvedUserId,
        attendanceLogId: attendanceLog.id,
      },
    });

    res.json({
      status: "success",
      eventId: event.id,
      timestamp: parsedTimestamp.toISOString(),
      userId: resolvedUserId,
      attendanceLogId: attendanceLog.id,
    });
  } catch (error) {
    console.error("v1 createBiometricEvent error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * PATCH /client/v1/biometric-event/:id
 * Update a biometric event.
 */
export async function updateBiometricEvent(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.apiKey!.orgId;
    const id = req.params.id as string;

    const parsed = updateEventSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ message: "Validation error", errors: parsed.error.flatten() });
      return;
    }

    const event = await prisma.biometricEvent.findFirst({
      where: { id, orgId },
    });

    if (!event) {
      res.status(404).json({ message: "Biometric event not found" });
      return;
    }

    const data: any = { ...parsed.data };
    if (data.timestamp) {
      data.timestamp = new Date(data.timestamp);
    }

    const updatedEvent = await prisma.biometricEvent.update({
      where: { id },
      data,
    });

    res.json(updatedEvent);
  } catch (error) {
    console.error("v1 updateBiometricEvent error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}
