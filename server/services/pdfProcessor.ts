import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { DocumentExtractionResult, ExtractedPage } from '../schemas/paperSpec.js';

const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

export const MAX_PDF_BYTES =
  (Number.parseInt(process.env.MAX_UPLOAD_MB ?? '25', 10) || 25) * 1024 * 1024;

export function assertSafeUploadPath(filename: string): string {
  const sanitized = path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, '_');
  const resolved = path.resolve(UPLOADS_DIR, sanitized);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Invalid upload storage path');
  }
  return resolved;
}

export function validatePdfBuffer(buffer: Buffer, mimeType?: string): void {
  if (!buffer || buffer.length === 0) {
    throw new Error('Uploaded file is empty.');
  }
  if (buffer.length > MAX_PDF_BYTES) {
    throw new Error(`PDF exceeds maximum allowed size (${Math.round(MAX_PDF_BYTES / 1024 / 1024)} MB).`);
  }
  const header = buffer.subarray(0, 5).toString('ascii');
  if (header !== '%PDF-') {
    throw new Error('Invalid PDF file: missing %PDF- binary signature.');
  }
  if (mimeType && !mimeType.includes('pdf') && mimeType !== 'application/octet-stream') {
    throw new Error(`Unsupported MIME type "${mimeType}". Expected application/pdf.`);
  }
}

export function computeSha256(buffer: Buffer | string): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

const MATH_LINE_PATTERN =
  /([=≈≤≥≠±∑∏∫∂∇√∞∈∉⊂⊆∪∩→⇒⇔]|\\[a-zA-Z]+|\b(?:sin|cos|exp|log|ln|sqrt|arg\s*min|arg\s*max|lim|sup|inf)\b|\b[A-Za-z]\([a-zA-Z0-9_,\s]+\)\s*=)/;

const TABLE_LINE_PATTERN = /(\|\s*[^|]+\s*\||^\s*\S+(?:\s{2,}|\t)\S+(?:\s{2,}|\t)\S+)/;

export async function extractPdfDocument(buffer: Buffer): Promise<DocumentExtractionResult> {
  validatePdfBuffer(buffer);
  const data = new Uint8Array(buffer);
  const loadingTask = pdfjsLib.getDocument({
    data,
    useSystemFonts: true,
    disableFontFace: true,
    verbosity: 0,
  });

  const pdf = await loadingTask.promise;
  const pageCount = pdf.numPages;
  const pages: ExtractedPage[] = [];
  const tables: Array<{ page_number: number; preview: string; row_count: number }> = [];
  const mathCandidates: Array<{ page_number: number; expression: string }> = [];
  const extractionWarnings: string[] = [];

  const pdfMetadata: Record<string, string> = {};
  try {
    const meta = await pdf.getMetadata();
    const info = (meta?.info ?? {}) as Record<string, unknown>;
    for (const key of ['Title', 'Author', 'Subject', 'Creator', 'Producer', 'CreationDate']) {
      if (typeof info[key] === 'string' && info[key].trim()) {
        pdfMetadata[key] = info[key].trim();
      }
    }
  } catch {
    extractionWarnings.push('PDF document info dictionary could not be parsed.');
  }

  let totalChars = 0;

  for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();

    const lines: string[] = [];
    let currentLine = '';
    let lastY: number | null = null;

    for (const item of textContent.items) {
      if (!('str' in item)) continue;
      const y = Array.isArray(item.transform) ? item.transform[5] : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 3) {
        if (currentLine.trim()) {
          lines.push(currentLine.trim());
        }
        currentLine = item.str;
      } else {
        currentLine += (currentLine && item.str && !currentLine.endsWith(' ') ? ' ' : '') + item.str;
      }
      if (y !== null) lastY = y;
    }
    if (currentLine.trim()) {
      lines.push(currentLine.trim());
    }

    const pageText = lines.join('\n');
    totalChars += pageText.length;

    pages.push({
      page_number: pageNum,
      text: pageText,
      char_count: pageText.length,
      line_count: lines.length,
    });

    // Detect candidate math expressions
    for (const line of lines) {
      if (line.length >= 5 && line.length <= 240 && MATH_LINE_PATTERN.test(line)) {
        if (mathCandidates.length < 120) {
          mathCandidates.push({ page_number: pageNum, expression: line });
        }
      }
    }

    // Detect candidate table blocks
    const tableLines = lines.filter((l) => TABLE_LINE_PATTERN.test(l));
    if (tableLines.length >= 2) {
      tables.push({
        page_number: pageNum,
        preview: tableLines.slice(0, 6).join('\n'),
        row_count: tableLines.length,
      });
    }
  }

  const avgCharsPerPage = pageCount > 0 ? totalChars / pageCount : 0;
  const isScanned = pageCount > 0 && avgCharsPerPage < 80;
  if (isScanned) {
    extractionWarnings.push(
      `Low selectable text density (${Math.round(avgCharsPerPage)} chars/page). Document appears scanned; OCR fallback or manual specification entry may be required.`
    );
  }
  if (mathCandidates.length === 0) {
    extractionWarnings.push(
      'No explicit inline mathematical equation patterns detected via text heuristic; equation extraction relies on semantic document analysis.'
    );
  }

  return {
    page_count: pageCount,
    is_scanned: isScanned,
    pages,
    tables,
    math_candidates: mathCandidates,
    extraction_warnings: extractionWarnings,
    pdf_metadata: pdfMetadata,
  };
}

/**
 * Generates a real, standards-compliant PDF binary buffer from structured multi-page scientific text
 * so users can immediately test the full PDF upload -> extraction -> Gemini pipeline on real papers.
 */
export function buildValidPdfFromPages(title: string, author: string, pageBodies: string[]): Buffer {
  const escapePdfText = (s: string) =>
    s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

  const objects: string[] = [];
  const pageObjNums: number[] = [];

  // 1: Catalog, 2: Pages, 3: Font
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push(''); // placeholder for Pages object 2
  objects.push(
    '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n'
  );

  let nextObj = 4;
  for (const body of pageBodies) {
    const contentObjNum = nextObj++;
    const pageObjNum = nextObj++;
    pageObjNums.push(pageObjNum);

    const lines = body.split('\n');
    const ops: string[] = ['BT', '/F1 10 Tf', '54 740 Td', '13 TL'];
    for (const line of lines) {
      const wrapped = line.match(/.{1,86}/g) ?? [''];
      for (const seg of wrapped) {
        ops.push(`(${escapePdfText(seg)}) Tj T*`);
      }
    }
    ops.push('ET');
    const stream = ops.join('\n');

    objects.push(
      `${contentObjNum} 0 obj\n<< /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}\nendstream\nendobj\n`
    );
    objects.push(
      `${pageObjNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentObjNum} 0 R >>\nendobj\n`
    );
  }

  const infoObjNum = nextObj++;
  objects.push(
    `${infoObjNum} 0 obj\n<< /Title (${escapePdfText(title)}) /Author (${escapePdfText(author)}) /Creator (Paper2Module Sample Generator) >>\nendobj\n`
  );

  objects[1] = `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageObjNums.length} >>\nendobj\n`;

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }

  const xrefStart = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${infoObjNum} 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return Buffer.from(pdf, 'utf8');
}
