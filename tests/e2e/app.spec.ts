import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const rows = (page: Page) => page.getByRole("region", { name: "Results" }).getByRole("listitem").filter({ has: page.getByRole("heading") });
const isMobile = (page: Page) => page.viewportSize()!.width < 1024;

/** Filters are a side column on wide screens and a sheet on small ones. */
async function openFilters(page: Page) {
  if (!isMobile(page)) return page.getByRole("complementary", { name: "Filters" });
  await page.getByRole("button", { name: /^Filters/ }).click();
  return page.getByRole("dialog", { name: "Filters" });
}
const closeFilters = async (page: Page) => {
  if (isMobile(page)) await page.getByRole("button", { name: /^Show \d+ internship/ }).click();
};

test("shows labelled sample data, newest first", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Find the internship");
  await expect(page.getByRole("main").getByText("Sample data.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "50 internships, newest first" })).toBeVisible();
  await expect(rows(page)).toHaveCount(20);
  await expect(rows(page).first().getByText("Sample", { exact: true })).toBeVisible();
});

test("turns the pile of postings only when asked", async ({ page }) => {
  test.skip(isMobile(page), "The pile is only shown on wide screens");
  await page.goto("/");
  const next = page.getByRole("button", { name: "Next posting" });
  const sheet = page.getByRole("banner").locator("xpath=following::div[contains(@class,'deal')]").and(page.locator(":not([inert] *)"));
  await expect(sheet).toHaveCount(1);
  const first = (await sheet.textContent())!;
  await next.click();
  await expect(sheet).not.toHaveText(first);
  await next.click();
  await next.click();
  await expect(sheet).toHaveText(first);
});

test("shows everything and can search before the scripts have loaded", async ({ page }) => {
  await page.route("**/*.js*", (route) => route.abort());
  await page.goto("/");
  await expect(rows(page)).toHaveCount(20);
  const hidden = await rows(page).evaluateAll((all) => all.filter((row) => getComputedStyle(row).opacity !== "1").length);
  expect(hidden).toBe(0);
  await page.getByLabel("Role, skill or company").fill("robotics");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(rows(page).first().getByRole("heading")).toContainText("Robotics");
});

test("searches, highlights matches and switches engine", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Role, skill or company").fill("machine learning");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page).toHaveURL(/q=machine\+learning/);
  await expect(rows(page).first().getByRole("heading")).toContainText("Machine Learning Intern");
  await expect(rows(page).first().locator("mark").first()).toHaveText(/machine/i);
  await expect(page.getByRole("main").getByText(/by the BM25 index/)).toBeVisible();
  await page.getByLabel("Engine").selectOption("postgres");
  await expect(page).toHaveURL(/engine=postgres/);
  await expect(page.getByRole("main").getByText(/by PostgreSQL/)).toBeVisible();
  await expect(rows(page).first().getByRole("heading")).toContainText("Machine Learning Intern");
});

test("corrects a typo and says so", async ({ page }) => {
  await page.goto("/?q=robotcs");
  await expect(page.getByRole("main").getByText("Searched for “robotics” instead of “robotcs”.")).toBeVisible();
  await expect(rows(page).first().getByRole("heading")).toContainText("Robotics");
});

test("combines filters, keeps them in the address and removes them again", async ({ page }) => {
  await page.goto("/");
  const filters = await openFilters(page);
  await filters.getByRole("checkbox", { name: /^Remote/ }).check();
  await filters.getByRole("checkbox", { name: /^Python/ }).check();
  await filters.getByLabel("Date posted").selectOption("90");
  await expect(page).toHaveURL(/workplace=remote&skills=Python&posted=90/);
  await closeFilters(page);
  await expect(rows(page).first()).toContainText("Remote");
  const url = page.url();
  await page.reload();
  expect(page.url()).toBe(url);
  const active = page.getByRole("list", { name: "Active filters" });
  await expect(active.getByRole("listitem")).toHaveCount(4);
  await active.getByRole("button", { name: "Remove filter: Remote" }).click();
  await expect(page).not.toHaveURL(/workplace/);
  await active.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByRole("heading", { name: "50 internships, newest first" })).toBeVisible();
});

test("filters by location with nicknames", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("City or state").fill("bangalore");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/location=bangalore/);
  await expect(rows(page).first()).toContainText("Bengaluru");
});

test("pages forwards and back", async ({ page }) => {
  await page.goto("/");
  const first = await rows(page).first().getByRole("heading").textContent();
  await page.getByRole("link", { name: "Next" }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(page.getByRole("link", { name: "Page 2" })).toHaveAttribute("aria-current", "page");
  await expect(rows(page).first().getByRole("heading")).not.toHaveText(first!);
  await page.goBack();
  await expect(rows(page).first().getByRole("heading")).toHaveText(first!);
});

test("saves an internship, lists it and removes it", async ({ page }) => {
  await page.goto("/saved");
  await expect(page.getByRole("heading", { name: "Nothing saved yet" })).toBeVisible();
  await page.goto("/?q=robotics");
  const row = rows(page).first();
  const title = (await row.getByRole("heading").textContent())!;
  const save = row.getByRole("button", { name: `Save ${title}` });
  const stored = page.waitForResponse((r) => r.url().includes("/api/saved/") && r.ok());
  await save.click();
  await expect(save).toHaveAttribute("aria-pressed", "true");
  await stored;
  await page.getByRole("link", { name: "Saved" }).click();
  // The title is also on the results page, so wait for the new page before looking for it.
  await expect(page).toHaveURL(/\/saved$/);
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: `Save ${title}` }).click();
  await expect(page.getByRole("heading", { name: "Nothing saved yet" })).toBeVisible();
});

test("takes a save back and explains when the server cannot be reached", async ({ page }) => {
  await page.goto("/");
  await page.route("**/api/saved/**", (route) => route.abort());
  const save = rows(page).first().getByRole("button", { name: /^Save / });
  await save.click();
  await expect(rows(page).first().getByText("Could not save. Check your connection and try again.")).toBeVisible();
  await expect(save).toHaveAttribute("aria-pressed", "false");
});

test("opens an internship and returns to the same results", async ({ page }) => {
  await page.goto("/?q=design");
  const title = (await rows(page).first().getByRole("heading").textContent())!;
  await rows(page).first().getByRole("link").click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await expect(page.getByRole("main").getByText("Sample posting.", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /View and apply/ })).toHaveCount(0);
  await page.getByRole("main").getByText("Why this counts as an internship").click();
  await expect(page.getByRole("main").getByText("title says intern (+6)")).toBeVisible();
  await page.getByRole("link", { name: "Back to results" }).click();
  await expect(page).toHaveURL(/q=design/);
});

test("helps when nothing matches", async ({ page }) => {
  await page.goto("/?q=robotics&location=Atlantis");
  await expect(page.getByRole("heading", { name: "Nothing matches this search" })).toBeVisible();
  await page.getByRole("button", { name: /Show \d+ internships for “robotics”/ }).click();
  await expect(rows(page).first().getByRole("heading")).toContainText("Robotics");
  await page.goto("/?q=zzzzqqqq");
  await page.getByRole("button", { name: "Show all internships" }).click();
  await expect(rows(page)).toHaveCount(20);
});

test("survives broken links and hostile input", async ({ page }) => {
  await page.goto("/?page=-4&posted=soon&q=python");
  await expect(page.getByRole("main").getByText(/This link had a value we could not use/)).toBeVisible();
  await expect(rows(page).first()).toBeVisible();
  let dialogs = 0;
  page.on("dialog", (d) => { dialogs++; void d.dismiss(); });
  await page.goto(`/?q=${encodeURIComponent('<img src=x onerror=alert(1)>')}`);
  await expect(page.getByRole("heading", { level: 2 }).first()).toBeVisible();
  expect(dialogs).toBe(0);
  const missing = await page.goto("/jobs/doesnotexist123");
  expect(missing!.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "This page does not exist" })).toBeVisible();
});

test("works without a mouse", async ({ page }) => {
  await page.goto("/?q=python");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await rows(page).first().getByRole("link").focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/jobs\//);
});

test("dashboard: the period changes every figure, and links open the same postings", async ({ page }) => {
  await page.goto("/dashboard");
  const main = page.getByRole("main");
  const status = main.getByRole("status");
  await expect(status).toContainText("50 internships at");
  await expect(main.getByText(/^Sample data\./)).toBeVisible();
  await main.getByRole("button", { name: "Past month" }).click();
  await expect(main.getByRole("button", { name: "Past month" })).toHaveAttribute("aria-pressed", "true");
  await expect(main.getByRole("heading", { name: "Posted per day" })).toBeVisible();
  const total = Number.parseInt((await status.textContent())!);
  expect(total).toBeLessThan(50);
  // The table behind the chart holds the same postings as the headline number.
  await main.getByText("Show as a table").click();
  const cells = await main.getByRole("cell").allTextContents();
  expect(cells.reduce((sum, n) => sum + Number(n), 0)).toBe(total);

  const skill = main.getByRole("region", { name: "Most common" }).getByRole("link").first();
  // The animated number is hidden from screen readers, which get this one.
  const count = Number.parseInt((await skill.locator(".sr-only").first().textContent())!);
  await skill.click();
  await expect(page).toHaveURL(/skills=.*posted=30|posted=30.*skills=/);
  await expect(page.getByRole("heading", { name: new RegExp(`^${count} internships?`) })).toBeVisible();
});

test("dashboard: the chart can be read with the keyboard", async ({ page }) => {
  await page.goto("/dashboard");
  const chart = page.getByRole("main").getByRole("group", { name: /^Column chart/ });
  await chart.focus();
  const reading = chart.locator("[aria-live]");
  await expect(reading).toContainText(/^Week of .+: \d+ internships?$/);
  const last = (await reading.textContent())!;
  await page.keyboard.press("ArrowLeft");
  await expect(reading).not.toHaveText(last);
  await page.keyboard.press("Escape");
  await expect(reading).toHaveText("");
});

test("dashboard: numbers and charts are there before the scripts have loaded", async ({ page }) => {
  await page.route("**/*.js*", (route) => route.abort());
  await page.goto("/dashboard");
  await expect(page.getByRole("main").getByRole("status")).toContainText("50 internships at");
  await expect(page.getByRole("region", { name: "Most common" }).getByRole("link")).toHaveCount(7);
});

test("the filter sheet keeps the focus inside and gives it back", async ({ page }) => {
  test.skip(!isMobile(page), "Wide screens show the filters beside the results");
  await page.goto("/?q=python");
  const sheet = await openFilters(page);
  await expect(sheet).toBeVisible();
  for (let i = 0; i < 25; i++) await page.keyboard.press("Tab");
  expect(await sheet.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  // A checkbox also works from its label.
  await sheet.getByText("Remote", { exact: true }).click();
  await expect(sheet.getByRole("checkbox", { name: /^Remote/ })).toBeChecked();
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("button", { name: /^Filters/ })).toBeFocused();
  await expect(page).toHaveURL(/workplace=remote/);
});

for (const scheme of ["light", "dark"] as const) {
  test(`has no accessibility violations or sideways scrolling in ${scheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.goto("/?q=python");
    const detail = await rows(page).first().getByRole("link").getAttribute("href");
    for (const path of ["/", "/?q=python&skills=SQL", "/?q=zzzzqqqq", detail!, "/saved", "/sources", "/dashboard"]) {
      await page.goto(path);
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      expect(violations.map((v) => `${path} ${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`)).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), path).toBeLessThanOrEqual(0);
    }
  });
}

test.describe("API", () => {
  test("answers searches and rejects bad input with a reason", async ({ request }) => {
    const ok = await request.get("/api/jobs?q=python&skills=SQL,Python&workplace=remote");
    expect(ok.status()).toBe(200);
    expect(ok.headers()["cache-control"]).toContain("s-maxage=60");
    expect(await ok.json()).toMatchObject({ isSample: true, engine: "bm25", page: 1 });
    const bad = await request.get("/api/jobs?page=0&skills=Telepathy");
    expect(bad.status()).toBe(400);
    expect((await bad.json()).details).toEqual(expect.arrayContaining([
      { field: "page", message: "Page starts at 1" }, { field: "skills", message: "Unknown skill" },
    ]));
  });
  test("protects the refresh endpoint and rejects unknown or cross-site saves", async ({ request }) => {
    expect((await request.get("/api/cron/refresh")).status()).toBe(401);
    expect((await request.get("/api/cron/refresh", { headers: { authorization: "Bearer wrong" } })).status()).toBe(401);
    expect((await request.put("/api/saved/doesnotexist123")).status()).toBe(404);
    expect((await request.put("/api/saved/doesnotexist123", { headers: { "sec-fetch-site": "cross-site" } })).status()).toBe(403);
  });
});
