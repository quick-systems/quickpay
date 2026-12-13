"use client";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/controls";
import { Panel } from "@/components/dash/ui";
import { usePopup } from "@/components/PopupContext";
import { useToast } from "@/components/ToastContext";

export default function DeleteWebsite({ websiteId, domain, label = domain, buttonCount }) {
  const router = useRouter();
  const { confirm } = usePopup();
  const { toast } = useToast();

  const remove = () =>
    confirm({
      title: "Delete this website?",
      description: (
        <>
          <b>{label}</b>
          {buttonCount > 0
            ? ` and its ${buttonCount} checkout button${buttonCount === 1 ? "" : "s"} stop working wherever they are embedded.`
            : " is removed from quickpay."}{" "}
          Checkouts still open on the site are closed first. Sales stay in your history. This cannot be undone.
        </>
      ),
      confirmText: "Delete website",
      cancelText: "Keep it",
      destructive: true,
      onConfirm: async () => {
        let data;
        try {
          const response = await fetch(`/api/websites/${encodeURIComponent(websiteId)}`, { method: "DELETE" });
          data = await response.json().catch(() => ({ error: true }));
        } catch {
          throw new Error("Could not reach quickpay. Check your connection and try again.");
        }
        if (data.error) throw new Error(data.message || "Could not delete the website. Try again.");
        toast("Website deleted", `${label} can no longer take payments.`);
        router.push("/dash/websites");
        router.refresh();
      },
    });

  return (
    <Panel
      id="delete-website"
      tone="danger"
      label="DANGER ZONE"
      title="Delete website"
      description={`Removes ${label === domain ? domain : `${label} (${domain})`}, its checkout buttons, popup design and webhook. Sales stay in your history.`}
      actions={
        <Button variant="dangerGhost" onClick={remove}>
          Delete website
        </Button>
      }
    />
  );
}
