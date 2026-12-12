// Black-box acceptance checks against live YouTube. Needs network access.
// Run from acceptance/: npm test  (see ACCEPTANCE.md, level 3)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { launch, pageReport, pageSamples, layoutReport, assertNotRateLimited, settle, RESULTS_DIR } from "./harness.js";

// Sample live data. Only the search is fixed: the suite takes a channel and a video
// from its results and prints them, so it names none. They are whatever YouTube shows
// for this search today, not a judgement about the channel or the video.
// ANTI_SLOP_TEST_SEARCH changes the search, ANTI_SLOP_TEST_VIDEO pins the video to
// repeat a failed run (see ACCEPTANCE.md, level 3).
const SEARCH = "/results?" + new URLSearchParams({
  search_query: process.env.ANTI_SLOP_TEST_SEARCH || "ai generated short film",
});
const sample = { video: process.env.ANTI_SLOP_TEST_VIDEO || null };

/** The video for a watch page: the one the first search test found. A test run alone searches for it. */
async function sampleVideo(h, t, origin = "https://www.youtube.com") {
  if (!sample.video) {
    const page = await h.context.newPage();
    await page.goto(origin + SEARCH, { waitUntil: "domcontentloaded" });
    await settle(page, 6000);
    await assertNotRateLimited(page);
    sample.video = (await pageSamples(page)).video;
    await page.close();
  }
  assert.ok(sample.video, "the search results hold no video to open a watch page for");
  t.diagnostic(`sample video: ${sample.video}`);
  return sample.video;
}

for (const mobile of [false, true]) {
  const label = mobile ? "mobile" : "desktop";
  const origin = mobile ? "https://m.youtube.com" : "https://www.youtube.com";

  test(`${label}: flags slop and explains why`, async (t) => {
    const h = await launch({ mobile });
    t.after(() => h.close());

    const page = await h.context.newPage();
    await page.goto(origin + SEARCH, { waitUntil: "domcontentloaded" });
    await settle(page, 9000);
    await assertNotRateLimited(page);

    // Block the channel of one of the cards: the page must react without a reload.
    const found = await pageSamples(page);
    sample.video ||= found.video;
    t.diagnostic(`sample channel: ${found.channel}`);
    if (found.channel) {
      await h.storageSet({ myChannels: { [found.channel]: { name: found.channel, aliases: [], addedAt: Date.now() } } });
      await settle(page, 1500);
    }
    const report = await pageReport(page);
    await page.screenshot({ path: `${RESULTS_DIR}${label}-search.png` });

    assert.ok(report.cards >= 10, `expected video cards, got ${report.cards}`);
    assert.ok(report.flagged >= 5, `expected flagged cards, got ${report.flagged}`);
    assert.ok(report.reasons.every(Boolean), "every flagged card has a reason");
    // Narrow cards (Shorts tiles) must not squeeze the reason into a few characters.
    assert.ok(report.narrowestReason >= 100, `every reason needs room to be read, the narrowest has ${report.narrowestReason}px`);
    assert.ok(report.reasons.some((r) => r.startsWith("Matches keyword")), "keyword reason present");
    assert.ok(found.channel, "no card on the page shows its channel");
    assert.ok(report.reasons.some((r) => r.startsWith("You blocked this channel")), "own blocklist reason present");

    const lists = (await h.storageGet("remoteLists")).remoteLists || {};
    const deslop = Object.values(lists)[0];
    assert.ok(deslop?.keys?.length > 50, "subscribed DeSlop list was downloaded and parsed");
  });

  test(`${label}: watch page sidebar gets channel info from the page bridge`, async (t) => {
    const h = await launch({ mobile });
    t.after(() => h.close());
    const videoId = await sampleVideo(h, t, origin);
    const page = await h.context.newPage();
    await page.goto(`${origin}/watch?v=${videoId}`, { waitUntil: "domcontentloaded" });
    await settle(page, 10000);
    await assertNotRateLimited(page);
    const report = await pageReport(page);
    await page.screenshot({ path: `${RESULTS_DIR}${label}-watch.png` });
    assert.ok(report.cards >= 5, `expected sidebar cards, got ${report.cards}`);
    assert.ok(report.bridgedWithChannel >= 5, `expected bridged channel ids, got ${report.bridgedWithChannel}`);
    assert.ok(report.blockButtons >= 3, `expected block buttons, got ${report.blockButtons}`);
    // The channel often arrives from the bridge after the veil was drawn: the veil must catch up.
    assert.equal(report.veilsWithoutChannelButton, 0, "a veil of a card with a known channel offers Unblock or Trust");

    // The deep check reads YouTube's "Made with AI" label from watch pages of visible videos.
    const deadline = Date.now() + 30000;
    let checked = 0;
    while (Date.now() < deadline) {
      checked = Object.keys(await h.storageGet(null)).filter((k) => k.startsWith("dc:")).length;
      if (checked >= 1) break;
      await page.mouse.wheel(0, 600); // small mobile screens show only one or two videos at a time
      await settle(page, 1500);
    }
    assert.ok(checked >= 1, `expected disclosure checks to run, got ${checked}`);

    const popup = await h.context.newPage();
    await popup.goto(`chrome-extension://${h.extensionId}/popup/popup.html`);
    await popup.waitForSelector("#enabled");
    assert.equal(await popup.isChecked("#enabled"), true);
    await popup.waitForTimeout(300); // let the access check finish
    assert.equal(await popup.isVisible("#access"), false, "access banner must stay hidden when access is granted");

    // A desktop popup's viewport is sized by the popup's own content, so its layout must not
    // depend on the viewport width (PITFALLS 22). A phone shows the popup as a full page.
    if (!mobile) await popup.setViewportSize({ width: 200, height: 600 });
    const layout = await layoutReport(popup);
    if (!mobile) assert.ok(layout.bodyWidth >= 300, `popup must keep its width in a narrow viewport, got ${layout.bodyWidth}px`);
    assert.deepEqual(layout.cut, [], "no popup control is cut off");
    await popup.close();
  });
}

test("desktop: one click on ⛔ blocks a channel, Show reveals, Unblock undoes", async (t) => {
  const h = await launch();
  t.after(() => h.close());
  // Keep only the channel lists active, so nothing else hides the card we click.
  await h.storageSet({
    settings: {
      enabled: true,
      mode: "placeholder",
      showBlockButton: true,
      keywords: [],
      checks: { channels: true, labels: false, deepCheck: false, keywords: false }
    },
    subscriptions: []
  });

  const videoId = await sampleVideo(h, t);
  const page = await h.context.newPage();
  await page.goto(`https://www.youtube.com/watch?v=${videoId}`, { waitUntil: "domcontentloaded" });
  await settle(page, 9000);
  await assertNotRateLimited(page);
  const urlBefore = page.url();

  const card = page.locator("[data-antislop-card]:has(> .antislop-block)").first();
  await card.hover();
  await card.locator("> .antislop-block").click();
  await settle(page, 1500);

  const { myChannels } = await h.storageGet("myChannels");
  const blocked = Object.keys(myChannels || {});
  assert.equal(blocked.length, 1, "exactly one channel blocked");
  assert.ok(blocked[0].startsWith("@") || blocked[0].startsWith("channel/"), `stored a channel key: ${blocked[0]}`);
  assert.equal(page.url(), urlBefore, "clicking ⛔ must not navigate");

  const flagged = page.locator("[data-antislop='flagged']").first();
  await flagged.waitFor();
  assert.match(await flagged.locator(".antislop-veil").innerText(), /You blocked this channel/);
  await page.screenshot({ path: `${RESULTS_DIR}desktop-blocked.png` });

  // Undo the block from the placeholder.
  await flagged.locator("[data-antislop-action=unblock]").click();
  await settle(page, 1500);
  assert.deepEqual(Object.keys((await h.storageGet("myChannels")).myChannels || {}), [], "Unblock removes the channel");
  assert.equal(await page.locator("[data-antislop='flagged']").count(), 0, "nothing stays hidden after Unblock");

  // Block it again without reloading: YouTube fills the sidebar anew on every load, so the
  // channel may be gone after one. It may have several videos here; Show reveals just one.
  await card.hover();
  await card.locator("> .antislop-block").click();
  await settle(page, 1500);
  const flaggedBefore = await page.locator("[data-antislop='flagged']").count();
  assert.ok(flaggedBefore >= 1, "the channel is hidden again after the second ⛔");
  await page.locator("[data-antislop='flagged'] [data-antislop-action=show]").first().click();
  await settle(page, 500);
  assert.equal(await page.locator("[data-antislop='flagged']").count(), flaggedBefore - 1, "Show reveals the card");

  const options = await h.context.newPage();
  await options.goto(`chrome-extension://${h.extensionId}/options/options.html`);
  await options.fill("#blocked input[name=ref]", "https://www.youtube.com/@SomeChannel/videos");
  await options.click("#blocked button[type=submit]");
  await options.locator("#blocked .channel-list li").filter({ hasText: "@somechannel" }).waitFor();
  await options.screenshot({ path: `${RESULTS_DIR}options.png`, fullPage: true });
});

test("desktop: open tabs keep working after the extension is reloaded", async (t) => {
  const h = await launch();
  t.after(() => h.close());
  await h.storageSet({
    settings: {
      enabled: true,
      mode: "placeholder",
      showBlockButton: true,
      keywords: [],
      checks: { channels: true, labels: false, deepCheck: false, keywords: false }
    },
    subscriptions: []
  });

  // Developer mode makes Chrome record extension errors, as on chrome://extensions.
  const extensions = await h.context.newPage();
  await extensions.goto("chrome://extensions");
  await extensions.evaluate(() => chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }));

  const videoId = await sampleVideo(h, t);
  const page = await h.context.newPage();
  await page.goto(`https://www.youtube.com/watch?v=${videoId}`, { waitUntil: "domcontentloaded" });
  await settle(page, 9000);
  await assertNotRateLimited(page);

  const nextWorker = h.context.waitForEvent("serviceworker");
  await h.worker.evaluate(() => chrome.runtime.reload()).catch(() => {}); // the worker dies mid-call
  const worker = await nextWorker;
  await settle(page, 3000);
  await page.mouse.wheel(0, 2500); // new cards: the old copy must stay quiet, the new one must handle them
  await settle(page, 3000);

  const card = page.locator("[data-antislop-card]:has(> .antislop-block)").first();
  await card.hover();
  await card.locator("> .antislop-block").click();
  await settle(page, 2000);

  const { myChannels } = await worker.evaluate(() => chrome.storage.local.get("myChannels"));
  assert.equal(Object.keys(myChannels || {}).length, 1, "⛔ works in a tab opened before the reload");
  assert.ok((await pageReport(page)).flagged > 0, "the blocked channel is hidden without reloading the tab");

  const errors = await extensions.evaluate(
    (id) => new Promise((resolve) => chrome.developerPrivate.getExtensionsInfo((list) => resolve(list.find((e) => e.id === id)?.runtimeErrors || []))),
    h.extensionId
  );
  assert.deepEqual(errors.map((e) => e.message), [], "no errors from the copy left behind in the tab");
});
