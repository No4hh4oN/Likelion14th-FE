/**
 * 서버 일시를 한국 표준시(Asia/Seoul)로 해석·비교·표시하는 공통 모듈입니다.
 *
 * 브라우저의 현지 시간대와 `Date`의 자동 보정(2월 30일 → 3월 2일)이 결과에 영향을 주지 않도록,
 * 서버 문자열은 `new Date(value)`나 `Date.parse(value)` 대신 이 모듈로만 해석합니다.
 */

/** 해석하거나 표시할 일시입니다. 문자열은 서버 응답, 숫자는 타임스탬프(ms)입니다. */
export type KstDateInput = string | number | Date | null | undefined;

/** 한국 시간 기준 달력 날짜입니다. 월은 1부터 시작합니다. */
export type KstDateParts = {
  year: number;
  month: number;
  day: number;
};

/** 한국 시간 기준 날짜와 시각입니다. */
export type KstDateTimeParts = KstDateParts & {
  hour: number;
  minute: number;
  /** `일`부터 `토`까지의 한 글자 요일입니다. */
  weekday: string;
};

/** 비어 있거나 해석할 수 없는 일시 대신 화면에 표시하는 문구입니다. */
export const EMPTY_DATE_LABEL = "-";

/** 하루의 길이(ms)입니다. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** 한국 표준시(UTC+9)의 오프셋(ms)입니다. 한국은 서머타임이 없어 해석과 표시에 같은 고정값을 씁니다. */
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** `Date.getUTCDay()` 순서의 요일 문구입니다. */
const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;

/**
 * 서버 일시 문자열 패턴입니다. 시각·초·소수 초·오프셋은 생략할 수 있고 오프셋은 시각이 있을 때만 허용합니다.
 */
const DATE_TIME_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(Z|([+-])(\d{2}):(\d{2}))?)?$/;

/** `formatKst`가 값으로 바꾸는 토큰입니다. 긴 토큰을 먼저 찾아야 `YYYY`를 `YY` 두 개로 읽지 않습니다. */
const FORMAT_TOKEN_PATTERN = /YYYY|YY|MM|M|DD|D|HH|mm|ddd/g;

/**
 * 한국 시각의 연·월·일·시·분을 UTC 값으로 가진 Date를 만듭니다. `getUTC*`로만 읽어야 합니다.
 *
 * @param date 실제 시각
 * @returns 9시간을 더해 옮긴 계산용 Date
 */
function shiftToKst(date: Date): Date {
  return new Date(date.getTime() + KST_OFFSET_MS);
}

/**
 * 해석을 마친 시각이 화면에서 4자리 연도로 표시할 수 있는 범위(한국 시간 1년~9999년)인지 확인합니다.
 *
 * @param date 확인할 시각
 * @returns 표시할 수 있으면 그대로, 아니면 null
 */
function toDisplayableDate(date: Date): Date | null {
  /** 한국 시간 기준 연도입니다. */
  const year = shiftToKst(date).getUTCFullYear();
  return year >= 1 && year <= 9999 ? date : null;
}

/**
 * 서버 일시 문자열을 해석합니다. 시간대 표기가 없으면 한국 시간으로, 날짜만 있으면 한국 시간 0시로 봅니다.
 *
 * @param value 서버에서 받은 일시. HTTP 날짜(`Tue, 31 Mar 2026 15:00:00 GMT`)도 허용합니다.
 * @returns 해석한 시각. 비어 있거나 형식이 다르거나 달력에 없는 날짜·시각·오프셋이면 null
 */
export function parseKstDateTime(value: string | null | undefined): Date | null {
  if (typeof value !== "string") {
    return null;
  }

  /** 원문에 적힌 연·월·일·시·분·초·소수 초·오프셋입니다. 형식이 다르면 null입니다. */
  const match = DATE_TIME_PATTERN.exec(value);
  if (!match) {
    /** HTTP 날짜로 해석한 시각입니다. 되돌린 문자열이 원문과 같을 때만 받아들여 느슨한 해석을 막습니다. */
    const httpDate = new Date(value);
    return !Number.isNaN(httpDate.getTime()) && httpDate.toUTCString() === value
      ? toDisplayableDate(httpDate)
      : null;
  }

  /** 원문에 적힌 날짜입니다. 월은 1부터 시작합니다. */
  const [year, month, day] = match.slice(1, 4).map(Number);
  /** 원문에 적힌 시각입니다. 생략한 부분은 0으로 봅니다. */
  const [hour, minute, second] = match.slice(4, 7).map((part) => Number(part ?? 0));
  /** 소수 초는 자릿수와 관계없이 밀리초까지만 사용합니다. */
  const millisecond = Number((match[7] ?? "").slice(0, 3).padEnd(3, "0"));
  /** 원문에 적힌 오프셋의 시간 부분입니다. */
  const offsetHour = Number(match[10] ?? 0);
  /** 원문에 적힌 오프셋의 분 부분입니다. */
  const offsetMinute = Number(match[11] ?? 0);

  /**
   * 원문의 날짜와 시각을 시간대 변환 없이 UTC 칸에 그대로 담은 Date입니다.
   * 없는 날짜는 보정되어 원문과 달라지므로 실제로 존재하는 날짜인지 확인하는 데 씁니다.
   * `Date.UTC`는 0~99년을 1900년대로 바꾸므로 연도를 그대로 해석하는 `setUTCFullYear`를 사용합니다.
   */
  const wallClock = new Date(0);
  wallClock.setUTCFullYear(year, month - 1, day);
  if (
    year < 1 ||
    wallClock.getUTCFullYear() !== year ||
    wallClock.getUTCMonth() !== month - 1 ||
    wallClock.getUTCDate() !== day ||
    hour > 23 ||
    minute > 59 ||
    second > 59 ||
    offsetHour > 23 ||
    offsetMinute > 59
  ) {
    return null;
  }
  wallClock.setUTCHours(hour, minute, second, millisecond);

  /** 원문에 적힌 오프셋(ms)입니다. 시간대 표기가 없으면 한국 시간으로 봅니다. */
  const offsetMs = match[8]
    ? (match[9] === "-" ? -1 : 1) * (offsetHour * 60 + offsetMinute) * 60 * 1000
    : KST_OFFSET_MS;

  return toDisplayableDate(new Date(wallClock.getTime() - offsetMs));
}

/**
 * 서버 문자열, 타임스탬프, Date를 유효한 Date로 통일합니다.
 *
 * @param value 변환할 일시
 * @returns 유효한 시각. 해석할 수 없으면 null
 */
function toValidDate(value: KstDateInput): Date | null {
  if (typeof value === "number" || value instanceof Date) {
    /** 원본을 바꾸지 않도록 복사한 시각입니다. */
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : toDisplayableDate(date);
  }

  return parseKstDateTime(value);
}

/**
 * 날짜와 시각이 모두 적힌, 실제로 존재하는 일시 문자열인지 확인합니다.
 * 날짜만 있는 값을 0시 예약이나 0시 마감으로 오인하면 안 되는 곳에서 사용합니다.
 *
 * @param value 서버 응답이나 요청에 담을 일시 문자열
 * @returns 시각까지 해석할 수 있으면 true
 */
export function isValidKstDateTime(value: string | null | undefined): value is string {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}[T ]/.test(value) &&
    parseKstDateTime(value) !== null
  );
}

/**
 * 일시를 정렬과 앞뒤 비교에 쓰는 타임스탬프로 변환합니다.
 *
 * @param value 변환할 일시
 * @param fallback 해석할 수 없을 때의 값. 정렬에서는 비교 결과가 NaN이 되지 않도록 숫자를 지정합니다.
 * @returns 타임스탬프(ms). 기본 fallback인 NaN은 모든 크기 비교에서 false가 됩니다.
 */
export function toKstTimestamp(value: KstDateInput, fallback = Number.NaN): number {
  return toValidDate(value)?.getTime() ?? fallback;
}

/**
 * 일시를 한국 시간 기준 날짜·시각·요일로 나눕니다.
 *
 * @param value 나눌 일시
 * @returns 한국 시간 기준 값. 해석할 수 없으면 null
 */
export function getKstDateTimeParts(value: KstDateInput): KstDateTimeParts | null {
  /** 해석을 마친 실제 시각입니다. */
  const date = toValidDate(value);
  if (!date) {
    return null;
  }

  /** 한국 시각을 `getUTC*`로 읽을 수 있게 옮긴 값입니다. */
  const kst = shiftToKst(date);
  return {
    year: kst.getUTCFullYear(),
    month: kst.getUTCMonth() + 1,
    day: kst.getUTCDate(),
    hour: kst.getUTCHours(),
    minute: kst.getUTCMinutes(),
    weekday: WEEKDAYS[kst.getUTCDay()],
  };
}

/**
 * 일시가 한국 시간으로 며칠인지 구합니다.
 *
 * @param value 날짜를 구할 일시
 * @returns 한국 시간 기준 연·월·일. 해석할 수 없으면 null
 */
export function getKstDateParts(value: KstDateInput): KstDateParts | null {
  /** 날짜만 골라낼 한국 시간 기준 값입니다. */
  const parts = getKstDateTimeParts(value);
  return parts && { year: parts.year, month: parts.month, day: parts.day };
}

/**
 * 서버 날짜 문자열을 한국 시간 기준 달력 날짜로 해석합니다.
 *
 * @param value 서버에서 받은 날짜 또는 일시 문자열
 * @returns 한국 시간 기준 연·월·일. 해석할 수 없으면 null
 */
export function parseKstDate(value: string | null | undefined): KstDateParts | null {
  return getKstDateParts(value);
}

/**
 * 일시를 한국 시간 기준 문구로 표시합니다.
 *
 * @param value 표시할 일시
 * @param pattern 화면 형식. `YYYY` `YY` `MM` `M` `DD` `D` `HH` `mm` `ddd`(요일)만 값으로 바뀝니다.
 * @param fallback 비어 있거나 해석할 수 없을 때 표시할 문구
 * @returns 형식에 맞춘 문구. `Invalid Date`나 `NaN`은 반환하지 않습니다.
 */
export function formatKst(
  value: KstDateInput,
  pattern: string,
  fallback: string = EMPTY_DATE_LABEL,
): string {
  /** 토큰에 채울 한국 시간 기준 값입니다. */
  const parts = getKstDateTimeParts(value);
  if (!parts) {
    return fallback;
  }

  /** 두 자리로 맞춘 숫자 문구를 만듭니다. */
  const pad = (part: number) => String(part).padStart(2, "0");
  /** 네 자리로 맞춘 연도입니다. */
  const year = String(parts.year).padStart(4, "0");
  /** 토큰별 표시 값입니다. */
  const tokens: Record<string, string> = {
    YYYY: year,
    YY: year.slice(-2),
    MM: pad(parts.month),
    M: String(parts.month),
    DD: pad(parts.day),
    D: String(parts.day),
    HH: pad(parts.hour),
    mm: pad(parts.minute),
    ddd: parts.weekday,
  };

  return pattern.replace(FORMAT_TOKEN_PATTERN, (token) => tokens[token]);
}

/**
 * 한국 시간 기준 오늘 날짜를 구합니다.
 *
 * @param now 기준 시각. 유효한 Date여야 합니다.
 * @returns 한국 시간 기준 연·월·일
 * @throws 기준 시각이 유효하지 않으면 RangeError. 잘못된 오늘 날짜로 조회하거나 저장하는 것을 막습니다.
 */
export function getKstTodayParts(now: Date = new Date()): KstDateParts {
  /** 기준 시각의 한국 날짜입니다. */
  const parts = getKstDateParts(now);
  if (!parts) {
    throw new RangeError("기준 시각이 유효하지 않습니다.");
  }

  return parts;
}

/**
 * 한국 시간 기준 오늘 날짜를 날짜 입력란과 API가 쓰는 형식으로 구합니다.
 *
 * @param now 기준 시각. 유효한 Date여야 합니다.
 * @returns `YYYY-MM-DD` 형식의 오늘 날짜
 */
export function getKstTodayIsoDate(now: Date = new Date()): string {
  /** 자릿수를 맞춰 이어 붙일 오늘 날짜입니다. */
  const { year, month, day } = getKstTodayParts(now);
  return [String(year).padStart(4, "0"), String(month).padStart(2, "0"), String(day).padStart(2, "0")].join(
    "-",
  );
}

/**
 * 한국 달력으로 며칠 남았는지 계산합니다. 남은 시간이 아니라 날짜 차이이므로 한국 시간 자정에 바뀝니다.
 *
 * @param target 마감일 등 목표 일시
 * @param now 기준 시각
 * @returns 남은 일수. 오늘이면 0, 지났으면 음수, 둘 중 하나라도 해석할 수 없으면 null
 */
export function getKstDayDiff(target: KstDateInput, now: KstDateInput = new Date()): number | null {
  /** 목표 시각입니다. */
  const targetDate = toValidDate(target);
  /** 비교할 기준 시각입니다. */
  const nowDate = toValidDate(now);
  if (!targetDate || !nowDate) {
    return null;
  }

  /** 1970-01-01을 0으로 하는 한국 날짜 번호를 구합니다. */
  const toDayIndex = (date: Date) => Math.floor(shiftToKst(date).getTime() / DAY_MS);
  return toDayIndex(targetDate) - toDayIndex(nowDate);
}

/**
 * 일시가 기준 시각보다 앞서는지 확인합니다. 같은 시각은 아직 지나지 않은 것으로 봅니다.
 *
 * @param value 마감 시각 등 확인할 일시
 * @param now 기준 시각
 * @returns 지났으면 true. 해석할 수 없는 일시는 지났다고 단정하지 않고 false
 */
export function isKstPast(value: KstDateInput, now: KstDateInput = new Date()): boolean {
  return toKstTimestamp(value) < toKstTimestamp(now);
}
