import { Hono } from "hono";
import { describe, expect, it } from "vitest";

import { matchedRoutePath } from "./matched-route-path.js";

/**
 * Mirrors the app's shape: global middleware, plain routes, then a catch-all.
 * @returns The template read before and after `next()`.
 */
async function templatesFor(path: string, method = "GET") {
  const seen: string[] = [];
  const app = new Hono();
  app.use("*", async (c, next) => {
    seen.push(matchedRoutePath(c));
    await next();
    seen.push(matchedRoutePath(c));
  });
  app.use("/api/*", (_c, next) => next());
  app.get("/api/auth/*", (c) => c.text("auth"));
  app.get("/api/health", (c) => c.text("ok"));
  app.get("/api/cards/:slug/image", (c) => c.text("image"));
  app.post("/api/upload", (c) => c.text("uploaded"));
  app.all("/api/*", (_c, next) => next());
  await app.request(path, { method });
  return seen;
}

describe("matchedRoutePath", () => {
  it.each([
    ["/api/health", "/api/health"],
    ["/api/cards/jinx/image", "/api/cards/:slug/image"],
    ["/api/auth/get-session", "/api/auth/*"],
    ["/api/nope", "/api/*"],
    ["/nope", "/*"],
  ])("resolves %s to %s before and after next()", async (path, template) => {
    expect(await templatesFor(path)).toEqual([template, template]);
  });

  it("ignores a route registered for another method", async () => {
    expect(await templatesFor("/api/upload")).toEqual(["/api/*", "/api/*"]);
  });
});
