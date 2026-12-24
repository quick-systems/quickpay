"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import SetupWizard from "@/components/dash/setup/SetupWizard";
import { ChoiceCards, CopyRow, DoneHeader, PreviewFrame, Section, send } from "@/components/dash/setup/parts";
import { CheckoutPreview, DiscordPreview, GoalBarPreview, readAmount } from "@/components/dash/setup/previews";
import TipPricing, { tipFormErrors, tipFormFrom, tipPayload } from "@/components/dash/TipPricing";
import LanguageField, { GoalLanguageField } from "@/components/dash/LanguageField";
import OverlayPreview from "@/components/dash/tips/OverlayPreview";
import { SharePanel } from "@/components/dash/ProductPageModal";
import { Button, Field, Notice, Switch, inputClass } from "@/components/ui/controls";
import { useToast } from "@/components/ToastContext";
import { useT } from "@/components/i18n/I18nProvider";
import { CURRENCY_CODES, ZERO_DECIMAL } from "@/lib/currencies";
import { buttonName } from "@/lib/button-input";
import { legalFetch } from "@/lib/legal-client";
import { productPageUrl, suggestSlug } from "@/lib/product-pages";
import { WEBSITE_NAME_MAX, websiteName } from "@/lib/website-name";

const TITLE_MAX = 80;
const NEW_SHOP = "new";

export function goalErrors(t, goal, currency) {
  const errors = {};
  if (!goal.title.trim()) errors.title = t("Give the goal a title.");
  const target = readAmount(goal.target);
  if (!Number.isFinite(target) || target <= 0) errors.target = t("Set a target above zero.");
  else if (ZERO_DECIMAL.has(currency) && !Number.isInteger(target)) errors.target = t("Use a whole number for {currency}.", { currency });
  if (goal.deadline && new Date(`${goal.deadline}T23:59:59Z`) < new Date()) errors.deadline = t("Pick a day from today on.");
  return errors;
}

export const defaultTarget = (currency) => (ZERO_DECIMAL.has(currency) ? "50000" : "500");

export function GoalFields({ goal, currency, onChange, onCurrency, errors = {} }) {
  const t = useT();
  const set = (patch) => onChange({ ...goal, ...patch });
  return (
    <div className="flex flex-col gap-4">
      <Field label={t("Title")} error={errors.title} counter={`${goal.title.length}/${TITLE_MAX}`}>
        {({ id, invalid, describedBy }) => (
          <input
            id={id}
            value={goal.title}
            maxLength={TITLE_MAX}
            autoComplete="off"
            placeholder={t("New microphone")}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
            onChange={(event) => set({ title: event.target.value })}
            className={inputClass}
          />
        )}
      </Field>
      <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
        <Field label={t("Target")} error={errors.target}>
          {({ id, invalid, describedBy }) => (
            <input
              id={id}
              value={goal.target}
              inputMode="decimal"
              autoComplete="off"
              aria-invalid={invalid || undefined}
              aria-describedby={describedBy}
              onChange={(event) => set({ target: event.target.value })}
              className={`${inputClass} tabular-nums`}
            />
          )}
        </Field>
        <Field label={t("Currency")}>
          {({ id }) =>
            onCurrency ? (
              <select id={id} value={currency} onChange={(event) => onCurrency(event.target.value)} className={`${inputClass} cursor-pointer [&>option]:bg-qp-surface`}>
                {CURRENCY_CODES.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
            ) : (
              <input id={id} value={currency} readOnly className={`${inputClass} text-qp-text-2`} />
            )
          }
        </Field>
      </div>
      <Field label={t("End date")} optional error={errors.deadline} hint={t("The goal stops counting after this day (UTC). Leave it empty to keep it open.")}>
        {({ id, invalid, describedBy }) => (
          <input
            id={id}
            type="date"
            value={goal.deadline}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
            onChange={(event) => set({ deadline: event.target.value })}
            className={`${inputClass} [color-scheme:dark]`}
          />
        )}
      </Field>
      <GoalLanguageField value={goal.locale} onChange={(locale) => set({ locale })} />
    </div>
  );
}

export function StreamLinks({ origin, alertToken, currency, goal }) {
  const t = useT();
  const { toast } = useToast();
  const [testing, setTesting] = useState(false);
  const alertUrl = `${origin}/overlay/alerts/${alertToken}`;
  const preview = `/overlay/alerts/${alertToken}?${new URLSearchParams({ preview: "1", currency })}`;

  const test = async () => {
    setTesting(true);
    try {
      const { failed, data } = await send("/api/tips/settings", "POST", { action: "test" });
      if (failed) throw new Error(t.api(data.message, "Something went wrong. Try again."));
      toast(t("Test alert sent"), t("It plays in your OBS browser source within a few seconds."), { type: "success" });
    } catch (error) {
      toast(t("Could not send a test alert"), error.message, { type: "error" });
    }
    setTesting(false);
  };

  return (
    <Section label={t("On stream")}>
      <CopyRow
        label={t("Tip alert, OBS browser source")}
        value={alertUrl}
        copyLabel={t("Copy the alert link")}
        hint={t("Secret link. In OBS add a Browser source, paste it as the URL and set 800 x 400.")}
      />
      <OverlayPreview src={preview} width={800} height={400} title={t("Preview of the tip alert")} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-qp-hint text-qp-text-3">{t("A sample tip on loop. Real alerts play only when someone tips.")}</p>
        <Button size="sm" onClick={test} busy={testing}>
          {t("Send test alert")}
        </Button>
      </div>
      {goal && (
        <>
          <CopyRow
            label={t("Goal bar, OBS browser source")}
            value={`${origin}/overlay/goal/${goal.overlayToken}`}
            copyLabel={t("Copy the goal bar link")}
            hint={t("Add it as a second Browser source, 1200 x 160.")}
          />
          <OverlayPreview src={`/overlay/goal/${goal.overlayToken}`} width={1200} height={160} title={t("Preview of the {title} goal bar", { title: goal.title })} />
        </>
      )}
    </Section>
  );
}

export function websiteSnippet(origin, websiteId, buttonId) {
  return `<quickpay-checkout-button
  website-id="${websiteId}"
  checkout-button-id="${buttonId}"
></quickpay-checkout-button>
<script src="${origin}/quickpay.v1.js"></script>`;
}

// Publishes a product page, trying a second address if the first is taken.
export async function publishPage(buttonId, name, extra = {}, slug = null) {
  let last = null;
  for (const candidate of slug ? [slug] : [suggestSlug(name), suggestSlug(name)]) {
    const { data, failed } = await send(`/api/buttons/${encodeURIComponent(buttonId)}/page`, "PATCH", { enabled: true, slug: candidate, ...extra });
    if (!failed && data.page) return { page: data.page };
    last = data;
    if (!/taken/i.test(String(data?.message ?? ""))) break;
  }
  return { error: last };
}

export async function createLinkShop(t, name) {
  const response = await legalFetch("/api/websites", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ linkOnly: true, name }),
  });
  const data = await response.json().catch(() => ({ error: true }));
  if (data.error || !data.website) {
    return {
      error:
        response.status === 409 && data?.code === "legal_acceptance_required"
          ? t("Accept the seller terms to add a shop.")
          : t.api(data.message, "Could not add the shop. Try again."),
    };
  }
  return { website: data.website };
}

export default function TipsSetup({ places, ownerName, alertToken, origin, stripeReady, tipProducts = [], defaultCurrency = "EUR", onClose }) {
  const t = useT();
  const router = useRouter();
  const sites = places.websites.filter((site) => !site.linkOnly);
  const shops = places.websites.filter((site) => site.linkOnly);
  const guilds = places.guilds;
  const firstPlace = sites.length ? "website" : guilds.length ? "discord" : "page";

  const [place, setPlace] = useState(firstPlace);
  const [websiteId, setWebsiteId] = useState(sites[0]?.id ?? "");
  const [guildId, setGuildId] = useState(guilds[0]?.id ?? "");
  const [shopId, setShopId] = useState(shops[0]?.id ?? NEW_SHOP);
  const [shopName, setShopName] = useState(ownerName ?? "");
  const currencyOf = (kind, id) =>
    (kind === "discord" ? guilds.find((guild) => guild.id === id)?.currency : places.websites.find((site) => site.id === id)?.currency) ?? defaultCurrency;
  const [currency, setCurrencyState] = useState(() => currencyOf(firstPlace, firstPlace === "discord" ? guilds[0]?.id : firstPlace === "website" ? sites[0]?.id : shops[0]?.id));
  const [name, setName] = useState(t("Support the stream"));
  const [tip, setTip] = useState(() => tipFormFrom(null, currency));
  const [locale, setLocale] = useState(null);
  const [thanks, setThanks] = useState(t("Thank you for the support!"));
  const [goalOn, setGoalOn] = useState(true);
  const [goal, setGoal] = useState({ title: "", target: defaultTarget(currency), deadline: "" });
  const [linkOthers, setLinkOthers] = useState(true);
  const [created, setCreated] = useState({});
  const [touched, setTouched] = useState(false);

  const setCurrency = (next) => {
    if (ZERO_DECIMAL.has(next) !== ZERO_DECIMAL.has(currency)) {
      setTip(tipFormFrom(null, next));
      setGoal((current) => ({ ...current, target: defaultTarget(next) }));
    }
    setCurrencyState(next);
  };

  const choosePlace = (kind, id) => {
    setTouched(true);
    setPlace(kind);
    setCreated((current) => (current.buttonId || current.productId ? current : {}));
    const next = currencyOf(kind, id ?? (kind === "discord" ? guildId : kind === "website" ? websiteId : shopId));
    if (!created.productId && !created.buttonId) setCurrency(next);
  };

  const others = tipProducts.filter((product) => product.currency === currency);
  const placeErrors = {};
  if (place === "website" && !websiteId) placeErrors.website = t("Pick a website.");
  if (place === "discord" && !guildId) placeErrors.guild = t("Pick a server.");
  if (place === "page" && shopId === NEW_SHOP) {
    const parsed = websiteName(shopName);
    if (parsed.error) placeErrors.shopName = t.api(parsed.error);
    else if (!parsed.value) placeErrors.shopName = t("Give your shop a name.");
  }
  const amountErrors = { name: t.api(buttonName(name).error) || null, ...tipFormErrors(tip, currency, t) };
  const goalStepErrors = goalOn ? goalErrors(t, goal, currency) : {};

  const placeLabel =
    place === "discord"
      ? guilds.find((guild) => guild.id === guildId)?.name
      : place === "website"
        ? sites.find((site) => site.id === websiteId)?.label
        : shopId === NEW_SHOP
          ? shopName
          : shops.find((shop) => shop.id === shopId)?.label;

  const submit = async () => {
    const state = { ...created };
    const keep = (patch) => {
      Object.assign(state, patch);
      setCreated({ ...state });
    };

    if (place === "discord") {
      if (!state.productId) {
        const { data, failed } = await send(`/api/guilds/${encodeURIComponent(guildId)}/products`, "POST", {
          name: name.trim(),
          currency,
          tip: tipPayload(tip),
          deliveryMessage: thanks.trim() || null,
          active: true,
        });
        if (failed) return { error: t.api(data.message, "Could not create the tip product. Try again."), step: "amounts" };
        keep({ productId: data.product.id });
      }
    } else {
      if (!state.websiteId) {
        if (place === "page" && shopId === NEW_SHOP) {
          const shop = await createLinkShop(t, websiteName(shopName).value);
          if (shop.error) return { error: shop.error, step: "place" };
          keep({ websiteId: shop.website.id });
        } else keep({ websiteId: place === "page" ? shopId : websiteId });
      }
      if (!state.buttonId) {
        const { data, failed } = await send(`/api/websites/${encodeURIComponent(state.websiteId)}/buttons`, "POST", { name: name.trim(), currency, tip: tipPayload(tip), locale });
        if (failed) return { error: t.api(data.message, "Could not create the tip product. Try again."), step: "amounts" };
        keep({ buttonId: data.button.id });
      }
      if (place === "page" && !state.pageSlug) {
        const published = await publishPage(state.buttonId, name.trim());
        if (published.error) return { error: t.api(published.error?.message, "Could not publish the page. Try again.") };
        keep({ pageSlug: published.page.pageSlug });
      }
    }

    if (goalOn && !state.goal) {
      const linked = linkOthers ? others : [];
      const { data, failed } = await send("/api/goals", "POST", {
        title: goal.title.trim(),
        targetAmount: goal.target,
        currency,
        deadline: goal.deadline || null,
        locale: goal.locale ?? null,
        buttonIds: [...(state.buttonId ? [state.buttonId] : []), ...linked.filter((item) => item.kind === "website").map((item) => item.id)],
        guildProductIds: [...(state.productId ? [state.productId] : []), ...linked.filter((item) => item.kind === "discord").map((item) => item.id)],
      });
      if (failed) return { error: t.api(data.message, "Could not save the goal. Try again."), step: "goal" };
      keep({ goal: data.goal });
    }
    router.refresh();
    return null;
  };

  const placeOptions = [
    {
      value: "website",
      title: t("On my website"),
      text: sites.length ? t("A tip button you paste into your page.") : t("Add a website first."),
      disabled: sites.length === 0,
    },
    {
      value: "discord",
      title: t("In my Discord server"),
      text: guilds.length ? t("Members tip with /buy and the bot thanks them.") : t("Add the bot to a server first."),
      disabled: guilds.length === 0,
    },
    { value: "page", title: t("On a tip page"), text: t("A page on quickpay with its own link and QR code. No website needed.") },
  ];

  const steps = [
    {
      id: "place",
      label: t("Where"),
      title: t("Where should supporters tip?"),
      hint: t("You can add more places later. Every tip counts towards your goals and shows on your overlay."),
      errors: placeErrors,
      content: (show) => (
        <>
          <ChoiceCards label={t("Where supporters tip")} value={place} options={placeOptions} onChange={(kind) => choosePlace(kind)} />
          {place === "website" && sites.length > 0 && (
            <Field label={t("Website")} error={show ? placeErrors.website : null}>
              {({ id }) => (
                <select
                  id={id}
                  value={websiteId}
                  onChange={(event) => {
                    setWebsiteId(event.target.value);
                    choosePlace("website", event.target.value);
                  }}
                  className={`${inputClass} cursor-pointer [&>option]:bg-qp-surface`}
                >
                  {sites.map((site) => (
                    <option key={site.id} value={site.id}>
                      {site.label}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}
          {place === "discord" && guilds.length > 0 && (
            <Field label={t("Server")} error={show ? placeErrors.guild : null}>
              {({ id }) => (
                <select
                  id={id}
                  value={guildId}
                  onChange={(event) => {
                    setGuildId(event.target.value);
                    choosePlace("discord", event.target.value);
                  }}
                  className={`${inputClass} cursor-pointer [&>option]:bg-qp-surface`}
                >
                  {guilds.map((guild) => (
                    <option key={guild.id} value={guild.id}>
                      {guild.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}
          {place === "page" && (
            <>
              {shops.length > 0 && (
                <Field label={t("Shop")}>
                  {({ id }) => (
                    <select
                      id={id}
                      value={shopId}
                      onChange={(event) => {
                        setShopId(event.target.value);
                        choosePlace("page", event.target.value);
                      }}
                      className={`${inputClass} cursor-pointer [&>option]:bg-qp-surface`}
                    >
                      {shops.map((shop) => (
                        <option key={shop.id} value={shop.id}>
                          {shop.label}
                        </option>
                      ))}
                      <option value={NEW_SHOP}>{t("A new shop")}</option>
                    </select>
                  )}
                </Field>
              )}
              {shopId === NEW_SHOP && (
                <Field label={t("Shop name")} error={show ? placeErrors.shopName : null} hint={t("Shown at the top of the page and in the checkout.")}>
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
            </>
          )}
          {!stripeReady && (
            <Notice tone="warning" title={t("Stripe is not ready yet")}>
              {t("You can set everything up now. Tips start working once Stripe accepts payments for your account.")}
            </Notice>
          )}
        </>
      ),
    },
    {
      id: "amounts",
      label: t("Amounts"),
      title: t("How much can supporters give?"),
      hint: t("They pick a quick amount or type their own within your range, and can add a name and a short public message."),
      errors: amountErrors,
      content: (show) => (
        <>
          <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
            <Field label={t("Name")} error={show ? amountErrors.name : null}>
              {({ id, invalid, describedBy }) => (
                <input
                  id={id}
                  value={name}
                  maxLength={80}
                  autoComplete="off"
                  aria-invalid={invalid || undefined}
                  aria-describedby={describedBy}
                  onChange={(event) => setName(event.target.value)}
                  className={inputClass}
                />
              )}
            </Field>
            <Field label={t("Currency")}>
              {({ id }) => (
                <select id={id} value={currency} onChange={(event) => setCurrency(event.target.value)} className={`${inputClass} cursor-pointer [&>option]:bg-qp-surface`}>
                  {CURRENCY_CODES.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </div>
          <TipPricing idPrefix="setup-tips" form={tip} currency={currency} errors={show ? amountErrors : {}} onChange={setTip} />
          {place !== "discord" && (
            <LanguageField
              value={locale}
              onChange={setLocale}
              siteLocale={places.websites.find((site) => site.id === (place === "page" ? shopId : websiteId))?.locale}
              hint={t("Supporters see the tip page, the popup and the Stripe checkout in this language.")}
            />
          )}
          {place === "discord" && (
            <Field label={t("Thank you message")} optional hint={t("The bot sends it to the supporter in a DM after the payment.")}>
              {({ id, describedBy }) => (
                <textarea
                  id={id}
                  rows={2}
                  value={thanks}
                  maxLength={1500}
                  aria-describedby={describedBy}
                  onChange={(event) => setThanks(event.target.value)}
                  className={`${inputClass} resize-y`}
                />
              )}
            </Field>
          )}
        </>
      ),
      preview:
        place === "discord" ? (
          <PreviewFrame label={t("Preview")} note={t("Roughly how /buy shows it in Discord.")}>
            <DiscordPreview
              server={placeLabel}
              title={name || t("Your product")}
              lines={[t("Pay what you want"), readAmount(tip.min) && readAmount(tip.max) ? `${t.money(readAmount(tip.min), currency)} - ${t.money(readAmount(tip.max), currency)}` : ""]}
              button={t("Buy")}
            />
          </PreviewFrame>
        ) : (
          <PreviewFrame label={t("Preview")} note={t("Roughly how the checkout looks. The real one uses your popup design.")}>
            <CheckoutPreview shop={placeLabel} name={name} currency={currency} tip={tip} />
          </PreviewFrame>
        ),
    },
    {
      id: "goal",
      label: t("Goal"),
      title: t("Count tips towards a goal?"),
      hint: t("A goal bar shows how close you are, on stream and on your website. You can skip it and add one later."),
      errors: goalStepErrors,
      content: (show) => (
        <>
          <div className="flex items-center justify-between gap-4 rounded-qp-control border border-qp-line bg-white/[0.03] px-4 py-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-qp-text">{t("Fundraising goal")}</p>
              <p className="mt-0.5 text-qp-hint text-qp-text-3">{goalOn ? t("Paid tips count from today. Refunds are taken off again.") : t("No goal for now.")}</p>
            </div>
            <Switch on={goalOn} onChange={setGoalOn} label={t("Fundraising goal")} />
          </div>
          {goalOn && (
            <>
              <GoalFields goal={goal} currency={currency} onChange={setGoal} errors={show ? goalStepErrors : {}} />
              {others.length > 0 && (
                <label className="flex cursor-pointer items-start gap-3 rounded-qp-control border border-qp-line bg-white/[0.03] px-4 py-3">
                  <input type="checkbox" checked={linkOthers} onChange={(event) => setLinkOthers(event.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-qp-accent" />
                  <span className="text-sm text-qp-text-2">
                    {t.n(others.length, "Also count your other tip product in {currency}", "Also count your {count} other tip products in {currency}", { currency })}
                  </span>
                </label>
              )}
            </>
          )}
        </>
      ),
      preview: goalOn ? (
        <PreviewFrame label={t("Preview")} note={t("Sample progress. The real bar fills with paid tips.")}>
          <GoalBarPreview title={goal.title} target={goal.target} currency={currency} />
        </PreviewFrame>
      ) : null,
    },
  ];

  const finish = (completed) => {
    if (completed) router.refresh();
    onClose();
  };

  const pageUrl = created.pageSlug ? productPageUrl(origin, created.pageSlug) : null;

  return (
    <SetupWizard
      title={t("Set up tips")}
      intro={t("A pay what you want product, an optional goal and your stream overlay, in one go.")}
      docs={{ href: "/docs#tips", label: t("Tips guide") }}
      steps={steps}
      dirty={touched || name !== t("Support the stream") || goal.title.trim() !== ""}
      submitLabel={goalOn ? t("Create tips and goal") : t("Create tips")}
      onSubmit={submit}
      onClose={finish}
      done={() => (
        <div className="flex flex-col gap-5">
          <DoneHeader title={t("Tips are ready")}>
            {stripeReady ? t("Share it with your community and add the overlay to your stream.") : t("Connect Stripe and tips start working right away.")}
          </DoneHeader>
          {place === "page" && pageUrl && <SharePanel url={pageUrl} slug={created.pageSlug} />}
          {place !== "page" && (
            <Section label={t("Share")}>
              {place === "website" && (
                <CopyRow
                  label={t("Embed snippet")}
                  value={websiteSnippet(origin, created.websiteId, created.buttonId)}
                  copyLabel={t("Copy the snippet")}
                  hint={t("Paste it where the tip button should appear on {site}.", { site: placeLabel })}
                  multiline
                />
              )}
              {place === "discord" && (
                <CopyRow
                  label={t("Announcement for your server")}
                  value={t("Want to support me? Type /buy and pick \"{name}\". Choose any amount and leave a message.", { name: name.trim() })}
                  copyLabel={t("Copy the announcement")}
                  hint={t("Members tip with /buy in {server}. Their name and message show on your overlay.", { server: placeLabel })}
                  multiline
                />
              )}
            </Section>
          )}
          <StreamLinks origin={origin} alertToken={alertToken} currency={currency} goal={created.goal} />
        </div>
      )}
    />
  );
}
