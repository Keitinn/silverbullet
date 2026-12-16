// A display-only translation layer: never change values, child structure, or
// the strings used for command lookup. Keep detached Preact nodes collectible.
type Screen = "auth" | "setup" | "dashboard" | "editor";
type Rule = {
  selector: string;
  field: string;
  messages: Record<string, string | undefined>;
};
const languageKey = "silverbullet.ui.language";
const attributes = ["placeholder", "aria-label", "title"];
const protectedAreas = [
  "#sb-ja-language",
  "#sb-editor",
  ".cm-editor",
  ".cm-content",
  "[contenteditable]",
  "pre",
  "code",
  "kbd",
  "samp",
  "script",
  "style",
  "template",
  "iframe",
  "svg",
  "option:not([value])",
  "[translate=no]",
  ".sb-markdown",
  ".markdown-body",
  ".sb-panel",
  ".sb-page-widget",
  "input[type=search]",
  ".sb-management-filter",
  ".sb-nav-input",
  ".sb-nav-row",
  ".sb-nav-help",
  "#sb-current-page",
  "#sb-top .sb-actions > button:not(.expander)",
  ".sb-page-prefix",
  ".sb-page-name",
  ".sb-notification-message",
  ".sb-user-link",
  ".sb-space-link",
  ".sb-token-reveal",
  ".sb-wordmark",
  ".sb-access-grid tbody",
  ".sb-auth-description",
  ".sb-anchored-menu-header",
  ".notion-db-form",
  ".notion-db-tabs",
].join(",");

function initialLanguage(): "ja" | "en" | undefined {
  try {
    const saved = localStorage.getItem(languageKey);
    if (saved === "ja" || saved === "en") return saved;
  } catch {
    // Private windows can disallow storage. Toggling still works in this tab.
  }
  return navigator.webdriver ? undefined : "ja";
}

// Keep exact matches indexed by the source string. Never evaluate data from
// the page as a selector, regular expression, or markup.
function indexRules(rules: Rule[]) {
  const index = new Map<string, Rule[]>();
  for (const rule of rules) {
    try {
      document.documentElement.matches(rule.selector);
    } catch {
      continue; // An unsupported selector must not block startup.
    }
    for (const source of Object.keys(rule.messages)) {
      const matches = index.get(source) ?? [];
      matches.push(rule);
      index.set(source, matches);
    }
  }
  return index;
}

const progressLabels: Record<string, string> = {
  sync: "同期",
  rename: "名前変更",
  index: "インデックス作成",
};

function dynamic(
  screen: Screen,
  element: Element,
  field: string,
  source: string,
) {
  if (
    screen === "editor" &&
    field === "title" &&
    element.matches("#sb-top .sb-sync-progress > .progress-wrapper")
  ) {
    const progress = /^(sync|rename|index) progress: (100|[1-9]?\d)%$/.exec(
      source,
    );
    if (progress)
      return `${progressLabels[progress[1]]}の進捗: ${progress[2]}%`;
  }
  if (
    screen === "dashboard" &&
    field === "text" &&
    element.matches(".sb-space-list-unlisted > summary") &&
    !element.childElementCount
  ) {
    if (/^Unlisted \(\d+\)$/.test(source))
      return source.replace("Unlisted", "一覧非表示");
    // Preact emits three sibling text nodes; never combine or replace them.
    const [prefix, count, end] = element.childNodes;
    if (
      source === "Unlisted (" &&
      element.childNodes.length === 3 &&
      prefix.nodeType === Node.TEXT_NODE &&
      /^\d+$/.test(count.nodeValue ?? "") &&
      end.nodeValue === ")"
    )
      return "一覧非表示 (";
  }
}

type Change = { source: string; translated: string };

export function install(screen: Screen, rules: Rule[]) {
  if (
    typeof document === "undefined" ||
    !document.body ||
    !document.getElementById(screen === "editor" ? "sb-root" : "root") ||
    document.getElementById("sb-ja-language")
  )
    return;

  // Unconfigured automation exercises the original English DOM, without
  // even a language button or observer. Browser tests for this overlay set
  // an explicit preference; ordinary browsers opt in by default.
  const initial = initialLanguage();
  if (initial === undefined) return;
  let language = initial;

  const scope =
    screen === "editor"
      ? "#sb-root, #sb-boot-indicator, body > dialog.sb-modal-box, body > .sb-anchored-menu, body > .sb-notifications"
      : "#root, body > .sb-anchored-menu";
  const dictionary = indexRules(rules);
  // Only translated UI nodes are tracked. A removed or repurposed label
  // must be restored before a subsequent language switch, even when it
  // moved into a subtree that we deliberately never scan.
  const history = new Map<Node, Map<string, Change>>();
  const selectorAttributes = new Set([
    "class",
    "id",
    "contenteditable",
    "translate",
    "type",
    "value",
  ]);
  for (const rule of rules) {
    for (const name of rule.selector.matchAll(/\[([a-zA-Z][\w-]*)/g))
      selectorAttributes.add(name[1]);
  }

  function restore(node: Node) {
    const entries = history.get(node);
    if (!entries) return;
    history.delete(node);
    for (const [field, { source, translated }] of entries) {
      if (field === "text") {
        if (node.nodeValue === translated) node.nodeValue = source;
      } else if (
        node instanceof Element &&
        node.getAttribute(field) === translated
      ) {
        node.setAttribute(field, source);
      }
    }
  }

  function translate(
    element: Element,
    node: Node,
    field: string,
    current: string | null,
  ) {
    const changes = history.get(node);
    const old = changes?.get(field);
    // Preact may have reused a node with a new original since our last pass.
    // Only restore a value if we still own the exact text it displays.
    if (!current) {
      changes?.delete(field);
      if (!changes?.size) history.delete(node);
      return;
    }
    const source = old && old.translated === current ? old.source : current;
    const key = source.trim();
    const rule = dictionary
      .get(key)
      ?.find(
        (candidate) =>
          candidate.field === field && element.matches(candidate.selector),
      );
    const translated =
      rule?.messages[key] ?? dynamic(screen, element, field, key);
    const next = translated ? source.replace(key, () => translated) : source;
    if (next === source) {
      changes?.delete(field);
      if (!changes?.size) history.delete(node);
    } else if (next !== current) {
      const entries = changes ?? new Map<string, Change>();
      entries.set(field, { source, translated: next });
      history.set(node, entries);
    }
    if (next !== current) {
      if (field === "text") node.nodeValue = next;
      else element.setAttribute(field, next);
    }
  }

  function update(element: Element) {
    if (!element.closest(scope)) return;
    if (
      element.matches(".sb-settings-heading h1") &&
      !element
        .closest(".sb-space-settings")
        ?.querySelector(":scope > .sb-management-server-settings")
    ) {
      restore(element);
      for (const child of element.childNodes) restore(child);
      return;
    }
    if (!element.matches("input,textarea,select")) {
      for (const node of element.childNodes) {
        if (node.nodeType === Node.TEXT_NODE)
          translate(element, node, "text", node.nodeValue);
      }
    }
    for (const field of attributes) {
      if (element.hasAttribute(field) || history.get(element)?.has(field))
        translate(element, element, field, element.getAttribute(field));
    }
  }

  function scan(root: Element) {
    if (!root.isConnected || root.closest(protectedAreas)) return;
    update(root);
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, {
      acceptNode: (node) =>
        (node as Element).matches(protectedAreas)
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT,
    });
    for (let node = walk.nextNode(); node; node = walk.nextNode())
      update(node as Element);
  }

  // Observer callbacks at the microtask boundary run before the next paint.
  // Re-check only touched subtrees, plus our small set of owned labels if
  // a structural change could have invalidated an earlier match.
  const observer = new MutationObserver((records) => {
    let structural = false;
    const added = new Set<Element>();
    const changed = new Set<Element>();
    for (const record of records) {
      const el =
        record.target instanceof Element
          ? record.target
          : record.target.parentElement;
      if (!el) continue;
      // Only explicit option values participate in selectors. Never process
      // an input field because a framework synchronized its value.
      if (record.attributeName === "value" && el.tagName !== "OPTION") continue;
      const selectorChanged =
        record.attributeName && selectorAttributes.has(record.attributeName);
      if (selectorChanged && !el.parentElement?.closest(protectedAreas)) {
        structural = true;
        added.add(el);
      }
      if (!el.isConnected || el.closest(protectedAreas)) continue;
      if (record.removedNodes.length) structural = true;
      changed.add(el);
      for (const node of record.addedNodes) {
        if (node instanceof Element) added.add(node);
      }
    }
    if (structural) {
      for (const node of history.keys()) {
        const el = node instanceof Element ? node : node.parentElement;
        if (
          !el?.isConnected ||
          !el.closest(scope) ||
          el.closest(protectedAreas)
        ) {
          restore(node);
        } else {
          changed.add(el);
        }
      }
    }
    for (const element of changed) update(element);
    for (const element of added) scan(element);
  });

  const printStyle = document.createElement("style");
  printStyle.textContent =
    "@media print { #sb-ja-language { display: none !important; } }";
  document.head.append(printStyle);

  const button = document.createElement("button");
  button.type = "button";
  button.id = "sb-ja-language";
  button.style.cssText = [
    "position:fixed",
    "inset-inline-end:max(14px,env(safe-area-inset-right))",
    screen === "editor" && window.matchMedia("(pointer: coarse)").matches
      ? "bottom:calc(76px + env(safe-area-inset-bottom))"
      : "bottom:max(14px,env(safe-area-inset-bottom))",
    "z-index:21",
    "color:var(--root-color,CanvasText)",
    "background:var(--root-background-color,Canvas)",
    "border:1px solid var(--ui-surface-border-color,#aaa)",
    "border-radius:16px",
    "box-shadow:0 2px 6px #0001",
    "padding:6px 12px",
    "font:500 13px/1.3 system-ui,sans-serif",
    "cursor:pointer",
    "white-space:nowrap",
  ].join(";");
  // A mouse click must not blur the page-name field (blur commits a rename).
  button.onmousedown = (event) => event.preventDefault();
  button.onclick = () => {
    language = language === "ja" ? "en" : "ja";
    try {
      localStorage.setItem(languageKey, language);
    } catch {
      // Storage is optional.
    }
    applyLanguage();
  };

  function applyLanguage() {
    document.documentElement.lang = language;
    button.lang = language === "ja" ? "en" : "ja";
    button.textContent = language === "ja" ? "English" : "日本語";
    observer.disconnect();
    if (language === "en") {
      for (const node of history.keys()) restore(node);
      return;
    }
    for (const root of document.querySelectorAll(scope)) scan(root);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...new Set([...attributes, ...selectorAttributes])],
    });
  }

  document.body.append(button);
  applyLanguage();

  return () => {
    observer.disconnect();
    for (const node of history.keys()) restore(node);
    button.remove();
    printStyle.remove();
  };
}
