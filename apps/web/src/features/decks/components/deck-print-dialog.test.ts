import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

function readSource(file: string): string {
  return readFileSync(path.resolve(import.meta.dirname, file), "utf-8");
}

const source = readSource("./deck-print-dialog.tsx");
const panelSource = readSource("./proxy-print-panel.tsx");

// Modules that reach jsPDF (or the canvas rasteriser), ~100 KB compressed.
// The dialog mounts on every deck tile and the proxy panel on every list page, so a value import puts
// that weight on those pages' initial graph.
const PDF_BACKED_MODULES = [
  "@/lib/image-pdf",
  "@/lib/pdf-document",
  "@/lib/proxy-pdf",
  "@/features/decks/lib/registration-pdf",
  "@/features/collections/lib/binder-sheet-pdf",
  "jspdf",
  "html2canvas-pro",
];

/** `import type` is erased before bundling and dynamic `import()` becomes its own chunk, so neither counts. */
function staticValueImports(fileSource: string): string[] {
  const specifiers: string[] = [];
  const statements = /^import\s+(?<typeOnly>type\s+)?[\S\s]*?from\s+"(?<spec>[^"]+)";/gmu;
  let match = statements.exec(fileSource);
  while (match !== null) {
    const { typeOnly, spec } = match.groups as { typeOnly?: string; spec: string };
    if (typeOnly === undefined) {
      specifiers.push(spec);
    }
    match = statements.exec(fileSource);
  }
  return specifiers;
}

describe("deck-print-dialog load-time module graph", () => {
  it.each([
    ["deck-print-dialog", source],
    ["proxy-print-panel", panelSource],
  ])("%s imports no jsPDF-backed module at load time", (_name, fileSource) => {
    expect(
      staticValueImports(fileSource).filter((spec) => PDF_BACKED_MODULES.includes(spec)),
    ).toEqual([]);
  });

  it("still reads the proxy and registration types it needs", () => {
    expect(panelSource).toMatch(
      /^import type \{[^}]*\bProxyCard\b[^}]*\} from "@\/lib\/proxy-pdf";/mu,
    );
    expect(source).toContain('} from "@/features/decks/lib/registration-pdf";');
  });

  it("loads each generator through a module-scope dynamic import", () => {
    // Module scope, not the click handler: react-compiler bails on the whole
    // file when it meets an `import()` inside a component.
    expect(source).toMatch(
      /^async function loadImagePdfDownloader\(\) \{\n {2}const module = await import\("@\/lib\/image-pdf"\);/mu,
    );
    expect(source).toMatch(
      /^async function loadRegistrationPdfGenerator\(\) \{\n {2}const module = await import\("@\/features\/decks\/lib\/registration-pdf"\);/mu,
    );
    expect(panelSource).toMatch(/await import\("@\/lib\/proxy-pdf"\)/u);
  });
});
