import * as basePdfjsLib from 'pdfjs-dist';

if (typeof (Promise as any).try !== 'function') {
  (Promise as any).try = function (fn: any, ...args: any[]) {
    return new Promise((resolve) => resolve(fn(...args)));
  };
}

if (typeof (Uint8Array.prototype as any).toHex !== 'function') {
  (Uint8Array.prototype as any).toHex = function toHex(): string {
    let out = '';
    for (let i = 0; i < this.length; i++) {
      out += this[i].toString(16).padStart(2, '0');
    }
    return out;
  };
}

let pdfjsLib: any = basePdfjsLib;
let workerInitPromise: Promise<void> | null = null;

/**
 * Ensures pdfjs-dist v5/v6 initializes cleanly across Vite browser bundles and Node/tsx runners
 * without waiting indefinitely on worker resolution.
 */
export async function ensurePdfjsWorkerReady(timeoutMs = 1800): Promise<void> {
  if ((globalThis as any).pdfjsWorker?.WorkerMessageHandler) {
    return;
  }
  if (!workerInitPromise) {
    workerInitPromise = (async () => {
      if (typeof window === 'undefined') {
        try {
          const legacyPdfPath = 'pdfjs-dist/legacy/build/pdf.mjs';
          const legacyMod: any = await import(/* @vite-ignore */ legacyPdfPath);
          pdfjsLib = legacyMod?.getDocument ? legacyMod : legacyMod?.default || basePdfjsLib;
        } catch {
          // Keep base build if legacy path is unavailable
        }
        try {
          const legacyWorkerPath = 'pdfjs-dist/legacy/build/pdf.worker.mjs';
          const legacyWorker: any = await import(/* @vite-ignore */ legacyWorkerPath);
          if (legacyWorker && (legacyWorker.WorkerMessageHandler || legacyWorker.default?.WorkerMessageHandler)) {
            (globalThis as any).pdfjsWorker = legacyWorker.WorkerMessageHandler
              ? legacyWorker
              : legacyWorker.default;
          }
        } catch {
          // ignore
        }
      }

      if (!(globalThis as any).pdfjsWorker?.WorkerMessageHandler) {
        try {
          const mod: any = await import('pdfjs-dist/build/pdf.worker.mjs');
          if (mod && (mod.WorkerMessageHandler || mod.default?.WorkerMessageHandler)) {
            (globalThis as any).pdfjsWorker = mod.WorkerMessageHandler ? mod : mod.default;
          }
        } catch {
          // Fallback: if browser bundle cannot load worker module directly, leave pdfjsLib to fallback
        }
      }

      if (
        typeof window !== 'undefined' &&
        !(globalThis as any).pdfjsWorker?.WorkerMessageHandler &&
        !(pdfjsLib as any)?.GlobalWorkerOptions?.workerSrc
      ) {
        try {
          (pdfjsLib as any).GlobalWorkerOptions.workerSrc = new URL(
            'pdfjs-dist/build/pdf.worker.min.mjs',
            import.meta.url
          ).toString();
        } catch {
          // Ignore URL resolution errors in non-ESM contexts
        }
      }
    })();
  }

  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    await Promise.race([
      workerInitPromise,
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export { pdfjsLib };

