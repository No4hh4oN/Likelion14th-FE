import { AxiosError, isAxiosError, type InternalAxiosRequestConfig } from "axios"

/** 토큰 갱신 일시 장애를 화면에 안내할 때 사용하는 확정 문구입니다. */
export const TOKEN_REFRESH_UNAVAILABLE_MESSAGE =
    "일시적인 연결 오류로 인증을 갱신하지 못했습니다. 잠시 후 다시 시도해 주세요."

/** 토큰 갱신 일시 장애를 일반 요청 실패와 구분하는 오류 코드입니다. */
const TOKEN_REFRESH_UNAVAILABLE_CODE = "TOKEN_REFRESH_UNAVAILABLE"

/** 서버 오류 본문이 토큰이나 토큰 쿠키를 가리키는지 확인하는 표현입니다. */
const TOKEN_SUBJECT_PATTERN = /token|cookie|토큰|쿠키/i

/** 서버 오류 본문이 만료, 무효, 누락을 명시하는지 확인하는 표현입니다. */
const TOKEN_REJECTION_PATTERN =
    /expired|invalid|missing|not[\s_-]?(?:present|found)|만료|무효|유효하지|올바르지|존재하지/i

/**
 * HTTP 상태가 명시적인 인증 실패인지 확인합니다.
 *
 * @param status 응답 상태 코드. 응답을 받지 못했으면 undefined
 * @returns 401 또는 403이면 true
 */
function isAuthFailureStatus(status?: number): boolean {
    return status === 401 || status === 403
}

/**
 * 요청 실패가 다시 시도할 수 있는 장애가 아니라 명시적인 인증 실패인지 확인합니다.
 *
 * @param error API 요청에서 발생한 예외
 * @returns 응답 상태가 401 또는 403이면 true. 네트워크 오류와 5xx는 false
 */
export function isAuthFailureError(error: unknown): boolean {
    return isAxiosError(error) && isAuthFailureStatus(error.response?.status)
}

/**
 * 토큰 갱신 실패가 세션 만료를 뜻하는지 확인합니다.
 * 로컬 토큰을 삭제하는 유일한 기준이므로, 판단할 수 없는 실패는 일시 장애로 봅니다.
 *
 * @param error 토큰 갱신 요청에서 발생한 예외
 * @returns 401·403이거나, 다른 4xx라도 본문이 토큰의 만료·무효·누락을 명시하면 true
 */
export function isRefreshRejected(error: unknown): boolean {
    if (!isAxiosError(error) || !error.response) {
        return false
    }

    const { status, data } = error.response
    if (isAuthFailureStatus(status)) {
        return true
    }

    if (status < 400 || status >= 500 || !data || typeof data !== "object") {
        return false
    }

    const { code, message, error: reason, detail } = data as Record<string, unknown>
    return [code, message, reason, detail].some(
        (value) =>
            typeof value === "string" &&
            TOKEN_SUBJECT_PATTERN.test(value) &&
            TOKEN_REJECTION_PATTERN.test(value),
    )
}

/**
 * 세션 만료를 알리는 오류를 만듭니다.
 * 기존 `UNAUTHORIZED` 메시지를 유지하면서 원래 401 응답을 담아 상태 코드로도 판별할 수 있게 합니다.
 *
 * @param error 401 응답을 담은 원본 오류
 * @returns 메시지가 `UNAUTHORIZED`이고 응답 상태가 401인 Axios 오류
 */
export function createUnauthorizedError(error: AxiosError): AxiosError {
    return new AxiosError("UNAUTHORIZED", error.code, error.config, error.request, error.response)
}

/**
 * 토큰을 유지한 채 요청만 실패했음을 알리는 오류를 만듭니다.
 *
 * @param config 갱신 실패로 완료하지 못한 원래 요청 설정
 * @param cause 토큰 갱신 요청에서 발생한 예외
 * @returns 갱신 요청의 응답과 원인을 보존한 Axios 오류. 네트워크 오류면 response가 없음
 */
export function createTokenRefreshUnavailableError(
    config: InternalAxiosRequestConfig,
    cause: unknown,
): AxiosError {
    /** 갱신 요청이 Axios 오류로 실패했을 때만 존재하는 원본 정보입니다. */
    const source = isAxiosError(cause) ? cause : undefined
    const error = new AxiosError(
        TOKEN_REFRESH_UNAVAILABLE_MESSAGE,
        TOKEN_REFRESH_UNAVAILABLE_CODE,
        config,
        source?.request,
        source?.response,
    )
    error.cause = cause instanceof Error ? cause : undefined
    return error
}

/**
 * 요청이 토큰 갱신 일시 장애 때문에 실패했는지 확인합니다.
 *
 * @param error API 요청에서 발생한 예외
 * @returns 로그인은 유지되고 다시 시도할 수 있는 갱신 장애이면 true
 */
export function isTokenRefreshUnavailableError(error: unknown): boolean {
    return isAxiosError(error) && error.code === TOKEN_REFRESH_UNAVAILABLE_CODE
}

/**
 * 토큰 재발급과 계정 전환을 구분하기 위해 액세스 토큰에서 계정 식별자를 읽습니다.
 * 서로 다른 식별자 필드의 값이 우연히 같아도 구분되도록 필드 이름을 접두사로 붙입니다.
 *
 * @param token JWT 형식의 액세스 토큰
 * @returns `loginId:값` 형태의 계정 키. 식별자를 읽을 수 없으면 null
 */
export function getTokenAccountKey(token: string): string | null {
    try {
        /** base64url로 인코딩된 JWT payload를 atob가 읽을 수 있게 바꾼 값입니다. */
        const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")
        /** 한글 같은 비ASCII 식별자를 보존하기 위한 payload의 UTF-8 바이트입니다. */
        const bytes = Uint8Array.from(atob(payload), (char) => char.charCodeAt(0))
        const claims = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>

        for (const field of ["loginId", "sub", "userId"]) {
            const value = claims[field]
            if ((typeof value === "string" && value.trim()) || typeof value === "number") {
                return `${field}:${String(value).trim()}`
            }
        }
    } catch {
        // JWT가 아니거나 payload가 손상된 토큰은 계정을 확인할 수 없는 토큰으로 처리합니다.
    }

    return null
}

/**
 * 두 토큰이 서로 다른 계정의 것임이 확실한지 확인합니다.
 *
 * @param first 비교할 토큰. 없으면 null
 * @param second 비교할 토큰. 없으면 null
 * @returns 두 토큰 모두 계정을 확인할 수 있고 계정이 다르면 true
 */
export function isDifferentAccount(first: string | null, second: string | null): boolean {
    const firstKey = first && getTokenAccountKey(first)
    const secondKey = second && getTokenAccountKey(second)
    return Boolean(firstKey && secondKey && firstKey !== secondKey)
}
