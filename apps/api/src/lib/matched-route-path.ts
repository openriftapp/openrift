import type { Context } from "hono";
import { matchedRoutes } from "hono/route";

/**
 * Path template of the route a request was addressed to, whether read before or
 * after `next()`. Hono lists middleware and the oRPC catch-all as matches too, so
 * a template without a wildcard wins, then the longest wildcard mount.
 */
export function matchedRoutePath(c: Context): string {
  const paths = matchedRoutes(c).map((route) => route.path);
  return (
    paths.findLast((path) => !path.includes("*")) ??
    paths.toSorted((a, b) => b.length - a.length).at(0) ??
    ""
  );
}
