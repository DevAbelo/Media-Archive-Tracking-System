import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, X } from "lucide-react";
import { usePreferences } from "../context/PreferencesContext";
import {
  ETHIOPIAN_MONTHS,
  WEEKDAYS,
  ethiopianDaysInMonth,
  ethiopianToIso,
  formatDate,
  formatEthiopian,
  isoToEthiopian,
  parseIso,
  todayIso,
  toLocalIsoDate,
  weekdayOfIso,
} from "../lib/calendar";

const MIN_YEAR = 1890; // E.C. ≈ 1897 G.C.
const MAX_YEAR = 2200; // E.C. ≈ 2207 G.C.

// Shows a stored date (DATE or UTC TIMESTAMP) in the user's calendar.
export function DateText({ value }) {
  const { calendar } = usePreferences();
  const iso = toLocalIsoDate(value);
  return (
    <time
      dateTime={iso || undefined}
      title={iso && calendar === "ethiopian" ? `Gregorian: ${iso}` : undefined}
    >
      {formatDate(value, calendar)}
    </time>
  );
}

// Date field whose value is always a Gregorian "YYYY-MM-DD" string ("" = none).
// Controlled: value + onChange(iso). Uncontrolled (plain forms): name + defaultValue.
export function DateInput({ onChange, ...props }) {
  const { calendar } = usePreferences();
  if (calendar === "ethiopian")
    return <EthiopianDatePicker onChange={onChange} {...props} />;
  // Gregorian: the original native date input, unchanged.
  return (
    <input
      type="date"
      {...props}
      onChange={onChange ? (e) => onChange(e.target.value) : undefined}
    />
  );
}

function EthiopianDatePicker({
  id,
  name,
  value,
  defaultValue = "",
  onChange,
  "aria-describedby": describedBy,
}) {
  const controlled = value !== undefined;
  const [inner, setInner] = useState(defaultValue || "");
  const iso = parseIso(controlled ? value : inner)
    ? controlled
      ? value
      : inner
    : "";
  const selected = iso ? isoToEthiopian(iso) : null;
  const today = todayIso();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(() => {
    const e = selected || isoToEthiopian(today);
    return { year: e.year, month: e.month };
  });
  const [yearText, setYearText] = useState(String(view.year));
  const root = useRef(null),
    trigger = useRef(null),
    grid = useRef(null);

  useEffect(() => setYearText(String(view.year)), [view.year]);

  // Close on outside click or Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e) => {
      if (!root.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Move focus into the grid when the picker opens.
  useEffect(() => {
    if (!open) return;
    const target =
      grid.current?.querySelector('[aria-pressed="true"]') ||
      grid.current?.querySelector(".is-today") ||
      grid.current?.querySelector("button");
    target?.focus();
  }, [open]);

  function commit(next) {
    if (!controlled) setInner(next);
    onChange?.(next);
  }

  function openPicker() {
    const e = selected || isoToEthiopian(today);
    setView({ year: e.year, month: e.month });
    setOpen((o) => !o);
  }

  function shiftMonth(delta) {
    setView(({ year, month }) => {
      let m = month + delta,
        y = year;
      if (m < 1) {
        m = 13;
        y -= 1;
      } else if (m > 13) {
        m = 1;
        y += 1;
      }
      if (y < MIN_YEAR || y > MAX_YEAR) return { year, month };
      return { year: y, month: m };
    });
  }

  function choose(day) {
    commit(ethiopianToIso(view.year, view.month, day));
    setOpen(false);
    trigger.current?.focus();
  }

  const days = useMemo(() => {
    const count = ethiopianDaysInMonth(view.year, view.month);
    const firstIso = ethiopianToIso(view.year, view.month, 1);
    return { count, offset: weekdayOfIso(firstIso) };
  }, [view.year, view.month]);

  // Arrow keys move between days of the visible month.
  function onGridKey(e) {
    const moves = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (!(e.key in moves)) return;
    const buttons = [...grid.current.querySelectorAll("button")];
    const i = buttons.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    const next = Math.min(buttons.length - 1, Math.max(0, i + moves[e.key]));
    buttons[next].focus();
  }

  const label = selected ? formatEthiopian(selected) : "Select a date";

  return (
    <div
      className="eth-date"
      ref={root}
      onClick={(e) => {
        // Inside a <label>, clicks on plain text would be forwarded to the
        // trigger button and toggle the picker; only real controls act.
        if (!e.target.closest("button, select, input")) e.preventDefault();
      }}
    >
      {name && <input type="hidden" name={name} value={iso} />}
      <div className="eth-date-control">
        <button
          type="button"
          id={id}
          ref={trigger}
          className={"date-trigger" + (selected ? "" : " is-empty")}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-describedby={describedBy}
          onClick={openPicker}
        >
          <CalendarDays size={16} aria-hidden="true" />
          <span>{label}</span>
        </button>
        {selected && (
          <button
            type="button"
            className="icon-button date-clear"
            aria-label="Clear date"
            onClick={() => commit("")}
          >
            <X size={15} />
          </button>
        )}
      </div>
      {selected && <small className="date-equivalent">{iso} (Gregorian)</small>}
      {open && (
        <div
          className="date-popover"
          role="dialog"
          aria-label="Choose an Ethiopian calendar date"
        >
          <div className="date-popover-head">
            <button
              type="button"
              className="icon-button"
              aria-label="Previous month"
              onClick={() => shiftMonth(-1)}
            >
              <ChevronLeft size={18} />
            </button>
            <select
              aria-label="Month"
              value={view.month}
              onChange={(e) =>
                setView((v) => ({ ...v, month: Number(e.target.value) }))
              }
            >
              {ETHIOPIAN_MONTHS.map((m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                </option>
              ))}
            </select>
            <input
              aria-label="Year (Ethiopian calendar)"
              inputMode="numeric"
              className="date-year"
              maxLength={4}
              value={yearText}
              onFocus={(e) => e.target.select()}
              onKeyDown={(e) => {
                // Arrow keys step the year, like a number field.
                const step = { ArrowUp: 1, ArrowDown: -1 }[e.key];
                if (!step) return;
                e.preventDefault();
                const y = view.year + step;
                if (y >= MIN_YEAR && y <= MAX_YEAR) {
                  setView((v) => ({ ...v, year: y }));
                  setYearText(String(y));
                }
              }}
              onChange={(e) => {
                const text = e.target.value.replace(/\D/g, "").slice(0, 4);
                setYearText(text);
                const y = Number(text);
                if (y >= MIN_YEAR && y <= MAX_YEAR)
                  setView((v) => ({ ...v, year: y }));
              }}
              onBlur={() => setYearText(String(view.year))}
            />
            <button
              type="button"
              className="icon-button"
              aria-label="Next month"
              onClick={() => shiftMonth(1)}
            >
              <ChevronRight size={18} />
            </button>
          </div>
          <div className="date-weekdays" aria-hidden="true">
            {WEEKDAYS.map((d) => (
              <span key={d}>{d}</span>
            ))}
          </div>
          <div className="date-grid" ref={grid} onKeyDown={onGridKey}>
            {Array.from({ length: days.offset }, (_, i) => (
              <span key={"blank" + i} />
            ))}
            {Array.from({ length: days.count }, (_, i) => {
              const day = i + 1;
              const dayIso = ethiopianToIso(view.year, view.month, day);
              const isSelected = dayIso === iso;
              return (
                <button
                  type="button"
                  key={day}
                  className={dayIso === today ? "is-today" : undefined}
                  aria-pressed={isSelected}
                  aria-label={`${formatEthiopian({ year: view.year, month: view.month, day })}, Gregorian ${dayIso}`}
                  onClick={() => choose(day)}
                >
                  {day}
                </button>
              );
            })}
          </div>
          <div className="date-popover-foot">
            <button
              type="button"
              className="text-button"
              onClick={() => {
                commit(today);
                setOpen(false);
                trigger.current?.focus();
              }}
            >
              Today
            </button>
            <span className="muted">
              {view.month === 13
                ? `Pagume has ${days.count} days in ${view.year}`
                : `${ETHIOPIAN_MONTHS[view.month - 1]} ${view.year} E.C.`}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
