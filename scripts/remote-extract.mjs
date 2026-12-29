import fs from "fs/promises";
import path from "path";
import { chromium } from "playwright-core";
import { worldUrl, checkOrigin } from "./foundry-connection.mjs";

const url = worldUrl();
delete process.env.FVTT_PASSWORD;
delete process.env.FVTT_USER_ID;

const EDGE_PATH = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const PROFILE_PATH = "A:\\temp\\edge-fvtt-profile";
const OUTPUT_DIR = "A:\\TRPG\\Compendium Translator\\tmp";

const ensureDir = async (dir) => {
  await fs.mkdir(dir, { recursive: true });
};

const main = async () => {
  await ensureDir(OUTPUT_DIR);

  const context = await chromium.launchPersistentContext(PROFILE_PATH, {
    executablePath: EDGE_PATH,
    headless: true,
    viewport: { width: 1600, height: 1200 }
  });

  try {
    const page = context.pages()[0] ?? await context.newPage();
    await page.goto(url.href, { waitUntil: "domcontentloaded", timeout: 120000 });
    checkOrigin(page, url);
    try {
      await page.waitForFunction(
        () => typeof game !== "undefined" && !!game.user?.name && !!globalThis.dnd5eKoHybrid?.exportTemplates,
        { timeout: 60000 }
      );
    } catch {
      await page.waitForTimeout(5000);
    }

    checkOrigin(page, url);
    const loginState = await page.evaluate(() => {
      const hasGame = typeof game !== "undefined";
      return {
        hasGame,
        moduleVersion: hasGame ? game.modules.get("dnd5e-ko-hybrid")?.version ?? null : null,
        moduleActive: hasGame ? game.modules.get("dnd5e-ko-hybrid")?.active ?? null : null,
        hasApi: hasGame ? !!game.modules.get("dnd5e-ko-hybrid")?.api : false,
        apiReady: hasGame ? typeof globalThis.dnd5eKoHybrid?.exportTemplates === "function" : false
      };
    });

    await fs.writeFile(
      path.join(OUTPUT_DIR, "remote-login-state.json"),
      JSON.stringify(loginState, null, 2),
      "utf8"
    );

    if (!loginState.hasGame || !loginState.apiReady) {
      throw new Error(`World/API unavailable: ${JSON.stringify(loginState)}`);
    }

    const templates = await page.evaluate(async () => {
      return globalThis.dnd5eKoHybrid.exportTemplates({ onlyEnglish: true });
    });

    await fs.writeFile(
      path.join(OUTPUT_DIR, "remote-template-export.json"),
      JSON.stringify(templates, null, 2),
      "utf8"
    );
  } finally {
    await context.close();
  }
};

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
