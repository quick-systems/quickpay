"use client";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/controls";
import { usePopup } from "@/components/PopupContext";
import { useToast } from "@/components/ToastContext";

export default function DeleteWebsite({ websiteId, domain, buttonCount }) {
  const router = useRouter();
  const { confirm } = usePopup();
  const { toast } = useToast();

  const remove = () =>
    confirm({
      title: "Delete this website?",
      description: (
        <>
          <b>{domain}</b>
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
        toast("Website deleted", `${domain} can no longer take payments.`);
        router.push("/dash/websites");
        router.refresh();
      },
    });

  return (
    <section aria-labelledby="delete-website-title" className="rounded-2xl border border-red-500/25 bg-[#0d0a12] p-6 sm:p-8">
      <p className="font-mono text-[10px] tracking-[0.3em] text-red-300/70">DANGER ZONE</p>
      <h2 id="delete-website-title" className="mt-3 text-lg font-bold text-white">
        Delete website
      </h2>
      <p className="mt-2 text-sm font-medium text-white/55">
        Removes {domain}, its checkout buttons, popup design and webhook. Sales stay in your history.
      </p>
      <Button variant="dangerGhost" className="mt-6" onClick={remove}>
        Delete website
      </Button>
    </section>
  );
}
