import { describe, expect, it } from "vitest";
import {
  GAME_TIME_ZONE,
  addDays,
  dateKeyInZone,
  dayNumber,
  daysBetween,
  formatCountdown,
  isValidDateKey,
  msUntilNextMidnight,
} from "./date";

const HOUR = 3_600_000;

describe("isValidDateKey", () => {
  it.each(["2026-11-24", "2028-02-29", "2027-12-31", "2027-01-01"])("accepts %s", (key) => {
    expect(isValidDateKey(key)).toBe(true);
  });

  it.each(["2027-02-29", "2026-13-01", "2026-00-10", "2026-04-31", "2026-1-5", "26-11-24", "", "tomorrow", "2026-11-24T00:00"])(
    "rejects %j",
    (key) => {
      expect(isValidDateKey(key)).toBe(false);
    },
  );
});

describe("day arithmetic", () => {
  it("numbers days from the Unix epoch", () => {
    expect(dayNumber("1970-01-01")).toBe(0);
    expect(dayNumber("1970-01-02")).toBe(1);
  });

  it("counts days between keys in either direction", () => {
    expect(daysBetween("2026-11-24", "2026-11-30")).toBe(6);
    expect(daysBetween("2026-11-30", "2026-11-24")).toBe(-6);
    expect(daysBetween("2026-12-31", "2027-01-01")).toBe(1);
    expect(daysBetween("2028-02-28", "2028-03-01")).toBe(2);
  });

  it("adds and subtracts days across months, years and leap days", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
    expect(addDays("2026-11-24", 0)).toBe("2026-11-24");
    expect(addDays("2026-11-24", 365)).toBe("2027-11-24");
  });

  it("is not skewed by DST weekends", () => {
    expect(addDays("2027-03-13", 1)).toBe("2027-03-14");
    expect(addDays("2027-03-14", 1)).toBe("2027-03-15");
    expect(addDays("2027-11-06", 2)).toBe("2027-11-08");
  });
});

describe("dateKeyInZone", () => {
  it("defaults to Pacific time", () => {
    expect(GAME_TIME_ZONE).toBe("America/Los_Angeles");
    expect(dateKeyInZone(new Date("2026-11-25T07:59:59.999Z"))).toBe("2026-11-24");
    expect(dateKeyInZone(new Date("2026-11-25T08:00:00Z"))).toBe("2026-11-25");
  });

  it("follows PDT in summer", () => {
    expect(dateKeyInZone(new Date("2027-07-01T06:59:59Z"))).toBe("2027-06-30");
    expect(dateKeyInZone(new Date("2027-07-01T07:00:00Z"))).toBe("2027-07-01");
  });

  it("rolls over the year at Pacific midnight", () => {
    expect(dateKeyInZone(new Date("2027-01-01T07:59:00Z"))).toBe("2026-12-31");
    expect(dateKeyInZone(new Date("2027-01-01T08:00:00Z"))).toBe("2027-01-01");
  });

  it("works for other zones", () => {
    const t = new Date("2026-11-25T07:30:00Z");
    expect(dateKeyInZone(t, "UTC")).toBe("2026-11-25");
    expect(dateKeyInZone(t, "Asia/Tokyo")).toBe("2026-11-25");
    expect(dateKeyInZone(t, "Pacific/Honolulu")).toBe("2026-11-24");
  });
});

describe("msUntilNextMidnight", () => {
  it("counts down to the next Pacific midnight", () => {
    expect(msUntilNextMidnight(new Date("2026-11-25T07:59:00Z"))).toBe(60_000);
    expect(msUntilNextMidnight(new Date("2026-11-25T08:00:00Z"))).toBe(24 * HOUR);
    expect(msUntilNextMidnight(new Date("2026-11-25T20:00:00Z"))).toBe(12 * HOUR);
    expect(msUntilNextMidnight(new Date("2026-11-25T07:59:59.250Z"))).toBe(750);
  });

  it("handles the short spring-forward day and the long fall-back day", () => {
    expect(msUntilNextMidnight(new Date("2027-03-14T08:00:00Z"))).toBe(23 * HOUR);
    expect(msUntilNextMidnight(new Date("2027-03-14T10:00:00Z"))).toBe(21 * HOUR); // 03:00 PDT
    expect(msUntilNextMidnight(new Date("2027-11-07T07:00:00Z"))).toBe(25 * HOUR);
    expect(msUntilNextMidnight(new Date("2027-11-07T10:00:00Z"))).toBe(22 * HOUR); // 02:00 PST
  });

  it("is always positive and at most 25 hours over a whole year", () => {
    for (let t = Date.parse("2026-12-01T00:00:00Z"); t < Date.parse("2027-12-01T00:00:00Z"); t += 37 * 60_000 * 7) {
      const ms = msUntilNextMidnight(new Date(t));
      expect(ms).toBeGreaterThan(0);
      expect(ms).toBeLessThanOrEqual(25 * HOUR);
      expect(dateKeyInZone(new Date(t + ms))).toBe(addDays(dateKeyInZone(new Date(t)), 1));
      expect(dateKeyInZone(new Date(t + ms - 1))).toBe(dateKeyInZone(new Date(t)));
    }
  });

  it("supports other zones", () => {
    expect(msUntilNextMidnight(new Date("2026-11-25T23:00:00Z"), "UTC")).toBe(HOUR);
  });
});

describe("formatCountdown", () => {
  it.each([
    [0, "00:00:00"],
    [999, "00:00:00"],
    [1000, "00:00:01"],
    [61_000, "00:01:01"],
    [HOUR, "01:00:00"],
    [24 * HOUR - 1, "23:59:59"],
    [25 * HOUR, "25:00:00"],
    [-5000, "00:00:00"],
  ])("%i ms → %s", (ms, text) => {
    expect(formatCountdown(ms)).toBe(text);
  });
});
