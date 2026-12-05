"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";

import Modal from "@/components/ui/Modal";
import { Button } from "@/components/ui/controls";

const PopupContext = createContext(null);

const CLOSED = {
  open: false,
  title: "",
  description: "",
  body: null,
  url: null,
  urlText: null,
  confirmText: "Okay",
  cancelText: null,
  destructive: false,
  onConfirm: null,
};


export function PopupProvider({ children }) {
  const [state, setState] = useState(CLOSED);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const open = useCallback((next) => {
    setError(null);
    setBusy(false);
    setState({ ...CLOSED, ...next, open: true });
  }, []);

  const showPopup = useCallback(
    (
      title,
      description,
      url = null,
      urlText = null,
      callback = null,
      confirmText = "Okay",
      cancelText = null,
      destructive = false
    ) => open({ title, description, url, urlText, onConfirm: callback, confirmText, cancelText, destructive }),
    [open]
  );

  const confirm = useCallback((options) => open(options), [open]);

  const close = useCallback(() => setState((current) => ({ ...current, open: false })), []);

  const handleConfirm = async () => {
    if (!state.onConfirm) return close();
    try {
      setBusy(true);
      setError(null);
      const result = await state.onConfirm();
      setBusy(false);
      if (result !== false) close();
    } catch (failure) {
      setBusy(false);
      setError(failure?.message || "Something went wrong. Try again.");
    }
  };

  const value = useMemo(() => ({ showPopup, confirm }), [showPopup, confirm]);

  return (
    <PopupContext.Provider value={value}>
      {children}
      <Modal
        open={state.open}
        onClose={close}
        busy={busy}
        size="sm"
        tone={state.destructive ? "danger" : "default"}
        title={state.title}
        description={state.description}
        footer={
          <>
            {state.cancelText && (
              <Button onClick={close} disabled={busy}>
                {state.cancelText}
              </Button>
            )}
            {state.url && state.urlText && (
              <Button
                onClick={() => {
                  window.location.href = state.url;
                }}
                disabled={busy}
              >
                {state.urlText}
              </Button>
            )}
            <Button
              variant={state.destructive ? "danger" : "primary"}
              onClick={handleConfirm}
              busy={busy}
              data-autofocus={state.destructive ? undefined : true}
            >
              {state.confirmText}
            </Button>
          </>
        }
      >
        {(state.body || error) && (
          <div className="flex flex-col gap-3">
            {state.body}
            {error && (
              <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-400" role="alert">
                {error}
              </p>
            )}
          </div>
        )}
      </Modal>
    </PopupContext.Provider>
  );
}

export function usePopup() {
  return useContext(PopupContext) ?? { showPopup: () => {}, confirm: () => {} };
}
