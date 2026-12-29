// @ts-nocheck  (ported from the web test suite, reading-week.test.mjs)
import assert from "node:assert/strict";
import { addDays, dayStart, localDay } from "@/lib/compass/dates";

const iso = (zone, day) => dayStart(zone, day).toISOString();

describe("dayStart", () => {
  it("is local midnight, however far from UTC", () => {
    assert.equal(iso("UTC", "2026-03-09"), "2026-03-09T00:00:00.000Z");
    assert.equal(iso("Pacific/Kiritimati", "2026-03-09"), "2026-03-08T10:00:00.000Z");
    assert.equal(iso("Pacific/Pago_Pago", "2026-03-09"), "2026-03-09T11:00:00.000Z");
    assert.equal(iso("Asia/Kathmandu", "2026-03-09"), "2026-03-08T18:15:00.000Z");
  });

  it("follows DST, so a week can be 167 or 169 hours", () => {
    const hours = (zone, day) =>
      (dayStart(zone, addDays(day, 7)) - dayStart(zone, day)) / 3_600_000;
    assert.equal(iso("America/New_York", "2026-03-08"), "2026-03-08T05:00:00.000Z");
    assert.equal(iso("America/New_York", "2026-03-09"), "2026-03-09T04:00:00.000Z");
    assert.equal(hours("America/New_York", "2026-03-02"), 167);
    assert.equal(hours("America/New_York", "2026-10-26"), 169);
    assert.equal(hours("Australia/Lord_Howe", "2026-03-30"), 168.5);
  });

  it("begins at the first minute there is when midnight is skipped", () => {
    // Santiago's clocks go from 23:59 on the 5th to 01:00 on the 6th.
    assert.equal(iso("America/Santiago", "2026-09-06"), "2026-09-06T04:00:00.000Z");
  });

  it("splits the days exactly, in every zone, through a year", () => {
    for (const zone of ["America/Santiago", "Africa/Cairo", "America/Havana", "Asia/Kolkata"])
      for (let day = "2026-01-01"; day < "2027-01-01"; day = addDays(day, 1)) {
        const at = dayStart(zone, day);
        assert.equal(localDay(zone, at), day, `${zone} ${day}`);
        assert.equal(localDay(zone, new Date(at - 1)), addDays(day, -1), `${zone} before ${day}`);
      }
  });

  it("uses UTC for a zone nobody knows", () => {
    assert.equal(iso("Mars/Olympus", "2026-03-09"), "2026-03-09T00:00:00.000Z");
  });
});
