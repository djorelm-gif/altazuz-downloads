import { createHash, randomBytes } from "node:crypto";

export const PICKER = "/print-station";
// Google and Apple end in the computer's browser, which opens this address.
export const SCHEME = "com.altazuz.booth";

/** The provider whose button was pressed on the site's sign-in page. */
export function providerOf(value, appOrigin) {
  if (!URL.canParse(value)) return null;
  const url = new URL(value);
  const match = url.pathname.match(/^\/auth\/start\/(google|apple)$/);
  return url.origin === appOrigin && match ? match[1] : null;
}

/**
 * Google refuses a sign-in inside an app's own window, so it happens in the
 * computer's browser. What comes back opens nothing without the secret, which
 * never leaves this app until then.
 */
export function createSignIn({ appOrigin, openExternal, fetch, load }) {
  let secret = null;
  const failed = () =>
    load(`${appOrigin}/login?${new URLSearchParams({ error: "social", next: PICKER })}`);

  return {
    async start(provider) {
      secret = randomBytes(32).toString("hex");
      const challenge = createHash("sha256").update(secret).digest("hex");
      await openExternal(`${appOrigin}/auth/start/${provider}?app=${challenge}`);
    },
    /** True when the address was the end of a sign-in that this app started. */
    async finish(address) {
      if (!secret || !URL.canParse(address)) return false;
      const url = new URL(address);
      if (url.protocol !== `${SCHEME}:` || url.host !== "signed-in") return false;
      const pass = url.searchParams.get("pass");
      const mine = secret;
      secret = null;
      const path = pass && (await exchange(pass, mine));
      if (path) load(appOrigin + path);
      else failed();
      return true;
    },
  };

  async function exchange(pass, mine) {
    try {
      const response = await fetch(`${appOrigin}/api/device/manage`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pass, secret: mine, next: PICKER }),
      });
      const { path } = await response.json();
      return typeof path === "string" && path.startsWith("/auth/app?") ? path : null;
    } catch {
      return null;
    }
  }
}
