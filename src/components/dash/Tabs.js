"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useState } from "react";

// The tab follows ?tab= in the address, so a link to another tab of the same page switches it.
export function useTabState(tabs, initial) {
  const first = tabs[0]?.key;
  const known = (key) => (tabs.some((item) => item.key === key) ? key : null);
  const fromUrl = known(useSearchParams()?.get("tab"));
  const [tab, setTab] = useState(known(initial) ?? first);
  const [seen, setSeen] = useState(fromUrl);
  if (fromUrl !== seen) {
    setSeen(fromUrl);
    setTab(fromUrl ?? first);
  }

  const select = useCallback(
    (key) => {
      setTab(key);
      const url = new URL(window.location.href);
      if (key === first) url.searchParams.delete("tab");
      else url.searchParams.set("tab", key);
      window.history.replaceState(null, "", url);
    },
    [first]
  );

  return [tab, select];
}

export function TabList({ tabs, value, onSelect, label, idPrefix = "tab" }) {
  const onKeyDown = (event) => {
    const index = tabs.findIndex((item) => item.key === value);
    let next = null;
    if (event.key === "ArrowRight") next = tabs[(index + 1) % tabs.length].key;
    if (event.key === "ArrowLeft") next = tabs[(index - 1 + tabs.length) % tabs.length].key;
    if (event.key === "Home") next = tabs[0].key;
    if (event.key === "End") next = tabs[tabs.length - 1].key;
    if (!next) return;
    event.preventDefault();
    onSelect(next);
    document.getElementById(`${idPrefix}-${next}`)?.focus();
  };

  return (
    <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className="qp-scroll -mx-4 flex gap-1 overflow-x-auto border-b border-qp-line px-4 sm:mx-0 sm:px-0">
      {tabs.map((item) => {
        const active = value === item.key;
        return (
          <button
            key={item.key}
            type="button"
            role="tab"
            id={`${idPrefix}-${item.key}`}
            aria-selected={active}
            aria-controls={`${idPrefix}-panel-${item.key}`}
            tabIndex={active ? 0 : -1}
            onClick={() => onSelect(item.key)}
            className={`relative -mb-px flex shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-t-qp-small border-b-2 px-4 py-3 text-sm font-semibold outline-none transition-colors duration-200 focus-visible:bg-white/5 focus-visible:text-white ${
              active ? "border-qp-accent text-white" : "border-transparent text-white/45 hover:text-white/80"
            }`}
          >
            {item.label}
            {typeof item.count === "number" && item.count > 0 && (
              <span className="rounded-md bg-white/5 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-white/50">{item.count}</span>
            )}
            {item.alert && <span className="h-2 w-2 rounded-full bg-amber-300" role="img" aria-label={item.alert} />}
          </button>
        );
      })}
    </div>
  );
}

export function TabPanel({ value, tabKey, idPrefix = "tab", children, keepMounted = false }) {
  const active = value === tabKey;
  if (!active && !keepMounted) return null;
  return (
    <div
      role="tabpanel"
      id={`${idPrefix}-panel-${tabKey}`}
      aria-labelledby={`${idPrefix}-${tabKey}`}
      hidden={!active}
      className="qp-dash-enter pt-6"
    >
      {children}
    </div>
  );
}

export default function Tabs({ tabs, initial, panels, label, idPrefix = "tab" }) {
  const [tab, select] = useTabState(tabs, initial);
  return (
    <div className="min-w-0">
      <TabList tabs={tabs} value={tab} onSelect={select} label={label} idPrefix={idPrefix} />
      {tabs.map((item) => (
        <TabPanel key={item.key} value={tab} tabKey={item.key} idPrefix={idPrefix} keepMounted>
          {panels[item.key]}
        </TabPanel>
      ))}
    </div>
  );
}
