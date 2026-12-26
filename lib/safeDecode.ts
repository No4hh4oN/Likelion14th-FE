/**
 * 퍼센트 인코딩된 문자열을 디코딩합니다.
 * 파일명에 인코딩되지 않은 `%`가 섞여 있어도 화면 렌더링이 중단되지 않도록 예외 대신 원문을 반환합니다.
 *
 * @param value URL에서 추출한 파일명 등 인코딩되었을 수 있는 원본 문자열
 * @returns 디코딩한 문자열. 퍼센트 인코딩이 잘못된 경우 원문 그대로
 */
export function safeDecodeURIComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
