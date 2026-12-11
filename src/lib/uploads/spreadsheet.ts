import Papa from "papaparse";
import * as XLSX from "xlsx";

export const MAX_SPREADSHEET_ROWS = 500;

export interface ParsedSpreadsheetResult {
  formattedText: string;
  totalRowsParsed: number;
  rowsTruncated: boolean;
}

function formatCellValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) {
    return value.toISOString();
  }
  return String(value).replace(/\s+/g, " ").trim();
}

function isRowNonEmpty(row: string[]): boolean {
  return row.some((cell) => cell.length > 0);
}

export function parseCsvBuffer(buffer: Buffer): ParsedSpreadsheetResult {
  const text = buffer.toString("utf8");
  const parsed = Papa.parse<string[]>(text, {
    skipEmptyLines: "greedy",
  });

  if (parsed.errors.length > 0 && parsed.data.length === 0) {
    throw new Error("Could not parse this CSV file.");
  }

  const cleanedRows = parsed.data
    .map((row) => row.map((cell) => formatCellValue(cell)))
    .filter(isRowNonEmpty);

  if (cleanedRows.length === 0) {
    throw new Error("No readable rows found in this CSV file.");
  }

  const rowsTruncated = cleanedRows.length > MAX_SPREADSHEET_ROWS;
  const sliced = cleanedRows.slice(0, MAX_SPREADSHEET_ROWS);

  const formattedLines = sliced.map(
    (row, idx) => `Row ${idx + 1}: ${JSON.stringify(row)}`,
  );

  return {
    formattedText: formattedLines.join("\n"),
    totalRowsParsed: sliced.length,
    rowsTruncated,
  };
}

export function parseExcelBuffer(buffer: Buffer): ParsedSpreadsheetResult {
  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(buffer, {
      type: "buffer",
      cellDates: true,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : "";
    if (
      msg.includes("password") ||
      msg.includes("encrypt") ||
      msg.includes("decrypt")
    ) {
      throw new Error(
        "This Excel file is password-protected. Please remove the password or add tasks manually.",
      );
    }
    throw new Error(
      "Could not read this Excel workbook. Ensure it is a valid, unencrypted .xls or .xlsx file.",
    );
  }

  if (workbook.SheetNames.length === 0) {
    throw new Error("This Excel workbook contains no sheets.");
  }

  const sections: string[] = [];
  let remainingBudget = MAX_SPREADSHEET_ROWS;
  let totalRowsParsed = 0;
  let rowsTruncated = false;

  for (const sheetName of workbook.SheetNames) {
    if (remainingBudget <= 0) {
      rowsTruncated = true;
      break;
    }

    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;

    const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: "",
      raw: false,
    });

    const cleanedRows = rawRows
      .map((row) =>
        Array.isArray(row) ? row.map((cell) => formatCellValue(cell)) : [],
      )
      .filter(isRowNonEmpty);

    if (cleanedRows.length === 0) continue;

    if (cleanedRows.length > remainingBudget) {
      rowsTruncated = true;
    }

    const taken = cleanedRows.slice(0, remainingBudget);
    remainingBudget -= taken.length;
    totalRowsParsed += taken.length;

    const lines = taken.map(
      (row, idx) => `  Row ${idx + 1}: ${JSON.stringify(row)}`,
    );
    sections.push(`Sheet "${sheetName}":\n${lines.join("\n")}`);
  }

  if (totalRowsParsed === 0) {
    throw new Error("This Excel workbook has no non-empty rows.");
  }

  return {
    formattedText: sections.join("\n\n"),
    totalRowsParsed,
    rowsTruncated,
  };
}
