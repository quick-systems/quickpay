"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import SetupWizard from "@/components/dash/setup/SetupWizard";
import ProductFields, { blankProduct, productBody, productErrors } from "@/components/dash/setup/ProductFields";
import { DoneHeader, PreviewFrame, Section, send } from "@/components/dash/setup/parts";
import { CheckoutPreview } from "@/components/dash/setup/previews";
import { createLinkShop, publishPage } from "@/components/dash/setup/TipsSetup";
import { setupHref } from "@/lib/setup-links";
import { SharePanel } from "@/components/dash/ProductPageModal";
import { Field, Notice, inputClass } from "@/components/ui/controls";
import { buttonClass } from "@/components/ui/styles";
import { useT } from "@/components/i18n/I18nProvider";
import { DESCRIPTION_MAX, IMAGE_URL_MAX, SLUG_MAX, imageUrlInput, productPageUrl, slugInput, slugify, suggestSlug } from "@/lib/product-pages";
import { WEBSITE_NAME_MAX, websiteName } from "@/lib/website-name";

const NEW_SHOP = "new";

export default function ProductPageSetup({ places, ownerName, origin, stripeReady, defaultCurrency = "EUR", websiteId = null, onClose }) {
  const t = useT();
  const router = useRouter();
  const shops = [...places.websites].sort((a, b) => Number(b.linkOnly) - Number(a.linkOnly));
  const [shopId, setShopId] = useState(websiteId ?? shops[0]?.id ?? NEW_SHOP);
  const [shopName, setShopName] = useState(ownerName ?? "");
  const shop = shops.find((item) => item.id === shopId);
  const [product, setProduct] = useState(() => blankProduct(shop?.currency ?? defaultCurrency));
  const [description, setDescription] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [suffix] = useState(() => suggestSlug("x").slice(-5));
  const [slug, setSlug] = useState(null);
  const [created, setCreated] = useState({});

  const address = slug ?? `${slugify(product.name || "product")}-${suffix}`.slice(0, SLUG_MAX);
  const shopLabel = shopId === NEW_SHOP ? shopName : shop?.label;

  const shopErrors = {};
  if (shopId === NEW_SHOP) {
    const parsed = websiteName(shopName);
    if (parsed.error) shopErrors.shopName = t.api(parsed.error);
    else if (!parsed.value) shopErrors.shopName = t("Give your shop a name.");
  }
  const itemErrors = productErrors(t, product);
  const pageErrors = {
    slug: t.api(slugInput(address).error) || null,
    imageUrl: t.api(imageUrlInput(imageUrl).error) || null,
    description: description.length > DESCRIPTION_MAX ? t("At most {max} characters", { max: DESCRIPTION_MAX }) : null,
  };

  const submit = async () => {
    const state = { ...created };
    const keep = (patch) => {
      Object.assign(state, patch);
      setCreated({ ...state });
    };
    if (!state.websiteId) {
      if (shopId === NEW_SHOP) {
        const made = await createLinkShop(t, websiteName(shopName).value);
        if (made.error) return { error: made.error, step: "shop" };
        keep({ websiteId: made.website.id });
      } else keep({ websiteId: shopId });
    }
    if (!state.buttonId) {
      const { data, failed } = await send(`/api/websites/${encodeURIComponent(state.websiteId)}/buttons`, "POST", productBody(product));
      if (failed) return { error: t.api(data.message, "Could not create the product. Try again."), step: "product" };
      keep({ buttonId: data.button.id });
    }
    const published = await publishPage(state.buttonId, product.name, { description, imageUrl: imageUrl.trim() }, address);
    if (published.error) return { error: t.api(published.error?.message, "Could not publish the page. Try again."), step: "page" };
    keep({ slug: published.page.pageSlug });
    router.refresh();
    return null;
  };

  const preview = (
    <PreviewFrame label={t("Preview")} note={t("Roughly how the page looks. The real one uses the popup design of the shop.")}>
      <CheckoutPreview
        shop={shopLabel}
        name={product.name}
        currency={product.currency}
        price={product.pricing === "fixed" ? product.price : null}
        tip={product.pricing === "tip" ? product.tip : null}
        description={description}
        imageUrl={imageUrl.trim()}
      />
    </PreviewFrame>
  );

  const steps = [
    {
      id: "shop",
      label: t("Shop"),
      title: t("Which shop does the page belong to?"),
      hint: t("The page shows the shop's name and uses its popup design. Sales show up under the shop."),
      errors: shopErrors,
      content: (show) => (
        <>
          {shops.length > 0 && (
            <Field label={t("Shop")}>
              {({ id }) => (
                <select
                  id={id}
                  value={shopId}
                  onChange={(event) => {
                    setShopId(event.target.value);
                    const next = shops.find((item) => item.id === event.target.value);
                    if (next && !created.buttonId) setProduct((current) => ({ ...blankProduct(next.currency, current.name), pricing: current.pricing, locale: current.locale }));
                    if (!created.buttonId) setCreated({});
                  }}
                  className={`${inputClass} cursor-pointer [&>option]:bg-qp-surface`}
                >
                  {shops.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                  <option value={NEW_SHOP}>{t("A new shop")}</option>
                </select>
              )}
            </Field>
          )}
          {shopId === NEW_SHOP && (
            <Field label={t("Shop name")} error={show ? shopErrors.shopName : null} hint={t("Shown at the top of the page and in the checkout.")}>
              {({ id, invalid, describedBy }) => (
                <input
                  id={id}
                  value={shopName}
                  maxLength={WEBSITE_NAME_MAX}
                  autoComplete="off"
                  placeholder={t("My shop")}
                  aria-invalid={invalid || undefined}
                  aria-describedby={describedBy}
                  onChange={(event) => setShopName(event.target.value)}
                  className={inputClass}
                />
              )}
            </Field>
          )}
          {!stripeReady && (
            <Notice tone="warning" title={t("Stripe is not ready yet")}>
              {t("You can publish the page now. Buyers can pay once Stripe accepts payments for your account.")}
            </Notice>
          )}
        </>
      ),
    },
    {
      id: "product",
      label: t("Product"),
      title: t("What does the page sell?"),
      hint: t("One page sells one item, at a fixed price or pay what you want."),
      errors: itemErrors,
      content: (show) => <ProductFields idPrefix="setup-page" siteLocale={shop?.locale} product={product} onChange={setProduct} errors={show ? itemErrors : {}} />,
      preview,
    },
    {
      id: "page",
      label: t("Page"),
      title: t("Pick the address and add some detail"),
      hint: t("The page goes live as soon as you create it. You can switch it off any time."),
      errors: pageErrors,
      content: (show) => (
        <>
          <Field label={t("Address")} error={show ? pageErrors.slug : null} counter={`${address.length}/${SLUG_MAX}`}>
            {({ id, invalid, describedBy }) => (
              <div
                className={`flex min-w-0 items-center overflow-hidden rounded-qp-control border bg-white/5 transition-colors duration-200 focus-within:border-qp-accent/60 ${
                  invalid ? "border-red-500/50" : "border-qp-line hover:border-white/20"
                }`}
              >
                <span className="hidden shrink-0 pl-4 font-mono text-qp-hint text-qp-text-3 sm:block">{origin.replace(/^https?:\/\//, "")}/p/</span>
                <span className="shrink-0 pl-4 font-mono text-qp-hint text-qp-text-3 sm:hidden">/p/</span>
                <input
                  id={id}
                  value={address}
                  onChange={(event) => setSlug(event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, SLUG_MAX))}
                  aria-invalid={invalid || undefined}
                  aria-describedby={describedBy}
                  autoComplete="off"
                  spellCheck={false}
                  className="min-w-0 flex-1 bg-transparent py-2.5 pl-0.5 pr-4 font-mono text-sm font-medium text-qp-text outline-none"
                />
              </div>
            )}
          </Field>
          <Field label={t("Description")} optional error={show ? pageErrors.description : null} counter={`${description.length}/${DESCRIPTION_MAX}`}>
            {({ id, invalid, describedBy }) => (
              <textarea
                id={id}
                rows={4}
                value={description}
                onChange={(event) => setDescription(event.target.value.slice(0, DESCRIPTION_MAX))}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
                placeholder={t("What the buyer gets, how it is delivered, anything they should know.")}
                className={`${inputClass} resize-y leading-relaxed`}
              />
            )}
          </Field>
          <Field label={t("Image link")} optional error={show ? pageErrors.imageUrl : null} hint={t("An https image, shown on the page and in link previews. Square or 4:3 looks best.")}>
            {({ id, invalid, describedBy }) => (
              <input
                id={id}
                value={imageUrl}
                onChange={(event) => setImageUrl(event.target.value)}
                aria-invalid={invalid || undefined}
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
        </>
      ),
      preview,
    },
  ];

  const url = created.slug ? productPageUrl(origin, created.slug) : null;

  return (
    <SetupWizard
      title={t("Create a product page")}
      intro={t("A public page with its own link and QR code. Buyers pay on it with the same Stripe checkout, no website needed.")}
      docs={{ href: "/docs#product-pages", label: t("Product pages guide") }}
      steps={steps}
      dirty={Boolean(product.name.trim() || description.trim())}
      submitLabel={t("Publish the page")}
      onSubmit={submit}
      onClose={onClose}
      done={() => (
        <div className="flex flex-col gap-5">
          <DoneHeader title={t("Your page is live")}>{t("Share the link anywhere: Discord, social media, a stream panel, or print the QR code.")}</DoneHeader>
          {url && <SharePanel url={url} slug={created.slug} />}
          <Section label={t("Next")}>
            <div className="flex flex-wrap gap-2">
              <Link href={setupHref(`/dash/websites/${created.websiteId}`, "discount", { tab: "discounts" })} className={buttonClass("secondary", "sm")}>
                {t("Add a discount code")}
              </Link>
              <Link href={`/dash/websites/${created.websiteId}/popup`} className={buttonClass("secondary", "sm")}>
                {t("Change the page design")}
              </Link>
              <Link href={setupHref("/dash/affiliates", "affiliate")} className={buttonClass("secondary", "sm")}>
                {t("Invite an affiliate")}
              </Link>
            </div>
          </Section>
        </div>
      )}
    />
  );
}
