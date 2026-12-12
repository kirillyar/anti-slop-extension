// Black-box acceptance helpers: load an unpacked build of the extension into Chromium
// and inspect it only through the observable contract (SPEC.md §7).
import { chromium, devices } from "playwright";
import { fileURLToPath } from "node:url";
import { mkdtemp, rm, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

// Tests the generated extension in ../build/extension by default.
// Set ANTI_SLOP_EXTENSION_DIR to check an extension somewhere else.
export const EXTENSION_DIR = process.env.ANTI_SLOP_EXTENSION_DIR
  ? path.resolve(process.env.ANTI_SLOP_EXTENSION_DIR)
  : fileURLToPath(new URL("../../build/extension/", import.meta.url));
export const RESULTS_DIR = fileURLToPath(new URL("../test-results/", import.meta.url));

export async function launch({ mobile = false } = {}) {
  const userDataDir = await mkdtemp(path.join(tmpdir(), "anti-slop-e2e-"));
  await mkdir(RESULTS_DIR, { recursive: true });
  const device = mobile ? devices["Pixel 7"] : null;
  const context = await chromium.launchPersistentContext(userDataDir, {
    channel: "chromium",
    locale: "en-US",
    ...(device
      ? { userAgent: device.userAgent, viewport: device.viewport, deviceScaleFactor: device.deviceScaleFactor, isMobile: true, hasTouch: true }
      : { viewport: { width: 1400, height: 1000 } }),
    args: [`--disable-extensions-except=${EXTENSION_DIR}`, `--load-extension=${EXTENSION_DIR}`]
  });
  let [worker] = context.serviceWorkers();
  if (!worker) worker = await context.waitForEvent("serviceworker");
  const extensionId = worker.url().split("/")[2];
  // Give onInstalled a moment to write defaults.
  await new Promise((resolve) => setTimeout(resolve, 500));
  return {
    context,
    worker,
    extensionId,
    storageGet: (keys) => worker.evaluate((k) => chrome.storage.local.get(k), keys),
    storageSet: (items) => worker.evaluate((i) => chrome.storage.local.set(i), items),
    async close() {
      await context.close();
      await rm(userDataDir, { recursive: true, force: true });
    }
  };
}

/** Snapshot of what the content script did on the page. */
export function pageReport(page) {
  return page.evaluate(() => {
    const cards = [...document.querySelectorAll("[data-antislop-card]")];
    const flagged = cards.filter((c) => c.getAttribute("data-antislop") === "flagged");
    const reasonWidths = flagged
      .map((c) => c.querySelector(".antislop-veil span")?.getBoundingClientRect().width || 0)
      .filter((w) => w > 0); // veils that are not rendered (hide mode) have no width
    return {
      cards: cards.length,
      flagged: flagged.length,
      reasons: flagged.map((c) => c.querySelector(".antislop-veil span")?.textContent || ""),
      narrowestReason: reasonWidths.length ? Math.round(Math.min(...reasonWidths)) : null,
      // Flagged cards whose channel is known but whose veil offers neither Unblock nor Trust.
      veilsWithoutChannelButton: flagged.filter((c) => c.getAttribute("data-antislop-ch-id")
        && !c.querySelector(".antislop-veil [data-antislop-action=unblock], .antislop-veil [data-antislop-action=trust]")).length,
      blockButtons: document.querySelectorAll(".antislop-block").length,
      bridged: document.querySelectorAll("[data-antislop-ch-for]").length,
      bridgedWithChannel: [...document.querySelectorAll("[data-antislop-ch-for]")].filter((e) => e.getAttribute("data-antislop-ch-id")).length
    };
  });
}

/**
 * Sample live data, taken from the page so that the tests name no video and no channel:
 * a video (one the extension flagged if it can, so that its watch page shows more of
 * the same) and the blocklist key (SPEC.md §5.1) of the channel of one card.
 */
export function pageSamples(page) {
  return page.evaluate(() => {
    const cards = [...document.querySelectorAll("[data-antislop-card]")];
    const isFlagged = (card) => card.getAttribute("data-antislop") === "flagged";
    const first = (items, pick) => {
      for (const item of items) {
        const value = pick(item);
        if (value) return value;
      }
      return null;
    };
    const videoOf = (root) => first(root.querySelectorAll('a[href*="/watch?v="]'), (a) => {
      const id = new URL(a.href).searchParams.get("v") || "";
      return /^[\w-]{11}$/.test(id) ? id : null;
    });
    // The id the bridge found, or else a handle link, as cards with a channel link have.
    const channelOf = (card) => first([card, ...card.querySelectorAll("[data-antislop-ch-id]")], (el) => {
      const id = el.getAttribute("data-antislop-ch-id") || "";
      return /^UC[\w-]{22}$/.test(id) ? "channel/" + id : null;
    }) || first(card.querySelectorAll('a[href*="/@"]'), (a) => {
      const url = new URL(a.href);
      const handle = url.pathname.match(/^\/(@[^/]+)/)?.[1];
      if (!handle || !/(^|\.)youtube\.com$/.test(url.hostname)) return null;
      try {
        return decodeURIComponent(handle).normalize("NFC").toLowerCase();
      } catch {
        return null;
      }
    });
    return {
      video: first(cards.filter(isFlagged), videoOf) || first(cards, videoOf) || videoOf(document),
      // A card that is still visible shows best that the block is what hid it.
      channel: first(cards.filter((card) => !isFlagged(card)), channelOf) || first(cards, channelOf)
    };
  });
}

export async function settle(page, ms = 6000) {
  await page.waitForTimeout(ms);
}

/**
 * YouTube answers a rate-limited network with a CAPTCHA page instead of the page asked for.
 * Say so, instead of failing later with "expected cards, got 0".
 */
export async function assertNotRateLimited(page) {
  const text = await page.evaluate(() => document.body?.innerText || "");
  if (/\/sorry\//.test(page.url()) || /unusual traffic/i.test(text)) {
    throw new Error('YouTube served its "unusual traffic" CAPTCHA page: this network is rate-limited. Wait before running again (ACCEPTANCE.md, level 3).');
  }
}

/** Width of the page body and the buttons, labels and links that an ancestor cuts off. */
export function layoutReport(page) {
  return page.evaluate(() => {
    const cut = [];
    for (const el of document.querySelectorAll("button, label, a")) {
      const box = el.getBoundingClientRect();
      if (!box.width || !box.height) continue; // not rendered
      for (let parent = el.parentElement; parent; parent = parent.parentElement) {
        if (getComputedStyle(parent).overflowX === "visible") continue;
        const clip = parent.getBoundingClientRect();
        if (box.left < clip.left - 1 || box.right > clip.right + 1) {
          cut.push((el.textContent || el.tagName).trim().slice(0, 40));
          break;
        }
      }
    }
    return { bodyWidth: Math.round(document.body.getBoundingClientRect().width), cut };
  });
}
