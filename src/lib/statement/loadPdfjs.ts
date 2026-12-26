import type {PdfJsLike} from './index';

let cached: Promise<PdfJsLike> | undefined;

/** Load pdf.js (and its worker) only when someone imports a statement; it stays out of the main bundle. */
export function loadPdfjs(): Promise<PdfJsLike> {
  cached ??= (async () => {
    const [lib, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
    lib.GlobalWorkerOptions.workerSrc = worker.default;
    return lib as unknown as PdfJsLike;
  })().catch(e => {
    cached = undefined;
    throw e;
  });
  return cached;
}
