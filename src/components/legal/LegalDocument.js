import Image from "next/image";
import Link from "next/link";

import { DOCUMENT_IDS, LANGUAGES, OWNER_MARKER, UI, documentTitle } from "@/content/legal-v2";
import { legalPath } from "@/lib/legal-flag";
import CookieSettingsButton from "@/components/legal/CookieSettingsButton";

const withLang = (path, lang) => `${path}?lang=${lang}`;

function Paragraph({ text }) {
  if (text.includes(OWNER_MARKER)) {
    return (
      <p className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm font-medium leading-relaxed text-amber-100/90">
        {text}
      </p>
    );
  }
  return <p className="border-l border-white/10 pl-5 text-sm font-medium leading-relaxed text-white/60">{text}</p>;
}

function Body({ items }) {
  return items.map((item, index) =>
    Array.isArray(item) ? (
      <ul key={index} className="ml-5 flex list-disc flex-col gap-2 pl-5 text-sm font-medium leading-relaxed text-white/60">
        {item.map((entry, row) => (
          <li key={row}>{entry}</li>
        ))}
      </ul>
    ) : (
      <Paragraph key={index} text={item} />
    )
  );
}

export default function LegalDocument({ doc, published, preview = false, cookieVersion }) {
  const ui = UI[doc.lang];
  const here = legalPath(doc.id, published && !preview);
  const draft = doc.status === "DRAFT";

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-50 border-b border-white/10 bg-[#090013]/85 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between px-6 py-5">
          <Link href="/" className="flex items-center gap-3">
            <Image src="/logo.webp" width={32} height={32} alt="quickpay logo" />
            <span className="font-mono text-sm font-bold tracking-[0.2em] text-white">
              quick<span className="text-[#b66dff]">pay</span>
            </span>
          </Link>
          <nav aria-label={ui.language} className="flex items-center gap-2">
            {LANGUAGES.map((lang) => (
              <Link
                key={lang}
                href={withLang(here, lang)}
                aria-current={lang === doc.lang ? "page" : undefined}
                className={`rounded-xl border px-3 py-1.5 font-mono text-xs font-bold uppercase duration-200 ${
                  lang === doc.lang
                    ? "border-[#b66dff]/60 bg-[#611aa8]/30 text-white"
                    : "border-white/10 bg-[#0d0a12] text-white/60 hover:text-white"
                }`}
              >
                {lang}
              </Link>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-6 py-16">
        {(draft || preview) && (
          <p
            role="note"
            className="mb-10 rounded-2xl border border-amber-400/40 bg-amber-400/10 px-5 py-4 text-sm font-bold leading-relaxed text-amber-100"
          >
            {ui.draft}
          </p>
        )}

        <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">{doc.status}</p>
        <h1 className="mt-4 text-4xl font-black text-white">{doc.title}</h1>
        <p className="mt-3 text-base font-medium text-white/50">{doc.summary}</p>
        <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-2 font-mono text-xs text-white/50">
          <div className="flex gap-2">
            <dt>{ui.version}:</dt>
            <dd className="text-white/80">{doc.version}</dd>
          </div>
          <div className="flex gap-2">
            <dt>{ui.date}:</dt>
            <dd className="text-white/80">{doc.date}</dd>
          </div>
          <div className="flex gap-2">
            <dt>{ui.status}:</dt>
            <dd className="text-white/80">{doc.status}</dd>
          </div>
        </dl>

        <nav aria-label={ui.contents} className="mt-10 rounded-2xl border border-white/10 bg-[#0d0a12] p-5">
          <p className="font-mono text-xs tracking-[0.2em] text-white/40">{ui.contents}</p>
          <ol className="mt-3 flex flex-col gap-1.5 text-sm font-medium">
            {doc.sections.map((section) => (
              <li key={section.id}>
                <a href={`#${section.id}`} className="text-white/60 duration-200 hover:text-white">
                  {section.heading}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="mt-12 flex flex-col gap-10">
          {doc.sections.map((section) => (
            <section key={section.id} id={section.id} className="flex scroll-mt-24 flex-col gap-4">
              <h2 className="text-xl font-bold text-white">{section.heading}</h2>
              <Body items={section.body} />
            </section>
          ))}
        </div>

        {doc.id === "cookies" && cookieVersion && (
          <div className="mt-10">
            <CookieSettingsButton lang={doc.lang} />
          </div>
        )}

        <nav aria-label={ui.documents} className="mt-16 flex flex-wrap gap-3 border-t border-white/10 pt-8">
          {DOCUMENT_IDS.map((id) => (
            <Link
              key={id}
              href={withLang(legalPath(id, published && !preview), doc.lang)}
              aria-current={id === doc.id ? "page" : undefined}
              className={`rounded-xl px-4 py-2 text-sm font-bold duration-200 ${
                id === doc.id ? "bg-white/5 text-white" : "text-white/40 hover:text-white"
              }`}
            >
              {documentTitle(id, doc.lang)}
            </Link>
          ))}
        </nav>
      </main>
    </div>
  );
}
