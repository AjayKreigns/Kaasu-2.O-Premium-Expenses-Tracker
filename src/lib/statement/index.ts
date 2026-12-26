import type {TextItem} from './layout';
import {parseStatement, StatementError, type Statement} from './parse';

export {StatementError} from './parse';
export {markDuplicates} from './dedupe';
export {reviewImport} from './continuity';
export type {ImportNote} from './continuity';
export type {Statement, StatementRow, StatementCheck, RowStatus, Verdict} from './parse';

/** The slice of pdf.js we use, so the same code runs in the browser and in Node tests. */
export interface PdfJsLike {
  getDocument(src: {data: Uint8Array; password?: string; verbosity?: number}): {
    promise: Promise<{
      numPages: number;
      getPage(n: number): Promise<{
        getTextContent(): Promise<{items: unknown[]}>;
      }>;
      destroy(): Promise<void>;
    }>;
  };
}

interface RawTextItem {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
}

/** Read every word of a PDF with its position. Throws StatementError for locked or unreadable files. */
export async function extractItems(pdfjs: PdfJsLike, data: ArrayBuffer | Uint8Array, password?: string): Promise<TextItem[]> {
  // pdf.js takes ownership of the buffer, so hand it a copy
  const bytes = new Uint8Array(data instanceof Uint8Array ? data : new Uint8Array(data)).slice();
  let doc;
  try {
    doc = await pdfjs.getDocument({data: bytes, password, verbosity: 0}).promise;
  } catch (e) {
    const err = e as {name?: string; code?: number};
    if (err?.name === 'PasswordException') {
      throw new StatementError(err.code === 2 ? 'bad-password' : 'password', err.code === 2 ? 'That password is not correct.' : 'This PDF is password protected.');
    }
    throw new StatementError('unreadable', 'This file could not be opened as a PDF.');
  }
  try {
    const items: TextItem[] = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      for (const raw of content.items as RawTextItem[]) {
        if (typeof raw.str !== 'string' || !raw.str.trim() || !raw.transform) continue;
        const [a, b, , , x, y] = raw.transform;
        const h = Math.hypot(a, b) || raw.height || 8;
        items.push({str: raw.str, x0: x, x1: x + (raw.width ?? raw.str.length * h * 0.5), y, h, page: p});
      }
    }
    return items;
  } finally {
    void doc.destroy();
  }
}

export async function readStatement(pdfjs: PdfJsLike, data: ArrayBuffer | Uint8Array, password?: string): Promise<Statement> {
  return parseStatement(await extractItems(pdfjs, data, password));
}
