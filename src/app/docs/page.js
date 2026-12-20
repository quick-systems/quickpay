import Image from "next/image";

import DocsShell from "@/components/docs/DocsShell";
import { I18nProvider } from "@/components/i18n/I18nProvider";
import PolishProvider from "@/components/i18n/PolishProvider";
import { DOCS } from "@/content/docs";
import { DOCS_PL } from "@/content/docs-pl";
import { DOCS_UI, pickDocsLang } from "@/lib/docs-lang";
import { getLang } from "@/lib/i18n-server";

// English or Polish: ?lang= wins, then the visitor's language. /docs?lang=en and /docs?lang=pl are the two
// addresses search engines index; plain /docs follows the visitor.
async function docsLang(searchParams) {
  const [query, visitor] = await Promise.all([searchParams, getLang()]);
  return pickDocsLang(query?.lang, visitor);
}

export async function generateMetadata({ searchParams }) {
  const lang = await docsLang(searchParams);
  return {
    title: DOCS_UI[lang].title,
    description: DOCS_UI[lang].description,
    alternates: {
      canonical: `/docs?lang=${lang}`,
      languages: { en: "/docs?lang=en", pl: "/docs?lang=pl", "x-default": "/docs" },
    },
  };
}

export default async function DocsPage({ searchParams }) {
  const lang = await docsLang(searchParams);
  // The provider also puts the cookie notice and the rest of the site's own words in the docs' language.
  const Provider = lang === "pl" ? PolishProvider : I18nProvider;
  return (
    <Provider key={lang}>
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
