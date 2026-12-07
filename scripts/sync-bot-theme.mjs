import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const SOURCE = new URL("../src/lib/bot-theme.js", import.meta.url);
const TARGET = new URL("../../quickpay-bot/src/theme.js", import.meta.url);
const I18N_SOURCE = new URL("../src/lib/bot-i18n.js", import.meta.url);
const I18N_TARGET = new URL("../../quickpay-bot/src/i18n.js", import.meta.url);

export function toCommonJs(source) {
  const names = [...source.matchAll(/^export (?:const|function) ([A-Za-z0-9_]+)/gm)].map((match) => match[1]);
  const body = source
    .replace(/^import \{ ([A-Za-z0-9_, ]+) \} from "\.\/bot-i18n\.js";$/gm, 'const { $1 } = require("./i18n");')
    .replace(/^export (const|function) /gm, "$1 ");
  return `"use strict";\n\n${body.trimEnd()}\n\nmodule.exports = {\n${names.map((name) => `  ${name},`).join("\n")}\n};\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await writeFile(TARGET, toCommonJs(await readFile(SOURCE, "utf8")));
  console.log(`wrote ${fileURLToPath(TARGET)}`);
  await writeFile(I18N_TARGET, toCommonJs(await readFile(I18N_SOURCE, "utf8")));
  console.log(`wrote ${fileURLToPath(I18N_TARGET)}`);
}
