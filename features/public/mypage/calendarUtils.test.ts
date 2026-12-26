import { describe, expect, it } from "vitest";

import {
  buildCalendarCells,
  buildCalendarRange,
  formatDateTimeInputValue,
  formatDateTimeLabel,
  formatDateTimeRangeLabel,
  formatDday,
  getDateKeysBetween,
  getDaysInMonth,
  getMondayFirstWeekday,
  isOverlappingDisplayMonth,
  moveDisplayMonth,
  parseCalendarDateParts,
  toApiDateTimeValue,
  toDaySerial,
  toKstDateParts,
  toTimestamp,
} from "./calendarUtils";

describe("한국 표준시 날짜 변환", () => {
  it("UTC 15시를 경계로 한국 날짜와 연도를 넘긴다", () => {
    expect(toKstDateParts(new Date("2026-12-31T14:59:59Z"))).toEqual({
      year: 2026,
      month: 12,
      day: 31,
    });
    expect(toKstDateParts(new Date("2026-12-31T15:00:00Z"))).toEqual({
      year: 2027,
      month: 1,
      day: 1,
    });
  });

  it("시간대가 없는 API 일시는 실행 환경의 시간대와 관계없이 적힌 날짜로 읽는다", () => {
    expect(parseCalendarDateParts("2026-03-01T00:00:00")).toEqual({
      year: 2026,
      month: 3,
      day: 1,
    });
    expect(parseCalendarDateParts("2026-03-01T23:59:59")).toEqual({
      year: 2026,
      month: 3,
      day: 1,
    });
  });

  it("해석할 수 없는 날짜는 화면별 빈 값으로 처리한다", () => {
    expect(parseCalendarDateParts("미정")).toBeNull();
    expect(formatDateTimeInputValue("미정")).toBe("");
    expect(formatDateTimeLabel("미정")).toBe("-");
    expect(toTimestamp("미정")).toBe(0);
  });

  it("자정을 24시가 아닌 다음 날 00시로 입력란에 표시한다", () => {
    expect(formatDateTimeInputValue("Tue, 31 Mar 2026 15:00:00 GMT")).toBe("2026-04-01T00:00");
  });

  it("입력란의 분 단위 값에만 API가 요구하는 초를 붙인다", () => {
    expect(toApiDateTimeValue(" 2026-03-08T18:00 ")).toBe("2026-03-08T18:00:00");
    expect(toApiDateTimeValue("2026-03-08T18:00:30")).toBe("2026-03-08T18:00:30");
    expect(toApiDateTimeValue("  ")).toBe("");
  });
});

describe("월 계산", () => {
  it.each([
    [2026, 2, 28],
    [2028, 2, 29],
    [2100, 2, 28],
    [2000, 2, 29],
    [2026, 4, 30],
    [2026, 12, 31],
  ])("%i년 %i월의 마지막 날은 %i일이다", (year, month, days) => {
    expect(getDaysInMonth(year, month)).toBe(days);
  });

  it("월요일을 0, 일요일을 6으로 계산한다", () => {
    expect(getMondayFirstWeekday(2026, 6)).toBe(0);
    expect(getMondayFirstWeekday(2026, 3)).toBe(6);
  });

  it("1월과 12월에서 연도를 함께 이동한다", () => {
    expect(moveDisplayMonth({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 });
    expect(moveDisplayMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
    expect(moveDisplayMonth({ year: 2026, month: 11 }, 1)).toEqual({ year: 2026, month: 12 });
  });

  it("조회 범위에 표시 중인 연도와 올해, 내년을 모두 포함한다", () => {
    const today = { year: 2026, month: 12, day: 26 };

    expect(buildCalendarRange({ year: 2025, month: 1 }, today)).toEqual({
      from: "2025-01-01T00:00:00",
      to: "2027-12-31T23:59:59",
    });
    expect(buildCalendarRange({ year: 2028, month: 1 }, today)).toEqual({
      from: "2026-01-01T00:00:00",
      to: "2028-12-31T23:59:59",
    });
  });
});

describe("일정 기간 계산", () => {
  it("연도가 바뀌어도 남은 일수와 지난 일수를 하루 단위로 센다", () => {
    const newYear = toDaySerial({ year: 2027, month: 1, day: 1 });

    expect(formatDday(newYear, newYear - 1)).toBe("D-1");
    expect(formatDday(newYear, newYear)).toBe("D-Day");
    expect(formatDday(newYear, toDaySerial({ year: 2027, month: 1, day: 3 }))).toBe("D+2");
  });

  it("윤일을 포함해 시작일부터 종료일까지 날짜를 만든다", () => {
    const start = toDaySerial({ year: 2028, month: 2, day: 28 });
    const end = toDaySerial({ year: 2028, month: 3, day: 1 });

    expect(getDateKeysBetween(start, end)).toEqual(["2028-02-28", "2028-02-29", "2028-03-01"]);
    expect(getDateKeysBetween(end, start)).toEqual([]);
  });

  it("월의 첫날이나 마지막 날에 하루만 걸친 일정도 포함한다", () => {
    const march = { year: 2026, month: 3 };
    const first = toDaySerial({ ...march, day: 1 });
    const last = toDaySerial({ ...march, day: 31 });

    expect(isOverlappingDisplayMonth(first - 5, first, march)).toBe(true);
    expect(isOverlappingDisplayMonth(last, last + 5, march)).toBe(true);
    expect(isOverlappingDisplayMonth(first - 5, last + 5, march)).toBe(true);
    expect(isOverlappingDisplayMonth(first - 5, first - 1, march)).toBe(false);
    expect(isOverlappingDisplayMonth(last + 1, last + 5, march)).toBe(false);
  });

  it("같은 날에 끝나는 일정만 종료 날짜를 생략한다", () => {
    expect(formatDateTimeRangeLabel("2026-03-08T18:00:00", "2026-03-08T20:00:00")).toBe(
      "3. 08 18:00 - 20:00",
    );
    expect(formatDateTimeRangeLabel("2026-03-08T18:00:00", "2027-03-08T20:00:00")).toBe(
      "3. 08 18:00 - 3. 08 20:00",
    );
  });
});

describe("buildCalendarCells", () => {
  it("일요일에 시작하는 달의 앞뒤를 채워 여섯 주를 만든다", () => {
    const cells = buildCalendarCells({ year: 2026, month: 3 }, "", new Set(), new Set());

    expect(cells).toHaveLength(42);
    expect(cells.findIndex((cell) => cell.day === 1)).toBe(6);
    expect(cells.filter((cell) => cell.day !== null)).toHaveLength(31);
    expect(cells.map((cell) => cell.weekdayIndex)).toEqual(cells.map((_, index) => index % 7));
  });

  it("월요일에 시작하는 28일짜리 달에는 빈 칸을 만들지 않는다", () => {
    const cells = buildCalendarCells({ year: 2027, month: 2 }, "", new Set(), new Set());

    expect(cells).toHaveLength(28);
    expect(cells.every((cell) => cell.day !== null)).toBe(true);
  });

  it("오늘, 일정, 과제 순으로 표시하고 다른 달의 같은 날은 표시하지 않는다", () => {
    const cells = buildCalendarCells(
      { year: 2026, month: 3 },
      "2026-03-01",
      new Set(["2026-03-01", "2026-03-02", "2026-04-05"]),
      new Set(["2026-03-01", "2026-03-02", "2026-03-03"]),
    );
    /** 지정한 날짜의 칸에 적용된 표시를 찾습니다. */
    const markerOf = (day: number) => cells.find((cell) => cell.day === day)?.marker;

    expect([1, 2, 3, 5].map(markerOf)).toEqual(["today", "schedule", "homework", "none"]);
  });
});
