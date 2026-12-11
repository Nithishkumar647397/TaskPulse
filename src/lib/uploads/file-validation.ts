import { MAX_UPLOAD_SIZE_BYTES } from "@/lib/constants";

export type DetectedFileKind = "csv" | "xlsx" | "xls" | "pdf" | "png" | "jpeg";

export interface ValidatedUploadFile {
  kind: DetectedFileKind;
  mimeType: string;
  extension: string;
}

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const JPEG_SIG = [0xff, 0xd8, 0xff] as const;
const PDF_SIG = [0x25, 0x50, 0x44, 0x46, 0x2d] as const; // %PDF-
const ZIP_SIG = [0x50, 0x4b, 0x03, 0x04] as const;
const ZIP_EMPTY_SIG = [0x50, 0x4b, 0x05, 0x06] as const;
const OLE2_SIG = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1] as const;

function startsWithBytes(buffer: Buffer, signature: readonly number[]): boolean {
  if (buffer.length < signature.length) return false;
  for (let i = 0; i < signature.length; i += 1) {
    if (buffer[i] !== signature[i]) return false;
  }
  return true;
}

function getFileExtension(fileName: string): string {
  const idx = fileName.lastIndexOf(".");
  if (idx === -1) return "";
  return fileName.slice(idx).toLowerCase();
}

function isLikelyPlainTextUtf8(buffer: Buffer): boolean {
  // Reject NUL bytes (binary indicator)
  for (let i = 0; i < buffer.length; i += 1) {
    if (buffer[i] === 0x00) return false;
  }
  try {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    decoder.decode(buffer);
    return true;
  } catch {
    return false;
  }
}

export class FileValidationError extends Error {
  readonly statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

/**
 * Validates file size and real file signature from magic bytes (never trusting extension or browser MIME alone).
 */
export function validateUploadedFileBytes(
  fileName: string,
  buffer: Buffer,
): ValidatedUploadFile {
  if (buffer.byteLength === 0) {
    throw new FileValidationError(
      "This file is empty (0 bytes). Please upload a file with tasks or enter them manually.",
      400,
    );
  }

  if (buffer.byteLength > MAX_UPLOAD_SIZE_BYTES) {
    throw new FileValidationError(
      "File exceeds the 10 MB limit. Please upload a smaller file or split it.",
      413,
    );
  }

  const ext = getFileExtension(fileName);

  // 1. PNG
  if (startsWithBytes(buffer, PNG_SIG)) {
    if (ext && ext !== ".png") {
      throw new FileValidationError(
        `File signature is PNG, which does not match extension "${ext}".`,
        400,
      );
    }
    return { kind: "png", mimeType: "image/png", extension: ".png" };
  }

  // 2. JPEG
  if (startsWithBytes(buffer, JPEG_SIG)) {
    if (ext && ext !== ".jpg" && ext !== ".jpeg") {
      throw new FileValidationError(
        `File signature is JPEG, which does not match extension "${ext}".`,
        400,
      );
    }
    return { kind: "jpeg", mimeType: "image/jpeg", extension: ".jpg" };
  }

  // 3. PDF
  if (startsWithBytes(buffer, PDF_SIG)) {
    if (ext && ext !== ".pdf") {
      throw new FileValidationError(
        `File signature is PDF, which does not match extension "${ext}".`,
        400,
      );
    }
    if (buffer.includes(Buffer.from("/Encrypt"))) {
      throw new FileValidationError(
        "This PDF appears to be password-protected or encrypted. Remove the password or add tasks manually.",
        400,
      );
    }
    return { kind: "pdf", mimeType: "application/pdf", extension: ".pdf" };
  }

  // 4. XLSX (OOXML ZIP containing xl/)
  if (
    startsWithBytes(buffer, ZIP_SIG) ||
    startsWithBytes(buffer, ZIP_EMPTY_SIG)
  ) {
    if (ext !== ".xlsx") {
      throw new FileValidationError(
        "Only .xlsx Excel workbooks are accepted for ZIP-based office files.",
        400,
      );
    }
    if (!buffer.includes(Buffer.from("xl/"))) {
      throw new FileValidationError(
        "This file is a ZIP archive or non-Excel file, not a valid .xlsx workbook.",
        400,
      );
    }
    return {
      kind: "xlsx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      extension: ".xlsx",
    };
  }

  // 5. XLS (OLE2 compound file — also check encrypted OOXML wrapped in OLE2)
  if (startsWithBytes(buffer, OLE2_SIG)) {
    if (ext === ".xlsx") {
      // Password-protected .xlsx files are stored inside an OLE2 EncryptedPackage container
      throw new FileValidationError(
        "This Excel file appears to be password-protected or encrypted. Remove protection or add tasks manually.",
        400,
      );
    }
    if (ext !== ".xls") {
      throw new FileValidationError(
        `File signature is legacy Office binary, which does not match "${ext}".`,
        400,
      );
    }
    return {
      kind: "xls",
      mimeType: "application/vnd.ms-excel",
      extension: ".xls",
    };
  }

  // 6. CSV (only when extension is .csv and content is valid UTF-8 plain text)
  if (ext === ".csv") {
    if (!isLikelyPlainTextUtf8(buffer)) {
      throw new FileValidationError(
        "This .csv file contains binary or invalid UTF-8 bytes and could not be read.",
        400,
      );
    }
    const text = buffer.toString("utf8").trim();
    if (text.length === 0) {
      throw new FileValidationError(
        "This CSV file contains only whitespace. Please upload a file with tasks.",
        400,
      );
    }
    return { kind: "csv", mimeType: "text/csv", extension: ".csv" };
  }

  // Anything else (e.g., plain text renamed to .pdf, .exe, .docx, .txt) is rejected
  throw new FileValidationError(
    `Unsupported or mismatched file content for "${fileName}". Upload a genuine .xlsx, .xls, .csv, .pdf, .png, or .jpg/.jpeg file.`,
    400,
  );
}
