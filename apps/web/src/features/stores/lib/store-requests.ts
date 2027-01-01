interface SortedRequest {
  status: string;
}

const CLOSED_SHOWN = 20;

export function requestSections<T extends SortedRequest>(
  requests: readonly T[],
): { open: T[]; agreed: T[]; closed: T[] } {
  return {
    open: requests.filter((request) => request.status === "pending"),
    agreed: requests.filter((request) => request.status === "reserved"),
    closed: requests
      .filter((request) => request.status !== "pending" && request.status !== "reserved")
      .slice(0, CLOSED_SHOWN),
  };
}
