/**
 * 서버 시간이 타임존 없이 내려오는 경우 KST로 보정하기 위한 패턴입니다.
 */
const DATE_WITH_TZ_PATTERN = /(Z|[+-]\d{2}:\d{2})$/;

/**
 * 타임존 정보가 없는 날짜 문자열을 KST로 간주해 Date 객체로 변환합니다.
 *
 * @param value 서버에서 내려준 날짜 문자열
 * @returns KST 기준으로 해석한 Date 객체, 해석할 수 없으면 Invalid Date
 */
export const parseDateWithKstFallback = (value: string): Date => {
  const normalized = DATE_WITH_TZ_PATTERN.test(value)
    ? value
    : `${value}+09:00`;
  return new Date(normalized);
};

/**
 * 서버 일시 문자열에서 연·월·일·시·분·초와 오프셋의 시·분을 원문 그대로 읽기 위한 패턴입니다.
 * 초와 오프셋은 생략할 수 있습니다.
 */
const DATE_TIME_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-](\d{2}):(\d{2}))?$/;

/**
 * 달력에 실제로 존재하고, 화면에서 KST로 포맷해도 `RangeError`가 발생하지 않는 일시인지 확인합니다.
 * `Date`는 2월 30일을 3월 2일로 보정하므로, 시간대를 변환하기 전에 원문 값을 먼저 검증합니다.
 *
 * @param value 서버에서 내려준 날짜 문자열
 * @returns 존재하는 일시로 해석할 수 있으면 true
 */
export const isValidKstDateTime = (value: string): boolean => {
  const match = DATE_TIME_PATTERN.exec(value);
  if (!match) {
    return false;
  }

  const [year, month, day, hour, minute, second, offsetHour, offsetMinute] =
    match.slice(1).map((part) => Number(part ?? 0));
  /** 원문 연·월·일을 되돌려 비교할 기준 날짜입니다. 없는 날짜면 보정되어 원문과 달라집니다. */
  const calendarDate = new Date(Date.UTC(year, month - 1, day));

  return (
    calendarDate.getUTCFullYear() === year &&
    calendarDate.getUTCMonth() === month - 1 &&
    calendarDate.getUTCDate() === day &&
    hour <= 23 &&
    minute <= 59 &&
    second <= 59 &&
    offsetHour <= 23 &&
    offsetMinute <= 59 &&
    !Number.isNaN(parseDateWithKstFallback(value).getTime())
  );
};
