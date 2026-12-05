"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { legalFetch } from "@/lib/legal-client";
import { Button, Field, inputClass } from "@/components/ui/controls";
import { PageHeader } from "@/components/dash/ui";

const STEPS = [
  "Add the address buyers come from",
  "Create a checkout button with a name and price",
  "Paste the snippet into your page",
];

export default function NewWebsitePage() {
  const router = useRouter();
  const [domain, setDomain] = useState("");
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    if (saving) return;
    if (!domain.trim()) {
      setError("Enter the address of your website, for example https://shop.example.com.");
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const response = await legalFetch("/api/websites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domain: domain.trim() }),
      });
      const data = await response.json();

      if (data.error) {
        setError(data.message || "Could not add the website.");
        setSaving(false);
        return;
      }

      router.push(`/dash/websites/${data.website.id}`);
    } catch {
      setError("Could not add the website. Check your connection and try again.");
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
      <PageHeader back={{ href: "/dash/websites", label: "WEBSITES" }} title="Add a website" />

      <form onSubmit={submit} noValidate className="rounded-2xl border border-white/10 bg-[#0d0a12] p-6 sm:p-8">
        <Field
          label="Website URL"
          error={error}
          hint="Include the protocol and port if any, for example https://shop.example.com or http://localhost:3000. Buyers are only ever returned to this exact origin."
        >
          {({ id, invalid }) => (
            <input
              id={id}
              value={domain}
              onChange={(event) => {
                setDomain(event.target.value);
                if (error) setError(null);
              }}
              placeholder="https://shop.example.com"
              autoComplete="url"
              inputMode="url"
              maxLength={200}
              required
              aria-invalid={invalid || undefined}
              className={inputClass}
            />
          )}
        </Field>

        <Button type="submit" variant="primary" busy={saving} className="mt-6 w-full">
          {saving ? "Adding..." : "Add website"}
        </Button>
      </form>

      <section aria-labelledby="next-title" className="rounded-2xl border border-white/5 bg-white/[0.02] p-6">
        <h2 id="next-title" className="text-sm font-bold text-white">
          How it works
        </h2>
        <ol className="mt-4 grid gap-3">
          {STEPS.map((step, index) => (
            <li key={step} className="flex items-center gap-3 text-sm font-medium text-white/60">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/15 text-xs font-black text-white/60" aria-hidden="true">
                {index + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
