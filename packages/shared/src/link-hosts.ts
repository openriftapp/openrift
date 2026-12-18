export interface LinkHost {
  label: string;
  kind: "video" | "site";
}

/**
 * Shared allowlist for deck links and inline markdown links; unlisted hosts
 * render as plain text or fail validation. Keys are lowercase, no `www.`.
 */
const LINK_HOSTS: ReadonlyMap<string, LinkHost> = new Map([
  ["youtube.com", { label: "YouTube", kind: "video" }],
  ["m.youtube.com", { label: "YouTube", kind: "video" }],
  ["youtu.be", { label: "YouTube", kind: "video" }],
  ["twitch.tv", { label: "Twitch", kind: "video" }],
  ["m.twitch.tv", { label: "Twitch", kind: "video" }],
  ["clips.twitch.tv", { label: "Twitch", kind: "video" }],
  ["openrift.app", { label: "OpenRift", kind: "site" }],
  ["riftdecks.com", { label: "RiftDecks", kind: "site" }],
  ["riftmana.com", { label: "RiftMana", kind: "site" }],
  ["piltoverarchive.com", { label: "Piltover Archive", kind: "site" }],
  ["topdeck.gg", { label: "TopDeck.gg", kind: "site" }],
  ["metafy.gg", { label: "Metafy", kind: "site" }],
  ["x.com", { label: "X", kind: "site" }],
  ["discord.gg", { label: "Discord", kind: "site" }],
]);

/** Stripping can't widen an allowlist keyed on the result: "www.youtube.com.evil.test" still misses. */
export function bareHostname(hostname: string): string {
  const lower = hostname.toLowerCase();
  return lower.startsWith("www.") ? lower.slice(4) : lower;
}

export function resolveLinkHost(value: string): LinkHost | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") {
    return null;
  }
  return LINK_HOSTS.get(bareHostname(url.hostname)) ?? null;
}

export function isAllowedLinkUrl(value: string): boolean {
  return resolveLinkHost(value) !== null;
}

export function linkHostLabel(value: string): string | null {
  return resolveLinkHost(value)?.label ?? null;
}

export const ALLOWED_LINK_SITE_NAMES: readonly string[] = [
  ...new Set([...LINK_HOSTS.values()].map((host) => host.label)),
];
