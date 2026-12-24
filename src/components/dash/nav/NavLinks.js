"use client";

import Link from "next/link";
import { useId } from "react";

import { useT } from "@/components/i18n/I18nProvider";
import NavIcon from "@/components/dash/nav/NavIcon";
import { isActive } from "@/components/dash/nav/items";

/** The grouped page links. `columns` lays each group out in two columns, for the phone's More menu. */
export default function NavLinks({ groups, pathname, onNavigate, columns = false }) {
  const t = useT();
  const id = useId();
  return groups.map((group) => {
    const headingId = `${id}-${group.key}`;
    return (
      <div key={group.key} className="mt-5 first:mt-0">
        {group.label && (
          <p id={headingId} className="px-3 pb-1 text-xs text-qp-text-3">
            {t(group.label)}
          </p>
        )}
        <ul aria-labelledby={group.label ? headingId : undefined} className={columns ? "grid grid-cols-2 gap-x-1" : "flex flex-col gap-px"}>
          {group.items.map((item) => {
            const active = isActive(item, pathname);
            return (
              <li key={item.href} className="min-w-0">
                <Link
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={`relative flex items-center gap-2.5 rounded-qp-small px-3 text-sm font-medium outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-qp-accent/70 ${
                    columns ? "min-h-11 py-2" : "min-h-9 py-1.5 max-lg:min-h-10"
                  } ${
                    active
                      ? "bg-qp-accent/[0.14] text-white before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full before:bg-qp-accent"
                      : "text-qp-text-2 hover:bg-white/[0.05] hover:text-white"
                  }`}
                >
                  <NavIcon name={item.icon} className={`h-[18px] w-[18px] ${active ? "text-qp-accent-text" : "text-qp-text-3"}`} />
                  <span className="min-w-0 leading-tight [overflow-wrap:anywhere]">{t(item.label)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    );
  });
}
