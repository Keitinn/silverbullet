import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  currentPage,
  docText,
  navFrame,
  navInput,
  navRows,
  runCommandViaPalette,
} from "../fixtures/actions.ts";
import {
  getFreePort,
  mod,
  provisionDataRoot,
  waitForServer,
} from "../fixtures/core.ts";

const language = "silverbullet.ui.language";
const toggle = "#sb-ja-language";
const sample = [
  "# プロジェクトノート",
  "",
  "議題：スペースの整理とアクセス権の確認",
  "",
  "- Save",
  "- Users",
  "- Sign in",
  "",
  "変更しないコード：",
  "",
  "```text",
  "Spaces",
  "Save",
  "```",
  "",
  "パス：Projects/Users/Save.md",
].join("\n");

async function capture(page: Page, name: string) {
  if (process.env.JA_SCREENSHOTS !== "1") return;
  const dir = join(import.meta.dirname, "../../docs/ja-l10n-images");
  await mkdir(dir, { recursive: true });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.screenshot({
    path: join(dir, `${name}.png`),
    animations: "disabled",
    fullPage: true,
  });
}

// Use a different executable directory AND working directory from the
// checkout. There is no client_bundle here and no browser request routing.
async function withRelease(
  fresh: boolean,
  run: (url: string, space: string) => Promise<void>,
  admin?: { username: string; password: string },
) {
  const work = await mkdtemp(join(tmpdir(), "sb-ja-binary-"));
  const bin = join(work, "silverbullet");
  const space = join(work, "space");
  let root: string | undefined;
  try {
    await copyFile(
      resolve(process.env.SB_BIN || "target/release/silverbullet"),
      bin,
    );
    expect(await readdir(work)).toEqual(["silverbullet"]);
    root = fresh
      ? await mkdtemp(join(tmpdir(), "sb-ja-setup-"))
      : provisionDataRoot(
          space,
          { access: admin ? "none" : "write", admin },
          bin,
        );
    if (!fresh) await writeFile(join(space, "Users.md"), sample);
    const port = await getFreePort();
    const url = `http://127.0.0.1:${port}`;
    const child = spawn(bin, [root, "-L", "127.0.0.1", "-p", String(port)], {
      cwd: work,
      stdio: "ignore",
      env: {
        ...process.env,
        SB_DISABLE_SERVICE_WORKER: "1",
        SB_UPDATE_CHECK: "0",
      },
    });
    const closed = once(child, "close");
    try {
      await Promise.race([
        waitForServer(fresh ? `${url}/.setup/` : `${url}/.ping`),
        closed.then(([code]) => {
          throw new Error(`Server exited before startup: ${code}`);
        }),
      ]);
      await run(url, space);
    } finally {
      if (child.exitCode === null && child.signalCode === null) {
        child.kill("SIGTERM");
        const timer = setTimeout(() => child.kill("SIGKILL"), 5000);
        await closed.finally(() => clearTimeout(timer));
      }
    }
  } finally {
    if (root) await rm(root, { recursive: true, force: true });
    await rm(work, { recursive: true, force: true });
  }
}

async function clickLanguage(page: Page, to: "ja" | "en") {
  const button = page.locator(toggle);
  await expect(button).toHaveCount(1);
  await expect(button).toHaveText(to === "ja" ? "日本語" : "English");
  const before = await page.evaluate(() => performance.timeOrigin);
  await button.click();
  await expect(button).toHaveText(to === "en" ? "日本語" : "English");
  expect(await page.evaluate(() => performance.timeOrigin)).toEqual(before);
  expect(
    await page.evaluate((key) => localStorage.getItem(key), language),
  ).toBe(to);
}

async function checkLayout(page: Page) {
  await expect(page.locator(toggle)).toHaveCount(1);
  await expect(page.locator(toggle)).toBeInViewport();
  await expect(page.locator(toggle)).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
  ).toBe(true);
}

test("isolated release: setup, login, Dashboard, users and access survive rerenders", async ({
  page,
}) => {
  await withRelease(true, async (url) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    // A new Playwright context without an override must remain in English.
    await page.goto(`${url}/.setup/`);
    const welcome = page.locator(".sb-setup-content h1");
    await expect(welcome).toHaveText("Welcome to SilverBullet!");
    await expect(page.locator(toggle)).toHaveCount(0);
    await page.evaluate((key) => localStorage.setItem(key, "en"), language);
    await page.reload();
    await expect(welcome).toHaveText("Welcome to SilverBullet!");
    await clickLanguage(page, "ja");
    await expect(welcome).toHaveText("SilverBulletへようこそ！");
    await checkLayout(page);
    await capture(page, "setup");
    const secret = randomUUID();
    await page.locator("#setup-username").fill("admin");
    await page.locator("#setup-password").fill(secret);
    await page.locator("#setup-password2").fill(secret);
    await page.locator(".sb-setup-content button[type=submit]").click();
    await expect(welcome).toHaveText("最初のスペースを作成");
    await page.locator("#setup-space-name").fill("Save");
    await expect(page.locator("#setup-folder")).toHaveValue(/\/spaces\/save$/);
    await page.locator("#setup-revisions").selectOption("unmanaged");
    await page.locator(".sb-setup-content button[type=submit]").click();
    await expect(page.locator("#login > h1")).toHaveText("ログイン", {
      timeout: 45_000,
    });
    await expect(page.locator('script[src$="central.js"]')).toHaveCount(1);
    await capture(page, "login");
    await page.locator("#username").fill("admin");
    await page.locator("#password").fill(secret);
    await page.locator("#login button[type=submit]").click();

    const heading = page.locator(".sb-management-heading > h1");
    const filter = page.locator(".sb-management-filter");
    const names = page.locator(".sb-space-link .sb-management-row-main");
    await expect(heading).toHaveText("スペース");
    await expect(names).toContainText("Save");
    const hint = "Filter spaces…";
    await expect(filter).toHaveAttribute("placeholder", hint);
    for (const phrase of ["Users", "Save", "Users", "Save"]) {
      await filter.fill(phrase);
      await expect(names).toHaveCount(phrase === "Save" ? 1 : 0);
      await expect(heading).toHaveText("スペース");
      await expect(filter).toHaveValue(phrase);
      await expect(filter).toHaveAttribute("placeholder", hint);
    }
    await clickLanguage(page, "en");
    await expect(heading).toHaveText("Spaces");
    await expect(filter).toHaveAttribute("placeholder", "Filter spaces…");
    await expect(filter).toHaveValue("Save");
    await clickLanguage(page, "ja");
    await expect(heading).toHaveText("スペース");
    await expect(filter).toHaveValue("Save");
    await checkLayout(page);
    await filter.fill("");
    await expect(page.locator(".sb-space-edit")).toHaveAttribute(
      "title",
      "Settings for Save",
    );
    const link = await page.locator(".sb-space-edit").getAttribute("href");
    expect(link).toBeTruthy();
    await capture(page, "spaces");

    await page.goto(`${url}/.dashboard/users/new`);
    await page.locator("#new-user-username").fill("Users");
    await page.locator("#new-user-password").fill(randomUUID());
    await page
      .locator("form:has(#new-user-username) button[type=submit]")
      .click();
    await expect(page).toHaveURL(/\/\.dashboard\/users\/Users/);
    await page.goto(`${url}/.dashboard/users`);
    await expect(heading).toHaveText("ユーザー");
    await expect(
      page.locator(".sb-user-link", { hasText: "Users" }),
    ).toHaveText("Users");

    await page.goto(new URL(`${link}?section=access`, url).href);
    await expect(
      page.locator(".sb-space-settings .sb-settings-heading h1"),
    ).toHaveText("Save");
    const write = page.getByRole("checkbox", {
      name: "Users: Write",
      exact: true,
    });
    const columns = page.locator(".sb-access-grid:visible thead th");
    await expect(write).toBeVisible();
    const original = await columns.allTextContents();
    expect(original.slice(1, 3)).toEqual([
      expect.stringMatching(/読/),
      expect.stringMatching(/書/),
    ]);
    await write.check();
    await write.uncheck();
    await write.check();
    await expect(columns).toHaveText(original);
    await expect(write).toBeChecked();
    await checkLayout(page);
    await capture(page, "permissions");
    await page
      .locator(".sb-space-settings form button[type=submit]:visible")
      .click();
    await expect(page.getByRole("status")).toHaveText(
      "スペース設定を保存しました。",
    );
    await page.reload();
    await expect(write).toBeChecked();
    await expect(columns).toHaveText(original);
    await page.setViewportSize({ width: 390, height: 844 });
    await checkLayout(page);
    await expect(columns).toHaveText(original);
    expect(errors).toEqual([]);
    console.log(
      "PASS Dashboard: isolated binary, setup, sign-in, one-click JA/EN, filter and ACL rerenders; Save/Users unchanged",
    );
  });
});

test("isolated release: English command lookup, one-click switching and unchanged Markdown", async ({
  page,
}) => {
  await withRelease(false, async (url, space) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(
      (key) => localStorage.setItem(key, "ja"),
      language,
    );
    await page.goto(`${url}/Users?headless=1`);
    const editor = page.locator("#sb-editor .cm-content");
    await expect(editor).toBeVisible();
    await page.waitForFunction(
      () => (globalThis as any).sbRuntime?.ready === true,
    );
    await expect(currentPage(page)).toHaveValue("Users");
    await expect(editor).toContainText("Save");
    await expect(editor).toContainText("Spaces");
    expect(await docText(page)).toBe(sample);
    const commandButton = page
      .locator('#sb-top .sb-actions button[title^="Run command"]')
      .first();
    // Configurable toolbar titles and command IDs must stay in English.
    await expect(commandButton).toBeAttached();
    const title = await commandButton.getAttribute("title");
    await clickLanguage(page, "en");
    await expect(commandButton).toHaveAttribute("title", title!);
    await clickLanguage(page, "ja");
    await expect(commandButton).toHaveAttribute("title", title!);
    await expect(currentPage(page)).toHaveValue("Users");
    expect(await docText(page)).toBe(sample);
    await checkLayout(page);
    await page.emulateMedia({ media: "print" });
    await expect(page.locator(toggle)).toHaveCSS("display", "none");
    await page.emulateMedia({ media: "screen" });
    await expect(page.locator(toggle)).toBeVisible();

    await editor.click();
    await page.keyboard.press(`${mod}+/`);
    const input = navInput(page);
    const command = "Navigate: Page Picker";
    await expect(input).toBeVisible();
    await expect(navFrame(page).locator(".sb-nav-close")).toHaveAttribute(
      "aria-label",
      "閉じる",
    );
    await expect(async () => {
      await input.fill(command);
      await expect(navRows(navFrame(page)).first()).toHaveText(command, {
        timeout: 1000,
      });
    }).toPass({ timeout: 12_000 });
    await expect(input).toHaveValue(command);
    await capture(page, "palette");
    await input.press("Enter");
    await expect(input).toHaveValue("");
    await input.fill("Users");
    await expect(navRows(navFrame(page)).first()).toHaveText("Users");
    await input.press("Escape");
    await expect(editor).toBeVisible();
    await runCommandViaPalette(page, "Page: Copy");
    const modal = page.locator("dialog.sb-modal-box .sb-prompt");
    const destination = modal.locator("input");
    await expect(destination).toHaveValue("Users");
    const cancel = modal.locator(".sb-prompt-buttons button").first();
    for (const label of ["Save", "Users", "Save"]) {
      await destination.fill(label);
      await expect(destination).toHaveValue(label);
      await expect(cancel).toHaveText(/^キャンセル(?:\s*esc)?$/i);
    }
    await capture(page, "editor");
    await cancel.click();
    await expect(modal).toBeHidden();
    expect(await docText(page)).toBe(sample);
    const file = join(space, "Users.md");
    expect(await readFile(file, "utf8")).toBe(sample);
    await editor.focus();
    await page.keyboard.press(mod === "Meta" ? "Meta+ArrowDown" : "Control+End");
    await page.keyboard.insertText(" — Save");
    await clickLanguage(page, "en");
    await clickLanguage(page, "ja");
    expect(await docText(page)).toBe(`${sample} — Save`);
    await expect.poll(() => readFile(file, "utf8")).toBe(`${sample} — Save`);
    expect(errors).toEqual([]);
    console.log(
      "PASS editor: English command executed in Japanese UI; protected content unchanged, only intentional edit saved",
    );
  });
});

test("local login shells preserve entered values and the space name", async ({
  page,
}) => {
  const admin = { username: "Users", password: randomUUID() };
  await withRelease(
    false,
    async (url) => {
      await page.addInitScript(
        (key) => localStorage.setItem(key, "ja"),
        language,
      );
      await page.goto(`${url}/.dashboard/login`);
      await expect(page.locator('script[src$="dashboard.js"]')).toHaveCount(1);
      await expect(page.locator("#login > h1")).toHaveText("ログイン");
      await page.goto(`${url}/.auth`);
      await expect(page.locator('script[src$="auth.js"]')).toHaveCount(1);
      await expect(page.locator("#login > h1")).toHaveText("ログイン");
      await expect(page.locator(".sb-auth-description")).toContainText("Main");
      await page.locator("#username").fill(admin.username);
      await clickLanguage(page, "en");
      await expect(page.locator("#login > h1")).toHaveText("Sign in");
      await clickLanguage(page, "ja");
      await expect(page.locator("#username")).toHaveValue(admin.username);
      await expect(page.locator("#login > h1")).toHaveText("ログイン");
      await page.locator("#password").fill(admin.password);
      await page.locator("#login button[type=submit]").click();
      await expect(page.locator("#sb-editor .cm-content")).toBeVisible({
        timeout: 45_000,
      });
      console.log(
        "PASS local login: Dashboard and per-space Japanese forms, name and username unchanged, editor opened",
      );
    },
    admin,
  );
});
