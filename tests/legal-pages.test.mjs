import assert from "node:assert/strict";
import { access, readFile, readdir } from "node:fs/promises";
import { test } from "node:test";

import { loadModule } from "./helpers.mjs";
import { elements, legalContent, loadJsx, render, texts } from "./legal-helpers.mjs";

const content = await legalContent();
const SLUGS = Object.values(content.DOCUMENTS).map((doc) => doc.slug);
const query = (value = {}) => Promise.resolve(value);
const hrefs = (nodes) => elements(nodes, "a").map((node) => node.props.href);

const release = (legal = content) => loadModule("src/lib/legal-release.js", { "@/content/legal-v2": legal }, { JSON, Object });

async function pages(legalRelease) {
  const globals = { process: { env: {} } };
  const LegalDocument = await loadJsx("src/components/legal/LegalDocument.js", {
    "next/image": { default: function Image() {
      return null;
    } },
    "next/link": { default: function Link(props) {
      return { type: "a", props };
    } },
    "@/content/legal-v2": content,
    "@/components/legal/CookieSettingsButton": { default: function CookieSettingsButton() {
      return { type: "button", props: { children: "cookie-settings" } };
    } },
  }, globals);
  const legalPages = await loadJsx("src/components/legal/legal-pages.js", {
    "@/components/legal/LegalDocument": LegalDocument,
    "@/content/legal-v2": content,
    "@/lib/legal-release": legalRelease ?? (await release()),
  }, globals);
  const page = (path) => loadJsx(path, { "@/components/legal/legal-pages": legalPages }, globals);
  return {
    privacy: await page("src/app/privacy/page.js"),
    terms: await page("src/app/terms/page.js"),
    sellerTerms: await page("src/app/seller-terms/page.js"),
    cookies: await page("src/app/cookies/page.js"),
    dpa: await page("src/app/dpa/page.js"),
  };
}

test("every legal page renders v2 with no environment variable set, in Polish by default and in English on ?lang=en", async () => {
  const p = await pages();
  const cases = [
    [p.privacy, "privacy", "Polityka prywatności", "Privacy policy"],
    [p.terms, "terms", "Regulamin", "Terms of service"],
    [p.sellerTerms, "seller-terms", "Warunki dla sprzedawców", "Seller terms"],
    [p.cookies, "cookies", "Polityka cookies", "Cookie policy"],
    [p.dpa, "dpa", "Umowa powierzenia przetwarzania danych osobowych", "Data processing agreement"],
  ];
  for (const [page, slug, pl, en] of cases) {
    const polish = await render(page.default({ searchParams: query() }));
    assert.ok(texts(polish).includes(pl), slug);
    assert.doesNotMatch(texts(polish), /PROJEKT|DRAFT/);
    assert.match(texts(polish), /Wersja\s*:\s*2026-12-13/);
    assert.match(texts(polish), /Data\s*:\s*2026-12-13/);
    assert.ok(hrefs(polish).includes(`/${slug}?lang=en`), slug);
    for (const other of SLUGS) assert.ok(hrefs(polish).includes(`/${other}?lang=pl`), `${slug} -> ${other}`);
    assert.ok(!hrefs(polish).some((href) => href.startsWith("/legal")), slug);

    const english = await render(page.default({ searchParams: query({ lang: "en" }) }));
    assert.ok(texts(english).includes(en), slug);
    assert.match(texts(english), /Version\s*:\s*2026-12-13/);
    assert.ok(hrefs(english).includes(`/${slug}?lang=pl`), slug);

    const unknown = await render(page.default({ searchParams: query({ lang: "de" }) }));
    assert.ok(texts(unknown).includes(pl), slug);

    const metadata = await page.generateMetadata({ searchParams: query({ lang: "en" }) });
    assert.deepEqual({ ...metadata.title }, { absolute: `${en} • quickpay` });
    assert.equal(metadata.alternates.canonical, `/${slug}`);
    assert.equal(metadata.robots, undefined);
  }
  const cookies = await render(p.cookies.default({ searchParams: query() }));
  assert.ok(texts(cookies).includes("cookie-settings"));
});

test("a legal document marked DRAFT or carrying the owner marker fails the release check, so the pages and the build fail", async () => {
  const real = await release();
  assert.deepEqual(Array.from(real.unfinishedLegalDocuments()), []);
  real.assertLegalDocumentsFinal();

  const drafted = await release({ ...content, DOCUMENTS: { ...content.DOCUMENTS, terms: { ...content.DOCUMENTS.terms, status: "DRAFT" } } });
  assert.deepEqual(Array.from(drafted.unfinishedLegalDocuments()), ["terms is marked DRAFT"]);
  assert.throws(() => drafted.assertLegalDocumentsFinal(), { message: /not final: terms is marked DRAFT/ });

  const marked = await release({ ...content, legalText: (lang) => (lang === "pl" ? { x: "OWNER CONFIRMATION REQUIRED: x" } : content.legalText(lang)) });
  assert.deepEqual(Array.from(marked.unfinishedLegalDocuments()), ["the pl text still contains OWNER CONFIRMATION REQUIRED"]);

  await assert.rejects(() => pages(drafted), { message: /not final/ });
  await assert.rejects(() => pages(marked), { message: /OWNER CONFIRMATION REQUIRED/ });
  const source = await readFile(new URL("../src/components/legal/legal-pages.js", import.meta.url), "utf8");
  assert.match(source, /^assertLegalDocumentsFinal\(\);$/m);
});

test("the preview paths and /legal redirect to the published pages and the query string is kept", async () => {
  const config = await import("../next.config.mjs");
  assert.deepEqual([...config.LEGAL_SLUGS].sort(), [...SLUGS].sort());
  const redirects = await config.default.redirects();
  assert.deepEqual(redirects, [...config.legalRedirects(), ...config.PAGE_REDIRECTS]);
  const target = (path) => redirects.find((rule) => rule.source === path);
  for (const slug of SLUGS) {
    assert.deepEqual(target(`/legal/preview/${slug}`), { source: `/legal/preview/${slug}`, destination: `/${slug}`, permanent: true }, slug);
  }
  assert.equal(target("/legal/preview").destination, "/terms");
  assert.equal(target("/legal").destination, "/terms");
  assert.deepEqual(target("/privacy-policy"), { source: "/privacy-policy", destination: "/privacy", permanent: true });
  for (const rule of config.legalRedirects()) {
    assert.ok(!rule.destination.includes("?"), "Next passes ?lang= through on its own");
    assert.ok(SLUGS.includes(rule.destination.slice(1)), rule.destination);
  }
});

test("the old v1 documents, their page component, the preview route and the flag are gone", async () => {
  for (const path of ["content/terms.js", "content/privacy.js", "components/LegalPage.js", "lib/legal-flag.js", "app/legal"]) {
    await assert.rejects(() => access(new URL(`../src/${path}`, import.meta.url)), path);
  }
  const root = new URL("..", import.meta.url).pathname;
  const files = (await readdir(`${root}src`, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile() && /\.m?js$/.test(entry.name))
    .map((entry) => `${entry.parentPath}/${entry.name}`);
  for (const file of [...files, `${root}README.md`, `${root}.env.example`]) {
    const source = await readFile(file, "utf8");
    assert.doesNotMatch(source, /LEGAL_V2_|LEGAL_PREVIEW_|legalPublished|legal-flag|canPreviewLegal|legal\/preview\/</, file);
  }
});

test("the homepage footer and the sitemap list every legal page, the footer in the page's language", async () => {
  const home = await readFile(new URL("../src/app/page.js", import.meta.url), "utf8");
  const footer = await readFile(new URL("../src/components/home/SiteFooter.js", import.meta.url), "utf8");
  assert.match(home, /<SiteFooter lang=\{lang\}/, "the homepage uses the shared footer");
  // The legal documents exist in English and Polish; the other 17 site languages link to the English ones.
  assert.match(footer, /const legalLang = lang === "pl" \? "pl" : "en";/);
  for (const slug of SLUGS) assert.ok(footer.includes(`<Link href={\`/${slug}?lang=\${legalLang}\`} className={footerLinkClass}>`), slug);
  const pure = { Intl, Math, JSON, URL, Date, process: { env: {} } };
  const sitemapModule = await loadModule(
    "src/app/sitemap.js",
    {
      "@/lib/prisma": { prisma: { checkoutButton: { findMany: async () => [] } } },
      "@/lib/seo": await loadModule("src/lib/seo.js", {}, pure),
      "@/lib/site-lang": await loadModule("src/lib/site-lang.js", {}, pure),
      "@/lib/locales": await loadModule("src/lib/locales.js", {}, pure),
    },
    pure
  );
  const sitemap = (await sitemapModule.default()).map((entry) => new URL(entry.url).pathname);
  for (const slug of SLUGS) assert.ok(sitemap.includes(`/${slug}`), slug);
});

test("the pay page always shows a plain buyer notice with links to the terms and privacy policy", async () => {
  const page = await loadJsx("src/app/pay/[id]/page.js", {
    "next/image": { default: () => null },
    "@/lib/prisma": { prisma: { payLink: { findUnique: async () => ({ id: "pl_1", url: "https://checkout.stripe.com/c/pay/cs_1", expiresAt: new Date(Date.now() + 60_000), status: "PENDING", productName: "VIP", guildId: null, sellerId: null }) } } },
    "@/components/pay/PayShell": { default: ({ children }) => ({ type: "shell", props: { children } }), LockIcon: () => null, discordUrl: () => "", primaryLinkClass: "", secondaryLinkClass: "" },
    "@/components/pay/PayRedirect": { default: () => null },
  }, { process: { env: {} } });
  const nodes = await render(page.default({ params: query({ id: "pl_1" }) }));
  assert.match(texts(nodes), /You are buying from the seller/);
  assert.ok(hrefs(nodes).includes("/terms?lang=en"));
  assert.ok(hrefs(nodes).includes("/privacy?lang=en"));
  assert.equal(elements(nodes, "input").length, 0);
});
