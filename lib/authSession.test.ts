import { AxiosError, AxiosHeaders, type AxiosResponse } from "axios"
import { describe, expect, it } from "vitest"

import {
    getTokenAccountKey,
    isAuthFailureError,
    isRefreshRejected,
    isSameAccount,
} from "./authSession"

/** 지정한 상태와 본문의 응답을 받은 요청 오류를 만듭니다. 상태가 없으면 네트워크 오류입니다. */
function createError(status?: number, data: unknown = null): AxiosError {
    const config = { headers: new AxiosHeaders() }
    const response =
        status === undefined
            ? undefined
            : ({ status, data, statusText: "", headers: {}, config } as AxiosResponse)
    return new AxiosError("failed", undefined, config, null, response)
}

/** 지정한 정보를 payload에 담은 JWT 형식의 토큰을 만듭니다. */
function createToken(claims: unknown, signature = "signature"): string {
    return `header.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.${signature}`
}

describe("isRefreshRejected", () => {
    it.each([401, 403])("HTTP %i는 세션 만료로 판정한다", (status) => {
        expect(isRefreshRejected(createError(status))).toBe(true)
    })

    it.each(["REFRESH_TOKEN_EXPIRED", "INVALID_REFRESH_TOKEN", "TOKEN_INVALID"])(
        "400의 오류 코드 %s는 세션 만료로 판정한다",
        (code) => {
            expect(isRefreshRejected(createError(400, { code }))).toBe(true)
        },
    )

    it.each([undefined, 404, 408, 429, 500, 502, 503, 504])(
        "HTTP %s는 본문이 토큰 만료를 언급해도 일시 장애로 판정한다",
        (status) => {
            const body = {
                code: "TOKEN_EXPIRED",
                message: "/auth/token/refresh not found",
            }
            expect(isRefreshRejected(createError(status, body))).toBe(false)
        },
    )

    it("거절 코드가 없는 400과 Axios 외 오류는 세션 만료로 단정하지 않는다", () => {
        expect(isRefreshRejected(createError(400, { message: "invalid token" }))).toBe(false)
        expect(isRefreshRejected(createError(400, { code: "INVALID_CSRF_TOKEN" }))).toBe(false)
        expect(isRefreshRejected(createError(400, "<html></html>"))).toBe(false)
        expect(isRefreshRejected(new Error("failed"))).toBe(false)
    })
})

describe("isAuthFailureError", () => {
    it("401과 403만 인증 실패로 판정한다", () => {
        expect(isAuthFailureError(createError(401))).toBe(true)
        expect(isAuthFailureError(createError(403))).toBe(true)
        expect(isAuthFailureError(createError(503))).toBe(false)
        expect(isAuthFailureError(createError())).toBe(false)
    })
})

describe("토큰 계정 비교", () => {
    it("같은 계정의 재발급 토큰과 다른 계정의 토큰을 구분한다", () => {
        const token = createToken({ sub: "멋사" }, "a")
        expect(getTokenAccountKey(token)).toBe("sub:멋사")
        expect(isSameAccount(token, createToken({ sub: "멋사" }, "b"))).toBe(true)
        expect(isSameAccount(token, createToken({ sub: "다른 계정" }))).toBe(false)
    })

    it("계정을 확인할 수 없으면 같은 계정으로 보지 않는다", () => {
        expect(getTokenAccountKey("opaque")).toBeNull()
        expect(isSameAccount("opaque", "opaque")).toBe(false)
        expect(isSameAccount("opaque", createToken({ sub: "a" }))).toBe(false)
        expect(isSameAccount(null, createToken({ sub: "a" }))).toBe(false)
    })
})
