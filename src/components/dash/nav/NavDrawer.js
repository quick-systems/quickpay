"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { useT } from "@/components/i18n/I18nProvider";
import { iconButtonClass } from "@/components/ui/styles";
import NavIcon from "@/components/dash/nav/NavIcon";
import Sidebar from "@/components/dash/nav/Sidebar";

const WIDE = "(min-width: 1024px)";

/**
 * The sidebar on tablets, behind a menu button. It is a modal <dialog>, so the browser keeps the focus inside, closes
 * it on Escape and gives the focus back to the button.
 */
export default function NavDrawer(props) {
  const t = useT();
  const pathname = usePathname();
  const [openOn, setOpenOn] = useState(null);
  const open = openOn !== null && openOn === pathname;
  const dialog = useRef(null);

  useEffect(() => {
    const node = dialog.current;
    if (!node || !open) return;
    if (!node.open) node.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // The fixed sidebar takes over from here up, and an open dialog that is hidden would leave the page blocked.
    const wide = window.matchMedia(WIDE);
    const onWide = () => wide.matches && setOpenOn(null);
    wide.addEventListener("change", onWide);
    return () => {
      wide.removeEventListener("change", onWide);
      document.body.style.overflow = overflow;
      if (node.open) node.close();
    };
  }, [open]);

  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpenOn(pathname)} className="hidden h-10 w-10 cursor-pointer items-center justify-center rounded-qp-small text-qp-text-2 outline-none transition-colors duration-150 hover:bg-white/5 hover:text-white focus-visible:ring-2 focus-visible:ring-qp-accent/60 md:flex">
        <NavIcon name="menu" className="h-5 w-5" />
        <span className="sr-only">{t("Open menu")}</span>
      </button>
      <dialog
        ref={dialog}
        aria-label={t("Dashboard")}
        onClose={() => setOpenOn(null)}
        onClick={(event) => {
          if (event.target === event.currentTarget) setOpenOn(null);
        }}
        className="qp-drawer fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-72 max-w-[85vw] overflow-visible border-r border-qp-line bg-qp-surface p-0 text-qp-text backdrop:bg-black/60"
      >
        <Sidebar
          {...props}
          onNavigate={() => setOpenOn(null)}
          closeButton={
            <button type="button" onClick={() => setOpenOn(null)} aria-label={t("Close")} className={iconButtonClass}>
              <NavIcon name="close" />
            </button>
          }
        />
      </dialog>
    </>
  );
}
