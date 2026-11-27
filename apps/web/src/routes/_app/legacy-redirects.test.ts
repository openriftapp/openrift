import type { AnyRedirect } from "@tanstack/react-router";
import { isRedirect } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { Route as PrintingDeskNewRoute } from "./_authenticated/admin/printing-desk_.new";
import { Route as PrintingDeskPostRoute } from "./_authenticated/admin/printing-desk_.post";
import { Route as PrintingDeskPrintingRoute } from "./_authenticated/admin/printing-desk_.printings.$printingId";
import { Route as ContributeCardRoute } from "./contribute_.$cardSlug";
import { Route as ContributeImageRoute } from "./contribute_.$cardSlug_.image.$printingId";
import { Route as PromosLanguageRoute } from "./promos_.$language";
import { Route as RoadmapRoute } from "./roadmap";
import { Route as RulesRoute } from "./rules";

type Hook = (ctx: Record<string, unknown>) => unknown;

async function thrownBy(run: () => unknown): Promise<AnyRedirect> {
  try {
    await run();
  } catch (error) {
    expect(isRedirect(error)).toBe(true);
    return error as AnyRedirect;
  }
  throw new Error("nothing was thrown");
}

describe("moved URLs answer with a permanent redirect", () => {
  it("/roadmap moved to the changelog milestones", async () => {
    const thrown = await thrownBy(() => (RoadmapRoute.options.beforeLoad as unknown as Hook)({}));

    expect(thrown.options).toMatchObject({ to: "/changelog", statusCode: 301 });
  });

  it("/contribute/$cardSlug moved under /contribute/card", async () => {
    const thrown = await thrownBy(() =>
      (ContributeCardRoute.options.beforeLoad as unknown as Hook)({ params: { cardSlug: "jinx" } }),
    );

    expect(thrown.options).toMatchObject({ to: "/contribute/card/$cardSlug", statusCode: 301 });
  });

  it("/contribute/$cardSlug/image/$printingId moved under /contribute/card", async () => {
    const thrown = await thrownBy(() =>
      (ContributeImageRoute.options.beforeLoad as unknown as Hook)({
        params: { cardSlug: "jinx", printingId: "p-1" },
      }),
    );

    expect(thrown.options).toMatchObject({
      to: "/contribute/card/$cardSlug/printing/$printingId/image",
      statusCode: 301,
    });
  });

  it("/admin/printing-desk/post moved under the workspace and keeps its params", async () => {
    const search = { slides: "p-1:img-1,p-2:img-2", label: "announced", aspect: "story" };
    const thrown = await thrownBy(() =>
      (PrintingDeskPostRoute.options.beforeLoad as unknown as Hook)({ search }),
    );

    expect(thrown.options).toMatchObject({
      to: "/admin/workspace/printings/post",
      search,
      statusCode: 301,
    });
  });

  it("/promos with a renamed language code moved to the current code", async () => {
    const thrown = await thrownBy(() =>
      (PromosLanguageRoute.options.beforeLoad as unknown as Hook)({
        params: { language: "zh" },
        search: {},
        location: { searchStr: "" },
      }),
    );

    expect(thrown.options).toMatchObject({ params: { language: "SC" }, statusCode: 301 });
  });

  it("/promos with a lowercase language code moved to the upper-case code", async () => {
    const thrown = await thrownBy(() =>
      (PromosLanguageRoute.options.beforeLoad as unknown as Hook)({
        params: { language: "en" },
        search: { sets: ["ogn"] },
        location: { searchStr: "?sets=ogn" },
      }),
    );

    expect(thrown.options).toMatchObject({
      to: "/promos/$language",
      params: { language: "EN" },
      search: { sets: ["ogn"] },
      statusCode: 301,
    });
  });

  it("/promos with the canonical language code stays", () => {
    expect(
      (PromosLanguageRoute.options.beforeLoad as unknown as Hook)({
        params: { language: "EN" },
        search: {},
        location: { searchStr: "" },
      }),
    ).toBeUndefined();
  });

  it("the old printing desk printing page moved to the printing page", async () => {
    const thrown = await thrownBy(() =>
      (PrintingDeskPrintingRoute.options.beforeLoad as unknown as Hook)({
        params: { printingId: "p-1" },
      }),
    );

    expect(thrown.options).toMatchObject({
      to: "/admin/printings/$printingId",
      statusCode: 301,
    });
  });
});

describe("the rules hub forwards to the core rules", () => {
  it("before any loader runs, keeping the search and the anchor", async () => {
    const thrown = await thrownBy(() =>
      (RulesRoute.options.beforeLoad as unknown as Hook)({
        search: { q: "might", lang: "de" },
        location: { hash: "rule-101" },
      }),
    );

    expect(thrown.options).toMatchObject({
      to: "/rules/$kind",
      params: { kind: "core" },
      search: { q: "might", lang: "de" },
      hash: "rule-101",
    });
  });
});

describe("redirects that need only the search run before any loader", () => {
  it("a new printing without a card goes back to the printing desk", async () => {
    const thrown = await thrownBy(() =>
      (PrintingDeskNewRoute.options.beforeLoad as unknown as Hook)({ search: { card: "" } }),
    );

    expect(thrown.options).toMatchObject({ to: "/admin/printing-desk" });
  });
});
