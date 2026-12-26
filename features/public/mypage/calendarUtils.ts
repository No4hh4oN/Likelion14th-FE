"use client";

import {
  formatKst,
  getKstDateTimeParts,
  getKstTodayParts,
  parseKstDate,
  toKstTimestamp,
  type KstDateParts,
} from "@/lib/dateTime";

export type { KstDateParts };

/** 날짜를 일 단위 serial 값으로 계산할 때 사용하는 밀리초 상수입니다. */
export const DAY_MS = 24 * 60 * 60 * 1000;

/** 월요일 시작 기준 캘린더 헤더 라벨입니다. */
export const WEEKDAY_LABELS = [
  "월",
  "화",
  "수",
  "목",
  "금",
  "토",
  "일",
] as const;

export type DisplayMonth = {
  year: number;
  month: number;
};

export type DayMarker = "none" | "today" | "schedule" | "homework";

export type CalendarCell = {
  day: number | null;
  dateKey: string | null;
  marker: DayMarker;
  weekdayIndex: number;
};

/**
 * Date 객체를 한국 표준시 기준의 연,월,일 구조로 변환합니다. 달력의 오늘 날짜를 구할 때 사용합니다.
 *
 * @param value 유효한 Date
 * @returns 한국 시간 기준 연,월,일
 */
export function toKstDateParts(value: Date): KstDateParts {
  return getKstTodayParts(value);
}

/**
 * API 날짜 문자열을 캘린더 계산용 연,월,일 구조로 파싱합니다.
 *
 * @param value 서버에서 받은 날짜 문자열
 * @returns 한국 시간 기준 연,월,일. 해석할 수 없으면 달력에서 제외하도록 null
 */
export function parseCalendarDateParts(value: string): KstDateParts | null {
  return parseKstDate(value);
}

/**
 * 날짜 구조체를 `YYYY-MM-DD` 키로 변환합니다.
 */
export function toDateKey(parts: KstDateParts): string {
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(
    parts.day,
  ).padStart(2, "0")}`;
}

/**
 * 날짜를 일 단위 정수 값으로 변환해 D-day나 기간 계산에 사용합니다.
 */
export function toDaySerial(parts: KstDateParts): number {
  return Math.floor(Date.UTC(parts.year, parts.month - 1, parts.day) / DAY_MS);
}

/**
 * 연,월 정보에 해당하는 마지막 날짜를 반환합니다.
 */
export function getDaysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * 월요일 시작 기준으로 해당 날짜의 요일 인덱스를 계산합니다.
 */
export function getMondayFirstWeekday(
  year: number,
  month: number,
  day = 1,
): number {
  const sundayFirstWeekday = new Date(
    Date.UTC(year, month - 1, day),
  ).getUTCDay();
  return (sundayFirstWeekday + 6) % 7;
}

/**
 * 숫자 월을 `3월` 형태로 출력합니다.
 */
export function formatMonthLabel(month: number): string {
  return `${month}월`;
}

/**
 * 표시 중인 월을 `2026년 3월` 형태로 출력합니다.
 */
export function formatYearMonthLabel(displayMonth: DisplayMonth): string {
  return `${displayMonth.year}년 ${displayMonth.month}월`;
}

/**
 * 일정 리스트에 쓸 `3. 08` 형태의 날짜 라벨을 만듭니다.
 */
export function formatMonthDay(parts: KstDateParts): string {
  return `${parts.month}. ${String(parts.day).padStart(2, "0")}`;
}

/**
 * 일정 남은 날짜를 D-day 포맷으로 변환합니다.
 */
export function formatDday(daySerial: number, todaySerial: number): string {
  const diff = daySerial - todaySerial;
  if (diff === 0) {
    return "D-Day";
  }
  if (diff > 0) {
    return `D-${diff}`;
  }
  return `D+${Math.abs(diff)}`;
}

/**
 * 날짜 문자열을 `YYYY-MM-DDTHH:mm` 형태의 입력값으로 변환합니다.
 *
 * @param value 서버에서 받은 일시
 * @returns 한국 시간 기준 입력값. 해석할 수 없으면 빈 문자열
 */
export function formatDateTimeInputValue(value: string): string {
  return formatKst(value, "YYYY-MM-DDTHH:mm", "");
}

/**
 * `datetime-local` 입력값을 API 요청용 `YYYY-MM-DDTHH:mm:ss` 포맷으로 맞춥니다.
 */
export function toApiDateTimeValue(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return "";
  }

  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
    return `${trimmed}:00`;
  }

  return trimmed;
}

/**
 * 날짜 문자열을 `2026.03.08 18:00` 형태의 일시 라벨로 출력합니다.
 *
 * @param value 서버에서 받은 일시
 * @returns 한국 시간 기준 라벨. 해석할 수 없으면 `-`
 */
export function formatDateTimeLabel(value: string): string {
  return formatKst(value, "YYYY.MM.DD HH:mm");
}

/**
 * 일정 시간대를 `3. 08 18:00 - 20:00` 형태로 출력합니다. 다른 날에 끝나면 종료 날짜도 표시합니다.
 *
 * @param startAt 서버에서 받은 시작 일시
 * @param endAt 서버에서 받은 종료 일시
 * @returns 한국 시간 기준 라벨. 한쪽이라도 해석할 수 없으면 해당 일시만 `-`로 표시
 */
export function formatDateTimeRangeLabel(
  startAt: string,
  endAt: string,
): string {
  /** 한국 시간 기준 시작 일시입니다. */
  const start = getKstDateTimeParts(startAt);
  /** 한국 시간 기준 종료 일시입니다. */
  const end = getKstDateTimeParts(endAt);

  if (!start || !end) {
    return `${formatDateTimeLabel(startAt)} - ${formatDateTimeLabel(endAt)}`;
  }

  /** 종료 날짜를 생략할 수 있도록 같은 날에 끝나는지 나타냅니다. */
  const isSameDate = toDaySerial(start) === toDaySerial(end);
  return `${formatKst(startAt, "M. DD HH:mm")} - ${formatKst(endAt, isSameDate ? "HH:mm" : "M. DD HH:mm")}`;
}

/**
 * 현재 보고 있는 월을 앞뒤로 이동합니다.
 */
export function moveDisplayMonth(
  displayMonth: DisplayMonth,
  delta: number,
): DisplayMonth {
  const nextMonth = displayMonth.month + delta;
  if (nextMonth < 1) {
    return {
      year: displayMonth.year - 1,
      month: 12,
    };
  }

  if (nextMonth > 12) {
    return {
      year: displayMonth.year + 1,
      month: 1,
    };
  }

  return {
    year: displayMonth.year,
    month: nextMonth,
  };
}

/**
 * 지정한 월과 오늘 날짜를 기준으로 캘린더 조회 범위를 구성합니다.
 */
export function buildCalendarRange(
  displayMonth: DisplayMonth,
  todayParts: KstDateParts,
): { from: string; to: string } {
  const fromYear = Math.min(displayMonth.year, todayParts.year);
  const toYear = Math.max(displayMonth.year, todayParts.year + 1);

  return {
    from: `${fromYear}-01-01T00:00:00`,
    to: `${toYear}-12-31T23:59:59`,
  };
}

/**
 * 일 단위 serial 값을 다시 연,월,일 구조로 변환합니다.
 */
export function fromDaySerial(daySerial: number): KstDateParts {
  const date = new Date(daySerial * DAY_MS);
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  };
}

/**
 * 시작일과 종료일 사이의 날짜 키를 모두 반환합니다.
 */
export function getDateKeysBetween(
  startSerial: number,
  endSerial: number,
): string[] {
  const result: string[] = [];
  for (let serial = startSerial; serial <= endSerial; serial += 1) {
    result.push(toDateKey(fromDaySerial(serial)));
  }
  return result;
}

/**
 * 해당 일정이 특정 월과 겹치는지 검사합니다.
 */
export function isOverlappingDisplayMonth(
  startSerial: number,
  endSerial: number,
  displayMonth: DisplayMonth,
): boolean {
  const monthStartSerial = toDaySerial({
    year: displayMonth.year,
    month: displayMonth.month,
    day: 1,
  });
  const monthEndSerial = toDaySerial({
    year: displayMonth.year,
    month: displayMonth.month,
    day: getDaysInMonth(displayMonth.year, displayMonth.month),
  });

  return startSerial <= monthEndSerial && endSerial >= monthStartSerial;
}

/**
 * 현재 월에 표시할 캘린더 셀 데이터를 생성합니다.
 */
export function buildCalendarCells(
  displayMonth: DisplayMonth,
  todayDateKey: string,
  scheduleDateKeys: Set<string>,
  homeworkDateKeys: Set<string>,
): CalendarCell[] {
  const leadingEmptyDays = getMondayFirstWeekday(
    displayMonth.year,
    displayMonth.month,
  );
  const totalDays = getDaysInMonth(displayMonth.year, displayMonth.month);
  const cells: CalendarCell[] = [];

  for (let index = 0; index < leadingEmptyDays; index += 1) {
    cells.push({
      day: null,
      dateKey: null,
      marker: "none",
      weekdayIndex: index,
    });
  }

  for (let day = 1; day <= totalDays; day += 1) {
    const offsetIndex = leadingEmptyDays + day - 1;
    const dateKey = toDateKey({
      year: displayMonth.year,
      month: displayMonth.month,
      day,
    });

    let marker: DayMarker = "none";
    if (dateKey === todayDateKey) {
      marker = "today";
    } else if (scheduleDateKeys.has(dateKey)) {
      marker = "schedule";
    } else if (homeworkDateKeys.has(dateKey)) {
      marker = "homework";
    }

    cells.push({
      day,
      dateKey,
      marker,
      weekdayIndex: offsetIndex % 7,
    });
  }

  while (cells.length % 7 !== 0) {
    cells.push({
      day: null,
      dateKey: null,
      marker: "none",
      weekdayIndex: cells.length % 7,
    });
  }

  return cells;
}

/**
 * 날짜 문자열을 정렬용 timestamp 값으로 변환합니다.
 *
 * @param value 서버에서 받은 일시
 * @returns 타임스탬프(ms). 해석할 수 없으면 0
 */
export function toTimestamp(value: string): number {
  return toKstTimestamp(value, 0);
}
