import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import type { Node } from "oxc-parser";
import { parseSync, visitorKeys } from "oxc-parser";
import { describe, expect, it } from "vitest";

const SRC = import.meta.dirname;
const SHARED_SRC = path.resolve(SRC, "../../../packages/shared/src");

function sourceFiles(root: string): string[] {
  return readdirSync(root, { recursive: true, encoding: "utf-8" })
    .filter(
      (file) =>
        /\.tsx?$/u.test(file) &&
        !/\.test\.tsx?$/u.test(file) &&
        !file.startsWith("paraglide") &&
        !file.endsWith("routeTree.gen.ts"),
    )
    .map((file) => path.join(root, file));
}

const WEB_FILES = sourceFiles(SRC);
// Milliseconds. These tests scan the whole source tree and exceed the 5 s default under full-suite load.
const SCAN_TIMEOUT_MS = 20_000;
const ALL_FILES = [...WEB_FILES, ...sourceFiles(SHARED_SRC)];

function relative(file: string): string {
  return path.relative(path.resolve(SRC, "../../.."), file);
}

function offenders(files: readonly string[], pattern: RegExp, allowed: readonly string[] = []) {
  return files
    .map((file) => relative(file))
    .filter(
      (file) =>
        !allowed.includes(file) &&
        pattern.test(readFileSync(path.resolve(SRC, "../../..", file), "utf-8")),
    );
}

const ADMIN_COPY_DIRS = ["features/admin/", "features/catalog-workspace/", "components/ui/"];
const NON_COPY_FILES = [
  "features/contribute/components/card-text-input.tsx",
  "features/tournaments/components/deck-check-ingest-guide.tsx",
  "features/cards/components/catalog-card-slug-search.tsx",
  "features/marketing/components/legal-notice-page.tsx",
  "features/marketing/components/privacy-policy-page.tsx",
  "features/marketing/components/legal-address.tsx",
  "features/marketing/components/articles/why-openrift.tsx",
  "features/marketing/components/articles/tournament-decklist-api.tsx",
  "features/marketing/components/developers-hero.tsx",
  "features/marketing/components/developers-page.tsx",
  "features/marketing/components/rules-vignette.tsx",
];
const KEY_CAPS = new Set(["esc"]);
const NON_WORDS = new Set([
  "OpenRift",
  "Discord",
  "Google",
  "Esc",
  "Ctrl",
  "Riot",
  "Piltover",
  "Archive",
]);
const COPY_ATTRIBUTES = new Set(["aria-label", "title", "alt", "label", "description"]);
const SAMPLE_ATTRIBUTES = new Set(["placeholder"]);
const SAMPLE_VALUE = /^(?:https?:\/\/|[\w.+-]+@[\w.-]+$|Whiskers von Catsworth$)/u;
const RAW_CARD_NAME_DIRS = [
  "features/admin/",
  "features/catalog-workspace/",
  "features/contribute/",
  "features/designer/",
];
const RAW_CARD_NAME_EXPRESSIONS: Record<string, readonly string[]> = {
  "apps/web/src/features/cards/components/card-thumbnail.tsx": ["name={card.name}"],
  "apps/web/src/features/cards/components/card-page-hero.tsx": ["name={card.name}"],
  "apps/web/src/features/cards/components/card-detail/card-image.tsx": ["name={card.name}"],
  "apps/web/src/features/board-states/components/board-state-editor-workspace.tsx": [
    "{draft.card.name}",
  ],
  "apps/web/src/features/collections/lib/custom-tag-bulk-import.ts": ["name: card.name })"],
  "apps/web/src/features/meta/components/meta-inferred-slots.tsx": ["{card.name}"],
  "apps/web/src/features/marketing/components/developers-hero.tsx": ["alt={card.name}"],
  "apps/web/src/features/marketing/components/scan-vignette.tsx": ["{card.name}"],
  "apps/web/src/features/marketing/components/decks-vignette.tsx": ["{card.name}"],
  "apps/web/src/features/marketing/components/import-vignette.tsx": ["{card.name}"],
  "apps/web/src/features/marketing/components/loans-vignette.tsx": ["card: loan.card.name })"],
  "apps/web/src/features/marketing/components/test-vignette.tsx": ["{row.card.name}"],
};

function offendersExcept(
  files: readonly string[],
  pattern: RegExp,
  allowedExpressions: Readonly<Record<string, readonly string[]>>,
) {
  return files
    .map((file) => relative(file))
    .filter((file) => {
      let text = readFileSync(path.resolve(SRC, "../../..", file), "utf-8");
      for (const expression of allowedExpressions[file] ?? []) {
        text = text.replaceAll(expression, "");
      }
      return pattern.test(text);
    });
}

function parseSource(file: string): { source: string; program: Node } {
  const source = readFileSync(file, "utf-8");
  return { source, program: parseSync(file, source).program };
}

function walk(node: Node, enter: (node: Node, parent?: Node) => void, parent?: Node): void {
  enter(node, parent);
  for (const key of visitorKeys[node.type] ?? []) {
    const value: unknown = (node as unknown as Record<string, unknown>)[key];
    for (const child of Array.isArray(value) ? value : [value]) {
      if (typeof child === "object" && child !== null && "type" in child) {
        walk(child as Node, enter, node);
      }
    }
  }
}

function stringText(node: Node): string | undefined {
  if (node.type === "Literal" && typeof node.value === "string") {
    return node.value;
  }
  if (node.type === "TemplateLiteral" && node.expressions.length === 0) {
    return node.quasis[0]?.value.cooked ?? undefined;
  }
  return undefined;
}

function copyLiterals(file: string, returnsCopy = false): string[] {
  const { source, program } = parseSource(file);
  const text = (node: Node) => source.slice(node.start, node.end);
  const found: string[] = [];
  const isProse = (value: string) =>
    (value.replaceAll(/&#?\w+;/gu, "").match(/\b[a-z]{3,}\b/gu) ?? []).some(
      (word) => !KEY_CAPS.has(word),
    );
  const hasWord = (value: string) =>
    isProse(value) ||
    (value.match(/\b[A-Z][a-z]{2,}\b/gu) ?? []).some((word) => !NON_WORDS.has(word));
  walk(program, (node, parent) => {
    if (node.type === "JSXText" && hasWord(text(node))) {
      found.push(text(node).trim());
    }
    if (node.type === "JSXAttribute" && node.value?.type === "Literal") {
      const name = text(node.name);
      const { value } = node.value;
      const copy = COPY_ATTRIBUTES.has(name) && hasWord(value);
      const sample = SAMPLE_ATTRIBUTES.has(name) && isProse(value) && !SAMPLE_VALUE.test(value);
      if (copy || sample) {
        found.push(`${name}=${text(node.value)}`);
      }
    }
    if (node.type === "ReturnStatement" && returnsCopy && node.argument !== null) {
      const value = stringText(node.argument);
      if (value !== undefined && /\s/u.test(value) && isProse(value)) {
        found.push(`return ${text(node.argument)}`);
      }
    }
    if (
      node.type === "JSXExpressionContainer" &&
      parent?.type === "JSXElement" &&
      node.expression.type === "TemplateLiteral" &&
      node.expression.expressions.length > 0
    ) {
      const value = node.expression.quasis.map((quasi) => quasi.value.cooked ?? "").join(" ");
      if (/\s/u.test(value) && isProse(value)) {
        found.push(text(node));
      }
    }
    if (node.type === "CallExpression") {
      const [first] = node.arguments;
      if (
        first === undefined ||
        (first.type !== "TemplateLiteral" && stringText(first) === undefined)
      ) {
        return;
      }
      const callee = text(node.callee);
      if (returnsCopy && /\berrors\.push$/u.test(callee)) {
        found.push(`errors.push(${text(first)})`);
      }
      if (/^toast(?:\.\w+)?$/u.test(callee)) {
        found.push(text(first));
      }
    }
  });
  return found;
}

describe("source conventions", () => {
  it(
    "renders player-facing copy through messages",
    () => {
      const literals = WEB_FILES.filter(
        (file) =>
          file.endsWith(".tsx") ||
          file.includes("/hooks/") ||
          /\/features\/[^/]+\/lib\//u.test(file),
      )
        .filter((file) => {
          const rel = path.relative(SRC, file);
          return (
            !ADMIN_COPY_DIRS.some((dir) => rel.startsWith(dir)) && !NON_COPY_FILES.includes(rel)
          );
        })
        .flatMap((file) =>
          copyLiterals(file, file.includes("/lib/")).map(
            (text) => `${path.relative(SRC, file)}: ${text}`,
          ),
        );

      expect(literals).toEqual([]);
    },
    SCAN_TIMEOUT_MS,
  );

  it("takes day and hour lengths from the shared date module", () => {
    expect(
      offenders(
        ALL_FILES,
        /\b(?:24 \* 60 \* 60 \* 1000|60 \* 60 \* 1000|86_?400_?000|3_?600_?000)\b|const (?:DAY_MS|HOUR_MS|MS_PER_DAY|MS_PER_HOUR)\b/u,
        ["packages/shared/src/format-date.ts"],
      ),
    ).toEqual([]);
  });

  it("reads a UTC day key through formatDay", () => {
    expect(
      offenders(ALL_FILES, /\.toISOString\(\)\.slice\(0, 10\)/u, [
        "packages/shared/src/format-date.ts",
      ]),
    ).toEqual([]);
  });

  it("pluralizes through messages or the shared pluralize", () => {
    expect(
      offenders(
        ALL_FILES,
        /(?:[=!]==|>) 1 \? "s?" : "s?"|(?:[=!]==|>) 1 \? "(?<stem>[a-z]{3})[a-z ]*" : "\k<stem>[a-z ]*"|function plural\(/u,
      ),
    ).toEqual([]);
  });

  it("omits a missing owner name instead of naming it", () => {
    expect(offenders(ALL_FILES, /"Anonymous"/u)).toEqual([]);
  });

  it("builds label maps from rows, leaving hand-written ones to tests", () => {
    expect(
      offenders(ALL_FILES, /\blabelMapOf\(/u, [
        "packages/shared/src/enum-label.ts",
        "apps/web/src/test/zone-order-stub.ts",
      ]),
    ).toEqual([]);
  });

  it("gives avatars the real name, never the nameless placeholder", () => {
    expect(
      offenders(WEB_FILES, /<(?:UserAvatar|PersonPageHeader)\b[^>]*?\bname=\{memberName\(/su),
    ).toEqual([]);
  });

  it("names deck zones only through the admin-managed labels", () => {
    expect(offenders(ALL_FILES, /\bZONE_LABELS\b|\bsentenceCaseSlug\b/u)).toEqual([]);
  });

  it("shows a card's name only through legendDisplayName", () => {
    const files = WEB_FILES.filter(
      (file) => !RAW_CARD_NAME_DIRS.some((dir) => path.relative(SRC, file).startsWith(dir)),
    );
    expect(
      offendersExcept(
        files,
        /\{\s*[\w?.]*\bcard\??\.name\s*\}|: [\w?.]*\bcard\??\.name\s*\}\)|\$\{[\w?.]*\bcard\??\.name\}/u,
        RAW_CARD_NAME_EXPRESSIONS,
      ),
    ).toEqual([]);
  });

  it("builds card lookups only through the shared lookup builders", () => {
    expect(
      offenders(
        ALL_FILES,
        /\bbuildCardIndex\b|\bcardSearchAltNames\(|import \* as \w+ from "@openrift\/shared\/card-search"/u,
        [
          "packages/shared/src/card-lookup.ts",
          "packages/shared/src/card-name.ts",
          "packages/shared/src/card-search.ts",
          "packages/shared/src/filters-search.ts",
        ],
      ),
    ).toEqual([]);
  });

  it("matches typed text only through the shared folding matchers", () => {
    expect(
      offendersExcept(
        ALL_FILES,
        /\.to(?:Locale)?LowerCase\(\)\.(?:includes|startsWith|indexOf|split)\(|\bconst (?:needle|query|folded) = [^;]*\.to(?:Locale)?LowerCase\(\);|foldForSearch\([^)]*\)\.includes\(/u,
        {
          "apps/web/src/features/admin/components/printing-desk-marker-picker.tsx": [
            "const needle = typed.trim().toLowerCase();",
          ],
          "apps/web/src/features/cards/lib/query-filters.ts": [
            "const folded = wanted.trim().toLowerCase();",
          ],
          "apps/web/src/features/collections/lib/import-parsers.ts": [
            'variantType.trim().toLowerCase().startsWith("overnumbered")',
          ],
          "packages/shared/src/search-query/bind.ts": [
            "entry.value.toLowerCase().startsWith(wanted)",
          ],
          "packages/shared/src/search-fold.ts": ["foldForSearch(field).includes(needle)"],
        },
      ),
    ).toEqual([]);
  });

  it("builds card image srcSet strings only through imageSrcSet", () => {
    expect(offenders(ALL_FILES, /\$\{imageUrl\([^)]*\)\} \d+w/u)).toEqual([]);
  });

  it("takes the card aspect ratio from the shared constant or the --aspect-card variables", () => {
    expect(
      offenders(
        ALL_FILES,
        /\b0\.71\d\b|aspect-\[(?:63\/88|88\/63)\]|\b(?:63|88) ?\/ ?(?:88|63)\b|\*1\.4\b/u,
        ["packages/shared/src/card-orientation.ts"],
      ),
    ).toEqual([]);
    const css = readFileSync(path.join(SRC, "index.css"), "utf-8");
    expect(css).toContain("--aspect-card: 63 / 88;");
    expect(css).toContain("--aspect-card-landscape: 88 / 63;");
  });

  it("detects the session cookie in one place", () => {
    expect(
      offenders(WEB_FILES, /better-auth\\?\.session_token/u, [
        "apps/web/src/lib/session-cookie.ts",
      ]),
    ).toEqual([]);
  });

  it("names the site host only through getSiteHost or OFFICIAL_HOST", () => {
    expect(
      offenders(ALL_FILES, /(?<!@)openrift\.app/u, [
        "apps/web/src/lib/official-host.ts",
        "packages/shared/src/link-hosts.ts",
      ]),
    ).toEqual([]);
  });

  it("names downloads only through downloadFilename", () => {
    expect(
      offenders(ALL_FILES, /\.replaceAll\(\/\[\^(?:\\w|a-z0-9\]\+)/u, [
        "packages/shared/src/strings.ts",
        // A channel slug suggestion, not a filename.
        "apps/web/src/features/admin/lib/channel-slug-suggest.ts",
      ]),
    ).toEqual([]);
  });

  it("builds card page links only through cardPath and cardUrl", () => {
    expect(
      offenders(ALL_FILES, /`[^`]*(?<!media|api\/v1|API_BASE\})\/cards\/\$\{|"\/cards\/" *\+/u, [
        "packages/shared/src/site-paths.ts",
        "packages/shared/src/marketplace.ts",
      ]),
    ).toEqual([]);
  });

  it("builds marketplace SKU keys only through skuKey and marketplaceSkuKey", () => {
    expect(
      offenders(ALL_FILES, /\$\{[^}`]*externalId\}::\$\{[^}`]*finish\}::/u, [
        "packages/shared/src/marketplace-sku-key.ts",
      ]),
    ).toEqual([]);
  });

  it("picks a card's cheapest printing only through the shared card-price module", () => {
    expect(
      offenders(
        ALL_FILES,
        /cheapest\w*\s*===\s*undefined\s*\|\|\s*price\s*<|lowestPriceFor|cheapestPriceByCardId/u,
      ),
    ).toEqual([]);
  });

  it("formats money only through the shared formatters", () => {
    expect(offenders(ALL_FILES, /=== "EUR" \? formatPriceEur\(/u)).toEqual([]);
  });

  it("validates every search field leniently, so a stale link falls back to a default", () => {
    const routeFiles = WEB_FILES.filter((file) => path.relative(SRC, file).startsWith("routes/"));
    const schemaNames = new Set(
      routeFiles.flatMap((file) =>
        [
          ...readFileSync(file, "utf-8").matchAll(
            /validateSearch: (?:z\.extend\()?(?<schema>\w+)/gu,
          ),
        ].map((match) => match.groups?.schema ?? ""),
      ),
    );
    const schemaFiles = WEB_FILES.filter((file) => {
      const source = readFileSync(file, "utf-8");
      return [...schemaNames].some((name) =>
        new RegExp(String.raw`\bconst ${name}\b`, "u").test(source),
      );
    });
    expect(offenders([...routeFiles, ...schemaFiles], /^\s+\w+: z\.optional\(/mu)).toEqual([]);
  });

  it("flips an index sort only through nextIndexSort", () => {
    expect(
      offenders(WEB_FILES, /direction === "asc" \? "desc" : "asc"/u, [
        "apps/web/src/features/meta/lib/meta-index-sort.ts",
      ]),
    ).toEqual([]);
  });

  it("tags collection mutations only through mutationTag", () => {
    expect(
      offenders(WEB_FILES, /\bconst metadata = \{\};/u, ["apps/web/src/lib/mutation-metadata.ts"]),
    ).toEqual([]);
  });

  it("rasterizes elements only through html-capture", () => {
    expect(
      offenders(
        WEB_FILES,
        /function (?:resolveClipPaths|createRenderHandoff)\b|from "html2canvas-pro"/u,
        ["apps/web/src/lib/html-capture.ts"],
      ),
    ).toEqual([]);
  });

  it("splits a group stage into units in one place", () => {
    expect(
      offenders(ALL_FILES, /function (?:podsOfUnit|pairUnits)\b/u, [
        "packages/shared/src/pairing/group-stage.ts",
      ]),
    ).toEqual([]);
  });

  it("opens an inference session in web and shared code only in the scan model loaders", () => {
    expect(
      offenders(ALL_FILES, /\bInferenceSession\.create\(/u, [
        "apps/web/src/features/scan/lib/scan-embedder.ts",
        "apps/web/src/features/scan/lib/scan-detector.ts",
      ]),
    ).toEqual([]);
  });

  it("never parses a card name out of a scan label", () => {
    const components = WEB_FILES.filter((file) =>
      relative(file).startsWith("apps/web/src/features/scan/components/"),
    );
    expect(components.length).toBeGreaterThan(0);
    expect(offenders(components, /\bdescribeKey\(|\.(?:split|indexOf)\(" \("\)/u)).toEqual([]);
  });

  it("shows scanner asset failures to players only as the unavailable notice", () => {
    const components = WEB_FILES.filter((file) =>
      relative(file).startsWith("apps/web/src/features/scan/components/"),
    );
    expect(components.length).toBeGreaterThan(0);
    expect(
      offenders(components, /\bloadError\b/u, [
        "apps/web/src/features/scan/components/scan-page.tsx",
      ]),
    ).toEqual([]);
  });

  it("decides a meta event's results state only through metaResultsState", () => {
    const meta = WEB_FILES.filter((file) =>
      relative(file).startsWith("apps/web/src/features/meta/"),
    );
    expect(meta.length).toBeGreaterThan(0);
    expect(
      offenders(
        meta,
        /status [!=]== "(?:upcoming|in_progress|complete)"|"(?:upcoming|in_progress|complete)" [!=]== \w|\beventDate > (?:today|todayUtc\(\))/u,
      ),
    ).toEqual([]);
  });

  it("keeps stock marketing phrases out of the English messages", () => {
    const messages = JSON.parse(
      readFileSync(path.resolve(SRC, "../messages/en.json"), "utf-8"),
    ) as Record<string, unknown>;
    const stock = /\b(?:not just|your way|welcome back)\b/iu;
    expect(
      Object.entries(messages)
        .filter(([, message]) => stock.test(JSON.stringify(message)))
        .map(([key]) => key),
    ).toEqual([]);
  });
});

describe("generic helpers", () => {
  it("memoizes through the React Compiler, keeping memo only on virtualized cells", () => {
    expect(
      offenders(WEB_FILES, /\b(?:useMemo|useCallback)\(|\bmemo\(/u, [
        "apps/web/src/features/cards/components/card-grid.tsx",
        "apps/web/src/features/cards/components/card-table.tsx",
        "apps/web/src/features/cards/components/browser-card-cell.tsx",
        "apps/web/src/features/cards/components/card-thumbnail.tsx",
        "apps/web/src/features/collections/components/collection-grid-cell.tsx",
        "apps/web/src/features/lists/components/list-grid-cell.tsx",
        "apps/web/src/components/ui/chart.tsx",
        "apps/web/src/components/ui/drawer.tsx",
        "apps/web/src/components/ui/field.tsx",
        "apps/web/src/components/ui/sidebar.tsx",
      ]),
    ).toEqual([]);
  });

  it("reads thrown errors only through the shared error helpers", () => {
    expect(
      offenders(
        ALL_FILES,
        /instanceof Error \? \w+\.message\b|instanceof Error \? \w+ : new Error\(/u,
        ["packages/shared/src/strings.ts", "apps/web/src/lib/error-text.ts"],
      ),
    ).toEqual([]);
  });

  it("splits arrays only through chunk", () => {
    expect(
      offenders(
        ALL_FILES,
        /for \(let (?<step>\w+) = 0; \k<step> < [\w.]+\.length; \k<step> \+= [A-Z][A-Z_]*\)/u,
        [
          "packages/shared/src/collections.ts",
          "apps/web/src/features/admin/hooks/use-admin-image-mutations.ts",
        ],
      ),
    ).toEqual([]);
  });

  it("defines clamp and sleep once", () => {
    expect(
      offenders(ALL_FILES, /function clamp\(|setTimeout\(resolve, \w+\)/u, [
        "packages/shared/src/math.ts",
        "packages/shared/src/async.ts",
        // A timeout raced against a shutdown, cleared on either outcome.
        "packages/shared/src/otel/tracing-node.ts",
      ]),
    ).toEqual([]);
  });

  it("never forces a synchronous render with `flushSync`", () => {
    expect(offenders(WEB_FILES, /\bflushSync\b/u)).toEqual([]);
  });

  it("joins lists with `formatList` (`@/lib/format-list`)", () => {
    expect(offenders(WEB_FILES, /\bIntl\.ListFormat\s*\(/u)).toEqual([]);
  });

  it("rounds card corners through the card radius token", () => {
    expect(
      offenders(WEB_FILES, /5% ?\/ ?3\.6%/u, [
        "apps/web/src/features/cards/lib/card-grid-constants.ts",
        "apps/web/src/features/cards/components/card-detail/card-image.tsx",
      ]),
    ).toEqual([]);
  });
});

describe("mutations and jobs", () => {
  it(
    "names job kinds only through the shared job-run-kinds constants",
    async () => {
      const { JOB_KIND, META_JOB_KINDS } = await import("@openrift/shared/job-run-kinds");
      const kinds = new Set<string>([...Object.values(JOB_KIND), ...META_JOB_KINDS]);
      const literalKinds = (file: string) => {
        const found: string[] = [];
        walk(parseSource(file).program, (node) => {
          const value = stringText(node);
          if (value !== undefined && kinds.has(value)) {
            found.push(`${relative(file)}: ${value}`);
          }
        });
        return found;
      };
      expect(
        ALL_FILES.filter((file) => !file.endsWith("job-run-kinds.ts")).flatMap((file) =>
          literalKinds(file),
        ),
      ).toEqual([]);
    },
    SCAN_TIMEOUT_MS,
  );

  it("shows admin table save errors inline only", () => {
    const missing = WEB_FILES.flatMap((file) => {
      const source = readFileSync(file, "utf-8");
      const names = [
        ...source.matchAll(/onSave: \([^)]*\) =>\s*(?:\{\s*return\s+)?(?<name>\w+)\.mutateAsync/gu),
      ].map((match) => match.groups?.name ?? "");
      return names
        .filter(
          (name) =>
            !new RegExp(String.raw`const ${name} = use\w+\([^)]*inlineError: true`, "u").test(
              source,
            ),
        )
        .map((name) => `${relative(file)}: ${name}`);
    });
    expect(missing).toEqual([]);
  });

  it(
    "awaits mutations only through runReportedMutation",
    () => {
      const handwritten = (file: string) => {
        const { source, program } = parseSource(file);
        const text = (node: Node) => source.slice(node.start, node.end);
        const found: string[] = [];
        const at = (node: Node, what: string) => {
          const line = source.slice(0, node.start).split("\n").length;
          found.push(`${relative(file)}:${line} ${what}`);
        };
        walk(program, (node) => {
          if (node.type === "TryStatement" && text(node.block).includes(".mutateAsync")) {
            at(node, "try around mutateAsync");
          }
          if (
            node.type === "CallExpression" &&
            node.callee.type === "MemberExpression" &&
            !node.callee.computed &&
            node.callee.property.type === "Identifier"
          ) {
            const method = node.callee.property.name;
            if (
              (method === "catch" || (method === "then" && node.arguments.length > 1)) &&
              text(node.callee.object).includes(".mutateAsync(")
            ) {
              at(node, `.${method}() on mutateAsync`);
            }
          }
        });
        if (source.includes("Reported by the global mutation")) {
          found.push(`${relative(file)} comment-only mutation catch`);
        }
        return found;
      };
      expect(
        WEB_FILES.filter((file) => !file.endsWith("run-reported-mutation.ts")).flatMap((file) =>
          handwritten(file),
        ),
      ).toEqual([]);
    },
    SCAN_TIMEOUT_MS,
  );
});

describe("admin display", () => {
  const adminFiles = WEB_FILES.filter((file) =>
    ["apps/web/src/features/admin/", "apps/web/src/features/catalog-workspace/"].some((dir) =>
      relative(file).startsWith(dir),
    ),
  );
  const admin = (file: string) => `apps/web/src/features/admin/${file}`;

  it("shows admin instants in UTC", () => {
    expect(
      offenders(
        adminFiles,
        /\b(?:formatDayTimeLocal|formatDayLocal|formatTimeLocal|formatWeekday\w*Local|dateLeafParts)\(/u,
      ),
    ).toEqual([]);
    expect(offenders(ALL_FILES, /format(?:Day|DayTime|Month)\([^)]*\)\.slice\(/u)).toEqual([]);
  });

  it("tests field emptiness only through hasFieldValue", () => {
    expect(
      offenders(
        adminFiles,
        /(?<name>\w+) === null \|\| \k<name> === undefined \|\| \k<name> === ""/u,
        [admin("components/new-printing-group-card.tsx")],
      ),
    ).toEqual([]);
  });

  it("parses admin number inputs only through parseIntegerInput", () => {
    expect(
      offenders(adminFiles, /Number\.parseInt\(|parseFloat\(|function parseNum\b|\/\^\\d\+\$\/u/u),
    ).toEqual([]);
  });

  it("renders admin values only through field-value-text", () => {
    expect(
      offenders(
        adminFiles,
        /JSON\.stringify\(field\.(?:from|to)\)|function (?:formatValue|formatRecordValue|formatSuggestionValue|historySummary|newestFirst|hasValue|candidateHasValue|isValidFieldOption)\b/u,
        ["apps/web/src/features/catalog-workspace/lib/card-record-summaries.ts"],
      ),
    ).toEqual([]);
  });

  it("formats admin counts through formatCount", () => {
    expect(offenders(adminFiles, /\.toLocaleString\(\)/u)).toEqual([]);
  });

  it("selects admin rows only through the row selection store", () => {
    expect(
      offenders(adminFiles, /\[\w*[sS]elected\w*, set\w*\] = useState<(?:Readonly)?Set</u),
    ).toEqual([]);
  });

  it("builds admin tables through AdminTable", () => {
    expect(
      offenders(adminFiles, /from "@\/components\/ui\/table"|<table\b/u, [
        admin("components/admin-table.tsx"),
        admin("components/admin-table-group-row.tsx"),
        admin("components/admin-table-reorder-row.tsx"),
        admin("components/upload-preview-tables.tsx"),
        admin("components/meta-review-event-group.tsx"),
        admin("components/meta-review-player-row.tsx"),
        admin("components/candidate-spreadsheet.tsx"),
        admin("components/design/ui/data-section.tsx"),
      ]),
    ).toEqual([]);
  });
});

describe("marketing", () => {
  const marketingFiles = WEB_FILES.filter((file) =>
    path.relative(SRC, file).startsWith("features/marketing/"),
  );
  const vignetteFiles = marketingFiles.filter((file) =>
    /^features\/marketing\/components\/[^/]*vignette[^/]*\.tsx$/u.test(path.relative(SRC, file)),
  );

  it("keeps vignettes free of data hooks and stores", () => {
    expect(vignetteFiles.length).toBeGreaterThan(0);
    expect(
      offenders(
        vignetteFiles,
        /from "@\/(?:features\/[^/"]+\/)?(?:hooks|stores)\/|\buse(?:Suspense)?Query\b/u,
      ),
    ).toEqual([]);
  });

  it("names the official host only in the footer", () => {
    expect(
      offenders(WEB_FILES, /\bOFFICIAL_HOST\b/u, [
        "apps/web/src/lib/official-host.ts",
        "apps/web/src/components/layout/footer.tsx",
      ]),
    ).toEqual([]);
  });

  it("writes sample label rows only in the vignette fixtures", () => {
    expect(
      offenders(marketingFiles, /\b(?:labelMap|labelMapOf)\(/u, [
        "apps/web/src/features/marketing/lib/vignette-fixtures.ts",
      ]),
    ).toEqual([]);
  });

  it("states no stale 0–8 sideboard range", () => {
    expect(offenders(marketingFiles, /(?<!\d)0–8(?!\d)|"0-8"/u)).toEqual([]);
  });
});

describe("routes and app shell", () => {
  const web = (file: string) => `apps/web/src/${file}`;
  const routeFiles = WEB_FILES.filter(
    (file) => relative(file).startsWith(web("routes/")) && !file.endsWith(".lazy.tsx"),
  );
  const NOT_FOUND_QUERY_OPTIONS = [
    "productDetailQueryOptions",
    "cardDetailQueryOptions",
    "freshCardDetailQueryOptions",
    "publicSetDetailQueryOptions",
    "publicCollectionQueryOptions",
    "tournamentRunStateQueryOptions",
    "tournamentReportQueryOptions",
    "publicDeckQueryOptions",
    "friendGroupJoinPreviewQueryOptions",
    "listDetailQueryOptions",
    "publicListQueryOptions",
    "boardStateQueryOptions",
    "publicBoardStateQueryOptions",
    "friendGroupDetailQueryOptions",
    "friendGroupMemberDetailQueryOptions",
    "friendGroupSharedListQueryOptions",
    "friendGroupSharedCollectionQueryOptions",
    "listGroupSharesQueryOptions",
    "tournamentDetailQueryOptions",
    "tournamentParticipantsQueryOptions",
    "tournamentSubmitLandingQueryOptions",
    "tournamentStaffInviteLandingQueryOptions",
    "tierListQueryOptions",
    "publicTierListQueryOptions",
    "publicUserBundleQueryOptions",
    "publicUserBundleListQueryOptions",
    "metaEventQueryOptions",
    "metaStandingsQueryOptions",
    "metaRunQueryOptions",
    "metaDeckQueryOptions",
    "metaLegendQueryOptions",
    "metaPlayerQueryOptions",
  ];

  it("converts the not-found sentinel only through notFoundOnSentinel", () => {
    expect(
      offenders(WEB_FILES, /isNotFoundSentinel\(/u, [
        web("lib/server-fns/api-error.ts"),
        web("features/decks/hooks/use-deck-import-flow.ts"),
      ]),
    ).toEqual([]);
  });

  it("turns a missing resource into a 404 in every route that loads one", () => {
    const declared = WEB_FILES.map((file) => readFileSync(file, "utf-8")).join("\n");
    expect(
      NOT_FOUND_QUERY_OPTIONS.filter((name) => !declared.includes(`function ${name}(`)),
    ).toEqual([]);
    const deliberate = new Set([
      web("routes/_app/developers.tsx"),
      web("routes/_app/_authenticated/meta_.$slug_.submit.tsx"),
    ]);
    const missing = routeFiles
      .filter((file) => !deliberate.has(relative(file)))
      .filter((file) => {
        const text = readFileSync(file, "utf-8");
        return (
          NOT_FOUND_QUERY_OPTIONS.some((name) => text.includes(`${name}(`)) &&
          !/\b(?:notFoundOnSentinel|ensureFriendGroupDetailCanonical|loadTournamentDetail|loadContributeCardName)\(/u.test(
            text,
          )
        );
      });
    expect(missing.map((file) => relative(file))).toEqual([]);
  });

  it("renders a route's own not-found page wherever it can throw one", () => {
    const missing = routeFiles.filter((file) => {
      const text = readFileSync(file, "utf-8");
      if (!/\b(?:requireFeature|notFoundOnSentinel|loadContributeCardName)\(/u.test(text)) {
        return false;
      }
      const lazy = file.replace(/\.tsx$/u, ".lazy.tsx");
      const lazyText = WEB_FILES.includes(lazy) ? readFileSync(lazy, "utf-8") : "";
      return !text.includes("notFoundComponent") && !lazyText.includes("notFoundComponent");
    });
    expect(missing.map((file) => relative(file))).toEqual([]);
  });

  it("reads feature flags and site settings without casts", () => {
    expect(offenders(WEB_FILES, /as (?:FeatureFlags|SiteSettings)\b/u)).toEqual([]);
  });

  it("leaves route errors to the router's default error component", () => {
    expect(
      offenders(
        WEB_FILES.filter((file) => relative(file).startsWith(web("routes/"))),
        /errorComponent: RouteErrorFallback\b/u,
      ),
    ).toEqual([]);
  });

  it("gates flagged routes only through requireFeature", () => {
    expect(offenders(routeFiles, /featureEnabled\(/u)).toEqual([]);
  });

  it("builds private page heads through privateSeoHead", () => {
    expect(
      offenders(
        WEB_FILES,
        /seoHead\(\{\s*siteUrl: getSiteUrl\(\),\s*title: [^,{}]+,\s*noIndex: true,?\s*\}\)/u,
      ),
    ).toEqual([]);
  });

  it("reads media queries only through the media-query module and its hooks", () => {
    expect(
      offenders(WEB_FILES, /prefers-reduced-motion|prefers-color-scheme|\bmatchMedia\(/u, [
        web("lib/media-query.ts"),
        web("lib/shell-prefs.ts"),
        web("hooks/create-media-query-hook.ts"),
        web("features/scan/hooks/use-scan-layout.ts"),
        web("stores/theme-store.ts"),
      ]),
    ).toEqual([]);
  });

  it("tracks the Shift key only through useShiftHeld", () => {
    expect(
      offenders(WEB_FILES, /event\.key === "Shift"/u, [
        web("hooks/use-shift-held.ts"),
        web("features/collections/components/collection-layout.tsx"),
      ]),
    ).toEqual([]);
  });

  it("prefetches in route loaders with a static staleTime", () => {
    expect(
      offenders(
        routeFiles,
        /queryClient\s*\.(?:query|infiniteQuery)\((?!\{)|queryClient\s*\.(?:query|infiniteQuery)\(\{\s*\.\.\.[\w.]+(?:\([^()]*\))?\s*\}\)/u,
      ),
    ).toEqual([]);
  });

  it("reads route params and search through the route's own API", () => {
    expect(offenders(WEB_FILES, /(?:useParams|useSearch)\(\{\s*from:/u)).toEqual([]);
  });

  it("parses the second-face search field only through sideSearchParam", () => {
    expect(offenders(WEB_FILES, /Number\(value\) === 2/u, [web("lib/route-search.ts")])).toEqual(
      [],
    );
  });
});

describe("shared components and tournaments", () => {
  const web = (file: string) => `apps/web/src/${file}`;
  const filesIn = (dir: string) => WEB_FILES.filter((file) => relative(file).startsWith(web(dir)));

  it("shows progress through Spinner", () => {
    expect(
      offenders(WEB_FILES, /\b(?:Loader2Icon|LoaderIcon|LoaderCircleIcon)\b/u, [
        web("components/ui/spinner.tsx"),
        web("components/ui/sonner.tsx"),
      ]),
    ).toEqual([]);
  });

  it("opens new-tab links through ExternalAnchor", () => {
    expect(
      offenders(WEB_FILES, /target="_blank"/u, [
        web("components/ui/external-anchor.tsx"),
        web("features/catalog-workspace/components/record/record-pane.tsx"),
        web("features/admin/components/printing-page.tsx"),
        web("features/contribute/components/contribute-form.tsx"),
        web("features/catalog-workspace/components/face-images-section.tsx"),
      ]),
    ).toEqual([]);
  });

  it("shows inline form errors through FieldError", () => {
    expect(
      offenders(WEB_FILES, /<p[^>]*className="text-destructive/u, [
        web("features/admin/components/printing-page.tsx"),
        web("features/catalog-workspace/components/face-images-section.tsx"),
        web("features/catalog-workspace/components/add-face-picker.tsx"),
      ]),
    ).toEqual([]);
  });

  it("labels form controls through Field, not a raw label", () => {
    expect(
      offenders(
        WEB_FILES.filter((file) => !relative(file).startsWith(web("components/ui/"))),
        /<label[\s>]/u,
        [
          web("features/admin/components/printing-page.tsx"),
          web("features/admin/components/attention-change-list.tsx"),
          web("features/collections/components/take-wishlist-followup-dialog.tsx"),
          web("features/decks/components/deck-odds-group-picker.tsx"),
          web("features/decks/components/deck-compare-page.tsx"),
          web("features/decks/components/claim-local-decks-prompt.tsx"),
          web("features/groups/components/lend-card-dialog.tsx"),
        ],
      ),
    ).toEqual([]);
  });

  it("lays out dialog footers through DialogFooter", () => {
    expect(
      offenders(WEB_FILES, /flex justify-end gap-2 pt-2/u, [
        web("features/collections/components/take-wishlist-followup-dialog.tsx"),
        web("features/lists/components/move-entry-dialog.tsx"),
      ]),
    ).toEqual([]);
  });

  it("keeps the button label while pending", () => {
    expect(
      offenders(
        WEB_FILES,
        /\bpendingLabel\b|<(?:Button|PageTopBar\w*Button|AlertDialogAction)\b(?:=>|[^<>])*>(?:[^{}<]|<[^<>]*\/>)*\{\s*[\w.]*(?:[Pp]ending|[Ss]aving|[Ss]ubmitting|[Pp]reviewing)\s*\?\s*m\.\w+\(\)\s*:\s*m\./u,
        [web("features/admin/components/meta-admin-page.tsx")],
      ),
    ).toEqual([]);
  });

  it("renders message markup through the shared markup components", () => {
    expect(
      offendersExcept(
        WEB_FILES.filter((file) => relative(file) !== web("components/message-markup.tsx")),
        /\b(?:strong|b): \(\{ children \}/u,
        {
          [web("features/decks/components/deck-import-input-step.tsx")]: [
            "({ children }) => children",
          ],
        },
      ),
    ).toEqual([]);
  });

  it("builds the accent glows and washes in one module", () => {
    expect(
      offenders(WEB_FILES, /radial-gradient\((?:120% 90% at 50% 115%|90% 130% at 85% 10%)/u, [
        web("lib/accent-wash.ts"),
      ]),
    ).toEqual([]);
  });

  it("defines thrownMessage once", () => {
    expect(offenders(WEB_FILES, /function thrownMessage\b/u, [web("lib/error-text.ts")])).toEqual(
      [],
    );
  });

  it("checks admin sections only through hasAdminSection", () => {
    expect(
      offenders(WEB_FILES, /isAdmin \|\| [^;]*\.includes\(/u, [
        web("features/admin/lib/admin-sections.ts"),
      ]),
    ).toEqual([]);
  });

  it("draws empty card slots through the card fan", () => {
    expect(offenders(WEB_FILES, /aspect-card absolute[^"]*border-dashed/u)).toEqual([]);
  });

  it("filters pickers without phrase matching", () => {
    expect(
      offenders(
        WEB_FILES.filter((file) => /\/(?:combobox-picker|picker-list)\.tsx$/u.test(file)),
        /matchesTextPhrase/u,
      ),
    ).toEqual([]);
  });

  it("builds tournament token links only through tournamentTokenUrl", () => {
    expect(
      offenders(WEB_FILES, /getSiteUrl\(\)\}\/tournaments\//u, [
        web("features/tournaments/lib/tournament-display.ts"),
      ]),
    ).toEqual([]);
  });

  it("names members only through memberName", () => {
    expect(
      offenders(WEB_FILES, /\?\?\s*\w+\.userId\b/u, [
        web("features/admin/components/audit-log-page.tsx"),
      ]),
    ).toEqual([]);
  });

  it("orders deck zones through useZoneOrder", () => {
    expect(
      offenders(
        filesIn("features/tournaments/components/"),
        /\[[^\]]*WellKnown\.deckZone\.\w+[^\]]*WellKnown\.deckZone\.\w+/u,
      ),
    ).toEqual([]);
  });

  it("parses whole-number tournament inputs through parseIntegerInput", () => {
    expect(offenders(filesIn("features/tournaments/components/"), /Number\.isInteger\(/u)).toEqual(
      [],
    );
  });

  it("opens deck check only through canOpenDeckCheck", () => {
    expect(
      offenders(WEB_FILES, /deckSubmission !== "none" && (?:isTournamentStaff|canCheckDecks)\(/u, [
        web("features/tournaments/lib/tournament-display.ts"),
      ]),
    ).toEqual([]);
  });

  it("defines isResultlessPod once", () => {
    expect(
      offenders(ALL_FILES, /(?:function|const) isResultlessPod\b/u, [
        "packages/shared/src/pairing/pod-result.ts",
      ]),
    ).toEqual([]);
  });

  it("reads dnd-kit returns only after destructuring", () => {
    expect(
      offenders(
        WEB_FILES,
        /const (?<hook>\w+) = use(?:Draggable|Droppable|Sortable)\([\s\S]*?\b\k<hook>\./u,
      ),
    ).toEqual([]);
  });
});

describe("feature clones", () => {
  const web = (file: string) => `apps/web/src/${file}`;
  const filesIn = (dir: string) => WEB_FILES.filter((file) => relative(file).startsWith(web(dir)));

  it("orders deck page zones through the shared zone order constants", () => {
    expect(
      offenders(filesIn("features/decks/"), /: (?:readonly )?DeckZone\[\] = \[/u, [
        web("features/decks/lib/deck-zone-order.ts"),
        web("features/decks/lib/deck-overview-geometry.ts"),
      ]),
    ).toEqual([]);
  });

  it("shows deck zone issues through ZoneIssuesPopover", () => {
    expect(
      offenders(
        filesIn("features/decks/"),
        /<PopoverTrigger[\s\S]{0,400}?<AlertTriangleIcon className="text-destructive size-3\.5"/u,
        [web("features/decks/components/deck-zone-header.tsx")],
      ),
    ).toEqual([]);
  });

  it("builds quick-add search fields through QuickAddSearchField", () => {
    expect(
      offenders(WEB_FILES, /<PaletteScopeToken\b/u, [
        web("components/command-palette/quick-add-search-field.tsx"),
      ]),
    ).toEqual([]);
  });

  it("writes optimistic cache edits through useOptimisticMutation", () => {
    expect(
      offenders(WEB_FILES, /\bonMutate\s*[:(]/u, [
        web("hooks/use-optimistic-mutation.ts"),
        web("lib/write-signal.ts"),
        web("features/tournaments/hooks/use-tournament-deck-check.ts"),
      ]),
    ).toEqual([]);
  });

  it("builds admin filter any-options through admin-filter-options", () => {
    expect(offenders(filesIn("features/admin/"), /function withAny\(|const ANY = "any"/u)).toEqual(
      [],
    );
  });

  it("defines the admin hex colour schema once", () => {
    const contractFiles = ALL_FILES.filter((file) =>
      relative(file).startsWith("packages/shared/src/contracts/admin/"),
    );
    expect(
      offenders(contractFiles, /\/\^#\[0-9a-fA-F\]\{6\}\$\//u, [
        "packages/shared/src/contracts/admin/shared.ts",
        "packages/shared/src/contracts/admin/keywords.ts",
      ]),
    ).toEqual([]);
  });

  it("builds hover previews through hoverPreviewImage", () => {
    expect(
      offenders(WEB_FILES, /thumbnailUrl: imageUrl\(/u, [
        web("features/cards/lib/hover-preview.ts"),
      ]),
    ).toEqual([]);
  });

  it("searches from the detail view through useSearchAndCloseDetail", () => {
    expect(
      offenders(WEB_FILES, /setSearch\(query\);\s*\n\s*if \(isMobile\)/u, [
        web("features/cards/hooks/use-search-and-close-detail.ts"),
      ]),
    ).toEqual([]);
  });

  it("defines the slug param schema once", () => {
    expect(
      offenders(ALL_FILES, /const slugParamSchema = /u, ["packages/shared/src/schemas.ts"]),
    ).toEqual([]);
  });
});
