import { readFile } from "node:fs/promises";
import vm from "node:vm";

// Execute the real route with isolated service dependencies; no Stripe/DB writes.
export async function loadModule(path, dependencies, globals = {}) {
  const context = vm.createContext({ Response, Request, console, Date, ...globals });
  const source = await readFile(new URL(`../${path}`, import.meta.url), "utf8");
  const sourceModule = new vm.SourceTextModule(source, { context });
  await sourceModule.link((specifier) => {
    const exports = dependencies[specifier];
    if (!exports) throw new Error(`Missing test dependency: ${specifier}`);
    return new vm.SyntheticModule(Object.keys(exports), function () {
      for (const [name, value] of Object.entries(exports)) this.setExport(name, value);
    }, { context });
  });
  await sourceModule.evaluate();
  return sourceModule.namespace;
}

export async function checkoutThemeModule(globals = {}) {
  const color = await loadModule("src/lib/color.js", {}, globals);
  return loadModule("src/lib/checkout-theme.js", { "@/lib/color": color }, { URL, ...globals });
}
