import { isAxiosError } from "axios"

/** 로그인 화면의 경로입니다. */
const AUTH_PATH = "/auth"
/** 로그인 후 돌아갈 내부 경로를 전달하는 쿼리 이름입니다. */
export const AUTH_REDIRECT_PARAM = "next"
/** 상대 경로를 해석할 때만 사용하는 가상 출처입니다. 결과의 출처가 이 값과 다르면 외부 주소입니다. */
const PLACEHOLDER_ORIGIN = "http://internal.invalid"
/** 브라우저가 제거하거나 다르게 해석해 검증을 우회할 수 있는 제어문자입니다. */
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f-\u009f]/
/** 브라우저가 다른 출처의 주소로 해석하는 `//`, `/\` 시작 경로입니다. */
const PROTOCOL_RELATIVE_PATTERN = /^\/[/\\]/

/**
 * 로그인 후 이동할 경로를 검증해 동일 출처의 내부 경로만 허용합니다.
 * 쿼리 값은 누구나 조작할 수 있으므로 이동 직전에 반드시 이 함수를 거쳐야 합니다.
 *
 * @param rawNext 쿼리에서 읽은 복귀 경로. 값이 없으면 null 또는 undefined
 * @param fallback 안전하지 않은 값 대신 사용할 내부 경로
 * @returns 정규화한 내부 경로(쿼리·해시 포함). 외부 주소이거나 로그인 화면 자신이면 fallback
 */
export function resolveSafeRedirectPath(
    rawNext: string | null | undefined,
    fallback = "/",
): string {
    if (!rawNext?.startsWith("/") || CONTROL_CHARACTER_PATTERN.test(rawNext)) {
        return fallback
    }

    try {
        const url = new URL(rawNext, PLACEHOLDER_ORIGIN)
        /** `%2F`처럼 인코딩해 숨긴 외부 주소와 로그인 경로까지 확인하기 위한 값입니다. */
        const decodedPath = decodeURIComponent(url.pathname)

        // `/.//example.com`처럼 정규화한 뒤에야 외부 주소가 되는 값도 있어 해석 결과를 검사합니다.
        if (
            url.origin !== PLACEHOLDER_ORIGIN ||
            PROTOCOL_RELATIVE_PATTERN.test(url.pathname) ||
            PROTOCOL_RELATIVE_PATTERN.test(decodedPath) ||
            decodedPath === AUTH_PATH ||
            decodedPath.startsWith(`${AUTH_PATH}/`)
        ) {
            return fallback
        }

        return `${url.pathname}${url.search}${url.hash}`
    } catch {
        // 주소로 해석할 수 없거나 퍼센트 인코딩이 손상된 값입니다.
        return fallback
    }
}

/**
 * 로그인 후 원래 화면으로 돌아올 수 있는 로그인 화면 주소를 만듭니다.
 *
 * @param targetPath 로그인 후 돌아갈 내부 경로(쿼리 포함)
 * @returns 복귀 경로를 담은 로그인 주소. 메인이거나 안전하지 않은 경로면 쿼리 없는 로그인 주소
 */
export function buildAuthRedirectUrl(targetPath: string): string {
    const safePath = resolveSafeRedirectPath(targetPath)
    return safePath === "/"
        ? AUTH_PATH
        : `${AUTH_PATH}?${AUTH_REDIRECT_PARAM}=${encodeURIComponent(safePath)}`
}

/**
 * 조회 실패를 일반 오류 대신 로그인 안내로 처리해야 하는지 확인합니다.
 * 403은 로그인해도 해결되지 않는 권한 문제일 수 있어 토큰이 남아 있으면 일반 오류로 봅니다.
 *
 * @param error API 요청에서 발생한 예외
 * @param accessToken 실패 시점에 저장되어 있는 액세스 토큰. 없으면 null
 * @returns 토큰이 없거나 응답 상태가 401이면 true
 */
export function isLoginRequired(error: unknown, accessToken: string | null): boolean {
    return !accessToken || (isAxiosError(error) && error.response?.status === 401)
}
