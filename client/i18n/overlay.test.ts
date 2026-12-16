// @vitest-environment happy-dom
import { h, render } from "preact";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { install } from "./overlay.ts";
import auth from "./dictionaries/auth.ja.json";
import dashboard from "./dictionaries/dashboard.ja.json";
import editor from "./dictionaries/editor.ja.json";
import setup from "./dictionaries/setup.ja.json";

const storageKey = "silverbullet.ui.language";
let dispose: (() => void) | undefined;
let root: HTMLDivElement;
const toggle = () =>
  document.querySelector<HTMLButtonElement>("#sb-ja-language")!;
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 5));

beforeEach(() => {
  root = document.createElement("div");
  root.id = "root";
  document.body.append(root);
  localStorage.setItem(storageKey, "ja");
});

afterEach(() => {
  dispose?.();
  document.body.replaceChildren();
  localStorage.removeItem(storageKey);
  document.documentElement.lang = "en";
  vi.restoreAllMocks();
});

test("login keeps form values, provider and server names intact during actual Preact redraws", async () => {
  const view = (busy: boolean) =>
    h(
      "form",
      { id: "login" },
      h("h1", null, "Sign in"),
      h("p", { class: "sb-auth-description" }, "Sign in"),
      h("input", { id: "username", value: "Sign in" }),
      h("button", { type: "button" }, "Sign in"),
      h("button", { type: "submit", disabled: busy }, "Sign in"),
    );
  dispose = install("auth", auth);
  for (let cycle = 0; cycle < 4; cycle++) {
    render(view(cycle % 2 === 0), root);
    await settle();
    expect(root.querySelector("h1")!.textContent).toBe("ログイン");
    expect(root.querySelector("button[type=submit]")!.textContent).toBe(
      "ログイン",
    );
    expect(root.querySelector("input")!.value).toBe("Sign in");
    expect(root.querySelector("p")!.textContent).toBe("Sign in");
    expect(root.querySelector("button[type=button]")!.textContent).toBe(
      "Sign in",
    );
  }
  expect(install("auth", auth)).toBeUndefined();
  expect(document.querySelectorAll("#sb-ja-language")).toHaveLength(1);
  toggle().click();
  expect(root.querySelector("h1")!.textContent).toBe("Sign in");
  expect(localStorage.getItem(storageKey)).toBe("en");
  expect(toggle().textContent).toBe("日本語");
  toggle().click();
  expect(root.querySelector("h1")!.textContent).toBe("ログイン");
  expect(toggle().textContent).toBe("English");
});

test("matches only the prescribed scope and attributes even if the same source occurs as data", async () => {
  root.id = "sb-root";
  root.innerHTML =
    '<div id="sb-top"><button title="Save" aria-label="Save"> Save </button><input placeholder="Save" value="Save"></div>';
  const controls = [
    "#sb-editor",
    ".cm-content",
    "pre",
    "code",
    "[contenteditable]",
    ".sb-nav-row",
    ".sb-user-link",
    ".sb-notification-message",
    ".sb-page-name",
    ".notion-db-form",
    ".sb-space-link",
    "textarea",
    "option",
  ];
  const guarded = controls.map((selector) => {
    const wrapper = document.createElement(
      /^[a-z]/.test(selector) ? selector : "div",
    );
    if (selector.startsWith(".")) wrapper.className = selector.slice(1);
    if (selector.startsWith("#")) wrapper.id = selector.slice(1);
    if (selector.startsWith("["))
      wrapper.setAttribute("contenteditable", "true");
    wrapper.textContent = "Save";
    root.append(wrapper);
    return wrapper;
  });
  const outside = document.createElement("button");
  outside.textContent = "Save";
  document.body.append(outside);
  dispose = install(
    "editor",
    ["text", "title", "aria-label", "placeholder", "value"].map((field) => ({
      field,
      selector: "*",
      messages: { Save: "保存", Rename: "名前変更" },
    })),
  );
  const button = root.querySelector("button")!;
  const input = root.querySelector("input")!;
  expect(button.textContent).toBe(" 保存 ");
  expect(button.title).toBe("保存");
  expect(button.getAttribute("aria-label")).toBe("保存");
  expect(input.placeholder).toBe("保存");
  expect(input.value).toBe("Save");
  expect(outside.textContent).toBe("Save");
  for (const el of guarded) expect(el.textContent).toBe("Save");
  input.value = "Rename";
  button.firstChild!.nodeValue = "Rename";
  button.title = "Rename";
  button.removeAttribute("aria-label");
  await settle();
  expect(button.title).toBe("名前変更");
  expect(button.textContent).toBe("名前変更");
  button.title = "not in dictionary";
  toggle().click();
  expect(button.textContent).toBe("Rename");
  expect(button.title).toBe("not in dictionary");
  expect(button.hasAttribute("aria-label")).toBe(false);
  expect(input.value).toBe("Rename");
  expect(input.placeholder).toBe("Save");
});

test("constrains percentages and leaves user-configured actions and commands untouched", async () => {
  root.id = "sb-root";
  const view = (progress: string, hint: string) =>
    h(
      "div",
      { id: "sb-top" },
      h(
        "div",
        { class: "sb-sync-progress" },
        h("div", { class: "progress-wrapper", title: progress }),
      ),
      h("div", { class: "sb-actions" }, h("button", { title: hint })),
      h(
        "div",
        { class: "sb-nav-row" },
        h("span", { class: "sb-nav-primary" }, "Run command"),
      ),
    );
  dispose = install("editor", editor);
  for (const [progress, localized, hint, title] of [
    [
      "sync progress: 0%",
      "同期の進捗: 0%",
      "Run command (Ctrl-/)",
      "Run command (Ctrl-/)",
    ],
    [
      "rename progress: 100%",
      "名前変更の進捗: 100%",
      "Run command (⌘/)",
      "Run command (⌘/)",
    ],
    [
      "sync progress: 101%",
      "sync progress: 101%",
      "Run command (Users)",
      "Run command (Users)",
    ],
    [
      "sync progress: 1%/Save",
      "sync progress: 1%/Save",
      "Run command (Ctrl-x) path",
      "Run command (Ctrl-x) path",
    ],
  ]) {
    render(view(progress, hint), root);
    await settle();
    expect(root.querySelector<HTMLElement>(".progress-wrapper")!.title).toBe(
      localized,
    );
    expect(root.querySelector("button")!.title).toBe(title);
    expect(root.querySelector(".sb-nav-primary")!.textContent).toBe(
      "Run command",
    );
  }
});

test("translates only index progress titles in the indicator and restores the latest percentage", async () => {
  root.id = "sb-root";
  root.innerHTML =
    '<div id="sb-top"><div class="sb-sync-progress"><div class="progress-wrapper" title="index progress: 0%"></div></div><button title="index progress: 0%"></button></div>';
  dispose = install("editor", editor);
  const indicator = root.querySelector<HTMLElement>(".progress-wrapper")!;
  expect(indicator.title).toBe("インデックス作成の進捗: 0%");
  expect(root.querySelector("button")!.title).toBe("index progress: 0%");
  for (const [source, expected] of [
    ["index progress: 42%", "インデックス作成の進捗: 42%"],
    ["index progress: 101%", "index progress: 101%"],
    ["index progress: 1%/Save", "index progress: 1%/Save"],
    ["index progress: 100%", "インデックス作成の進捗: 100%"],
  ]) {
    indicator.title = source;
    await settle();
    expect(indicator.title).toBe(expected);
  }
  toggle().click();
  expect(indicator.title).toBe("index progress: 100%");
});

test("preserves Preact's split count nodes and rejects non-numeric summaries", async () => {
  const view = (count: number | string) =>
    h(
      "details",
      { class: "sb-space-list-unlisted" },
      h("summary", null, "Unlisted (", count, ")"),
    );
  dispose = install("dashboard", []);
  for (const count of [1, 42, "Save", 0]) {
    render(view(count), root);
    await settle();
    const summary = root.querySelector("summary")!;
    expect(summary.childNodes).toHaveLength(3);
    expect(summary.textContent).toBe(
      (typeof count === "number" ? "一覧非表示" : "Unlisted") +
        " (" +
        count +
        ")",
    );
  }
  toggle().click();
  expect(root.querySelector("summary")!.textContent).toBe("Unlisted (0)");
});

test("disallowed storage does not prevent toggling; invalid CSS rules do not prevent startup", () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  root.innerHTML = '<form id="login"><h1>Sign in</h1></form>';
  dispose = install("auth", [
    { selector: "[[[", field: "text", messages: { "Sign in": "bad" } },
    ...auth,
  ]);
  expect(root.querySelector("h1")!.textContent).toBe("ログイン");
  toggle().click();
  expect(root.querySelector("h1")!.textContent).toBe("Sign in");
});

test("dictionary fields never target values or HTML", () => {
  for (const rule of [...auth, ...setup, ...dashboard, ...editor]) {
    expect(["text", "title", "aria-label", "placeholder"]).toContain(
      rule.field,
    );
    expect(rule.selector.trim()).not.toBe("");
    for (const [source, target] of Object.entries(rule.messages)) {
      expect(source.trim()).not.toBe("");
      expect(typeof target).toBe("string");
    }
  }
});

test("restores tracked labels moved into data, never stale text, and rescans when reopened", async () => {
  root.id = "sb-root";
  root.innerHTML =
    '<section class="ui"><button title="Save">Save</button></section><div class="cm-content"></div>';
  const button = root.querySelector("button")!;
  const section = root.querySelector("section")!;
  const body = root.querySelector(".cm-content")!;
  dispose = install(
    "editor",
    ["text", "title"].map((field) => ({
      field,
      selector: ".ui > button",
      messages: { Save: "保存" },
    })),
  );
  expect(button.textContent).toBe("保存");
  body.append(button);
  await settle();
  expect(button.textContent).toBe("Save");
  expect(button.title).toBe("Save");
  toggle().click();
  toggle().click();
  expect(button.textContent).toBe("Save");
  section.append(button);
  await settle();
  expect(button.textContent).toBe("保存");
  section.className = "other";
  await settle();
  expect(button.textContent).toBe("Save");
  section.className = "ui";
  await settle();
  expect(button.textContent).toBe("保存");
  section.setAttribute("contenteditable", "true");
  await settle();
  expect(button.textContent).toBe("Save");
  section.removeAttribute("contenteditable");
  await settle();
  expect(button.textContent).toBe("保存");
  document.body.append(button);
  button.firstChild!.nodeValue = "reused";
  await settle();
  expect(button.textContent).toBe("reused");
  expect(button.title).toBe("Save");
});

test("search attributes are never localized even if a broad rule is introduced", async () => {
  root.innerHTML =
    '<input class="sb-nav-input" placeholder="Search"><input type="search" placeholder="Search"><input class="sb-management-filter" placeholder="Search">';
  dispose = install("dashboard", [
    { selector: "input", field: "placeholder", messages: { Search: "検索" } },
  ]);
  for (const input of root.querySelectorAll("input"))
    expect(input.placeholder).toBe("Search");
  const input = root.querySelector("input")!;
  input.className = "other";
  await settle();
  expect(input.placeholder).toBe("検索");
  input.type = "search";
  await settle();
  expect(input.placeholder).toBe("Search");
});

test("uses only fixed editor controls, not a configured action with the same English label", () => {
  root.id = "sb-root";
  root.innerHTML =
    '<div id="sb-top"><div class="sb-actions hamburger"><button class="expander" title="Open Menu"></button><button title="Open Menu"></button></div></div><div class="sb-nav-root"><div class="sb-nav-header"><button class="sb-nav-close" title="Close" aria-label="Close"></button></div></div>';
  dispose = install("editor", editor);
  const [fixed, custom, close] = root.querySelectorAll("button");
  expect(fixed.title).toBe("メニューを開く");
  expect(custom.title).toBe("Open Menu");
  expect(close.title).toBe("閉じる");
  expect(close.getAttribute("aria-label")).toBe("閉じる");
  toggle().click();
  expect(close.title).toBe("Close");
  expect(close.getAttribute("aria-label")).toBe("Close");
});

test("unconfigured webdriver leaves the English DOM untouched, but explicit preferences opt in", async () => {
  const webdriver = vi
    .spyOn(navigator, "webdriver", "get")
    .mockReturnValue(true);
  localStorage.removeItem(storageKey);
  document.documentElement.lang = "en-GB";
  root.innerHTML = '<form id="login"><h1>Sign in</h1></form>';
  const original = document.documentElement.outerHTML;
  expect(install("auth", auth)).toBeUndefined();
  expect(document.documentElement.outerHTML).toBe(original);
  root.querySelector("h1")!.textContent = "Sign in";
  await settle();
  expect(document.documentElement.outerHTML).toBe(original);

  localStorage.setItem(storageKey, "en");
  dispose = install("auth", auth);
  expect(toggle().textContent).toBe("日本語");
  expect(root.querySelector("h1")!.textContent).toBe("Sign in");
  toggle().click();
  expect(root.querySelector("h1")!.textContent).toBe("ログイン");

  dispose?.();
  dispose = install("auth", auth);
  expect(toggle().textContent).toBe("English");
  expect(root.querySelector("h1")!.textContent).toBe("ログイン");

  webdriver.mockReturnValue(false);
  dispose?.();
  localStorage.removeItem(storageKey);
  dispose = install("auth", auth);
  expect(toggle().textContent).toBe("English");
  expect(root.querySelector("h1")!.textContent).toBe("ログイン");
});
