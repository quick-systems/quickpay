import { createTranslator, normaliseLocale } from "./locales.js";

// Buyer-facing text for website subscriptions: the price suffix, the trial note and the manage link on the product
// page and in the embed. Languages without their own entry fall back to English.
const SUBSCRIPTIONS = {
  en: {
    perMonth: "/ month",
    perYear: "/ year",
    trialNote: { one: "{count}-day free trial, then billed automatically", other: "{count}-day free trial, then billed automatically" },
    renewsNote: "Renews automatically. Cancel anytime.",
    subscribe: "Subscribe",
    subscribedText: "Your subscription is active. Stripe emails your receipt.",
    manage: "Manage your subscription",
  },
  pl: {
    perMonth: "/ miesiąc",
    perYear: "/ rok",
    trialNote: {
      one: "{count} dzień za darmo, potem płatność automatyczna",
      few: "{count} dni za darmo, potem płatność automatyczna",
      many: "{count} dni za darmo, potem płatność automatyczna",
      other: "{count} dnia za darmo, potem płatność automatyczna",
    },
    renewsNote: "Odnawia się automatycznie. Możesz zrezygnować w każdej chwili.",
    subscribe: "Subskrybuj",
    subscribedText: "Twoja subskrypcja jest aktywna. Stripe wyśle potwierdzenie na Twój e-mail.",
    manage: "Zarządzaj subskrypcją",
  },
  de: {
    perMonth: "/ Monat",
    perYear: "/ Jahr",
    trialNote: { one: "{count} Tag kostenlos testen, danach automatische Abrechnung", other: "{count} Tage kostenlos testen, danach automatische Abrechnung" },
    renewsNote: "Verlängert sich automatisch. Jederzeit kündbar.",
    subscribe: "Abonnieren",
    subscribedText: "Dein Abo ist aktiv. Stripe schickt dir die Quittung per E-Mail.",
    manage: "Abo verwalten",
  },
  fr: {
    perMonth: "/ mois",
    perYear: "/ an",
    trialNote: { one: "{count} jour d'essai gratuit, puis facturation automatique", other: "{count} jours d'essai gratuit, puis facturation automatique" },
    renewsNote: "Renouvellement automatique. Résiliable à tout moment.",
    subscribe: "S'abonner",
    subscribedText: "Votre abonnement est actif. Stripe vous envoie le reçu par e-mail.",
    manage: "Gérer mon abonnement",
  },
  es: {
    perMonth: "/ mes",
    perYear: "/ año",
    trialNote: { one: "{count} día de prueba gratis, luego cobro automático", other: "{count} días de prueba gratis, luego cobro automático" },
    renewsNote: "Se renueva automáticamente. Cancela cuando quieras.",
    subscribe: "Suscribirse",
    subscribedText: "Tu suscripción está activa. Stripe te enviará el recibo por correo.",
    manage: "Gestionar mi suscripción",
  },
};

export const SUBSCRIPTION_TEXT_KEYS = Object.freeze(Object.keys(SUBSCRIPTIONS.en));

export const subscriptionText = createTranslator(SUBSCRIPTIONS);

export function subscriptionStrings(locale) {
  const code = normaliseLocale(locale);
  return (key, vars) => subscriptionText(code, key, vars);
}

// The labels the embed needs for a recurring product. The trial note keeps {days} for the embed to fill in.
export function subscriptionPopupLabels(locale, trialDays = 0) {
  const t = subscriptionStrings(locale);
  return {
    perMonth: t("perMonth"),
    perYear: t("perYear"),
    ...(trialDays > 0 ? { trialNote: t("trialNote", { count: trialDays }) } : {}),
    renewsNote: t("renewsNote"),
  };
}
