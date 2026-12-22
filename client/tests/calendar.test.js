import test from "node:test";
import assert from "node:assert/strict";
import {
  ETHIOPIAN_MONTHS,
  ethiopianDaysInMonth,
  ethiopianToIso,
  formatDate,
  isEthiopianLeapYear,
  isoToEthiopian,
  parseIso,
  todayIso,
  toLocalIsoDate,
  weekdayOfIso,
} from "../src/lib/calendar.js";

const eth = (year, month, day) => ({ year, month, day });

test("thirteen months in the official order", () => {
  assert.equal(ETHIOPIAN_MONTHS.length, 13);
  assert.equal(ETHIOPIAN_MONTHS[0], "Meskerem");
  assert.equal(ETHIOPIAN_MONTHS[3], "Tahsas");
  assert.equal(ETHIOPIAN_MONTHS[12], "Pagume");
});

test("known reference dates convert both ways", () => {
  const cases = [
    ["2025-09-11", eth(2018, 1, 1)], // Enkutatash 2018
    ["2026-09-11", eth(2019, 1, 1)], // Enkutatash 2019
    ["2026-01-07", eth(2018, 4, 29)], // Genna
    ["2024-01-07", eth(2016, 4, 28)], // Genna after a leap year
    ["2024-02-29", eth(2016, 6, 21)], // Gregorian leap day
    ["2000-01-01", eth(1992, 4, 22)],
  ];
  for (const [iso, e] of cases) {
    assert.deepEqual(isoToEthiopian(iso), e, iso);
    assert.equal(ethiopianToIso(e.year, e.month, e.day), iso);
  }
});

test("New Year boundary after a normal year (Pagume 5)", () => {
  assert.deepEqual(isoToEthiopian("2025-09-10"), eth(2017, 13, 5));
  assert.deepEqual(isoToEthiopian("2025-09-11"), eth(2018, 1, 1));
  assert.equal(ethiopianDaysInMonth(2017, 13), 5);
});

test("New Year boundary after a leap year (Pagume 6)", () => {
  assert.equal(isEthiopianLeapYear(2015), true);
  assert.equal(ethiopianDaysInMonth(2015, 13), 6);
  assert.deepEqual(isoToEthiopian("2023-09-11"), eth(2015, 13, 6));
  assert.deepEqual(isoToEthiopian("2023-09-12"), eth(2016, 1, 1));
  assert.equal(ethiopianToIso(2015, 13, 6), "2023-09-11");
});

test("upcoming leap year 2019 E.C. has Pagume 6 = 2027-09-11", () => {
  assert.equal(isEthiopianLeapYear(2019), true);
  assert.equal(ethiopianToIso(2019, 13, 6), "2027-09-11");
  assert.equal(ethiopianToIso(2020, 1, 1), "2027-09-12");
});

test("impossible Ethiopian dates are rejected", () => {
  assert.throws(() => ethiopianToIso(2018, 13, 6), RangeError); // not a leap year
  assert.throws(() => ethiopianToIso(2018, 1, 31), RangeError);
  assert.throws(() => ethiopianToIso(2018, 14, 1), RangeError);
  assert.throws(() => ethiopianToIso(2018, 1, 0), RangeError);
});

test("every day for 40 years round-trips without drift", () => {
  let previous = null;
  for (let t = Date.UTC(1995, 0, 1); t <= Date.UTC(2035, 0, 1); t += 864e5) {
    const iso = new Date(t).toISOString().slice(0, 10);
    const e = isoToEthiopian(iso);
    assert.ok(
      e.day >= 1 && e.day <= ethiopianDaysInMonth(e.year, e.month),
      iso,
    );
    assert.equal(ethiopianToIso(e.year, e.month, e.day), iso);
    if (previous) {
      // consecutive Gregorian days are consecutive Ethiopian days
      const sameMonth = previous.year === e.year && previous.month === e.month;
      if (sameMonth) assert.equal(e.day, previous.day + 1, iso);
      else assert.equal(e.day, 1, iso);
    }
    previous = e;
  }
});

test("weekday is independent of the computer's time zone", () => {
  assert.equal(weekdayOfIso("2025-09-11"), 4); // Thursday
  assert.equal(weekdayOfIso("2026-12-22"), 2); // Tuesday
});

test("invalid ISO strings are rejected", () => {
  assert.equal(parseIso("2026-02-30"), null);
  assert.equal(parseIso("not a date"), null);
  assert.equal(isoToEthiopian(""), null);
});

test("UTC timestamps become the Addis Ababa calendar day", () => {
  // 21:30 UTC is already 00:30 the next day in Addis Ababa (UTC+3).
  assert.equal(toLocalIsoDate("2026-09-10 21:30:00"), "2026-09-11");
  assert.equal(toLocalIsoDate("2026-09-10 20:59:59"), "2026-09-10");
  assert.equal(toLocalIsoDate("2026-09-10T21:00:00.000Z"), "2026-09-11");
  // Plain DATE values are never shifted.
  assert.equal(toLocalIsoDate("2026-09-10"), "2026-09-10");
  assert.equal(todayIso(new Date("2026-12-21T21:30:00Z")), "2026-12-22");
});

test("display format per calendar; stored value is unchanged", () => {
  const stored = "2026-12-22";
  assert.equal(formatDate(stored, "gregorian"), "2026-12-22");
  assert.equal(formatDate(stored, "ethiopian"), "Tahsas 13, 2019 E.C.");
  assert.equal(formatDate("2025-09-11", "ethiopian"), "Meskerem 1, 2018 E.C.");
  assert.equal(formatDate("2023-09-11", "ethiopian"), "Pagume 6, 2015 E.C.");
  assert.equal(formatDate(null, "ethiopian"), "Not specified");
  assert.equal(stored, "2026-12-22");
});
