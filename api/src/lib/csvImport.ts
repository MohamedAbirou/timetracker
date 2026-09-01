import { z } from "zod";

/**
 * CSV Employee Import Service
 *
 * Provides validation and parsing for employee data from various sources.
 * Supports multi-format employee records with flexible schema mapping.
 */

export interface EmployeeImportRecord {
  email: string;
  fullName: string;
  role?: "OWNER" | "ADMIN" | "MANAGER" | "MEMBER";
  department?: string;
  jobTitle?: string;
  timezone?: string;
  metadata?: Record<string, unknown>;
}

/**
 * CSV column mapping configuration
 * Maps CSV column names to EmployeeImportRecord fields
 */
export interface CSVColumnMapping {
  email: string; // Required: column name for email
  fullName: string; // Required: column name for full name (or use firstName + lastName)
  firstName?: string; // Optional: firstName column (combines with lastName if fullName not provided)
  lastName?: string; // Optional: lastName column
  role?: string; // Optional: role column
  department?: string; // Optional: department column
  jobTitle?: string; // Optional: job title column
  timezone?: string; // Optional: timezone column
}

/**
 * Parse CSV text into array of EmployeeImportRecord
 * Handles various CSV formats with flexible column mapping
 */
export function parseCSV(
  csvText: string,
  mapping: CSVColumnMapping,
): EmployeeImportRecord[] {
  const lines = csvText.trim().split("\n");
  if (lines.length < 2) {
    throw new Error("CSV must contain at least header and one data row");
  }

  const headers = parseCSVLine(lines[0]);
  const headerMap = createHeaderMap(headers);

  const records: EmployeeImportRecord[] = [];

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue; // Skip empty lines

    const values = parseCSVLine(line);
    const record = mapRowToRecord(values, headers, headerMap, mapping);

    if (record) {
      records.push(record);
    }
  }

  if (records.length === 0) {
    throw new Error("No valid employee records found in CSV");
  }

  return records;
}

/**
 * Validate parsed employee records
 * Ensures all required fields are present and have valid format
 */
export function validateRecords(records: EmployeeImportRecord[]): {
  valid: EmployeeImportRecord[];
  errors: Array<{ rowNumber: number; email?: string; error: string }>;
} {
  const valid: EmployeeImportRecord[] = [];
  const errors: Array<{ rowNumber: number; email?: string; error: string }> =
    [];

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const roleValues = new Set(["OWNER", "ADMIN", "MANAGER", "MEMBER"]);
  const seenEmails = new Set<string>();

  records.forEach((record, index) => {
    const rowNumber = index + 2; // +2 for header and 1-based indexing

    try {
      // Validate email
      if (!record.email || !emailRegex.test(record.email)) {
        throw new Error(`Invalid email format: ${record.email}`);
      }

      // Check for duplicates
      if (seenEmails.has(record.email)) {
        throw new Error(`Duplicate email in CSV: ${record.email}`);
      }
      seenEmails.add(record.email);

      // Validate name
      if (!record.fullName || record.fullName.trim().length === 0) {
        throw new Error("Full name is required");
      }

      // Validate role if provided
      if (record.role && !roleValues.has(record.role)) {
        throw new Error(
          `Invalid role: ${record.role}. Must be OWNER, ADMIN, MANAGER, or MEMBER`,
        );
      }

      valid.push(record);
    } catch (err) {
      errors.push({
        rowNumber,
        email: record.email,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  return { valid, errors };
}

/**
 * Parse a single CSV line, handling quoted values
 */
function parseCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    const nextChar = line[i + 1];

    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        current += '"';
        i++; // Skip next quote
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }

  result.push(current.trim());
  return result;
}

/**
 * Create a case-insensitive map of column names to indices
 */
function createHeaderMap(headers: string[]): Map<string, number> {
  const map = new Map<string, number>();
  headers.forEach((header, index) => {
    map.set(header.toLowerCase().trim(), index);
  });
  return map;
}

/**
 * Map a CSV row to an EmployeeImportRecord
 */
function mapRowToRecord(
  values: string[],
  headers: string[],
  headerMap: Map<string, number>,
  mapping: CSVColumnMapping,
): EmployeeImportRecord | null {
  const getValue = (columnName: string | undefined): string | undefined => {
    if (!columnName) return undefined;
    const index = headerMap.get(columnName.toLowerCase().trim());
    return index !== undefined ? values[index] : undefined;
  };

  const email = getValue(mapping.email);
  if (!email) return null;

  let fullName = getValue(mapping.fullName);
  if (!fullName && mapping.firstName && mapping.lastName) {
    const firstName = getValue(mapping.firstName) || "";
    const lastName = getValue(mapping.lastName) || "";
    fullName = `${firstName} ${lastName}`.trim();
  }

  if (!fullName) return null;

  const role = getValue(mapping.role);
  const department = getValue(mapping.department);
  const jobTitle = getValue(mapping.jobTitle);
  const timezone = getValue(mapping.timezone);

  return {
    email,
    fullName,
    role: role && isValidRole(role) ? (role as any) : undefined,
    department,
    jobTitle,
    timezone,
    metadata: {
      importedAt: new Date().toISOString(),
    },
  };
}

function isValidRole(role: string): boolean {
  return ["OWNER", "ADMIN", "MANAGER", "MEMBER"].includes(role.toUpperCase());
}
