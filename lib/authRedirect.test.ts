import { AxiosError, type AxiosResponse } from "axios"
import { describe, expect, it } from "vitest"

import { buildAuthRedirectUrl, isLoginRequired, resolveSafeRedirectPath } from "./authRedirect"

describe("resolveSafeRedirectPath", () => {
    it.each([
        "/",
        "/14/mypage",
        "/14/result/check?applicationId=3&recruitmentId=1",
        "/admin/users?q=%ED%99%8D#list",
        "/14/result?from=https://example.com",
        "/authors",
    ])("내부 경로 %s는 그대로 허용한다", (path) => {
        expect(resolveSafeRedirectPath(path)).toBe(path)
    })

    it.each([
        ["값 없음", null],
        ["빈 값", ""],
        ["슬래시 없는 상대 경로", "14/mypage"],
        ["https 주소", "https://example.com"],
        ["http 주소", "http://example.com"],
        ["javascript 프로토콜", "javascript:alert(1)"],
        ["data 프로토콜", "data:text/html,x"],
        ["프로토콜 상대 주소", "//example.com"],
        ["역슬래시 주소", "/\\example.com"],
        ["탭으로 숨긴 외부 주소", "/\t/example.com"],
        ["줄바꿈이 섞인 경로", "/14\n/mypage"],
        ["정규화하면 외부 주소가 되는 경로", "/.//example.com"],
        ["상위 경로로 숨긴 외부 주소", "/14/..//example.com"],
        ["인코딩한 외부 주소", "/%2Fexample.com"],
        ["손상된 퍼센트 인코딩", "/%E0%A4%A"],
        ["로그인 화면", "/auth"],
        ["쿼리가 있는 로그인 화면", "/auth?next=/auth"],
        ["하위 로그인 경로", "/auth/"],
        ["상대 경로로 숨긴 로그인 화면", "/14/../auth"],
        ["인코딩한 로그인 화면", "/%61uth"],
    ])("%s은(는) 메인으로 대체한다", (_, path) => {
        expect(resolveSafeRedirectPath(path)).toBe("/")
    })

    it("안전하지 않으면 지정한 대체 경로를 사용한다", () => {
        expect(resolveSafeRedirectPath("//example.com", "/14/mypage")).toBe("/14/mypage")
    })
})

describe("buildAuthRedirectUrl", () => {
    it("쿼리까지 인코딩해 로그인 화면에서 원래 경로로 복원된다", () => {
        const path = "/14/result/check?applicationId=3&recruitmentId=1"
        const url = new URL(buildAuthRedirectUrl(path), "http://localhost")

        expect(url.pathname).toBe("/auth")
        expect([...url.searchParams.keys()]).toEqual(["next"])
        expect(resolveSafeRedirectPath(url.searchParams.get("next"))).toBe(path)
    })

    it.each(["/", "/auth?next=/14/mypage", "//example.com"])(
        "%s은(는) 복귀 경로 없이 로그인 화면으로 보낸다",
        (path) => {
            expect(buildAuthRedirectUrl(path)).toBe("/auth")
        },
    )
})

describe("isLoginRequired", () => {
    /** 지정한 상태 코드로 실패한 요청의 오류를 만듭니다. */
    const createError = (status: number) =>
        new AxiosError("failed", undefined, undefined, null, { status } as AxiosResponse)

    it("토큰이 없거나 401이면 로그인이 필요하다", () => {
        expect(isLoginRequired(createError(403), null)).toBe(true)
        expect(isLoginRequired(createError(401), "token")).toBe(true)
    })

    it("토큰이 있으면 403, 5xx, 네트워크 오류는 일반 조회 실패다", () => {
        expect(isLoginRequired(createError(403), "token")).toBe(false)
        expect(isLoginRequired(createError(500), "token")).toBe(false)
        expect(isLoginRequired(new AxiosError("Network Error"), "token")).toBe(false)
    })
})
