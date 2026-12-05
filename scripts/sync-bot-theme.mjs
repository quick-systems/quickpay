import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const SOURCE = new URL("../src/lib/bot-theme.js", import.meta.url);
const TARGET = new URL("../../quickpay-bot/src/theme.js", import.meta.url);

export function toCommonJs(source) {
  const names = [...source.matchAll(/^export (?:const|function) ([A-Za-z0-9_]+)/gm)].map((match) => match[1]);
  const body = source.replace(/^export (const|function) /gm, "$1 ");
  return `"use strict";\n\n${body.trimEnd()}\n\nmodule.exports = {\n${names.map((name) => `  ${name},`).join("\n")}\n};\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = toCommonJs(await readFile(SOURCE, "utf8"));
  await writeFile(TARGET, out);
  console.log(`wrote ${fileURLToPath(TARGET)}`);
}
