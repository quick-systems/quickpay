import Image from "next/image";

import DocsShell from "@/components/docs/DocsShell";
import DashProvider from "@/components/i18n/DashProvider";
import { DOCS } from "@/content/docs";
import { DOCS_PL } from "@/content/docs-pl";
import { DOCS_UI, pickDocsLang } from "@/lib/docs-lang";
import { getBilingualLang } from "@/lib/i18n-server";
import { bilingualPath } from "@/lib/page-lang";
import { breadcrumbJsonLd, pageAlternates } from "@/lib/seo";
import JsonLd from "@/components/seo/JsonLd";

// English or Polish. /docs and /docs?lang=pl are the two addresses search engines index: the proxy sends visitors
// who read Polish from plain /docs to the Polish one, and /docs?lang=en is the English page for those who ask for it.
async function docsLang(searchParams) {
  const [query, visitor] = await Promise.all([searchParams, getBilingualLang()]);
  return pickDocsLang(query?.lang, visitor);
}

// The docs are one page per language: articles are sections at /docs#<slug>, and a fragment is never a separate
// address for search engines, so the two language addresses are the only ones with their own title and canonical.
export async function generateMetadata({ searchParams }) {
  const lang = await docsLang(searchParams);
  const { title, description } = DOCS_UI[lang];
  const alternates = pageAlternates("/docs", { lang });
  return {
    title,
    description,
    alternates,
    // The root's link preview, with this page's own title, description, address and language.
    openGraph: {
      type: "website",
      siteName: "quickpay",
      url: alternates.canonical,
      title: `${title} - quickpay`,
      description,
      locale: lang === "pl" ? "pl_PL" : "en_US",
      images: [{ url: "/logo.webp", width: 512, height: 512, alt: "quickpay" }],
    },
    twitter: { card: "summary", title: `${title} - quickpay`, description, images: ["/logo.webp"] },
  };
}

export default async function DocsPage({ searchParams }) {
  const lang = await docsLang(searchParams);
  // The provider also puts the cookie notice and the rest of the site's own words in the docs' language.
  const crumbs = [
    { name: "quickpay", path: "/" },
    { name: DOCS_UI[lang].title, path: bilingualPath("/docs", lang) },
  ];
  return (
    <DashProvider key={lang} lang={lang}>
      <JsonLd data={breadcrumbJsonLd(crumbs)} />
      <DocsShell
        lang={lang}
        ui={DOCS_UI[lang]}
        docs={lang === "pl" ? DOCS_PL : DOCS}
        name="quickpay"
        accent="#b66dff"
        homeHref="/"
        logo={<Image src="/logo.webp" width={28} height={28} alt="quickpay" />}
      />
    </DashProvider>
  );
}
