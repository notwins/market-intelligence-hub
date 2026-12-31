/* Run with TEST_BASE_URL pointing to a served Hub site directory. No writes to site data. */
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const library = require("../site/data/colour-templates-v3.json");
const swiss = require("../site/data/swiss-government-yields.json");
const recent = swiss.rows.slice(-120);
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_BIN || "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 980 },
    });
    const errors = [];
    page.on("pageerror", (err) => errors.push(String(err)));
    const url = (process.env.TEST_BASE_URL || "http://127.0.0.1:8787").replace(
      /\/$/,
      "",
    );
    await page.goto(url + "/carry-trade.html", {
      waitUntil: "domcontentloaded",
    });
    const find = (selector) => page.locator(selector);
    await find("#month option").first().waitFor({ state: "attached" });
    assert.equal(await find(".graph svg").count(), 3);
    assert.equal(recent.length, 120);
    assert.equal(await find("#month option").count(), 120);
    assert.match(await find("#swissStatus").textContent(), /verified|Awaiting|Latest check/);
    assert.equal(await find("#observationRows tr").count(), recent.length);
    assert.equal(await find("#swissRows tr").count(), recent.length);
    for (const id of ["08", "03", "05"]) {
      await find('[data-theme="' + id + '"]').click();
      const theme = library.themes.find((t) => t.id === id);
      const actual = await page.evaluate(() => {
        const root = getComputedStyle(document.documentElement);
        return ["--canvas", "--accent", "--fx", "--ust", "--chf"].map((key) =>
          root.getPropertyValue(key).trim().toUpperCase(),
        );
      });
      assert.deepEqual(actual, [
        theme.tokens.canvas,
        theme.tokens.chartRecommended,
        "#6D28D9",
        "#1E40AF",
        "#9D174D",
      ]);
    }
    assert.deepEqual(await find("#stats strong").allTextContents(), [
      "+$47,000",
      "+$38,000",
      "$247,000",
      "0.8191",
    ]);
    assert.match(await find("#flows tr").first().innerText(), /\+\$3,916\.67/);
    assert.equal(await find("#fxnum").inputValue(), "0.8500");
    assert.equal(await find("#usnum").inputValue(), "4.50");
    const margin = find("#flows tr td:last-child");
    assert.equal(await find("#head th").last().innerText(), "Net margin left");
    assert.deepEqual(await find("#marginBasis strong").allTextContents(), [
      "+$130,000.00",
      "+$177,000.00",
    ]);
    assert.equal(await margin.last().innerText(), "+$177,000.00");
    await find("#capital").fill("0");
    assert.match(await find("#stats").innerText(), /Return on capital N\/A/);
    assert.deepEqual(await find("#marginBasis strong").allTextContents(), [
      "−$70,000.00",
      "−$32,000.00",
    ]);
    assert.equal(await margin.first().innerText(), "−$66,833.33");
    assert.equal(await margin.last().innerText(), "−$32,000.00");
    await find('#periods button[value="6"]').click();
    assert.deepEqual(await margin.allTextContents(), ["−$51,000.00", "−$32,000.00"]);
    await find('#periods button[value="12"]').click();
    assert.equal(await margin.innerText(), "−$32,000.00");
    const downloading = page.waitForEvent("download");
    await find("#download").click();
    const download = await downloading;
    const csv = require("node:fs").readFileSync(await download.path(), "utf8");
    const [head, row] = csv.split("\r\n");
    assert.equal(head.split(",").at(-1), "Net margin left");
    assert.equal(row.split(",").at(-1), "-32000.00");
    await find("#fxnum").fill("1");
    assert.equal(await margin.innerText(), "+$129,550.00");
    for (const id of ["funded", "loan"]) {
      await find("#" + id).fill("0");
      assert.equal(await find("#download").isDisabled(), true);
      assert.equal(await margin.count(), 0);
      assert.equal(await find("#marginBasis").innerText(), "");
      await find("#reset").click();
    }
    await find("#chchoices button").nth(1).click();
    const missing = recent.findIndex((r) => r["6M"] === null);
    if (missing >= 0) {
      await find("#month").selectOption(String(missing));
      assert.equal(await find("#apply").isDisabled(), true);
      assert.equal(await find("#chnum").inputValue(), "0.70");
    }
    const tiny = recent.findIndex(
      (r) => r["6M"] !== null && r["6M"] !== 0 && Math.abs(r["6M"]) < 0.005,
    );
    if (tiny >= 0) {
      await find("#month").selectOption(String(tiny));
      assert.notEqual(
        parseFloat(await find("#chchoices .active b").textContent()),
        0,
      );
      await find("#chref button").click();
      assert.equal(
        Number(await find("#ch").inputValue()),
        recent[tiny]["6M"],
      );
      assert.equal(
        parseFloat(await find("#chplot .badge").textContent()),
        recent[tiny]["6M"],
      );
      assert.match(await find("#chNote").textContent(), /matches/);
    }
    await find("#reset").click();
    for (const width of [1440, 1024, 390, 320]) {
      await page.setViewportSize({ width, height: 960 });
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
        true,
      );
    }
    assert.deepEqual(errors, []);
    console.log(
      "PASS carry palettes, precision, cash flows, margin, zero capital, CSV, missing observations and responsive layout",
    );
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
