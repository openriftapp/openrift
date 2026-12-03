import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LoadMoreSentinel } from "./load-more-sentinel";

describe("LoadMoreSentinel", () => {
  const nativeIntersectionObserver = globalThis.IntersectionObserver;
  let observers: { callback: IntersectionObserverCallback; rootMargin?: string }[] = [];

  beforeEach(() => {
    observers = [];
    globalThis.IntersectionObserver = class {
      constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
        observers.push({ callback, rootMargin: options?.rootMargin });
      }
      observe() {}
      disconnect() {}
    } as unknown as typeof IntersectionObserver;
  });

  afterEach(() => {
    globalThis.IntersectionObserver = nativeIntersectionObserver;
  });

  function intersect(isIntersecting: boolean) {
    act(() => {
      observers
        .at(-1)
        ?.callback([{ isIntersecting } as IntersectionObserverEntry], {} as IntersectionObserver);
    });
  }

  it("loads the next page when the footer scrolls into view", () => {
    const onLoadMore = vi.fn();
    render(<LoadMoreSentinel hasMore loading={false} onLoadMore={onLoadMore} />);
    intersect(false);
    expect(onLoadMore).not.toHaveBeenCalled();
    intersect(true);
    expect(onLoadMore).toHaveBeenCalledOnce();
  });

  it("passes the root margin to the observer", () => {
    render(<LoadMoreSentinel hasMore loading={false} onLoadMore={vi.fn()} rootMargin="800px" />);
    expect(observers.at(-1)?.rootMargin).toBe("800px");
  });

  it("does not observe while a page is loading", () => {
    render(<LoadMoreSentinel hasMore loading onLoadMore={vi.fn()} />);
    expect(observers).toHaveLength(0);
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("renders nothing once every page is loaded", () => {
    const { container } = render(
      <LoadMoreSentinel hasMore={false} loading={false} onLoadMore={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
    expect(observers).toHaveLength(0);
  });

  it("offers a manual button while idle when labelled", () => {
    const onLoadMore = vi.fn();
    render(
      <LoadMoreSentinel hasMore loading={false} onLoadMore={onLoadMore} buttonLabel="Load more" />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    expect(onLoadMore).toHaveBeenCalledOnce();
  });
});
