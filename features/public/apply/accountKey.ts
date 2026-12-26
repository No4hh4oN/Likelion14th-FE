import { getAccessToken } from "@/lib/axios";

/**
 * 현재 로그인 계정을 구분하는 키를 반환합니다.
 * 토큰 재발급은 같은 계정으로, 로그아웃과 계정 전환은 다른 계정으로 판정하기 위해 토큰의 계정 식별자를 비교합니다.
 * 서로 다른 식별자 필드의 값이 우연히 같아도 구분되도록 필드 이름을 접두사로 붙입니다.
 *
 * @returns `loginId:값` 형태의 계정 키. 유효한 식별자가 없는 토큰이면 `token:원문`, 로그아웃 상태면 null
 */
export const getAccountKey = (): string | null => {
  /** 저장소에 있는 현재 액세스 토큰입니다. 다른 탭에서 바꾼 값도 즉시 반영됩니다. */
  const accessToken = getAccessToken();
  if (!accessToken) {
    return null;
  }

  try {
    /** JWT payload의 base64url 문자열을 atob가 읽을 수 있는 base64로 바꾼 값입니다. */
    const payload = accessToken
      .split(".")[1]
      .replace(/-/g, "+")
      .replace(/_/g, "/");
    /** payload의 UTF-8 바이트입니다. atob 결과를 그대로 읽으면 한글 같은 비ASCII 식별자가 깨집니다. */
    const bytes = Uint8Array.from(window.atob(payload), (char) =>
      char.charCodeAt(0),
    );
    /** 백엔드 토큰에 담긴 정보입니다. 값의 타입을 보장할 수 없어 사용 전에 검사합니다. */
    const claims = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    ) as Record<string, unknown>;

    for (const field of ["loginId", "sub", "userId"]) {
      /** 계정 식별자 후보입니다. 비어 있지 않은 문자열이나 유한한 숫자만 사용합니다. */
      const value = claims[field];
      if (typeof value === "string" && value.trim()) {
        return `${field}:${value.trim()}`;
      }
      if (typeof value === "number" && Number.isFinite(value)) {
        return `${field}:${value}`;
      }
    }
  } catch {
    // 계정 정보를 읽을 수 없는 토큰은 아래에서 토큰 원문으로 비교합니다.
  }

  return `token:${accessToken}`;
};
