import { bareHostname } from "@openrift/shared/link-hosts";

const LABELS: ReadonlyMap<string, string> = new Map([
  ["discord.gg", "Discord"],
  ["discord.com", "Discord"],
  ["instagram.com", "Instagram"],
  ["facebook.com", "Facebook"],
  ["tiktok.com", "TikTok"],
  ["twitch.tv", "Twitch"],
  ["x.com", "X"],
  ["youtube.com", "YouTube"],
  ["chat.whatsapp.com", "WhatsApp"],
  ["t.me", "Telegram"],
  ["linktr.ee", "Linktree"],
]);

/** The platform's name, or the host for any other site. */
export function storeLinkLabel(url: string): string {
  const host = bareHostname(new URL(url).hostname);
  return LABELS.get(host) ?? host;
}
