"use client";

import { Fragment } from "react";

import { useT } from "@/components/i18n/I18nProvider";

const hex = (value) => `#${Number(value).toString(16).padStart(6, "0")}`;

function inline(text, keyPrefix, t) {
  const parts = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\)|<t:\d{1,12}:[a-zA-Z]>)/g;
  let last = 0;
  let match;
  let index = 0;
  while ((match = pattern.exec(text))) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    const token = match[0];
    const key = `${keyPrefix}-${index++}`;
    if (token.startsWith("**")) parts.push(<strong key={key} className="font-semibold text-qp-text">{token.slice(2, -2)}</strong>);
    else if (token.startsWith("`")) parts.push(<code key={key} className="rounded bg-[#1e1f22] px-1 py-px font-mono text-[0.85em]">{token.slice(1, -1)}</code>);
    else if (token.startsWith("<t:")) {
      const seconds = Number(token.slice(3, token.indexOf(":", 3)));
      parts.push(
        <span key={key} className="rounded bg-white/[0.06] px-1">
          {t.date(seconds * 1000, { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" })}
        </span>
      );
    } else {
      const label = token.slice(1, token.indexOf("]("));
      parts.push(
        <span key={key} className="text-[#00a8fc] hover:underline">
          {label}
        </span>
      );
    }
    last = match.index + token.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

function Markdown({ text }) {
  const t = useT();
  const lines = String(text).split("\n");
  const out = [];
  let code = null;
  lines.forEach((line, index) => {
    if (line.startsWith("```")) {
      if (code === null) code = [];
      else {
        out.push(
          <pre key={`code-${index}`} className="my-1 whitespace-pre-wrap rounded-md border border-[#1e1f22] bg-[#2b2d31] p-2 font-mono text-qp-hint text-[#dbdee1]">
            {code.join("\n")}
          </pre>
        );
        code = null;
      }
      return;
    }
    if (code !== null) {
      code.push(line);
      return;
    }
    const key = `line-${index}`;
    if (line.startsWith("## ")) out.push(<p key={key} className="text-[20px] font-semibold leading-tight text-qp-text">{inline(line.slice(3), key, t)}</p>);
    else if (line.startsWith("### ")) out.push(<p key={key} className="text-[16px] font-semibold leading-snug text-qp-text">{inline(line.slice(4), key, t)}</p>);
    else if (line.startsWith("-# ")) out.push(<p key={key} className="text-xs leading-snug text-[#949ba4]">{inline(line.slice(3), key, t)}</p>);
    else if (line.trim() === "") out.push(<div key={key} className="h-2" />);
    else out.push(<p key={key} className="leading-[1.375rem]">{inline(line, key, t)}</p>);
  });
  return <div className="flex flex-col gap-0.5 break-words text-[15px] text-[#dbdee1]">{out}</div>;
}

function Picture({ url, label, className }) {
  return <div role="img" aria-label={label} className={`bg-[#1e1f22] bg-cover bg-center ${className}`} style={{ backgroundImage: `url(${JSON.stringify(url)})` }} />;
}

function LinkButton({ label, emoji }) {
  return (
    <span className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[3px] bg-[#4e5058] px-4 text-sm font-medium text-qp-text">
      {emoji ? <span aria-hidden="true">{emoji}</span> : null}
      {label}
      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 opacity-80" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

export function DiscordMessage({ rendered, ephemeral = true, botName = "quickpay" }) {
  const t = useT();
  return (
    <div className="flex gap-4 px-4 py-2 font-[system-ui,sans-serif] hover:bg-black/[0.06]">
      <span className="mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-full bg-qp-accent-strong text-sm font-semibold text-white" aria-hidden="true">
        Q
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-[15px]">
          <span className="font-medium text-qp-text">{botName}</span>
          <span className="rounded-[3px] bg-[#5865f2] px-1 text-xs font-semibold leading-4 text-qp-text">APP</span>
          <span className="text-qp-hint text-[#949ba4]">{t("Today at {time}", { time: "21:30" })}</span>
        </p>
        <div className="mt-1 max-w-[520px] overflow-hidden rounded-qp-small border border-[#3f4147] bg-[#2b2d31] p-4" style={{ borderLeft: `4px solid ${hex(rendered.color)}` }}>
          <div className="flex flex-col gap-2">
            {rendered.blocks.map((block, index) => (
              <Fragment key={index}>
                {block.type === "text" ? <Markdown text={block.text} /> : null}
                {block.type === "divider" ? <hr className="my-1 border-[#3f4147]" /> : null}
                {block.type === "gap" ? <div className="h-1" /> : null}
                {block.type === "banner" ? <Picture url={block.url} label={t("Banner image")} className="h-40 w-full rounded-qp-small" /> : null}
                {block.type === "section" ? (
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <Markdown text={block.text} />
                    </div>
                    <Picture url={block.thumbnail} label={t("Thumbnail")} className="h-[84px] w-[84px] shrink-0 rounded-qp-small" />
                  </div>
                ) : null}
                {block.type === "link" ? (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <Markdown text={block.text} />
                    </div>
                    <LinkButton label={block.label} emoji={block.emoji} />
                  </div>
                ) : null}
                {block.type === "select" ? (
                  <div className="flex h-10 items-center justify-between rounded-[4px] border border-[#1e1f22] bg-[#1e1f22] px-3 text-[15px] text-[#949ba4]">
                    <span className="truncate">{block.placeholder}</span>
                    <span aria-hidden="true">▾</span>
                  </div>
                ) : null}
              </Fragment>
            ))}
          </div>
        </div>
        {ephemeral ? (
          <p className="mt-1 flex items-center gap-1 text-qp-hint text-[#949ba4]">
            <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M1.5 10s3-6 8.5-6 8.5 6 8.5 6-3 6-8.5 6-8.5-6-8.5-6z" />
              <circle cx="10" cy="10" r="2.5" />
            </svg>
            {t("Only you can see this")}
          </p>
        ) : null}
      </div>
    </div>
  );
}
