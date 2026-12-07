import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";

import { useDisplayStore } from "@/stores/display-store";
import { createStoreResetter } from "@/test/store-helpers";

import { useSeedLanguagesFromPrefs } from "./use-seed-languages-from-prefs";

const resetDisplayStore = createStoreResetter(useDisplayStore);

beforeEach(() => {
  useDisplayStore.setState({ languages: ["EN"], prefsHydrated: false });
});

afterEach(() => {
  cleanup();
  resetDisplayStore();
});

function Grid() {
  useSeedLanguagesFromPrefs();
  return <p>Grid page</p>;
}

function mountApp(activityLoad: Promise<void>) {
  const rootRoute = createRootRoute({ component: Outlet });
  const grid = createRoute({
    getParentRoute: () => rootRoute,
    path: "collections/$collectionId",
    component: Grid,
  });
  const activity = createRoute({
    getParentRoute: () => rootRoute,
    path: "collections/activity",
    loader: () => activityLoad,
    component: () => <p>Activity page</p>,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([grid, activity]),
    history: createMemoryHistory({ initialEntries: ["/collections/inbox"] }),
  });
  render(<RouterProvider router={router} />);
  return router;
}

it("keeps the languages default off a page the visitor is leaving for", async () => {
  let finishActivityLoad = () => {};
  const activityLoad = new Promise<void>((resolve) => {
    finishActivityLoad = resolve;
  });
  const router = mountApp(activityLoad);
  await screen.findByText("Grid page");

  const leaving = router.navigate({ to: "/collections/activity" });
  act(() => {
    useDisplayStore.setState({ prefsHydrated: true });
  });
  finishActivityLoad();
  await act(() => leaving);

  await screen.findByText("Activity page");
  expect(router.state.location.href).toBe("/collections/activity");
});

it("seeds the languages default on the page it renders on", async () => {
  const router = mountApp(Promise.resolve());
  await screen.findByText("Grid page");

  act(() => {
    useDisplayStore.setState({ prefsHydrated: true });
  });

  await expect.poll(() => router.state.location.search).toEqual({ languages: ["EN"] });
  expect(router.state.location.pathname).toBe("/collections/inbox");
});
