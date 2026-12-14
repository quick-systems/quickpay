import { GuildAvatar } from "@/components/dash/GuildCard";
import { BackLink, CheckIcon, StepProgress } from "@/components/dash/ui";
import { buttonClass, panelClass } from "@/components/ui/styles";
import { englishT, msg } from "@/lib/i18n";

export const SETUP_STEPS = [
  { id: "bot", label: msg("Add bot") },
  { id: "language", label: msg("Language") },
  { id: "currency", label: msg("Currency") },
  { id: "payments", label: msg("Payments") },
  { id: "done", label: msg("Ready") },
];

export const setupSteps = (t) => SETUP_STEPS.map((step) => ({ ...step, label: t(step.label) }));

const BOT_DOES = [
  msg("Members buy with /buy, right inside your server"),
  msg("Roles, codes and messages are delivered right after payment"),
  msg("Payments are created on your own Stripe account, so quickpay never holds the money"),
];

export default function AddBotIntro({ guild, inviteUrl, t = englishT }) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <BackLink href="/dash" label={t("OVERVIEW")} />
      <StepProgress steps={setupSteps(t)} current={0} label={t("Server setup steps")} t={t} />
      <section aria-labelledby="add-bot-title" className={`${panelClass} qp-rise p-6 text-center sm:p-10`}>
        <div className="flex justify-center">
          <GuildAvatar name={guild.name} icon={guild.icon} size="lg" />
        </div>
        <h1 id="add-bot-title" className="mt-5 break-words text-2xl font-semibold text-white sm:text-3xl">
          {t("Add quickpay to {name}", { name: guild.name })}
        </h1>
        <p className="mx-auto mt-3 max-w-sm text-sm font-medium text-white/55">
          {t("Discord asks you to confirm, then brings you straight back here to pick a language, a currency and your first product.")}
        </p>
        <ul className="mx-auto mt-8 grid grid-cols-1 max-w-md gap-2 text-left">
          {BOT_DOES.map((line, index) => (
            <li
              key={line}
              style={{ "--i": index + 1 }}
              className="qp-rise flex items-start gap-3 rounded-qp-control border border-qp-line bg-white/[0.03] px-4 py-3 text-sm font-medium text-white/70"
            >
              <CheckIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-qp-accent" />
              {t(line)}
            </li>
          ))}
        </ul>
        <div className="mt-8 flex flex-col items-center gap-3">
          <a href={inviteUrl} className={buttonClass("primary", "lg")}>
            {t("Add to Discord")}
          </a>
          <p className="text-xs font-medium text-white/40">{t("You need the Manage Server permission in {name}.", { name: guild.name })}</p>
        </div>
      </section>
    </div>
  );
}
