"use client";

import { useId, useMemo, useState } from "react";

import { Notice, inputClass } from "@/components/ui/controls";
import { useT } from "@/components/i18n/I18nProvider";

export const ROLE_ID_PATTERN = /^\d{5,25}$/;

export const roleHex = (color) => (color ? `#${Number(color).toString(16).padStart(6, "0")}` : "#99aab5");

function ManualRoleInput({ value, onChange, disabled, id, invalid }) {
  const t = useT();
  const generated = useId();
  const inputId = id ?? generated;
  const hintId = `${inputId}-hint`;
  const trimmed = String(value ?? "").trim();
  const bad = trimmed !== "" && !ROLE_ID_PATTERN.test(trimmed);

  return (
    <div className="flex flex-col gap-3">
      <Notice tone="neutral" title={t("The bot has not shared this server's roles yet")}>
        {t("Update or restart the quickpay bot and the role list shows up here. For now, paste the role ID.")}
      </Notice>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={inputId} className="text-sm font-semibold text-white">
          {t("Role ID")}
        </label>
        <input
          id={inputId}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          spellCheck={false}
          placeholder={t("e.g. {id}", { id: "1187364520194830336" })}
          value={value ?? ""}
          disabled={disabled}
          aria-invalid={bad || invalid ? true : undefined}
          aria-describedby={hintId}
          onChange={(event) => onChange?.(event.target.value.replace(/\s+/g, ""))}
          className={`${inputClass} font-mono`}
        />
        <p id={hintId} className={`text-xs font-medium ${bad ? "text-red-400" : "text-white/40"}`}>
          {bad
            ? t("A role ID is a number with 5 to 25 digits.")
            : t("In Discord, turn on Developer Mode (User Settings, Advanced), then right click the role in Server Settings, Roles and pick Copy Role ID.")}
        </p>
      </div>
    </div>
  );
}

function RoleListbox({ roles, value, onChange, disabled, id, invalid }) {
  const t = useT();
  const generated = useId();
  const inputId = id ?? generated;
  const listId = `${inputId}-list`;
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return roles;
    return roles.filter((role) => role.name.toLowerCase().includes(needle) || role.id === needle);
  }, [roles, query]);

  const selectedIndex = filtered.findIndex((role) => role.id === value);
  const active = filtered.length === 0 ? -1 : Math.min(activeIndex >= 0 ? activeIndex : Math.max(selectedIndex, 0), filtered.length - 1);
  const optionId = (index) => `${listId}-${index}`;
  const missing = Boolean(value) && !roles.some((role) => role.id === value);

  const reveal = (index) => {
    requestAnimationFrame(() => document.getElementById(optionId(index))?.scrollIntoView({ block: "nearest" }));
  };

  const move = (index) => {
    if (filtered.length === 0) return;
    const next = Math.max(0, Math.min(filtered.length - 1, index));
    setActiveIndex(next);
    reveal(next);
  };

  const pick = (role) => {
    if (disabled || !role || role.problem) return;
    onChange?.(role.id);
  };

  const onKeyDown = (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      move(active + 1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      move(active - 1);
    } else if (event.key === "Home" && filtered.length > 0) {
      event.preventDefault();
      move(0);
    } else if (event.key === "End" && filtered.length > 0) {
      event.preventDefault();
      move(filtered.length - 1);
    } else if (event.key === "Enter" && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      pick(filtered[active]);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      {missing && (
        <div className="flex items-start gap-2 rounded-qp-control border border-amber-400/30 bg-amber-400/[0.06] px-3 py-2.5 text-xs font-medium text-amber-300" role="status">
          <svg viewBox="0 0 20 20" className="mt-0.5 h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M10 3l8 14H2L10 3z" strokeLinejoin="round" />
            <path d="M10 8v4M10 14.5v.5" strokeLinecap="round" />
          </svg>
          <span>
            {t("The role this product gives (ID {id}) is no longer in the server. Pick another one.", { id: <span className="font-mono">{value}</span> })}
          </span>
        </div>
      )}

      <div className="relative">
        <svg
          viewBox="0 0 20 20"
          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/30"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <circle cx="9" cy="9" r="5.5" />
          <path d="M13 13l4 4" strokeLinecap="round" />
        </svg>
        <input
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? optionId(active) : undefined}
          aria-invalid={invalid ? true : undefined}
          autoComplete="off"
          spellCheck={false}
          placeholder={t("Search roles")}
          value={query}
          disabled={disabled}
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={onKeyDown}
          className={`${inputClass} pl-10`}
        />
      </div>

      <div
        id={listId}
        role="listbox"
        aria-label={t("Roles")}
        className="qp-scroll max-h-64 overflow-y-auto rounded-qp-control border border-qp-line bg-white/[0.02] p-1"
      >
        {roles.length === 0 ? (
          <p className="px-3 py-4 text-center text-xs font-medium text-white/40">
            {t("This server has no roles yet. Create one in Server Settings, Roles.")}
          </p>
        ) : filtered.length === 0 ? (
          <p className="px-3 py-4 text-center text-xs font-medium text-white/40">{t("No role matches \"{query}\".", { query: query.trim() })}</p>
        ) : (
          filtered.map((role, index) => {
            const selected = role.id === value;
            const blocked = Boolean(role.problem);
            return (
              <div
                key={role.id}
                id={optionId(index)}
                role="option"
                aria-selected={selected}
                aria-disabled={blocked || disabled || undefined}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  setActiveIndex(index);
                  pick(role);
                }}
                className={`flex items-start gap-3 rounded-qp-small px-3 py-2 transition-colors duration-150 ${
                  blocked || disabled ? "cursor-not-allowed" : "cursor-pointer"
                } ${selected ? "bg-qp-accent/15" : index === active ? "bg-white/[0.06]" : blocked ? "" : "hover:bg-white/[0.04]"} ${
                  index === active ? "ring-1 ring-inset ring-qp-accent/40" : ""
                }`}
              >
                <span
                  className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${blocked ? "opacity-40" : ""}`}
                  style={{ backgroundColor: roleHex(role.color) }}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1">
                  <span className={`block truncate text-sm font-semibold ${blocked ? "text-white/35" : "text-white"}`}>{role.name}</span>
                  {blocked && <span className="mt-0.5 block text-[11px] font-medium leading-snug text-white/35">{t.api(role.problem)}</span>}
                </span>
                {selected && (
                  <svg viewBox="0 0 20 20" className="mt-1 h-4 w-4 shrink-0 text-qp-accent" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
                    <path d="M4.5 10.5l3.5 3.5 7.5-8" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export default function RolePicker({ roles = [], value, onChange, rolesSynced, disabled, id, invalid }) {
  if (!rolesSynced) {
    return <ManualRoleInput value={value} onChange={onChange} disabled={disabled} id={id} invalid={invalid} />;
  }
  return <RoleListbox roles={roles} value={value} onChange={onChange} disabled={disabled} id={id} invalid={invalid} />;
}
