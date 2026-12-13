// Translates the English text on screen into the chosen language.
//
// How it works, in short:
// 1. Each language file maps the exact English text to its translation,
//    e.g. "Save" -> "Guardar". Text with changing parts uses {0}, {1}:
//    "Download {0}" -> "Descargar {0}".
// 2. After React draws the page, this walks the page and swaps any English
//    text (and placeholder / title / aria-label / alt) that has a
//    translation. A MutationObserver does the same for anything React
//    draws or changes later, so every screen is covered without changing
//    each component.
// 3. The English original is remembered for every piece of text, so
//    switching language (or back to English) always starts from English.
//
// Never translated: text inside inputs and textareas, code/script/style,
// anything marked translate="no" or data-no-translate, and editable text.
// The design itself is drawn on <canvas>, so customer designs never change.

const ATTRS = ["placeholder", "title", "aria-label", "alt"];
// Lower-case names are SVG parts (die-cut data and titles inside drawings).
const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA", "CODE", "PRE", "CANVAS", "IFRAME", "desc", "metadata", "style", "script"]);
const MAX_TEXT = 400; // longer text is data or user content, never a UI label

function normalize(s) {
  return s.replace(/\s+/g, " ").trim();
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Build fast lookups from one language file.
export function compileMessages(messages) {
  const exact = new Map();
  const patterns = [];
  for (const [en, tr] of Object.entries(messages || {})) {
    if (!tr) continue;
    const key = normalize(en);
    if (/\{\d\}/.test(key)) {
      const parts = key.split(/(\{\d\})/);
      const order = [];
      const src = parts
        .map((p) => {
          const m = p.match(/^\{(\d)\}$/);
          if (m) { order.push(Number(m[1])); return "(.+?)"; }
          return escapeRegExp(p);
        })
        .join("");
      patterns.push({ re: new RegExp("^" + src + "$"), order, tr, fixed: key.replace(/\{\d\}/g, "").length });
    } else {
      exact.set(key, tr);
    }
  }
  // Longer fixed text first, so "Download PNG ({0}×{1})" wins over "Download {0}".
  patterns.sort((a, b) => b.fixed - a.fixed);
  return { exact, patterns };
}

export function translateText(compiled, text) {
  if (!compiled || !text) return null;
  const key = normalize(text);
  if (!key || key.length > MAX_TEXT || !/\p{L}/u.test(key)) return null;
  const hit = compiled.exact.get(key);
  if (hit != null) return hit;
  for (const p of compiled.patterns) {
    const m = key.match(p.re);
    if (!m) continue;
    const values = [];
    p.order.forEach((n, i) => { values[n] = m[i + 1]; });
    // The changing parts may be English words too (e.g. "Upload {0}" with
    // {0} = "Brand logo"), so translate them when we can.
    return p.tr.replace(/\{(\d)\}/g, (_, n) => {
      const v = values[Number(n)] ?? "";
      return compiled.exact.get(normalize(v)) ?? v;
    });
  }
  return null;
}

// Keep the spaces around a piece of text, so "Hello " + name still reads well.
function withSameSpaces(original, translated) {
  const lead = original.match(/^\s*/)[0];
  const trail = original.match(/\s*$/)[0];
  return lead + translated + trail;
}

export class DomTranslator {
  constructor() {
    this.compiled = null;
    this.textOrig = new WeakMap();   // text node -> English
    this.textMine = new WeakMap();   // text node -> what we last wrote
    this.attrOrig = new WeakMap();   // element -> { attr: English }
    this.attrMine = new WeakMap();   // element -> { attr: what we wrote }
    this.observer = null;
    this.root = null;
  }

  skip(el) {
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      if (SKIP_TAGS.has(n.tagName)) return true;
      if (n.getAttribute("translate") === "no" || n.hasAttribute("data-no-translate")) return true;
      if (n.isContentEditable) return true;
    }
    return false;
  }

  doText(node) {
    const parent = node.parentElement;
    if (!parent || this.skip(parent)) return;
    const now = node.nodeValue;
    // If React (or anyone) changed the text since we wrote it, that is the
    // new English original.
    if (!this.textOrig.has(node) || this.textMine.get(node) !== now) {
      this.textOrig.set(node, now);
    }
    const orig = this.textOrig.get(node);
    const tr = this.compiled ? translateText(this.compiled, orig) : null;
    const next = tr != null ? withSameSpaces(orig, tr) : orig;
    if (next !== now) node.nodeValue = next;
    this.textMine.set(node, next);
  }

  doAttrs(el) {
    if (el.nodeType !== 1) return;
    // A textarea's own text is the user's, but its placeholder/title are ours.
    if (this.skip(el.tagName === "TEXTAREA" ? el.parentElement : el)) return;
    for (const a of ATTRS) {
      if (!el.hasAttribute(a)) continue;
      const now = el.getAttribute(a);
      let orig = this.attrOrig.get(el);
      let mine = this.attrMine.get(el);
      if (!orig) { orig = {}; this.attrOrig.set(el, orig); }
      if (!mine) { mine = {}; this.attrMine.set(el, mine); }
      if (!(a in orig) || mine[a] !== now) orig[a] = now;
      const tr = this.compiled ? translateText(this.compiled, orig[a]) : null;
      const next = tr != null ? tr : orig[a];
      if (next !== now) el.setAttribute(a, next);
      mine[a] = next;
    }
  }

  walk(root) {
    if (!root) return;
    if (root.nodeType === 3) return this.doText(root);
    if (root.nodeType !== 1) return;
    if (root.tagName === "TEXTAREA") return this.doAttrs(root);
    if (this.skip(root)) return;
    this.doAttrs(root);
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => {
        if (n.nodeType !== 1) return NodeFilter.FILTER_ACCEPT;
        if (n.getAttribute("translate") === "no" || n.hasAttribute("data-no-translate")) return NodeFilter.FILTER_REJECT;
        if (SKIP_TAGS.has(n.tagName)) {
          if (n.tagName === "TEXTAREA") this.doAttrs(n);
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    let n;
    while ((n = tw.nextNode())) {
      if (n.nodeType === 3) this.doText(n);
      else this.doAttrs(n);
    }
  }

  // messages = {} (or null) means English: every original comes back.
  setMessages(messages) {
    this.compiled = messages && Object.keys(messages).length ? compileMessages(messages) : null;
    if (this.root) this.walk(this.root);
  }

  start(root = document.body) {
    this.root = root;
    this.walk(root);
    if (this.observer) return;
    this.observer = new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === "characterData") this.doText(m.target);
        else if (m.type === "attributes") this.doAttrs(m.target);
        else m.addedNodes.forEach((n) => this.walk(n));
      }
    });
    this.observer.observe(root, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ATTRS,
    });
  }

  stop() {
    this.observer?.disconnect();
    this.observer = null;
  }
}
