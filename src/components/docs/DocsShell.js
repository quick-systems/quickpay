"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

/**
 * A self-contained docs experience: searchable sidebar, article view, and an
 * on-page table of contents - no external docs framework. Content comes from a
 * flat DOCS array so the whole thing is data-driven.
 *
 * accent/name/home let the same shell serve quickshop and quickpay.
 */
function Block({ block, accent }) {
  switch (block.type) {
    case "steps":
      return (
        <ol className="mt-5 flex flex-col gap-3">
          {block.items.map((item, i) => (
            <li key={i} className="flex gap-3 text-sm font-medium leading-relaxed text-white/60">
              <span
                className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[11px] font-bold"
                style={{ background: `${accent}22`, color: accent }}
              >
                {i + 1}
              </span>
              {item}
            </li>
          ))}
        </ol>
      );
    case "code":
      return (
        <pre className="mt-5 overflow-x-auto rounded-xl border border-white/10 bg-black/50 p-4">
          <code className="font-mono text-sm text-white/80">{block.text}</code>
        </pre>
      );
    case "note":
      return (
        <div
          className="mt-5 rounded-xl border px-4 py-3 text-sm font-medium text-white/60"
          style={{ borderColor: `${accent}55`, background: `${accent}0f` }}
        >
          {block.text}
        </div>
      );
    default:
      return <p className="mt-5 text-sm font-medium leading-relaxed text-white/60">{block.text}</p>;
  }
}

export default function DocsShell({ docs, accent = "#a855f7", name = "docs", homeHref = "/", logo }) {
  const [activeSlug, setActiveSlug] = useState(docs[0]?.slug);
  const [query, setQuery] = useState("");
  const [navOpen, setNavOpen] = useState(false);

  const sections = useMemo(() => {
    const term = query.trim().toLowerCase();
    const match = (article) =>
      !term ||
      article.title.toLowerCase().includes(term) ||
      article.summary.toLowerCase().includes(term) ||
      article.blocks.some((b) => (b.text || b.items?.join(" ") || "").toLowerCase().includes(term));

    const grouped = new Map();
    for (const article of docs) {
      if (!match(article)) continue;
      if (!grouped.has(article.section)) grouped.set(article.section, []);
      grouped.get(article.section).push(article);
    }
    return [...grouped.entries()];
  }, [docs, query]);

  const active = docs.find((a) => a.slug === activeSlug) ?? docs[0];

  const NavContent = (
    <>
      <div className="relative">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search docs"
          className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-medium text-white outline-none transition-colors duration-200 placeholder:text-white/25"
          style={{ caretColor: accent }}
        />
      </div>

      <nav className="mt-6 flex flex-col gap-6">
        {sections.length === 0 && (
          <p className="text-sm font-medium text-white/30">No pages match &ldquo;{query}&rdquo;.</p>
        )}
        {sections.map(([section, articles]) => (
          <div key={section}>
            <p className="px-2 font-mono text-[10px] tracking-[0.25em] text-white/30">{section.toUpperCase()}</p>
            <div className="mt-2 flex flex-col gap-0.5">
              {articles.map((article) => {
                const on = article.slug === active?.slug;
                return (
                  <button
                    key={article.slug}
                    onClick={() => { setActiveSlug(article.slug); setNavOpen(false); }}
                    className={`rounded-lg px-3 py-2 text-left text-sm font-semibold transition-colors duration-150 ${
                      on ? "text-white" : "text-white/50 hover:bg-white/5 hover:text-white"
                    }`}
                    style={on ? { background: `${accent}1f` } : undefined}
                  >
                    {article.title}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
    </>
  );

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-black/70 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-6 py-4">
          <Link href={homeHref} className="flex items-center gap-3">
            {logo}
            <span className="font-mono text-sm font-bold tracking-[0.2em] text-white">
              {name}<span style={{ color: accent }}>/docs</span>
            </span>
          </Link>

          <button
            onClick={() => setNavOpen((v) => !v)}
            className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm font-bold text-white/70 lg:hidden"
          >
            {navOpen ? "Close" : "Menu"}
          </button>

          <Link
            href={homeHref}
            className="hidden rounded-lg border border-white/10 bg-white/5 px-4 py-2 text-sm font-bold text-white/70 transition-colors duration-200 hover:text-white lg:inline"
          >
            Back to site
          </Link>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-6xl gap-10 px-6">
        {/* Sidebar - drawer on mobile, sticky column on desktop */}
        <aside
          className={`${
            navOpen ? "block" : "hidden"
          } fixed inset-x-0 top-[65px] z-20 max-h-[70vh] overflow-y-auto border-b border-white/10 bg-black px-6 py-6 lg:sticky lg:top-[65px] lg:block lg:max-h-[calc(100vh-65px)] lg:w-64 lg:shrink-0 lg:border-0 lg:px-0 lg:py-10`}
        >
          {NavContent}
        </aside>

        <main className="min-w-0 flex-1 py-10 lg:py-14">
          {active && (
            <article className="max-w-2xl">
              <p className="font-mono text-xs tracking-[0.3em]" style={{ color: accent }}>
                {active.section.toUpperCase()}
              </p>
              <h1 className="mt-3 text-4xl font-black text-white">{active.title}</h1>
              <p className="mt-3 text-base font-medium text-white/50">{active.summary}</p>

              <div className="mt-8">
                {active.blocks.map((block, i) => (
                  <Block key={i} block={block} accent={accent} />
                ))}
              </div>

              <DocsPager docs={docs} active={active} onGo={setActiveSlug} accent={accent} />
            </article>
          )}

          <footer className="mt-16 border-t border-white/10 pt-8">
            <p className="text-sm font-medium text-white/40">
              Copyright &copy; 2024-{new Date().getFullYear()}{" "}
              <a href="https://kotelek.dev" target="_blank" rel="noreferrer" className="font-bold hover:text-white" style={{ color: accent }}>
                xKotelek
              </a>
            </p>
          </footer>
        </main>
      </div>
    </div>
  );
}

function DocsPager({ docs, active, onGo, accent }) {
  const index = docs.findIndex((a) => a.slug === active.slug);
  const prev = docs[index - 1];
  const next = docs[index + 1];

  return (
    <div className="mt-14 grid grid-cols-1 gap-3 border-t border-white/10 pt-8 sm:grid-cols-2">
      {prev ? (
        <button
          onClick={() => onGo(prev.slug)}
          className="rounded-xl border border-white/10 bg-white/5 p-4 text-left transition-colors duration-200 hover:border-white/25"
        >
          <span className="text-xs font-medium text-white/30">Previous</span>
          <span className="mt-1 block font-bold text-white">{prev.title}</span>
        </button>
      ) : (
        <span />
      )}
      {next && (
        <button
          onClick={() => onGo(next.slug)}
          className="rounded-xl border border-white/10 bg-white/5 p-4 text-right transition-colors duration-200 hover:border-white/25 sm:col-start-2"
          style={{ borderColor: `${accent}33` }}
        >
          <span className="text-xs font-medium text-white/30">Next</span>
          <span className="mt-1 block font-bold text-white">{next.title}</span>
        </button>
      )}
    </div>
  );
}
