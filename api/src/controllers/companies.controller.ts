import { Request, Response } from "express";
import prisma from "../lib/prisma";

/**
 * GET /api/companies
 * Return all active companies. Admins/super-admins use this to pick a company filter.
 */
export async function getCompanies(
  _req: Request,
  res: Response,
): Promise<void> {
  try {
    const companies = await prisma.company.findMany({
      where: { isActive: true },
      select: {
        id: true,
        crmCompanyId: true,
        name: true,
      },
      orderBy: { name: "asc" },
    });

    res.json({ companies });
  } catch (error) {
    console.error("Error fetching companies:", error);
    res.status(500).json({ message: "Failed to fetch companies" });
  }
}
