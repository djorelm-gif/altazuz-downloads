// The operator's link: {site}/pair/station/{eventId}?key=...
export function parsePairLink(text, appOrigin) {
  const value = String(text).trim();
  if (!URL.canParse(value)) return null;
  const url = new URL(value);
  const valid =
    url.origin === appOrigin &&
    /^\/pair\/station\/[\w-]+\/?$/.test(url.pathname) &&
    Boolean(url.searchParams.get("key"));
  return valid ? url.href : null;
}

/** A guest's booth, which gets a window of its own. */
export function boothPath(value, appOrigin) {
  if (!URL.canParse(value)) return null;
  const url = new URL(value);
  const match = url.pathname.match(/^\/(?:pair\/)?booth\/[\w-]+$/);
  return url.origin === appOrigin && match ? match[0] : null;
}

// Where to reopen after a restart. The key is never kept, only the event path.
export function stationPath(value, appOrigin) {
  if (!URL.canParse(value)) return null;
  const url = new URL(value);
  const match = url.pathname.match(/^\/print-station\/[\w-]+/);
  return url.origin === appOrigin && match ? match[0] : null;
}
