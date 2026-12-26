import axios, { AxiosError, InternalAxiosRequestConfig } from "axios"
import {
    createTokenRefreshUnavailableError,
    createUnauthorizedError,
    getTokenAccountKey,
    isRefreshRejected,
    isSameAccount,
} from "./authSession"

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? ""
const ACCESS_TOKEN_KEY = "accessToken"
/**
 * 로그인, 토큰 재발급, 로그아웃, 세션 만료로 토큰이 바뀌면 window에 발생하는 이벤트 이름입니다.
 * 다른 탭에서 바뀐 경우에도 발생합니다.
 */
export const AUTH_CHANGED_EVENT = "auth-changed"
/**
 * 파일 업로드 요청의 제한 시간(ms)입니다. 대용량 파일이 일반 API의 10초 제한에 걸리지 않도록
 * FormData를 보내는 모든 요청에 지정합니다.
 */
export const UPLOAD_TIMEOUT_MS = 120_000
/** 로그아웃 요청의 응답을 기다리는 최대 시간(ms)입니다. */
const LOGOUT_TIMEOUT_MS = 10000

function emitAuthChanged(): void {
    if (typeof window === "undefined") {
        return
    }

    window.dispatchEvent(new Event(AUTH_CHANGED_EVENT))
}

if (typeof window !== "undefined") {
    // 다른 탭의 변경은 storage 이벤트로만 전달되며, key가 null이면 저장소 전체가 비워진 것입니다.
    window.addEventListener("storage", (event) => {
        if (event.key === ACCESS_TOKEN_KEY || event.key === null) {
            emitAuthChanged()
        }
    })
    // 뒤로 가기로 복원된 화면은 멈춰 있던 동안의 로그아웃을 전달받지 못하므로 다시 확인하게 합니다.
    window.addEventListener("pageshow", (event) => {
        if (event.persisted) {
            emitAuthChanged()
        }
    })
}

/**
 * 현재 탭과 다른 탭에서 발생한 인증 변경을 구독합니다.
 *
 * @param listener 토큰이 바뀔 때마다 실행할 함수
 * @returns 구독을 해제하는 함수
 */
export function subscribeAuthChange(listener: () => void): () => void {
    window.addEventListener(AUTH_CHANGED_EVENT, listener)
    return () => window.removeEventListener(AUTH_CHANGED_EVENT, listener)
}

export function getAccessToken(): string | null {
    if (typeof window === "undefined") {
        return null
    }

    return window.localStorage.getItem(ACCESS_TOKEN_KEY)
}

/**
 * 보호 화면이 로그인 계정의 변경을 감지하는 데 사용할 세션 키를 반환합니다.
 * 같은 계정의 토큰 재발급에서는 값이 유지되어 작성 중인 화면이 초기화되지 않습니다.
 *
 * @returns 계정별 세션 키. 계정을 확인할 수 없는 토큰이면 토큰별 키, 로그아웃 상태면 null
 */
export function getSessionKey(): string | null {
    const accessToken = getAccessToken()
    return accessToken && (getTokenAccountKey(accessToken) ?? `token:${accessToken}`)
}

/**
 * 새 액세스 토큰을 저장하고 열린 화면에 인증 변경을 알립니다.
 *
 * @param token 로그인이나 재발급으로 받은 액세스 토큰
 */
export function setAccessToken(token: string): void {
    if (typeof window === "undefined") {
        return
    }

    window.localStorage.setItem(ACCESS_TOKEN_KEY, token)
    emitAuthChanged()
}

export function clearAccessToken(): void {
    if (typeof window === "undefined") {
        return
    }

    const hadToken = window.localStorage.getItem(ACCESS_TOKEN_KEY) !== null
    window.localStorage.removeItem(ACCESS_TOKEN_KEY)

    if (hadToken) {
        emitAuthChanged()
    }
}

export const apiClient = axios.create({
    baseURL: API_BASE_URL,
    withCredentials: true,
    timeout: 10000,
})

const refreshClient = axios.create({
    baseURL: API_BASE_URL,
    withCredentials: true,
    timeout: 10000,
})

/**
 * 현재 탭의 세션을 즉시 끝내고 서버에 로그아웃을 알립니다.
 * 응답을 기다리지 않고 토큰을 먼저 삭제해 보호 화면에 데이터가 남는 시간을 없앱니다.
 * 이후 로그인 화면으로 이동하며 페이지가 바뀌어도 요청이 취소되지 않도록 keepalive를 사용합니다.
 *
 * @returns 서버 요청이 끝나면 이행되는 Promise. 로컬 로그아웃은 이미 끝났으므로 실패해도 거부되지 않음
 */
export async function endSession(): Promise<void> {
    /** 삭제하기 전에 로그아웃 요청에 담을 액세스 토큰입니다. */
    const accessToken = getAccessToken()
    clearAccessToken()

    try {
        await fetch(apiClient.getUri({ url: "/auth/logout" }), {
            method: "POST",
            credentials: "include",
            keepalive: true,
            headers: {
                Accept: "application/json",
                ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
            },
            signal: AbortSignal.timeout(LOGOUT_TIMEOUT_MS),
        })
    } catch {
        // 서버에 알리지 못해도 이 브라우저의 로그아웃은 유지합니다.
    }
}

/** 401 응답 뒤 다시 보내는 요청의 상태를 담은 요청 설정입니다. */
type RetryableRequestConfig = InternalAxiosRequestConfig & {
    /** 갱신하거나 교체된 토큰으로 다시 보낸 요청이면 true입니다. 요청마다 한 번만 다시 보내는 데 사용합니다. */
    _retry?: boolean
    /** 원래 요청과 같은 계정임을 확인한 토큰입니다. 전송 직전에 계정이 바뀌어도 이 토큰만 사용합니다. */
    _retryToken?: string
}

/**
 * 시작 토큰별로 진행 중인 갱신입니다. 값은 다시 보낼 때 사용할 토큰이며, 다시 보낼 수 없으면 null입니다.
 * 계정이 여러 번 바뀌어도 같은 토큰의 갱신이 중복되거나 다른 토큰의 갱신과 섞이지 않게 합니다.
 */
const pendingRefreshes = new Map<string, Promise<string | null>>()

/**
 * 요청을 보낸 뒤 저장된 토큰이 바뀌었을 때, 그 토큰으로 요청을 다시 보내도 되는지 확인합니다.
 *
 * @param sentToken 원래 요청에 사용한 토큰. 토큰 없이 보냈으면 null
 * @returns 같은 계정임이 확인된 현재 토큰. 로그아웃했거나 계정이 다르거나 확인할 수 없으면 null
 */
function getReplacedToken(sentToken: string | null): string | null {
    const currentToken = getAccessToken()
    return isSameAccount(sentToken, currentToken) ? currentToken : null
}

/**
 * 액세스 토큰을 갱신합니다. 서버가 인증을 거절했을 때만 로컬 토큰을 삭제합니다.
 * 갱신 중 로그아웃했거나 토큰이 바뀌었으면 늦게 도착한 결과로 현재 토큰을 덮어쓰거나 삭제하지 않습니다.
 *
 * @param startToken 갱신을 시작할 때 저장되어 있던 액세스 토큰
 * @returns 요청을 다시 보낼 때 사용할 토큰. 세션이 끝났거나 계정이 달라 다시 보낼 수 없으면 null
 * @throws 일시 장애로 갱신하지 못한 경우 에러
 */
async function refreshAccessToken(startToken: string): Promise<string | null> {
    /** 갱신 응답의 토큰입니다. 프록시 오류 화면처럼 형식이 다른 응답이면 문자열이 아닐 수 있습니다. */
    let nextToken: unknown

    try {
        const response = await refreshClient.post<{ accessToken?: unknown } | null>(
            "/auth/token/refresh",
        )
        nextToken = response.data?.accessToken
    } catch (error) {
        if (getAccessToken() !== startToken) {
            return getReplacedToken(startToken)
        }
        if (isRefreshRejected(error)) {
            clearAccessToken()
            return null
        }
        throw error
    }

    if (getAccessToken() !== startToken) {
        return getReplacedToken(startToken)
    }
    if (typeof nextToken !== "string" || !nextToken) {
        throw new Error("INVALID_TOKEN_REFRESH_RESPONSE")
    }
    // 갱신 쿠키가 다른 계정의 것이면 저장하지 않습니다. 계정 정보가 없는 토큰끼리는 비교할 수 없어 허용합니다.
    if (getTokenAccountKey(startToken) !== getTokenAccountKey(nextToken)) {
        return null
    }

    setAccessToken(nextToken)
    return nextToken
}

/**
 * 같은 토큰에서 시작한 갱신이 진행 중이면 공유하고, 없으면 새로 시작합니다.
 *
 * @param startToken 401을 받은 요청에 사용했고 현재도 저장되어 있는 토큰
 * @returns refreshAccessToken의 결과
 */
function shareRefresh(startToken: string): Promise<string | null> {
    /** 같은 토큰에서 먼저 시작해 아직 끝나지 않은 갱신입니다. */
    const pendingRefresh = pendingRefreshes.get(startToken)
    if (pendingRefresh) {
        return pendingRefresh
    }

    /** 새로 시작한 갱신입니다. 끝나면 목록에서 자신만 제거합니다. */
    const refresh = refreshAccessToken(startToken).finally(() => {
        if (pendingRefreshes.get(startToken) === refresh) {
            pendingRefreshes.delete(startToken)
        }
    })
    pendingRefreshes.set(startToken, refresh)
    return refresh
}

/**
 * 요청을 보낼 때 실제로 사용한 액세스 토큰을 읽습니다.
 *
 * @param config 전송한 요청 설정
 * @returns Authorization 헤더의 액세스 토큰. 토큰 없이 보냈으면 null
 */
function getSentToken(config: InternalAxiosRequestConfig): string | null {
    const authorization = config.headers.get("Authorization")
    return typeof authorization === "string" ? authorization.replace(/^Bearer /, "") : null
}

apiClient.interceptors.request.use((config: RetryableRequestConfig) => {
    config.headers.Accept = "application/json"

    const accessToken = config._retryToken ?? getAccessToken()
    if (accessToken) {
        config.headers.Authorization = `Bearer ${accessToken}`
    }

    return config
})

apiClient.interceptors.response.use(
    (response) => response,
    async (error: AxiosError) => {
        const originalRequest = error.config as RetryableRequestConfig | undefined
        const status = error.response?.status

        if (!originalRequest || status !== 401) {
            return Promise.reject(error)
        }

        const requestUrl = originalRequest.url ?? ""
        const isRefreshRequest = requestUrl.includes("/auth/token/refresh")
        const isLoginRequest = requestUrl.includes("/auth/login")
        const isLogoutRequest = requestUrl.includes("/auth/logout")

        if (isLoginRequest || isLogoutRequest) {
            return Promise.reject(error)
        }

        const sentToken = getSentToken(originalRequest)
        const isCurrentToken = sentToken !== null && sentToken === getAccessToken()

        if (isRefreshRequest || originalRequest._retry) {
            // 갱신 API의 거절만 세션 만료이며, 일반 요청이 다시 401을 받은 것만으로는 토큰을 삭제하지 않습니다.
            if (isRefreshRequest && isCurrentToken) {
                clearAccessToken()
            }
            return Promise.reject(createUnauthorizedError(error))
        }

        /** 요청을 다시 보낼 토큰입니다. 이미 끝났거나 다른 계정으로 바뀐 세션의 요청이면 null입니다. */
        let retryToken: string | null

        if (isCurrentToken) {
            try {
                retryToken = await shareRefresh(sentToken)
            } catch (refreshError) {
                return Promise.reject(
                    createTokenRefreshUnavailableError(originalRequest, refreshError),
                )
            }
        } else {
            retryToken = getReplacedToken(sentToken)
        }

        if (!retryToken) {
            return Promise.reject(createUnauthorizedError(error))
        }

        originalRequest._retry = true
        originalRequest._retryToken = retryToken
        return apiClient(originalRequest)
    },
)
