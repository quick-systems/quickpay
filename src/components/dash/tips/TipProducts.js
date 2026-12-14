import Link from "next/link";

import { Badge, EmptyState } from "@/components/ui/controls";
import { Panel, linkButtonClass, primaryLinkClass } from "@/components/dash/ui";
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
        label={t("SET UP")}
        title={t("Where supporters can tip")}
        description={t("A tip product is a checkout button or a Discord product set to Pay what you want. You choose the currency, the lowest and highest amount and up to four quick amounts. The usual platform fee applies and supporters get the same receipts and invoices as buyers.")}
      >
        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4">
            <p className="font-bold text-white">{t("On your website")}</p>
            <p className="text-sm font-medium text-white/50">{t("Open a website, choose Pay what you want above the button form and paste the snippet. The popup asks for the amount, a name and a message.")}</p>
            <Link href="/dash/websites" className={`${linkButtonClass} mt-auto self-start`}>
              {t("Go to websites")}
            </Link>
          </div>
          <div className="flex flex-col gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4">
            <p className="font-bold text-white">{t("In your Discord server")}</p>
            <p className="text-sm font-medium text-white/50">{t("Create a product and switch its pricing to Pay what you want. Members pick it in /buy and type the amount, a name and a message.")}</p>
            <Link href="/dash" className={`${linkButtonClass} mt-auto self-start`}>
              {t("Go to servers")}
            </Link>
          </div>
        </div>
      </Panel>

      {list.length === 0 ? (
        <EmptyState
          title={t("No tip products yet")}
          action={
            <Link href="/dash/websites" className={primaryLinkClass}>
              {t("Add a tip button")}
            </Link>
          }
        >
          {t("Once you create one, it is listed here with its range.")}
        </EmptyState>
      ) : (
        <ul className="grid min-w-0 grid-cols-1 gap-2">
          {list.map((product) => (
            <li key={product.id} className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-4">
              <div className="min-w-0 flex-1 basis-48">
                <p className="truncate font-bold text-white" title={product.name}>
                  {product.name}
                </p>
                <p className="mt-1 truncate text-xs font-medium text-white/40">
                  {product.kind === "website" ? t("Website") : "Discord"} · {product.place}
                  {product.active === false ? ` · ${t("paused")}` : ""}
                </p>
              </div>
              <Badge tone="accent">{rangeText(t, product.tip, product.currency)}</Badge>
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
