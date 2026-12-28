export function calendarFeedUrl(siteUrl: string, token: string): string {
  return `${siteUrl}/api/v1/calendar-feeds/${token}.ics`;
}
