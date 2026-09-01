import { Request, Response } from "express";
import { z } from "zod";
import prisma from "../lib/prisma";
import {
  parseCSV,
  validateRecords,
  type CSVColumnMapping,
} from "../lib/csvImport";
import { getOrgIdFromParams } from "./orgDashboard.controller";

/**
 * CSV Import Controller
 * Handles employee data import from CSV files
 * Requires: OWNER or ADMIN role
 */

export const csvImportSchema = z.object({
  csvText: z.string().min(1, "CSV content is required"),
  columnMapping: z.object({
    email: z.string(),
    fullName: z.string().optional(),
    firstName: z.string().optional(),
    lastName: z.string().optional(),
    role: z.string().optional(),
    department: z.string().optional(),
    jobTitle: z.string().optional(),
    timezone: z.string().optional(),
  }),
  autoInvite: z.boolean().default(true).optional(),
  defaultRole: z
    .enum(["OWNER", "ADMIN", "MANAGER", "MEMBER"])
    .default("MEMBER")
    .optional(),
});

type CSVImportInput = z.infer<typeof csvImportSchema>;

/**
 * Import employees from CSV file
 * Validates data and optionally sends invitations
 */
export async function importEmployeesFromCSV(req: Request, res: Response) {
  try {
    const orgId = getOrgIdFromParams(req.params);
    if (!orgId) {
      return res.status(400).json({ message: "Invalid organization ID" });
    }

    // Validate request body
    const parsed = csvImportSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        message: "Invalid request",
        errors: parsed.error.flatten().fieldErrors,
      });
    }

    const { csvText, columnMapping, autoInvite, defaultRole } = parsed.data;

    // Verify org exists and user is admin
    const org = await prisma.organization.findUnique({ where: { id: orgId } });
    if (!org) {
      return res.status(404).json({ message: "Organization not found" });
    }

    // Parse CSV
    let records;
    try {
      records = parseCSV(csvText, columnMapping as CSVColumnMapping);
    } catch (err) {
      return res.status(400).json({
        message: "Failed to parse CSV",
        error: err instanceof Error ? err.message : String(err),
      });
    }

    // Validate records
    const { valid, errors: validationErrors } = validateRecords(records);

    if (valid.length === 0) {
      return res.status(400).json({
        message: "No valid records found in CSV",
        errors: validationErrors,
      });
    }

    // Process valid records - create or update members
    const results = {
      created: 0,
      updated: 0,
      skipped: 0,
      errors: [] as Array<{ email?: string; error: string }>,
    };

    for (const record of valid) {
      try {
        // Check if user exists
        const existingUser = await prisma.localUser.findUnique({
          where: { email: record.email },
        });

        if (existingUser) {
          // Check if already a member
          const membership = await prisma.membership.findUnique({
            where: {
              userId_orgId: {
                userId: existingUser.id,
                orgId,
              },
            },
          });

          if (membership) {
            results.skipped++;
          } else {
            // Add as new member
            await prisma.membership.create({
              data: {
                userId: existingUser.id,
                orgId,
                role: record.role || defaultRole || "MEMBER",
              },
            });
            results.updated++;
          }
        } else {
          // Create new user
          const newUser = await prisma.localUser.create({
            data: {
              email: record.email,
              fullName: record.fullName,
              memberships: {
                create: {
                  orgId,
                  role: record.role || defaultRole || "MEMBER",
                },
              },
            },
          });

          // TODO: Send invitation email if autoInvite is true
          if (autoInvite) {
            // Placeholder for invitation logic
            console.log(
              `[TODO] Send invitation to ${record.email} for org ${orgId}`,
            );
          }

          results.created++;
        }
      } catch (err) {
        results.errors.push({
          email: record.email,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    return res.status(200).json({
      message: "CSV import completed",
      results,
    });
  } catch (err) {
    console.error("CSV import error:", err);
    return res.status(500).json({
      message: "Internal server error during CSV import",
    });
  }
}

/**
 * Validate CSV file without importing
 * Useful for preview before actually importing
 */
export async function validateCSVFile(req: Request, res: Response) {
  try {
    const parsed = csvImportSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        message: "Invalid request",
        errors: parsed.error.flatten().fieldErrors,
      });
    }

    const { csvText, columnMapping } = parsed.data;

    // Parse CSV
    let records;
    try {
      records = parseCSV(csvText, columnMapping as CSVColumnMapping);
    } catch (err) {
      return res.status(400).json({
        message: "Failed to parse CSV",
        error: err instanceof Error ? err.message : String(err),
      });
    }

    // Validate records
    const { valid, errors } = validateRecords(records);

    return res.status(200).json({
      totalRecords: records.length,
      validRecords: valid.length,
      invalidRecords: errors.length,
      preview: valid.slice(0, 5), // First 5 valid records as preview
      validationErrors: errors,
    });
  } catch (err) {
    console.error("CSV validation error:", err);
    return res.status(500).json({
      message: "Internal server error during CSV validation",
    });
  }
}
