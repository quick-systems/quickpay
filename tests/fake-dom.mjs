import { readFile } from "node:fs/promises";
import vm from "node:vm";

// A small DOM with shadow roots, enough to run public/quickpay.v1.js the way a browser would.

export class FakeText {
  constructor(text) {
    this.nodeType = 3;
    this.data = String(text);
    this.parentNode = null;
  }
  get textContent() {
    return this.data;
  }
}

function parseSelector(selector) {
  return selector.split(",").map((part) => {
    const text = part.trim();
    const match = text.match(/^([a-z][a-z0-9-]*)?((?:\.[\w-]+)*)((?:\[[^\]]+\])*)$/i);
    if (!match) throw new Error(`fake-dom cannot parse selector ${text}`);
    const classes = match[2] ? match[2].split(".").filter(Boolean) : [];
    const attributes = [...(match[3] || "").matchAll(/\[([\w-]+)(?:="([^"]*)")?\]/g)].map(([, name, value]) => ({ name, value }));
    return { tag: match[1]?.toLowerCase() ?? null, classes, attributes };
  });
}

export class FakeElement {
  constructor(tag, doc) {
    this.tagName = String(tag).toLowerCase();
    this.nodeType = 1;
    this.ownerDocument = doc;
    this.childNodes = [];
    this.parentNode = null;
    this.shadowRoot = null;
    this.listeners = {};
    this.attrs = new Map();
    this.disabled = false;
    this.computed = {};
    const props = new Map();
    this.style = {
      setProperty: (name, value, priority = "") => props.set(name, { value: String(value), priority }),
      removeProperty: (name) => props.delete(name),
      getPropertyValue: (name) => props.get(name)?.value ?? "",
      getPropertyPriority: (name) => props.get(name)?.priority ?? "",
    };
    const self = this;
    this.classList = {
      add: (...names) => self.setAttribute("class", [...new Set([...self.classNames(), ...names])].join(" ")),
      remove: (...names) => self.setAttribute("class", self.classNames().filter((name) => !names.includes(name)).join(" ")),
      contains: (name) => self.classNames().includes(name),
    };
  }
  classNames() {
    return (this.getAttribute("class") || "").split(/\s+/).filter(Boolean);
  }
  get className() {
    return this.getAttribute("class") ?? "";
  }
  set className(value) {
    this.setAttribute("class", value);
  }
  get id() {
    return this.getAttribute("id") ?? "";
  }
  set id(value) {
    this.setAttribute("id", value);
  }
  get children() {
    return this.childNodes.filter((node) => node instanceof FakeElement);
  }
  get parentElement() {
    return this.parentNode instanceof FakeElement && !(this.parentNode instanceof FakeShadowRoot) ? this.parentNode : null;
  }
  get isConnected() {
    let node = this;
    while (node) {
      if (node === this.ownerDocument.documentElement) return true;
      node = node instanceof FakeShadowRoot ? node.host : node.parentNode;
    }
    return false;
  }
  get textContent() {
    return this.childNodes.map((node) => node.textContent).join("");
  }
  set textContent(value) {
    this.replaceChildren(String(value));
  }
  adopt(node) {
    const child = typeof node === "string" ? new FakeText(node) : node;
    if (child.parentNode) child.parentNode.childNodes = child.parentNode.childNodes.filter((item) => item !== child);
    child.parentNode = this;
    return child;
  }
  append(...nodes) {
    for (const node of nodes) this.childNodes.push(this.adopt(node));
  }
  appendChild(node) {
    this.append(node);
    return node;
  }
  insertBefore(node, reference) {
    const child = this.adopt(node);
    const index = this.childNodes.indexOf(reference);
    if (index === -1) this.childNodes.push(child);
    else this.childNodes.splice(index, 0, child);
    return child;
  }
  after(...nodes) {
    const parent = this.parentNode;
    if (!parent) return;
    let index = parent.childNodes.indexOf(this);
    for (const node of nodes) {
      const child = parent.adopt(node);
      parent.childNodes.splice(++index, 0, child);
    }
  }
  remove() {
    if (this.parentNode) this.parentNode.childNodes = this.parentNode.childNodes.filter((child) => child !== this);
    this.parentNode = null;
  }
  replaceChildren(...nodes) {
    for (const child of this.childNodes) child.parentNode = null;
    this.childNodes = [];
    this.append(...nodes);
  }
  setAttribute(name, value) {
    this.attrs.set(name, String(value));
  }
  getAttribute(name) {
    return this.attrs.has(name) ? this.attrs.get(name) : null;
  }
  hasAttribute(name) {
    return this.attrs.has(name);
  }
  removeAttribute(name) {
    this.attrs.delete(name);
  }
  addEventListener(type, fn) {
    (this.listeners[type] ||= []).push(fn);
  }
  dispatch(type, event = {}) {
    return Promise.all((this.listeners[type] || []).map((fn) => fn({ type, target: this, preventDefault() {}, ...event })));
  }
  click() {
    if (this.disabled) return Promise.resolve([]);
    return this.dispatch("click");
  }
  focus() {
    this.ownerDocument.activeElement = this;
    return this.dispatch("focus");
  }
  attachShadow() {
    if (this.shadowRoot) throw new Error("a shadow root is already attached");
    this.shadowRoot = new FakeShadowRoot(this);
    return this.shadowRoot;
  }
  matches(selector) {
    return parseSelector(selector).some(
      (rule) =>
        (!rule.tag || rule.tag === this.tagName) &&
        rule.classes.every((name) => this.classNames().includes(name)) &&
        rule.attributes.every(({ name, value }) => this.hasAttribute(name) && (value === undefined || this.getAttribute(name) === value))
    );
  }
  querySelectorAll(selector) {
    const out = [];
    const walk = (node) => {
      for (const child of node.children) {
        if (child.matches(selector)) out.push(child);
        walk(child);
      }
    };
    walk(this);
    return out;
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }
}

export class FakeShadowRoot extends FakeElement {
  constructor(host) {
    super("#shadow-root", host.ownerDocument);
    this.host = host;
    this.mode = "open";
  }
}

export function fakeDocument() {
  const doc = { nodeType: 9, readyState: "complete", currentScript: null, activeElement: null, listeners: {} };
  doc.createElement = (tag) => new FakeElement(tag, doc);
  doc.createElementNS = (namespace, tag) => Object.assign(new FakeElement(tag, doc), { namespaceURI: namespace });
  doc.createTextNode = (text) => new FakeText(text);
  doc.documentElement = doc.createElement("html");
  doc.documentElement.clientWidth = 1024;
  doc.head = doc.createElement("head");
  doc.body = doc.createElement("body");
  doc.documentElement.append(doc.head, doc.body);
  doc.querySelector = (selector) => doc.documentElement.querySelector(selector);
  doc.querySelectorAll = (selector) => doc.documentElement.querySelectorAll(selector);
  doc.getElementById = (id) => doc.querySelector(`[id="${id}"]`);
  doc.addEventListener = (type, fn) => (doc.listeners[type] ||= []).push(fn);
  doc.dispatch = (type, event = {}) => Promise.all((doc.listeners[type] || []).map((fn) => fn({ type, preventDefault() {}, ...event })));
  return doc;
}

export const flush = async (rounds = 10) => {
  for (let i = 0; i < rounds; i++) await new Promise((resolve) => setImmediate(resolve));
};

const SOURCE = new URL("../public/quickpay.v1.js", import.meta.url);

// script: { src, attributes } makes document.currentScript a real looking <script>; buttons: attribute maps.
export async function runEmbed({ fetch, script = null, scriptClass = null, href = "https://shop.example/", buttons = [{ "website-id": "web_1", "checkout-button-id": "btn_1" }], stripe = null, background = null, before = null } = {}) {
  const document = fakeDocument();
  const warnings = [];
  const replaced = [];
  const posted = [];
  const hosts = buttons.map((attributes) => {
    const host = document.createElement("quickpay-checkout-button");
    for (const [name, value] of Object.entries(attributes)) host.setAttribute(name, value);
    document.body.appendChild(host);
    return host;
  });
  if (background) document.body.computed.backgroundColor = background;

  class HTMLScriptElement {
    constructor(src, attributes = {}) {
      this.src = src;
      this.attributes = attributes;
    }
    hasAttribute(name) {
      return name in this.attributes;
    }
    getAttribute(name) {
      return name in this.attributes ? this.attributes[name] : null;
    }
  }
  if (script) document.currentScript = new HTMLScriptElement(script.src, script.attributes);

  const url = new URL(href);
  const window = {
    location: { href, origin: url.origin },
    history: { replaceState: (_state, _title, next) => replaced.push(next) },
    innerWidth: 1024,
    getComputedStyle: (node) => ({ backgroundColor: node.computed?.backgroundColor ?? "rgba(0, 0, 0, 0)", paddingRight: "0px" }),
    addEventListener: () => {},
    postMessage: (message) => posted.push(message),
    Stripe: stripe ?? undefined,
  };
  window.parent = window;
  if (before) before({ document, window });

  const observers = [];
  class FakeMutationObserver {
    constructor(callback) {
      this.callback = callback;
    }
    observe() {
      observers.push(this.callback);
    }
  }

  const requests = [];
  const recordingFetch = async (target, init = {}) => {
    requests.push({ url: String(target), method: init.method ?? "GET", body: init.body ? JSON.parse(init.body) : null });
    return fetch(String(target), init);
  };
  const context = vm.createContext({
    document,
    window,
    URL,
    Response,
    HTMLScriptElement: scriptClass ?? HTMLScriptElement,
    MutationObserver: FakeMutationObserver,
    fetch: recordingFetch,
    console: { log() {}, warn: (...args) => warnings.push(args.join(" ")) },
  });
  vm.runInContext(await readFile(SOURCE, "utf8"), context);
  await flush();

  const dialogHost = () => document.querySelector("quickpay-checkout");
  return {
    document,
    window,
    hosts,
    // Adds an element after the page has loaded, the way a framework does.
    insert: async (node) => {
      document.body.appendChild(node);
      for (const callback of observers) callback([{ addedNodes: [node] }]);
      await flush();
    },
    requests,
    warnings,
    replaced,
    posted,
    button: (index = 0) => hosts[index].shadowRoot?.querySelector(".button") ?? null,
    wrap: (index = 0) => hosts[index].shadowRoot?.querySelector(".wrap") ?? null,
    dialogHost,
    overlay: () => dialogHost()?.shadowRoot.querySelector(".overlay") ?? null,
    frame: () => dialogHost()?.querySelector("[slot]") ?? null,
  };
}

export const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
