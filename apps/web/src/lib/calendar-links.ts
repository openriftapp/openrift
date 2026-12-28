export function webcalUrl(feedUrl: string): string {
  return feedUrl.replace(/^https?:/u, "webcal:");
}

export function googleCalendarSubscribeUrl(feedUrl: string): string {
  return `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcalUrl(feedUrl))}`;
}
