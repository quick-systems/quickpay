"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import LanguageField from "@/components/dash/LanguageField";
import Modal from "@/components/ui/Modal";
import { Badge, Button, CopyButton, Field, Switch, inputClass } from "@/components/ui/controls";
import { buttonClass, labelClass } from "@/components/ui/styles";
import { useToast } from "@/components/ToastContext";
import { DESCRIPTION_MAX, IMAGE_URL_MAX, SLUG_MAX, imageUrlInput, productPageUrl, slugInput, suggestSlug } from "@/lib/product-pages";
import { qrSvg } from "@/lib/qr";
import { useT } from "@/components/i18n/I18nProvider";

function downloadPng(svg, name) {
  const image = new Image();
  image.onload = () => {
    const size = 1024;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext("2d");
    context.imageSmoothingEnabled = false;
    context.drawImage(image, 0, 0, size, size);
    const link = document.createElement("a");
    link.download = `${name}-qr.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  };
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function SharePanel({ url, slug }) {
  const t = useT();
  const svg = useMemo(() => qrSvg(url, { margin: 2 }), [url]);
  return (
    <div className="flex flex-col gap-4 rounded-qp-control border border-qp-line bg-black/40 p-4 sm:flex-row sm:items-center">
      <div
        className="mx-auto h-36 w-36 shrink-0 overflow-hidden rounded-qp-small bg-white p-1 sm:mx-0"
        role="img"
        aria-label={t("QR code for {url}", { url })}
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <p className={labelClass}>{t("Share")}</p>
        <div className="flex min-w-0 items-center gap-1 rounded-qp-small border border-qp-line bg-white/5 py-1 pl-3 pr-1">
          <span className="min-w-0 flex-1 truncate font-mono text-qp-hint text-qp-text" title={url}>
            {url}
          </span>
          <CopyButton value={url} label={t("Copy the page link")} />
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={url} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary", "sm")}>
            {t("Open page")}
          </a>
          <button type="button" onClick={() => downloadPng(svg, slug)} className={buttonClass("secondary", "sm")}>
            {t("Download QR")}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function ProductPageModal({ button, base, siteLocale = "en", onClose }) {
  const t = useT();
  const router = useRouter();
  const { toast } = useToast();
  const [enabled, setEnabled] = useState(Boolean(button.pageEnabled));
  const [slug, setSlug] = useState(button.pageSlug ?? suggestSlug(button.name));
  const [description, setDescription] = useState(button.description ?? "");
  const [imageUrl, setImageUrl] = useState(button.imageUrl ?? "");
  const [locale, setLocale] = useState(button.locale ?? null);
  const [saved, setSaved] = useState({ enabled: Boolean(button.pageEnabled), slug: button.pageSlug });
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const errors = {
    slug: t.api(slugInput(slug).error) || null,
    imageUrl: t.api(imageUrlInput(imageUrl).error) || null,
    description: description.length > DESCRIPTION_MAX ? t("At most {max} characters", { max: DESCRIPTION_MAX }) : null,
  };
  const invalid = Boolean(errors.slug || errors.imageUrl || errors.description);
  const show = (key) => (submitted ? errors[key] : null);
  const liveUrl = saved.enabled && saved.slug ? productPageUrl(base, saved.slug) : null;

  const save = async (event) => {
    event?.preventDefault();
    setSubmitted(true);
    if (busy || invalid) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/buttons/${encodeURIComponent(button.id)}/page`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled, slug: slug.trim().toLowerCase(), description, imageUrl: imageUrl.trim(), locale }),
      });
      const body = await response.json().catch(() => ({ error: true }));
      if (body.error || !body.page) {
        setError(t.api(body.message, "Could not save the page. Try again."));
      } else {
        setSaved({ enabled: body.page.pageEnabled, slug: body.page.pageSlug });
        toast(body.page.pageEnabled ? t("Product page is live") : t("Product page saved"), body.page.pageEnabled ? t("Share the link or the QR code.") : t("It stays private until you switch it on."), { type: "success" });
        router.refresh();
      }
    } catch {
      setError(t("Could not reach quickpay. Check your connection and try again."));
    }
    setBusy(false);
  };

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      size="md"
      title={t("Product page")}
      description={t("A public page for {name} with the same checkout, for buyers who reach you by link instead of your site.", { name: button.name })}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            {t("Close")}
          </Button>
          <Button variant="primary" onClick={save} busy={busy} disabled={submitted && invalid}>
            {t("Save page")}
          </Button>
        </>
      }
    >
      <form onSubmit={save} noValidate className="flex flex-col gap-5">
        <div className="flex items-center justify-between gap-4 rounded-qp-control border border-qp-line bg-white/[0.03] px-4 py-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-qp-text">{t("Public page")}</p>
            <p className="mt-0.5 text-qp-hint text-qp-text-3">{enabled ? t("Anyone with the link can see it and buy.") : t("Off: the link shows a not found page.")}</p>
          </div>
          <div className="flex items-center gap-2">
            {saved.enabled && <Badge tone="success" dot>{t("page::Live")}</Badge>}
            <Switch on={enabled} onChange={setEnabled} label={t("Public page")} />
          </div>
        </div>

        {liveUrl && <SharePanel url={liveUrl} slug={saved.slug} />}

        <Field label={t("Address")} error={show("slug")} counter={`${slug.length}/${SLUG_MAX}`}>
          {({ id, invalid: bad, describedBy }) => (
            <div className={`flex min-w-0 items-center overflow-hidden rounded-qp-control border bg-white/5 transition-colors duration-200 focus-within:border-qp-accent/60 ${bad ? "border-red-500/50" : "border-qp-line hover:border-white/20"}`}>
              <span className="hidden shrink-0 pl-4 font-mono text-qp-hint text-qp-text-3 sm:block">{base.replace(/^https?:\/\//, "")}/p/</span>
              <span className="shrink-0 pl-4 font-mono text-qp-hint text-qp-text-3 sm:hidden">/p/</span>
              <input
                id={id}
                value={slug}
                onChange={(event) => setSlug(event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, SLUG_MAX))}
                aria-invalid={bad || undefined}
                aria-describedby={describedBy}
                autoComplete="off"
                spellCheck={false}
                className="min-w-0 flex-1 bg-transparent py-2.5 pl-0.5 pr-4 font-mono text-sm font-medium text-qp-text outline-none"
              />
            </div>
          )}
        </Field>

        <Field label={t("Description")} optional error={show("description")} counter={`${description.length}/${DESCRIPTION_MAX}`}>
          {({ id, invalid: bad, describedBy }) => (
            <textarea
              id={id}
              value={description}
              onChange={(event) => setDescription(event.target.value.slice(0, DESCRIPTION_MAX))}
              aria-invalid={bad || undefined}
              aria-describedby={describedBy}
              rows={5}
              placeholder={t("What the buyer gets, how it is delivered, anything they should know.")}
              className={`${inputClass} min-h-28 resize-y leading-relaxed`}
            />
          )}
        </Field>

        <Field label={t("Image link")} optional error={show("imageUrl")} hint={t("An https image, shown on the page and in link previews. Square or 4:3 looks best.")}>
          {({ id, invalid: bad, describedBy }) => (
            <input
              id={id}
              value={imageUrl}
              onChange={(event) => setImageUrl(event.target.value)}
              aria-invalid={bad || undefined}
              aria-describedby={describedBy}
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              maxLength={IMAGE_URL_MAX}
              placeholder="https://cdn.example.com/vip.png"
              className={inputClass}
            />
          )}
        </Field>

        <LanguageField
          value={locale}
          onChange={setLocale}
          siteLocale={siteLocale}
          disabled={busy}
          hint={t("The page, the popup and the Stripe checkout open in this language. Buyers can pick another one on the page.")}
        />

        {error && (
          <p role="alert" className="rounded-qp-control border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-300">
            {error}
          </p>
        )}

        <p className="text-qp-hint text-qp-text-3">{t("The page uses the popup design of this website: its colors, font, logo and shop name.")}</p>
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  );
}
