"use client";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/controls";
import { Panel } from "@/components/dash/ui";
import { usePopup } from "@/components/PopupContext";
import { useToast } from "@/components/ToastContext";
import { useT } from "@/components/i18n/I18nProvider";

export default function DeleteWebsite({ websiteId, domain, label = domain, buttonCount }) {
  const t = useT();
  const router = useRouter();
  const { confirm } = usePopup();
  const { toast } = useToast();

  const remove = () =>
    confirm({
      title: t("Delete this website?"),
      description: (
        <>
          {buttonCount > 0
            ? t.n(buttonCount, "{name} and its {count} checkout button stop working wherever they are embedded.", "{name} and its {count} checkout buttons stop working wherever they are embedded.", { name: <b>{label}</b> })
            : t("{name} is removed from quickpay.", { name: <b>{label}</b> })}{" "}
          {t("Checkouts still open on the site are closed first. Sales stay in your history. This cannot be undone.")}
        </>
      ),
      confirmText: t("Delete website"),
      cancelText: t("Keep it"),
      destructive: true,
      onConfirm: async () => {
        let data;
        try {
          const response = await fetch(`/api/websites/${encodeURIComponent(websiteId)}`, { method: "DELETE" });
          data = await response.json().catch(() => ({ error: true }));
        } catch {
          throw new Error(t("Could not reach quickpay. Check your connection and try again."));
        }
        if (data.error) throw new Error(t.api(data.message, "Could not delete the website. Try again."));
        toast(t("Website deleted"), t("{name} can no longer take payments.", { name: label }));
        router.push("/dash/websites");
        router.refresh();
      },
    });

  return (
    <Panel
      id="delete-website"
      tone="danger"
      label={t("DANGER ZONE")}
      title={t("Delete website")}
      description={t("Removes {name}, its checkout buttons, popup design and webhook. Sales stay in your history.", {
        name: label === domain ? domain : `${label} (${domain})`,
      })}
      actions={
        <Button variant="dangerGhost" onClick={remove}>
          {t("Delete website")}
        </Button>
      }
    />
  );
}
