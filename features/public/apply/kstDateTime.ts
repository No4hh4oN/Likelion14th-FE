/** 타임존 오프셋/UTC 접미사가 있는 날짜 문자열 패턴입니다. */
const kstDateTimePattern = /(Z|[+-]\d{2}:\d{2})$/;

/**
 * 서버 날짜 문자열을 파싱합니다. 타임존 표기가 없으면 KST로 봅니다.
 *
 * @param value 서버에서 받은 날짜 문자열
 * @returns 파싱된 타임스탬프(ms). 날짜로 읽을 수 없으면 NaN
 */
export const parseKstDateTime = (value: string) => {
  /** 타임존을 명시한 날짜 문자열입니다. */
  const normalized = kstDateTimePattern.test(value) ? value : `${value}+09:00`;
  return Date.parse(normalized);
};

/**
 * 화면 표시용 날짜 문자열을 KST 기준으로 포맷합니다.
 *
 * @param value 서버 날짜 문자열
 * @returns 사용자 표시용 날짜 문자열. 날짜로 읽을 수 없으면 원문
 */
export const formatKstDateTime = (value: string) => {
  /** 표시할 시각의 타임스탬프(ms)입니다. */
  const parsed = parseKstDateTime(value);
  if (!Number.isFinite(parsed)) {
    return value;
  }
  return new Date(parsed).toLocaleString("ko-KR", {
    timeZone: "Asia/Seoul",
    hour12: false,
  });
};
