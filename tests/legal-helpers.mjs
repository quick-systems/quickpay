import { PURE_MODULES, loadModule as loadPureModule } from "./helpers.mjs";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import vm from "node:vm";

import { loadModule } from "./helpers.mjs";

export async function legalContent() {
  const owner = await loadModule("src/content/legal-v2/owner.js", {});
  const pl = await loadModule("src/content/legal-v2/pl.js", { "./owner.js": owner });
  const en = await loadModule("src/content/legal-v2/en.js", { "./owner.js": owner });
  return loadModule("src/content/legal-v2/index.js", { "./pl.js": pl, "./en.js": en });
}

export async function legalModule(prisma) {
  return loadModule("src/lib/legal.js", { "@/lib/prisma": { prisma }, "@/content/legal-v2": await legalContent() });
}

// For tests about other rules: the legal gate is always on, so the user has already accepted the current documents.
export async function acceptedLegalModule() {
  const content = await legalContent();
  const prisma = {
    legalAcceptance: {
      findMany: async ({ where }) => where.document.in.map((document) => ({ document, version: content.currentVersion(document) })),
      createMany: async ({ data }) => ({ count: data.length }),
    },
  };
  return loadModule("src/lib/legal.js", { "@/lib/prisma": { prisma }, "@/content/legal-v2": content });
}

const require = createRequire(import.meta.url);
let swc = null;

async function compileJsx(source) {
  if (!swc) {
    swc = require("next/dist/build/swc");
    await swc.loadBindings();
  }
  const out = await swc.transform(source, {
    jsc: { parser: { syntax: "ecmascript", jsx: true }, target: "es2022", transform: { react: { runtime: "automatic" } } },
    module: { type: "es6" },
  });
  return out.code;
}

export const jsxRuntime = () => {
  const jsx = (type, props) => ({ type, props });
  return { jsx, jsxs: jsx, Fragment: "Fragment" };
};

export async function loadJsx(path, dependencies, globals = {}) {
  const context = vm.createContext({ Response, Request, console, Date, URL, ...globals });
  const source = await compileJsx(await readFile(new URL(`../${path}`, import.meta.url), "utf8"));
  const sourceModule = new vm.SourceTextModule(source, { context });
  const all = { "react/jsx-runtime": jsxRuntime(), ...dependencies };
  await sourceModule.link(async (specifier) => {
    let exports = all[specifier];
    if (!exports && PURE_MODULES[specifier]) exports = await loadPureModule(PURE_MODULES[specifier], {}, { Intl, Math, JSON });
    if (!exports) throw new Error(`Missing test dependency: ${specifier}`);
    return new vm.SyntheticModule(Object.keys(exports), function () {
      for (const [name, value] of Object.entries(exports)) this.setExport(name, value);
    }, { context });
  });
  await sourceModule.evaluate();
  return sourceModule.namespace;
}

export async function render(node) {
  if (node === null || node === undefined || node === false || node === true) return [];
  if (typeof node === "string" || typeof node === "number") return [String(node)];
  if (typeof node?.then === "function") return render(await node);
  if (Array.isArray(node)) return (await Promise.all(node.map(render))).flat();
  if (typeof node.type === "function") return render(await node.type(node.props ?? {}));
  const props = node.props ?? {};
  const self = [{ type: node.type, props }];
  return [...self, ...(await render(props.children))];
}

export const texts = (nodes) => nodes.filter((node) => typeof node === "string").join(" ");
export const elements = (nodes, type) => nodes.filter((node) => typeof node === "object" && node.type === type);
