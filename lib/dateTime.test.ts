import { describe, expect, it } from "vitest";

import {
  formatKst,
  getKstDateParts,
  getKstDateTimeParts,
  getKstDayDiff,
  getKstTodayIsoDate,
  getKstTodayParts,
  isKstPast,
  isValidKstDateTime,
  parseKstDate,
  parseKstDateTime,
  toKstTimestamp,
} from "./dateTime";

/** 해석한 시각을 UTC 문자열로 바꿔 실행 환경의 시간대와 관계없이 비교합니다. */
const toUtc = (value: string) => parseKstDateTime(value)?.toISOString() ?? null;

/** 어느 화면에서도 날짜로 표시하면 안 되는 값입니다. */
const INVALID_VALUES = [
  "",
  " ",
  "-",
  "invalid",
  "Invalid Date",
  "null",
  "2026",
  "2026-3-1",
  "2026-02-30",
  "2026-02-30T10:00:00",
  "2027-02-29",
  "2026-04-31T00:00:00Z",
  "0000-01-01T00:00:00",
  "2026-00-10",
  "2026-13-01T00:00:00",
  "2026-03-00",
  "2026-03-01T24:00:00",
  "2026-03-01T10:60:00",
  "2026-03-01T10:00:60",
  "2026-03-01T10",
  "2026-03-01T10:00:00+09:60",
  "2026-03-01T10:00:00+24:00",
  "2026-03-01T10:00:00-24:00",
  "2026-03-01T10:00:00+9:00",
  "2026-03-01Z",
  "2026-03-01+09:00",
  "20260-03-01T10:00:00",
  "2026-03-01T10:00:00 ",
  "Mon, 30 Feb 2026 15:00:00 GMT",
];

describe("parseKstDateTime", () => {
  it.each([
    ["2026-03-14", "2026-03-13T15:00:00.000Z"],
    ["2026-03-14T23:59", "2026-03-14T14:59:00.000Z"],
    ["2026-03-14T23:59:59", "2026-03-14T14:59:59.000Z"],
    ["2026-03-14 23:59:59", "2026-03-14T14:59:59.000Z"],
    ["2026-02-24T13:52:03.336879", "2026-02-24T04:52:03.336Z"],
    ["2026-02-24T13:52:03.5", "2026-02-24T04:52:03.500Z"],
    ["2028-02-29T00:00:00", "2028-02-28T15:00:00.000Z"],
    // 미국에서 서머타임으로 건너뛰는 시각도 한국 시간으로는 존재합니다.
    ["2026-03-08T02:30:00", "2026-03-07T17:30:00.000Z"],
  ])("시간대가 없는 %s는 한국 시간으로 해석한다", (value, expected) => {
    expect(toUtc(value)).toBe(expected);
  });

  it.each([
    ["2026-03-14T14:59:59Z", "2026-03-14T14:59:59.000Z"],
    ["2026-03-14T14:59:59.123456Z", "2026-03-14T14:59:59.123Z"],
    ["2026-03-14T23:59:59+09:00", "2026-03-14T14:59:59.000Z"],
    ["2026-03-14T09:59:59-05:00", "2026-03-14T14:59:59.000Z"],
    ["2026-03-14T20:29+05:30", "2026-03-14T14:59:00.000Z"],
    ["2026-03-14T00:00:00+23:59", "2026-03-13T00:01:00.000Z"],
    ["Tue, 31 Mar 2026 15:00:00 GMT", "2026-03-31T15:00:00.000Z"],
  ])("시간대가 적힌 %s는 그 시간대로 해석한다", (value, expected) => {
    expect(toUtc(value)).toBe(expected);
  });

  it.each(INVALID_VALUES)("존재하지 않거나 형식이 다른 %j를 보정하지 않고 거부한다", (value) => {
    expect(parseKstDateTime(value)).toBeNull();
    expect(parseKstDate(value)).toBeNull();
    expect(isValidKstDateTime(value)).toBe(false);
  });

  it("100년 이전 연도를 1900년대로 바꾸지 않고, 네 자리로 표시할 수 없는 연도는 거부한다", () => {
    expect(formatKst("0050-01-02T03:04:00", "YYYY-MM-DDTHH:mm")).toBe("0050-01-02T03:04");
    expect(formatKst("0001-01-01T00:00:00", "YYYY-MM-DD")).toBe("0001-01-01");
    expect(formatKst("9999-12-31T23:59:59", "YYYY-MM-DD")).toBe("9999-12-31");
    expect(parseKstDateTime("9999-12-31T23:59:59Z")).toBeNull();
    expect(parseKstDateTime("0001-01-01T00:00:00+23:00")).toBeNull();
  });
});

describe("isValidKstDateTime", () => {
  it("날짜만 있는 값은 0시로 오인하지 않도록 거부한다", () => {
    expect(isValidKstDateTime("2026-03-14T00:00")).toBe(true);
    expect(isValidKstDateTime("2026-03-14 00:00:00")).toBe(true);
    expect(isValidKstDateTime("2026-03-14")).toBe(false);
    expect(isValidKstDateTime(null)).toBe(false);
  });
});

describe("한국 시간 자정 경계", () => {
  /** 한국 시간 3월 14일 23시 59분 59초입니다. */
  const beforeMidnight = new Date("2026-03-14T14:59:59Z");
  /** 한국 시간 3월 15일 0시 0분 0초입니다. */
  const midnight = new Date("2026-03-14T15:00:00Z");

  it("오늘 날짜가 한국 자정에 바뀐다", () => {
    expect(getKstTodayIsoDate(beforeMidnight)).toBe("2026-03-14");
    expect(getKstTodayIsoDate(midnight)).toBe("2026-03-15");
    expect(getKstTodayParts(new Date("2026-12-31T15:00:00Z"))).toEqual({
      year: 2027,
      month: 1,
      day: 1,
    });
  });

  it("유효하지 않은 기준 시각으로 오늘 날짜를 만들지 않는다", () => {
    expect(() => getKstTodayIsoDate(new Date(Number.NaN))).toThrow(RangeError);
  });

  it("D-Day가 남은 시간이 아니라 한국 날짜에 따라 바뀐다", () => {
    const deadline = "2026-03-15T23:59:00";

    expect(getKstDayDiff(deadline, beforeMidnight)).toBe(1);
    expect(getKstDayDiff(deadline, midnight)).toBe(0);
    expect(getKstDayDiff("2026-03-15T00:00:00", beforeMidnight)).toBe(1);
    expect(getKstDayDiff("2026-03-14T23:59:59", midnight)).toBe(-1);
    expect(getKstDayDiff("2027-01-01T00:00:00", "2026-12-31T23:59:59")).toBe(1);
  });

  it("마감 시각이 지난 순간부터 지난 것으로 판정한다", () => {
    expect(isKstPast("2026-03-14T23:59:59", beforeMidnight)).toBe(false);
    expect(isKstPast("2026-03-14T23:59:59", beforeMidnight.getTime() + 1)).toBe(true);
    expect(isKstPast("2026-03-14T14:59:59Z", midnight)).toBe(true);
  });
});

describe("formatKst", () => {
  it.each([
    ["YYYY.MM.DD", "2026.03.05"],
    ["YYYY.MM.DD HH:mm", "2026.03.05 00:07"],
    ["YYYY-MM-DD", "2026-03-05"],
    ["YYYY-MM-DDTHH:mm", "2026-03-05T00:07"],
    ["YYYY. MM. DD. HH:mm", "2026. 03. 05. 00:07"],
    ["YY. MM. DD. HH:mm", "26. 03. 05. 00:07"],
    ["YY.MM.DD HH:mm", "26.03.05 00:07"],
    ["YYYY. M. D. HH:mm", "2026. 3. 5. 00:07"],
    ["M월 D일 (ddd)", "3월 5일 (목)"],
    ["M월 D일 HH시", "3월 5일 00시"],
  ])("%s 형식으로 표시한다", (pattern, expected) => {
    expect(formatKst("2026-03-05T00:07:09", pattern)).toBe(expected);
    expect(formatKst("2026-03-04T15:07:09Z", pattern)).toBe(expected);
    expect(formatKst(Date.UTC(2026, 2, 4, 15, 7), pattern)).toBe(expected);
  });

  it.each([null, undefined, Number.NaN, new Date(Number.NaN), ...INVALID_VALUES])(
    "해석할 수 없는 %j는 -로 표시한다",
    (value) => {
      expect(formatKst(value, "YYYY.MM.DD HH:mm")).toBe("-");
      expect(formatKst(value, "YYYY.MM.DD HH:mm", "미정")).toBe("미정");
      expect(getKstDateTimeParts(value)).toBeNull();
      expect(getKstDateParts(value)).toBeNull();
      expect(getKstDayDiff(value)).toBeNull();
      expect(getKstDayDiff("2026-03-01", value ?? null)).toBeNull();
      expect(isKstPast(value)).toBe(false);
      expect(toKstTimestamp(value)).toBeNaN();
      expect(toKstTimestamp(value, 0)).toBe(0);
    },
  );
});
