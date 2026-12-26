/**
 * 서버가 내려준 첨부파일·이미지 URL을 화면에서 바로 사용할 수 있는 형태로 정리합니다.
 * 저장소 주소가 두 번 붙은 URL은 안쪽 주소만 남깁니다.
 * 예: `https://cdn.../https://cdn.../file.png` -> `https://cdn.../file.png`
 *
 * @param url API 응답의 원본 URL. 중첩된 절대 주소가 없으면 상대 경로도 앞뒤 공백만 제거하고,
 *   `/uploads/https://...`처럼 상대 경로 뒤에 절대 주소가 붙어 있으면 그 절대 주소만 남깁니다.
 * @returns 정리한 URL. 값이 없거나 빈 문자열이면 undefined
 */
export function normalizeAssetUrl(url?: string | null): string | undefined {
  if (!url) {
    return undefined;
  }

  /** 앞뒤 공백을 제거한 원본 URL입니다. */
  const trimmedUrl = url.trim();
  /** 맨 앞 스킴 길이만큼 건너뛴 뒤 찾은 절대 주소의 시작 위치 목록입니다. */
  const nestedAbsoluteUrlIndexes = [
    trimmedUrl.indexOf("https://", "https://".length),
    trimmedUrl.indexOf("http://", "http://".length),
  ].filter((index) => index >= 0);

  if (nestedAbsoluteUrlIndexes.length === 0) {
    return trimmedUrl;
  }

  return trimmedUrl.slice(Math.min(...nestedAbsoluteUrlIndexes));
}
