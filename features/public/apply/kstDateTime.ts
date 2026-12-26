import { EMPTY_DATE_LABEL, toKstTimestamp } from "@/lib/dateTime";

/**
 * 화면 표시용 날짜 문자열을 KST 기준으로 포맷합니다.
 *
 * @param value 서버 날짜 문자열
 * @returns 초까지 표시한 한국어 일시. 해석할 수 없으면 `-`
 */
export const formatKstDateTime = (value: string) => {
  /** 표시할 시각의 타임스탬프(ms)입니다. */
  const parsed = toKstTimestamp(value);
  if (!Number.isFinite(parsed)) {
    return EMPTY_DATE_LABEL;
  }
  return new Date(parsed).toLocaleString("ko-KR", {
    timeZone: "Asia/Seoul",
    hour12: false,
  });
};
