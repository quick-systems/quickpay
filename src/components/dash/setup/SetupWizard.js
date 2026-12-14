"use client";

import { useEffect, useRef, useState } from "react";

import Modal from "@/components/ui/Modal";
import { Button } from "@/components/ui/controls";
import { StepProgress } from "@/components/dash/ui";
import { textLinkClass } from "@/components/ui/styles";
import { usePopup } from "@/components/PopupContext";
import { useT } from "@/components/i18n/I18nProvider";

const hasErrors = (errors) => Object.values(errors ?? {}).some(Boolean);

// A guided setup in one dialog. Each step is { id, label, title, hint, errors, content(show), preview }.
// onSubmit runs after the last step and returns { error, step } on failure; done() renders the result.
export default function SetupWizard({ title, intro, docs, steps, submitLabel, onSubmit, done, dirty = false, onClose }) {
  const t = useT();
  const { confirm } = usePopup();
  const [index, setIndex] = useState(0);
  const [shown, setShown] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [finished, setFinished] = useState(false);
  const body = useRef(null);
  const heading = useRef(null);
  const moved = useRef(false);

  const step = steps[Math.min(index, steps.length - 1)];
  const last = index >= steps.length - 1;
  const progress = [...steps.map((item) => ({ id: item.id, label: item.label })), { id: "done", label: t("Done") }];

  useEffect(() => {
    if (!moved.current) {
      moved.current = true;
      return;
    }
    heading.current?.focus();
  }, [index, finished]);

  const requestClose = () => {
    if (busy) return;
    if (finished || !dirty) return onClose(finished);
    confirm({
      title: t("Leave this setup?"),
      description: t("Nothing has been created yet. What you entered is not kept."),
      confirmText: t("Leave"),
      cancelText: t("Keep editing"),
      destructive: true,
      onConfirm: () => onClose(false),
    });
  };

  const reveal = (id) => {
    setShown((current) => ({ ...current, [id]: true }));
    requestAnimationFrame(() => body.current?.querySelector('[aria-invalid="true"]')?.focus());
  };

  const advance = async () => {
    if (busy) return;
    if (hasErrors(step.errors)) return reveal(step.id);
    setError(null);
    if (!last) return setIndex(index + 1);

    const broken = steps.findIndex((item) => hasErrors(item.errors));
    if (broken !== -1) {
      setIndex(broken);
      return reveal(steps[broken].id);
    }
    setBusy(true);
    let outcome;
    try {
      outcome = await onSubmit();
    } catch {
      outcome = { error: t("Could not reach quickpay. Check your connection and try again.") };
    }
    setBusy(false);
    if (outcome?.error) {
      setError(outcome.error);
      const target = steps.findIndex((item) => item.id === outcome.step);
      if (target !== -1 && target !== index) setIndex(target);
      return;
    }
    setFinished(true);
  };

  const back = () => {
    setError(null);
    setIndex(Math.max(0, index - 1));
  };

  const docsLink = docs ? (
    <a href={docs.href} target="_blank" rel="noopener noreferrer" className={`self-center text-sm sm:mr-auto ${textLinkClass}`}>
      {docs.label}
    </a>
  ) : null;

  const preview = !finished && step.preview;
  const wide = steps.some((item) => item.preview);

  return (
    <Modal
      open
      onClose={requestClose}
      busy={busy}
      size={wide ? "xl" : "lg"}
      title={title}
      description={intro}
      footer={
        finished ? (
          <>
            {docsLink}
            <Button variant="primary" onClick={() => onClose(true)} data-autofocus>
              {t("Done")}
            </Button>
          </>
        ) : (
          <>
            {docsLink}
            {index > 0 ? (
              <Button onClick={back} disabled={busy}>
                {t("Back")}
              </Button>
            ) : (
              <Button variant="ghost" onClick={requestClose} disabled={busy}>
                {t("Cancel")}
              </Button>
            )}
            <Button variant="primary" onClick={advance} busy={busy}>
              {last ? submitLabel : t("Continue")}
            </Button>
          </>
        )
      }
    >
      <div ref={body} className="flex flex-col gap-6">
        <StepProgress steps={progress} current={finished ? steps.length : index} label={t("Setup steps")} t={t} />

        {finished ? (
          <div key="done" className="qp-step-forward">
            <p ref={heading} tabIndex={-1} className="sr-only" role="status">
              {t("Setup finished")}
            </p>
            {done()}
          </div>
        ) : (
          <form
            key={step.id}
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              advance();
            }}
            className={`qp-step-forward grid min-w-0 grid-cols-1 gap-6 ${preview ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)]" : ""}`}
          >
            <div className="flex min-w-0 flex-col gap-5">
              <div>
                <h3 ref={heading} tabIndex={-1} data-autofocus className="text-lg font-semibold text-white outline-none">
                  {step.title}
                </h3>
                {step.hint && <p className="mt-1 text-sm font-medium text-white/50">{step.hint}</p>}
              </div>
              {step.content(Boolean(shown[step.id]))}
              {error && (
                <p role="alert" className="rounded-qp-control border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-300">
                  {error}
                </p>
              )}
            </div>
            {preview && <div className="min-w-0">{preview}</div>}
            <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
          </form>
        )}
      </div>
    </Modal>
  );
}
