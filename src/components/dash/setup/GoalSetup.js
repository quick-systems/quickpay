"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import SetupWizard from "@/components/dash/setup/SetupWizard";
import { CopyRow, DoneHeader, PreviewFrame, Section, send } from "@/components/dash/setup/parts";
import { GoalBarPreview } from "@/components/dash/setup/previews";
import { GoalFields, defaultTarget, goalErrors } from "@/components/dash/setup/TipsSetup";
import OverlayPreview from "@/components/dash/tips/OverlayPreview";
import { labelClass } from "@/components/ui/styles";
import { useT } from "@/components/i18n/I18nProvider";
import { ZERO_DECIMAL } from "@/lib/currencies";

export default function GoalSetup({ products, origin, onClose }) {
  const t = useT();
  const router = useRouter();
  const all = [
    ...products.buttons.map((product) => ({ ...product, kind: "buttonIds" })),
    ...products.guildProducts.map((product) => ({ ...product, kind: "guildProductIds" })),
  ];
  const startCurrency = all.find((product) => product.tip)?.currency ?? all[0]?.currency ?? "EUR";
  const pick = (currency) => all.filter((product) => product.currency === currency && product.tip).map((product) => product.id);

  const [currency, setCurrencyState] = useState(startCurrency);
  const [goal, setGoal] = useState({ title: "", target: defaultTarget(startCurrency), deadline: "" });
  const [selected, setSelected] = useState(() => pick(startCurrency));
  const [created, setCreated] = useState(null);

  const setCurrency = (next) => {
    if (ZERO_DECIMAL.has(next) !== ZERO_DECIMAL.has(currency)) setGoal((current) => ({ ...current, target: defaultTarget(next) }));
    setCurrencyState(next);
    setSelected(pick(next));
  };

  const matching = all.filter((product) => product.currency === currency);
  const toggle = (id) => setSelected((list) => (list.includes(id) ? list.filter((item) => item !== id) : [...list, id]));
  const detailErrors = goalErrors(t, goal, currency);
  const linkErrors = selected.length ? {} : { products: t("Link at least one product, so its sales count towards the goal.") };

  const submit = async () => {
    const chosen = matching.filter((product) => selected.includes(product.id));
    const { data, failed } = await send("/api/goals", "POST", {
      title: goal.title.trim(),
      targetAmount: goal.target,
      currency,
      deadline: goal.deadline || null,
      locale: goal.locale ?? null,
      buttonIds: chosen.filter((product) => product.kind === "buttonIds").map((product) => product.id),
      guildProductIds: chosen.filter((product) => product.kind === "guildProductIds").map((product) => product.id),
    });
    if (failed) return { error: t.api(data.message, "Could not save the goal. Try again.") };
    setCreated(data.goal);
    router.refresh();
    return null;
  };

  const snippet = created
    ? `<quickpay-goal goal-id="${created.id}"></quickpay-goal>
<script src="${origin}/quickpay.v1.js"></script>`
    : "";

  const steps = [
    {
      id: "details",
      label: t("Goal"),
      title: t("What are you raising money for?"),
      hint: t("Paid sales of the products you link count from today. Refunds are taken off again."),
      errors: detailErrors,
      content: (show) => <GoalFields goal={goal} currency={currency} onChange={setGoal} onCurrency={setCurrency} errors={show ? detailErrors : {}} />,
      preview: (
        <PreviewFrame label={t("Preview")} note={t("Sample progress. The real bar fills with paid sales.")}>
          <GoalBarPreview title={goal.title} target={goal.target} currency={currency} />
        </PreviewFrame>
      ),
    },
    {
      id: "products",
      label: t("Products"),
      title: t("Which sales count?"),
      hint: t("Tip products are picked for you. Add anything else in {currency} that should count.", { currency }),
      errors: linkErrors,
      content: (show) =>
        matching.length === 0 ? (
          <p className="rounded-qp-control border border-dashed border-qp-line px-4 py-5 text-center text-sm text-qp-text-3">
            {t("You sell nothing in {currency} yet. Pick another currency, or create a tip product first.", { currency })}
          </p>
        ) : (
          <fieldset className="flex min-w-0 flex-col gap-1.5" aria-invalid={show && linkErrors.products ? true : undefined}>
            <legend className="sr-only">{t("Counts sales of")}</legend>
            {matching.map((product) => (
              <label
                key={product.id}
                className={`flex cursor-pointer items-center gap-3 rounded-qp-control border px-3 py-2.5 transition-colors duration-200 ${
                  selected.includes(product.id) ? "border-qp-accent/50 bg-qp-accent-strong/15" : "border-qp-line bg-white/[0.03] hover:border-white/20"
                }`}
              >
                <input type="checkbox" checked={selected.includes(product.id)} onChange={() => toggle(product.id)} className="h-4 w-4 shrink-0 accent-qp-accent" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-qp-text">{product.name}</span>
                  <span className="block truncate text-qp-hint text-qp-text-3">
                    {product.kind === "buttonIds" ? t("Website") : "Discord"} · {product.place}
                  </span>
                </span>
                <span className={`shrink-0 text-qp-hint font-semibold tabular-nums ${product.tip ? "text-qp-accent-text" : "text-qp-text-2"}`}>
                  {product.tip ? t("Pay what you want") : t.money(product.price, product.currency)}
                </span>
              </label>
            ))}
            {show && linkErrors.products && (
              <p role="alert" className="text-qp-hint font-medium text-red-400">
                {linkErrors.products}
              </p>
            )}
          </fieldset>
        ),
    },
  ];

  return (
    <SetupWizard
      title={t("New goal")}
      intro={t("Set a target, pick what counts and put the bar on stream or on your website.")}
      docs={{ href: "/docs#goals", label: t("Goals guide") }}
      steps={steps}
      dirty={goal.title.trim() !== ""}
      submitLabel={t("Create goal")}
      onSubmit={submit}
      onClose={onClose}
      done={() => (
        <div className="flex flex-col gap-5">
          <DoneHeader title={t("{title} is live", { title: created.title })}>{t("Copy the bar into OBS or onto your website. It updates about once a minute.")}</DoneHeader>
          <Section label={t("On stream")}>
            <CopyRow
              label={t("Goal bar, OBS browser source")}
              value={`${origin}/overlay/goal/${created.overlayToken}`}
              copyLabel={t("Copy the goal bar link")}
              hint={t("Secret link. In OBS add a Browser source, paste it as the URL and set 1200 x 160.")}
            />
            <p className={labelClass}>{t("Live preview")}</p>
            <OverlayPreview src={`/overlay/goal/${created.overlayToken}`} width={1200} height={160} title={t("Preview of the {title} goal bar", { title: created.title })} />
          </Section>
          <Section label={t("On your website")}>
            <CopyRow
              label={t("Website goal bar")}
              value={snippet}
              copyLabel={t("Copy website goal bar")}
              hint={t("Paste it where the bar should appear. It updates about once a minute and only shows the title and the sums.")}
              multiline
            />
          </Section>
        </div>
      )}
    />
  );
}
