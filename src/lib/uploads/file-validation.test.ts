import { describe, expect, it } from "vitest";
import {
  FileValidationError,
  validateUploadedFileBytes,
} from "./file-validation";
import { parseCsvBuffer } from "./spreadsheet";

describe("validateUploadedFileBytes", () => {
  it("rejects empty files", () => {
    expect(() =>
      validateUploadedFileBytes("empty.csv", Buffer.alloc(0)),
    ).toThrow(FileValidationError);
  });

  it("rejects files over 10 MB", () => {
    const big = Buffer.alloc(10 * 1024 * 1024 + 1, 0x61);
    expect(() => validateUploadedFileBytes("big.csv", big)).toThrow(
      /10 MB limit/,
    );
  });

  it("rejects plain text renamed to .pdf", () => {
    const fakePdf = Buffer.from("Hello world, not a PDF", "utf8");
    expect(() => validateUploadedFileBytes("fake.pdf", fakePdf)).toThrow(
      FileValidationError,
    );
  });

  it("accepts real PDF, PNG, and CSV signatures", () => {
    const pdf = Buffer.from("%PDF-1.4\n1 0 obj\n", "ascii");
    expect(validateUploadedFileBytes("schedule.pdf", pdf).kind).toBe("pdf");

    const png = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00,
    ]);
    expect(validateUploadedFileBytes("photo.png", png).kind).toBe("png");

    const csv = Buffer.from("Title,Date,Time\nStandup,2026-12-12,09:00", "utf8");
    expect(validateUploadedFileBytes("tasks.csv", csv).kind).toBe("csv");
  });

  it("parses CSV buffers cleanly", () => {
    const csv = Buffer.from("Title,Date,Time\nStandup,2026-12-12,09:00", "utf8");
    const parsed = parseCsvBuffer(csv);
    expect(parsed.totalRowsParsed).toBe(2);
    expect(parsed.rowsTruncated).toBe(false);
  });
});
