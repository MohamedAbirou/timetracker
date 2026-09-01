/**
 * Audit Logging Module
 *
 * Tracks sensitive operations for compliance and security
 * Immutable audit trail for compliance requirements
 */

import { Request } from "express";
import prisma from "../lib/prisma";

export type AuditAction =
  | "AUTH_LOGIN"
  | "AUTH_LOGOUT"
  | "AUTH_PASSWORD_CHANGE"
  | "AUTH_PASSWORD_RESET"
  | "ORG_CREATE"
  | "ORG_UPDATE"
  | "ORG_DELETE"
  | "MEMBER_ADD"
  | "MEMBER_REMOVE"
  | "MEMBER_UPDATE"
  | "PLAN_CREATE"
  | "PLAN_UPDATE"
  | "PLAN_DELETE"
  | "SUBSCRIPTION_CREATE"
  | "SUBSCRIPTION_UPDATE"
  | "SUBSCRIPTION_CANCEL"
  | "CSV_IMPORT"
  | "ADMIN_ACTION"
  | "BILLING_WEBHOOK";

export interface AuditLogEntry {
  action: AuditAction;
  userId?: string;
  orgId?: string;
  resourceId?: string;
  resourceType?: string;
  changes?: Record<string, any>;
  metadata?: Record<string, any>;
}

/**
 * Create an audit log entry
 * This is the primary method for logging sensitive operations
 */
export async function createAuditLog(
  entry: AuditLogEntry,
  req?: Request,
): Promise<void> {
  try {
    // Note: AuditLog table should be added to Prisma schema
    // For now, we log to console in JSON format
    const logEntry = {
      timestamp: new Date().toISOString(),
      action: entry.action,
      userId: entry.userId || (req as any)?.user?.userId,
      orgId: entry.orgId || (req as any)?.orgId,
      resourceId: entry.resourceId,
      resourceType: entry.resourceType,
      changes: entry.changes,
      metadata: {
        ip: req?.ip,
        userAgent: req?.headers["user-agent"],
        ...entry.metadata,
      },
    };

    // TODO: Implement database storage when AuditLog model is added
    // For now, log to file or console
    console.log(
      JSON.stringify({
        level: "audit",
        ...logEntry,
      }),
    );
  } catch (err) {
    // Don't fail the operation if audit logging fails
    console.error("Audit logging failed:", err);
  }
}

/**
 * Audit log helper: Authentication events
 */
export async function auditAuthEvent(
  action:
    | "AUTH_LOGIN"
    | "AUTH_LOGOUT"
    | "AUTH_PASSWORD_CHANGE"
    | "AUTH_PASSWORD_RESET",
  userId: string,
  metadata?: Record<string, any>,
  req?: Request,
): Promise<void> {
  return createAuditLog(
    {
      action,
      userId,
      metadata,
    },
    req,
  );
}

/**
 * Audit log helper: Organization events
 */
export async function auditOrgEvent(
  action: "ORG_CREATE" | "ORG_UPDATE" | "ORG_DELETE",
  orgId: string,
  userId: string,
  changes?: Record<string, any>,
  req?: Request,
): Promise<void> {
  return createAuditLog(
    {
      action,
      orgId,
      userId,
      resourceType: "Organization",
      changes,
    },
    req,
  );
}

/**
 * Audit log helper: Member events
 */
export async function auditMemberEvent(
  action: "MEMBER_ADD" | "MEMBER_REMOVE" | "MEMBER_UPDATE",
  orgId: string,
  userId: string,
  memberId: string,
  changes?: Record<string, any>,
  req?: Request,
): Promise<void> {
  return createAuditLog(
    {
      action,
      orgId,
      userId,
      resourceId: memberId,
      resourceType: "Member",
      changes,
    },
    req,
  );
}

/**
 * Audit log helper: Plan events
 */
export async function auditPlanEvent(
  action: "PLAN_CREATE" | "PLAN_UPDATE" | "PLAN_DELETE",
  planId: string,
  userId: string,
  changes?: Record<string, any>,
  req?: Request,
): Promise<void> {
  return createAuditLog(
    {
      action,
      userId,
      resourceId: planId,
      resourceType: "Plan",
      changes,
    },
    req,
  );
}

/**
 * Audit log helper: Subscription events
 */
export async function auditSubscriptionEvent(
  action: "SUBSCRIPTION_CREATE" | "SUBSCRIPTION_UPDATE" | "SUBSCRIPTION_CANCEL",
  orgId: string,
  userId: string,
  subscriptionId: string,
  changes?: Record<string, any>,
  req?: Request,
): Promise<void> {
  return createAuditLog(
    {
      action,
      orgId,
      userId,
      resourceId: subscriptionId,
      resourceType: "Subscription",
      changes,
    },
    req,
  );
}

/**
 * Audit log helper: CSV import events
 */
export async function auditCSVImportEvent(
  orgId: string,
  userId: string,
  stats: { created: number; updated: number; skipped: number; errors: number },
  req?: Request,
): Promise<void> {
  return createAuditLog(
    {
      action: "CSV_IMPORT",
      orgId,
      userId,
      metadata: stats,
    },
    req,
  );
}

/**
 * Audit log helper: Admin actions
 */
export async function auditAdminAction(
  userId: string,
  actionType: string,
  resourceType: string,
  resourceId: string,
  changes?: Record<string, any>,
  req?: Request,
): Promise<void> {
  return createAuditLog(
    {
      action: "ADMIN_ACTION",
      userId,
      resourceId,
      resourceType,
      changes,
      metadata: { actionType },
    },
    req,
  );
}

/**
 * Audit log helper: Billing webhook events
 */
export async function auditWebhookEvent(
  eventType: string,
  metadata: Record<string, any>,
  req?: Request,
): Promise<void> {
  return createAuditLog(
    {
      action: "BILLING_WEBHOOK",
      metadata: { eventType, ...metadata },
    },
    req,
  );
}

/**
 * Retrieve audit logs for an organization
 * TODO: Implement pagination and filtering
 */
export async function getAuditLogs(
  orgId: string,
  options?: {
    action?: AuditAction;
    userId?: string;
    startDate?: Date;
    endDate?: Date;
    limit?: number;
    offset?: number;
  },
): Promise<any[]> {
  // TODO: Query from AuditLog table
  // For now, return empty array
  return [];
}

/**
 * Export audit logs for compliance
 * TODO: Implement export to CSV/JSON
 */
export async function exportAuditLogs(
  orgId: string,
  format: "json" | "csv" = "json",
  startDate?: Date,
  endDate?: Date,
): Promise<string> {
  // TODO: Export from AuditLog table
  return format === "json" ? "[]" : "";
}
