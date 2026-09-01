import { test } from "node:test";
import assert from "node:assert";
import {
  parseCSV,
  validateRecords,
  type EmployeeImportRecord,
  type CSVColumnMapping,
} from "./csvImport";

test("CSV import and validation", async (t) => {
  await t.test("parses basic CSV with standard columns", () => {
    const csv = `Email,Name,Role
john@example.com,John Doe,OWNER
jane@example.com,Jane Smith,ADMIN
bob@example.com,Bob Jones,MEMBER`;

    const mapping: CSVColumnMapping = {
      email: "Email",
      fullName: "Name",
      role: "Role",
    };

    const records = parseCSV(csv, mapping);

    assert.strictEqual(records.length, 3);
    assert.strictEqual(records[0].email, "john@example.com");
    assert.strictEqual(records[0].fullName, "John Doe");
    assert.strictEqual(records[0].role, "OWNER");
  });

  await t.test("handles firstName + lastName separation", () => {
    const csv = `Email,FirstName,LastName
john@example.com,John,Doe
jane@example.com,Jane,Smith`;

    const mapping: CSVColumnMapping = {
      email: "Email",
      fullName: "Combined",
      firstName: "FirstName",
      lastName: "LastName",
    };

    const records = parseCSV(csv, mapping);

    assert.strictEqual(records.length, 2);
    assert.strictEqual(records[0].fullName, "John Doe");
    assert.strictEqual(records[1].fullName, "Jane Smith");
  });

  await t.test("handles quoted CSV values with commas", () => {
    const csv = `Email,Name,Department
john@example.com,"Doe, John",Engineering
jane@example.com,"Smith, Jane",Sales & Marketing`;

    const mapping: CSVColumnMapping = {
      email: "Email",
      fullName: "Name",
      department: "Department",
    };

    const records = parseCSV(csv, mapping);

    assert.strictEqual(records.length, 2);
    assert.strictEqual(records[0].fullName, "Doe, John");
    assert.strictEqual(records[1].department, "Sales & Marketing");
  });

  await t.test("validates email format", () => {
    const records: EmployeeImportRecord[] = [
      { email: "invalid-email", fullName: "John Doe" },
      { email: "john@example.com", fullName: "John Doe" },
      { email: "jane@company.org", fullName: "Jane Smith" },
    ];

    const { valid, errors } = validateRecords(records);

    assert.strictEqual(valid.length, 2);
    assert.strictEqual(errors.length, 1);
    assert.strictEqual(errors[0].error.includes("Invalid email"), true);
  });

  await t.test("detects duplicate emails", () => {
    const records: EmployeeImportRecord[] = [
      { email: "john@example.com", fullName: "John Doe" },
      { email: "john@example.com", fullName: "John Smith" }, // Duplicate
    ];

    const { valid, errors } = validateRecords(records);

    assert.strictEqual(valid.length, 1);
    assert.strictEqual(errors.length, 1);
    assert.strictEqual(errors[0].error.includes("Duplicate"), true);
  });

  await t.test("validates role values", () => {
    const records: (EmployeeImportRecord | any)[] = [
      { email: "john@example.com", fullName: "John Doe", role: "OWNER" },
      { email: "jane@example.com", fullName: "Jane Smith", role: "INVALID" },
    ];

    const { valid, errors } = validateRecords(
      records as EmployeeImportRecord[],
    );

    assert.strictEqual(valid.length, 1);
    assert.strictEqual(errors.length, 1);
    assert.strictEqual(errors[0].error.includes("Invalid role"), true);
  });

  await t.test("skips empty lines in CSV", () => {
    const csv = `Email,Name

john@example.com,John Doe

jane@example.com,Jane Smith

`;

    const mapping: CSVColumnMapping = {
      email: "Email",
      fullName: "Name",
    };

    const records = parseCSV(csv, mapping);

    assert.strictEqual(records.length, 2);
    assert.strictEqual(records[0].email, "john@example.com");
    assert.strictEqual(records[1].email, "jane@example.com");
  });

  await t.test("handles whitespace in column names", () => {
    const csv = `  Email  ,  Full Name  ,  Role  
john@example.com,John Doe,OWNER
jane@example.com,Jane Smith,ADMIN`;

    const mapping: CSVColumnMapping = {
      email: "Email",
      fullName: "Full Name",
      role: "Role",
    };

    const records = parseCSV(csv, mapping);

    assert.strictEqual(records.length, 2);
    assert.strictEqual(records[0].email, "john@example.com");
  });

  await t.test("includes metadata on imported records", () => {
    const csv = `Email,Name
john@example.com,John Doe`;

    const mapping: CSVColumnMapping = {
      email: "Email",
      fullName: "Name",
    };

    const records = parseCSV(csv, mapping);

    assert.strictEqual(records[0].metadata?.importedAt !== undefined, true);
  });
});
