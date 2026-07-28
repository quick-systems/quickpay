"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

const PopupContext = createContext(null);

/**
 * Confirmation / info modal, quickpay-styled (near-black card, violet primary).
 * Same call signature as quickshop's so both apps share one mental model,
 * including the destructive layout: a red confirm sits on the LEFT and cancel
 * on the RIGHT, so a reflex click never triggers the dangerous action.
 */
export function PopupProvider({ children }) {
  const [state, setState] = useState({
    shown: false,
    title: "",
    description: "",
    url: null,
    urlText: null,
    confirmText: "Okay",
    cancelText: null,
    destructive: false,
    callback: null,
  });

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
    ) => {
      setState({ shown: true, title, description, url, urlText, callback, confirmText, cancelText, destructive });
    },
    []
  );

  const hidePopup = useCallback(() => setState((s) => ({ ...s, shown: false })), []);

  const handleConfirm = () => {
    if (state.callback) state.callback();
    hidePopup();
  };

  useEffect(() => {
    if (!state.shown) return;
    const onKey = (e) => e.key === "Escape" && hidePopup();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [state.shown, hidePopup]);

  const secondary =
    "cursor-pointer rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm font-bold text-white/80 transition-colors duration-200 hover:border-white/25 hover:text-white";
  const danger =
    "cursor-pointer rounded-xl bg-red-500 px-4 py-2 text-sm font-bold text-white transition-colors duration-200 hover:bg-red-600";
  const primary =
    "cursor-pointer rounded-xl bg-[#611aa8] px-4 py-2 text-sm font-bold text-white transition-colors duration-200 hover:bg-[#7a2bcc]";

  const value = useMemo(() => ({ showPopup }), [showPopup]);

  return (
    <PopupContext.Provider value={value}>
      {children}
      <div
        onClick={hidePopup}
        className={`fixed inset-0 z-[9999] flex items-center justify-center p-6 duration-300 ${
          state.shown
            ? "pointer-events-auto bg-black/70 opacity-100 backdrop-blur-md"
            : "pointer-events-none bg-black/0 opacity-0 backdrop-blur-none"
        }`}
      >
        <div
          role="dialog"
          aria-modal="true"
          onClick={(e) => e.stopPropagation()}
          className={`w-full max-w-sm rounded-2xl border border-white/10 bg-[#0d0a12] p-6 shadow-2xl duration-300 ease-out ${
            state.shown ? "translate-y-0 scale-100 opacity-100" : "translate-y-2 scale-95 opacity-0"
          }`}
        >
          <h2 className="text-xl font-bold text-white" dangerouslySetInnerHTML={{ __html: state.title }} />
          <div
            className="mt-3 text-base font-medium text-white/60 [&_b]:font-bold [&_b]:text-white"
            dangerouslySetInnerHTML={{ __html: state.description }}
          />
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            {state.destructive ? (
              <>
                <button onClick={handleConfirm} className={danger}>
                  {state.confirmText}
                </button>
                {state.cancelText && (
                  <button onClick={hidePopup} className={secondary}>
                    {state.cancelText}
                  </button>
                )}
              </>
            ) : (
              <>
                {state.cancelText && (
                  <button onClick={hidePopup} className={secondary}>
                    {state.cancelText}
                  </button>
                )}
                {state.url && state.urlText && (
                  <button onClick={() => { window.location.href = state.url; }} className={secondary}>
                    {state.urlText}
                  </button>
                )}
                <button onClick={handleConfirm} className={primary}>
                  {state.confirmText}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </PopupContext.Provider>
  );
}

/** Returns { showPopup }. Safe no-op if no provider is mounted. */
export function usePopup() {
  return useContext(PopupContext) ?? { showPopup: () => {} };
}
