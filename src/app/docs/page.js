import Image from "next/image";

import DocsShell from "@/components/docs/DocsShell";
import { I18nProvider } from "@/components/i18n/I18nProvider";
import PolishProvider from "@/components/i18n/PolishProvider";
import { DOCS } from "@/content/docs";
import { DOCS_PL } from "@/content/docs-pl";
import { DOCS_UI, pickDocsLang } from "@/lib/docs-lang";
import { getLang } from "@/lib/i18n-server";
import { breadcrumbJsonLd } from "@/lib/seo";
import JsonLd from "@/components/seo/JsonLd";

// English or Polish: ?lang= wins, then the visitor's language. /docs?lang=en and /docs?lang=pl are the two
// addresses search engines index; plain /docs follows the visitor.
async function docsLang(searchParams) {
  const [query, visitor] = await Promise.all([searchParams, getLang()]);
  return pickDocsLang(query?.lang, visitor);
}

// The docs are one page per language: articles are sections at /docs#<slug>, and a fragment is never a separate
// address for search engines, so the two language addresses are the only ones with their own title and canonical.
export async function generateMetadata({ searchParams }) {
  const lang = await docsLang(searchParams);
  const { title, description } = DOCS_UI[lang];
  const canonical = `/docs?lang=${lang}`;
  return {
    title,
    description,
    alternates: {
      canonical,
      languages: { en: "/docs?lang=en", pl: "/docs?lang=pl", "x-default": "/docs" },
    },
    // The root's link preview, with this page's own title, description, address and language.
    openGraph: {
      type: "website",
      siteName: "quickpay",
      url: canonical,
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
  const Provider = lang === "pl" ? PolishProvider : I18nProvider;
  const crumbs = [
    { name: "quickpay", path: "/" },
    { name: DOCS_UI[lang].title, path: `/docs?lang=${lang}` },
  ];
  return (
    <Provider key={lang}>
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
    </Provider>
  );
}
