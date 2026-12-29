function required(env, key) {
  const value = env[key];
  if (!value?.trim()) throw new Error(`Missing ${key}`);
  return value;
}

export function worldUrl(env = process.env) {
  const raw = required(env, "FVTT_WORLD_URL");
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("Invalid FVTT_WORLD_URL");
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(local && url.protocol === "http:")) {
    throw new Error("FVTT_WORLD_URL requires HTTPS except on loopback");
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error("FVTT_WORLD_URL must not contain credentials, a query or a fragment");
  }
  return url;
}

export function checkOrigin(page, url) {
  if (new URL(page.url()).origin !== url.origin) {
    throw new Error("Foundry redirected to a different origin");
  }
}

// Read once before launching a browser. Keep credentials out of child processes.
export function createWorldLogin(env = process.env) {
  const url = worldUrl(env);
  const userId = required(env, "FVTT_USER_ID").trim();
  const password = required(env, "FVTT_PASSWORD");
  delete env.FVTT_PASSWORD;
  delete env.FVTT_USER_ID;
  return async (page) => {
    await page.goto(url.href, { waitUntil: "domcontentloaded" });
    checkOrigin(page, url);
    if (/\/join\/?$/.test(new URL(page.url()).pathname)) {
      await page.waitForSelector("select[name='userid']");
      checkOrigin(page, url);
      await page.evaluate(({ origin, userId, password }) => {
        const select = document.querySelector("select[name='userid']");
        const input = document.querySelector("input[name='password']");
        const submit = document.querySelector("button[name='join']");
        const action = submit?.getAttribute("formaction") ?? submit?.form?.action ?? location.href;
        if (location.origin !== origin || new URL(action, document.baseURI).origin !== origin) {
          throw new Error("Unexpected Foundry login destination");
        }
        if (!select || !input || !submit) throw new Error("Missing Foundry login form");
        select.value = userId;
        if (select.value !== userId) throw new Error("Unknown Foundry user");
        select.dispatchEvent(new Event("change", { bubbles: true }));
        input.value = password;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
        submit.click();
      }, { origin: url.origin, userId, password });
    }
    await page.waitForFunction(() => globalThis.game?.ready === true, null, { timeout: 120000 });
    checkOrigin(page, url);
  };
}
