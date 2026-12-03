import { fireEvent, render, screen } from "@testing-library/react";
import type { MouseEvent, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const route = vi.hoisted(() => ({ onCards: false }));

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    children,
    className,
    onClick,
  }: {
    to: string;
    children?: ReactNode;
    className?: string;
    onClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
  }) => (
    <a href={to} className={className} onClick={onClick}>
      {children}
    </a>
  ),
  useMatch: () => (route.onCards ? { routeId: "/_app/cards" } : undefined),
}));

import { LogoLink } from "./logo-link";

const scrollTo = vi.fn();

beforeEach(() => {
  route.onCards = false;
  scrollTo.mockClear();
  vi.stubGlobal("scrollTo", scrollTo);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function clickLogo() {
  const event = new globalThis.MouseEvent("click", { bubbles: true, cancelable: true });
  fireEvent(screen.getByRole("link"), event);
  return event;
}

describe("LogoLink", () => {
  it("links to the cards page and reports the navigation", () => {
    const onNavigate = vi.fn();
    render(<LogoLink size="sm" onNavigate={onNavigate} />);
    expect(screen.getByRole("link")).toHaveAttribute("href", "/cards");
    const event = clickLogo();
    expect(onNavigate).toHaveBeenCalledOnce();
    expect(event.defaultPrevented).toBe(false);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("scrolls back to the top on the cards page without navigating", () => {
    route.onCards = true;
    const onNavigate = vi.fn();
    render(<LogoLink onNavigate={onNavigate} />);
    const event = clickLogo();
    expect(event.defaultPrevented).toBe(true);
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });
    expect(onNavigate).toHaveBeenCalledOnce();
  });
});
