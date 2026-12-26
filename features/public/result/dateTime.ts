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
 * 화면에서 KST로 포맷해도 `RangeError`가 발생하지 않는 날짜 문자열인지 확인합니다.
 * 화면과 같은 파서를 사용해 검증과 표시 기준이 어긋나지 않게 합니다.
 *
 * @param value 서버에서 내려준 날짜 문자열
 * @returns 유효한 일시로 해석할 수 있으면 true
 */
export const isValidKstDateTime = (value: string): boolean =>
  !Number.isNaN(parseDateWithKstFallback(value).getTime());
