import type { BindingPattern, BindingRestElement, ModuleExportName } from "oxc-parser";
import { parseSync } from "oxc-parser";

function bindingNames(pattern: BindingPattern | BindingRestElement, into: Set<string>): void {
  switch (pattern.type) {
    case "Identifier": {
      into.add(pattern.name);
      break;
    }
    case "AssignmentPattern": {
      bindingNames(pattern.left, into);
      break;
    }
    case "RestElement": {
      bindingNames(pattern.argument, into);
      break;
    }
    case "ArrayPattern": {
      for (const element of pattern.elements) {
        if (element !== null) {
          bindingNames(element, into);
        }
      }
      break;
    }
    case "ObjectPattern": {
      for (const property of pattern.properties) {
        bindingNames(property.type === "RestElement" ? property : property.value, into);
      }
      break;
    }
  }
}

function exportedName(name: ModuleExportName): string {
  return name.type === "Literal" ? name.value : name.name;
}

export function collectExportNames(fileName: string, source: string): Set<string> {
  const names = new Set<string>();
  for (const statement of parseSync(fileName, source).program.body) {
    if (statement.type !== "ExportNamedDeclaration" || statement.source !== null) {
      continue;
    }
    const { declaration } = statement;
    if (declaration === null) {
      for (const specifier of statement.specifiers) {
        const name = exportedName(specifier.exported);
        if (name !== "default") {
          names.add(name);
        }
      }
    } else if (declaration.type === "VariableDeclaration") {
      for (const declarator of declaration.declarations) {
        bindingNames(declarator.id, names);
      }
    } else if (declaration.id?.type === "Identifier") {
      names.add(declaration.id.name);
    }
  }
  return names;
}

export function findDuplicateNames(
  exportsByFile: ReadonlyMap<string, Iterable<string>>,
): Map<string, string[]> {
  const filesByName = new Map<string, string[]>();
  for (const [file, names] of exportsByFile) {
    for (const name of names) {
      filesByName.set(name, [...(filesByName.get(name) ?? []), file]);
    }
  }
  const duplicates = new Map<string, string[]>();
  for (const name of [...filesByName.keys()].toSorted()) {
    const files = filesByName.get(name) ?? [];
    if (files.length > 1) {
      duplicates.set(name, files.toSorted());
    }
  }
  return duplicates;
}

type FileCounts = ReadonlyMap<string, number>;

export function parseBaseline(text: string): Map<string, number> {
  const baseline = new Map<string, number>();
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (trimmed === "") {
      continue;
    }
    const match = /^(?<name>\S+) (?<count>\d+)$/u.exec(trimmed);
    if (!match?.groups) {
      throw new Error(`Baseline line must be "<name> <file count>", got "${trimmed}".`);
    }
    baseline.set(match.groups.name ?? "", Number(match.groups.count));
  }
  return baseline;
}

export function formatBaseline(baseline: FileCounts): string {
  return [...baseline.keys()]
    .toSorted()
    .map((name) => `${name} ${baseline.get(name)}\n`)
    .join("");
}

export function diffBaseline(
  current: FileCounts,
  baseline: FileCounts,
): { grown: string[]; shrunk: string[] } {
  return {
    grown: [...current.keys()]
      .filter((name) => (current.get(name) ?? 0) > (baseline.get(name) ?? 0))
      .toSorted(),
    shrunk: [...baseline.keys()]
      .filter((name) => (current.get(name) ?? 0) < (baseline.get(name) ?? 0))
      .toSorted(),
  };
}

export function nextBaseline(
  current: FileCounts,
  baseline: FileCounts,
  allowGrowth: boolean,
): Map<string, number> {
  if (allowGrowth) {
    return new Map(current);
  }
  const next = new Map<string, number>();
  for (const [name, recorded] of baseline) {
    const count = current.get(name);
    if (count !== undefined) {
      next.set(name, Math.min(count, recorded));
    }
  }
  return next;
}
