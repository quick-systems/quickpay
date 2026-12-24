import Link from "next/link";

import { Badge, EmptyState } from "@/components/ui/controls";
import { Panel } from "@/components/dash/ui";
import TipLanguage from "@/components/dash/tips/TipLanguage";
import { buttonClass } from "@/components/ui/styles";
import { englishT } from "@/lib/i18n";
import { ZERO_DECIMAL } from "@/lib/currencies";

function editLink(product) {
  return product.kind === "website" ? `/dash/websites/${product.placeId}` : `/dash/guilds/${product.placeId}?tab=products`;
}

function rangeText(t, settings, currency) {
  const digits = ZERO_DECIMAL.has(currency) ? 0 : 2;
  const amount = (value) => t.number(value, { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false });
  return t("{min} to {max} {currency}", { min: amount(settings.min), max: amount(settings.max), currency });
}

export default function TipProducts({ products, t = englishT }) {
  const list = products;

  return (
    <div className="flex flex-col gap-6">
      <Panel
        id="tip-setup"
        title={t("Where supporters can tip")}
        description={t("A tip product is a checkout button or a Discord product set to Pay what you want.")}
      >
        <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-3">
          <div className="flex flex-col gap-1">
            <p className="text-sm font-semibold text-qp-text">{t("On your website")}</p>
            <p className="text-sm text-qp-text-2">{t("Open a website, add a new product with Pay what you want and paste its snippet.")}</p>
          </div>
          <div className="flex flex-col gap-1">
            <p className="text-sm font-semibold text-qp-text">{t("In your Discord server")}</p>
            <p className="text-sm text-qp-text-2">{t("Create a product and switch its pricing to Pay what you want. Members pick it in /buy.")}</p>
          </div>
          <div className="flex flex-col gap-1">
            <p className="text-sm font-semibold text-qp-text">{t("On a tip page")}</p>
            <p className="text-sm text-qp-text-2">{t("A page on quickpay with its own link and QR code. No website needed.")}</p>
          </div>
        </div>
      </Panel>

      {list.length === 0 ? (
        <EmptyState title={t("No tip products yet")}>{t("Once you create one, it is listed here with its range.")}</EmptyState>
      ) : (
        <ul className="min-w-0 divide-y divide-white/[0.06] rounded-qp-panel border border-qp-line bg-qp-surface">
          {list.map((product) => (
            <li key={product.id} className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 p-4 sm:px-5">
              <div className="min-w-0 flex-1 basis-48">
                <p className="truncate font-semibold text-qp-text" title={product.name}>
                  {product.name}
                </p>
                <p className="mt-1 truncate text-qp-hint text-qp-text-3">
                  {product.kind === "website" ? t("Website") : "Discord"}: {product.place}
                  {product.active === false ? `, ${t("paused")}` : ""}
                </p>
              </div>
              <Badge tone="accent">{rangeText(t, product.tip, product.currency)}</Badge>
              {product.kind === "website" && <TipLanguage id={product.id} name={product.name} locale={product.locale} siteLocale={product.siteLocale} />}
              <Link href={editLink(product)} className={buttonClass("secondary", "sm")}>
                {t("Edit")}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
