// @vitest-environment jsdom
import axios, { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from "axios"
import { act, createElement } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { isTokenRefreshUnavailableError } from "./authSession"

/** 가드의 이동 요청을 기록하는 라우터입니다. 실제 라우터처럼 렌더링마다 같은 객체를 반환합니다. */
const router = vi.hoisted(() => ({ replace: vi.fn() }))
vi.mock("next/navigation", () => ({ useRouter: () => router }))

/** 서버 역할을 하는 함수입니다. 응답 상태와 본문을 정하고, 네트워크 오류는 예외로 표현합니다. */
type Handler = (config: InternalAxiosRequestConfig) => Promise<{ status: number; data?: unknown }>

/** 서버 역할 함수가 갱신 요청과 일반 요청을 구분하는 경로입니다. */
const REFRESH_URL = "/auth/token/refresh"
/** 테스트가 끝난 뒤 되돌릴 Axios 기본 전송 방식입니다. */
const originalAdapter = axios.defaults.adapter

/** 지정한 계정의 JWT 형식 토큰을 만듭니다. version이 다르면 같은 계정의 재발급 토큰입니다. */
function createToken(account: string, version: number): string {
    return `h.${btoa(JSON.stringify({ sub: account }))}.${version}`
}

/** 이전 테스트의 갱신 상태가 남지 않도록 지정한 서버 동작으로 모듈을 새로 불러옵니다. */
async function loadClient(handler: Handler) {
    const requests: string[] = []
    axios.defaults.adapter = async (config) => {
        requests.push(config.url ?? "")
        const { status, data = null } = await handler(config)
        const response: AxiosResponse = { status, data, statusText: "", headers: {}, config }
        if (status >= 400) {
            throw new AxiosError("failed", undefined, config, null, response)
        }
        return response
    }
    vi.resetModules()
    return { ...(await import("./axios")), requests }
}

/** 실패해야 하는 요청의 오류를 꺼냅니다. */
function catchError(request: Promise<unknown>): Promise<AxiosError> {
    return request.then(
        () => Promise.reject(new Error("요청이 실패해야 합니다.")),
        (error: AxiosError) => error,
    )
}

/** 요청을 보낼 때 저장되어 있는 만료된 토큰입니다. */
const expired = createToken("lion", 1)
/** 같은 계정으로 재발급된 유효한 토큰입니다. */
const renewed = createToken("lion", 2)

/** Node 버전에 따라 내장 localStorage가 jsdom 저장소를 가리므로 테스트용 메모리 저장소로 대체합니다. */
function createMemoryStorage(): Pick<Storage, "getItem" | "setItem" | "removeItem"> {
    const items = new Map<string, string>()
    return {
        getItem: (key) => items.get(key) ?? null,
        setItem: (key, value) => void items.set(key, value),
        removeItem: (key) => void items.delete(key),
    }
}

beforeEach(() => {
    vi.stubGlobal("localStorage", createMemoryStorage())
    window.localStorage.setItem("accessToken", expired)
})

afterEach(() => {
    axios.defaults.adapter = originalAdapter
    vi.unstubAllGlobals()
})

/** 재발급 토큰으로 보낸 요청만 성공시키고, 갱신 요청은 전달한 함수로 처리하는 서버입니다. */
function serverWithRefresh(refresh: () => ReturnType<Handler>): Handler {
    return async (config) => {
        if (config.url === REFRESH_URL) {
            return refresh()
        }
        return config.headers.get("Authorization") === `Bearer ${renewed}`
            ? { status: 200, data: "ok" }
            : { status: 401, data: { message: "expired" } }
    }
}

describe("토큰 갱신", () => {
    it("동시에 만료된 요청들이 한 번만 갱신하고 모두 정상 완료된다", async () => {
        const client = await loadClient(
            serverWithRefresh(async () => ({ status: 200, data: { accessToken: renewed } })),
        )
        const responses = await Promise.all([
            client.apiClient.get("/a"),
            client.apiClient.get("/b"),
        ])

        expect(responses.map(({ data }) => data)).toEqual(["ok", "ok"])
        expect(client.requests.filter((url) => url === REFRESH_URL)).toHaveLength(1)
        expect(client.getAccessToken()).toBe(renewed)
    })

    it("503이면 토큰을 유지하고 일시 장애로 식별되며, 복구 뒤 다시 갱신한다", async () => {
        let isDown = true
        const client = await loadClient(
            serverWithRefresh(async () =>
                isDown ? { status: 503 } : { status: 200, data: { accessToken: renewed } },
            ),
        )
        const error = await catchError(client.apiClient.get("/a"))

        expect(isTokenRefreshUnavailableError(error)).toBe(true)
        expect(error.response?.status).toBe(503)
        expect(client.getAccessToken()).toBe(expired)

        isDown = false
        expect((await client.apiClient.get("/a")).data).toBe("ok")
    })

    it("네트워크 오류와 형식이 다른 200 응답에서도 토큰을 유지한다", async () => {
        const offline = await loadClient(
            serverWithRefresh(async () => {
                throw new AxiosError("Network Error", "ERR_NETWORK")
            }),
        )
        const error = await catchError(offline.apiClient.get("/a"))
        expect(isTokenRefreshUnavailableError(error)).toBe(true)
        expect(error.response).toBeUndefined()

        const html = await loadClient(
            serverWithRefresh(async () => ({ status: 200, data: "<html></html>" })),
        )
        expect(isTokenRefreshUnavailableError(await catchError(html.apiClient.get("/a")))).toBe(true)
        expect(html.getAccessToken()).toBe(expired)
    })

    it.each([401, 403])(
        "HTTP %i이면 토큰을 삭제하고 401을 보존한 UNAUTHORIZED로 실패한다",
        async (status) => {
            const client = await loadClient(serverWithRefresh(async () => ({ status })))
            const listener = vi.fn()
            const unsubscribe = client.subscribeAuthChange(listener)
            const error = await catchError(client.apiClient.get("/a"))
            unsubscribe()

            expect(axios.isAxiosError(error)).toBe(true)
            expect(error.message).toBe("UNAUTHORIZED")
            expect(error.response?.status).toBe(401)
            expect(client.getAccessToken()).toBeNull()
            expect(listener).toHaveBeenCalledTimes(1)
        },
    )

    it("갱신 중 로그아웃하면 늦게 도착한 토큰을 저장하지 않는다", async () => {
        const client = await loadClient(
            serverWithRefresh(async () => {
                window.localStorage.removeItem("accessToken")
                return { status: 200, data: { accessToken: renewed } }
            }),
        )
        const error = await catchError(client.apiClient.get("/a"))

        expect(error.response?.status).toBe(401)
        expect(client.getAccessToken()).toBeNull()
    })

    it("다른 탭이 먼저 갱신해 거절되면 새 토큰을 유지하고 요청을 완료한다", async () => {
        const client = await loadClient(
            serverWithRefresh(async () => {
                window.localStorage.setItem("accessToken", renewed)
                return { status: 401 }
            }),
        )

        expect((await client.apiClient.get("/a")).data).toBe("ok")
        expect(client.getAccessToken()).toBe(renewed)
    })

    it.each([
        ["다른 계정", createToken("other", 1)],
        ["계정을 확인할 수 없는", "opaque"],
    ])("응답 대기나 갱신 중 %s 토큰으로 바뀌면 요청을 다시 보내지 않는다", async (_, other) => {
        for (const replacedAt of ["/a", REFRESH_URL]) {
            window.localStorage.setItem("accessToken", expired)
            const client = await loadClient(async ({ url }) => {
                if (url === replacedAt) {
                    window.localStorage.setItem("accessToken", other)
                }
                return url === REFRESH_URL
                    ? { status: 200, data: { accessToken: renewed } }
                    : { status: 401 }
            })
            const error = await catchError(client.apiClient.post("/a"))

            expect(error.response?.status).toBe(401)
            expect(client.requests.filter((url) => url === "/a")).toHaveLength(1)
            expect(client.getAccessToken()).toBe(other)
        }
    })

    it.each([createToken("other", 1), "opaque"])(
        "갱신 응답의 계정이 다르거나 확인되지 않으면 저장하지도 다시 보내지도 않는다: %s",
        async (accessToken) => {
            const client = await loadClient(
                serverWithRefresh(async () => ({ status: 200, data: { accessToken } })),
            )
            const error = await catchError(client.apiClient.post("/a"))

            expect(error.response?.status).toBe(401)
            expect(client.requests).toEqual(["/a", REFRESH_URL])
            expect(client.getAccessToken()).toBe(expired)
        },
    )

    it("재전송 직전에 계정이 바뀌어도 원래 계정의 토큰으로 보낸다", async () => {
        const sent: unknown[] = []
        const client = await loadClient(async (config) => {
            if (config.url === REFRESH_URL) {
                return { status: 200, data: { accessToken: renewed } }
            }
            sent.push(config.headers.get("Authorization"))
            return { status: sent.length === 1 ? 401 : 200 }
        })
        const unsubscribe = client.subscribeAuthChange(() =>
            window.localStorage.setItem("accessToken", createToken("other", 1)),
        )
        await client.apiClient.post("/a")
        unsubscribe()

        expect(sent).toEqual([`Bearer ${expired}`, `Bearer ${renewed}`])
    })

    it("갱신 후 다시 보낸 요청이 또 401이어도 토큰을 삭제하지 않는다", async () => {
        const client = await loadClient(async ({ url }) =>
            url === REFRESH_URL
                ? { status: 200, data: { accessToken: renewed } }
                : { status: 401 },
        )
        const error = await catchError(client.apiClient.get("/a"))

        expect(error.message).toBe("UNAUTHORIZED")
        expect(client.requests).toEqual(["/a", REFRESH_URL, "/a"])
        expect(client.getAccessToken()).toBe(renewed)
    })

    it("다른 계정의 진행 중인 갱신을 공유하지 않아 그 실패로 토큰이 삭제되지 않는다", async () => {
        const other = createToken("other", 1)
        const otherRenewed = createToken("other", 2)
        /** 먼저 시작한 이전 계정의 갱신을 원하는 시점에 거절합니다. */
        let rejectFirst = () => {}
        const first = new Promise<{ status: number }>((resolve) => {
            rejectFirst = () => resolve({ status: 401 })
        })
        let refreshCount = 0
        const client = await loadClient(async (config) => {
            if (config.url === REFRESH_URL) {
                refreshCount += 1
                return refreshCount === 1
                    ? first
                    : { status: 200, data: { accessToken: otherRenewed } }
            }
            return config.headers.get("Authorization") === `Bearer ${otherRenewed}`
                ? { status: 200, data: "ok" }
                : { status: 401 }
        })

        const firstError = catchError(client.apiClient.get("/a"))
        await vi.waitFor(() => expect(refreshCount).toBe(1))
        client.setAccessToken(other)

        expect((await client.apiClient.get("/b")).data).toBe("ok")
        rejectFirst()
        expect((await firstError).response?.status).toBe(401)
        expect(client.requests.filter((url) => url === "/a")).toHaveLength(1)
        expect(client.getAccessToken()).toBe(otherRenewed)
    })

    it("계정이 A→B→A로 바뀌어도 진행 중인 A의 갱신을 공유해 중복 갱신하지 않는다", async () => {
        const other = createToken("other", 1)
        /** 응답 시점을 직접 정하기 위해 모아 둔 갱신 요청입니다. */
        const refreshes: Array<(accessToken: string) => void> = []
        const client = await loadClient(
            serverWithRefresh(
                () =>
                    new Promise((resolve) => {
                        refreshes.push((accessToken) =>
                            resolve({ status: 200, data: { accessToken } }),
                        )
                    }),
            ),
        )

        const first = client.apiClient.get("/a")
        await vi.waitFor(() => expect(refreshes).toHaveLength(1))
        client.setAccessToken(other)
        const otherError = catchError(client.apiClient.get("/b"))
        await vi.waitFor(() => expect(refreshes).toHaveLength(2))
        client.setAccessToken(expired)
        const second = client.apiClient.get("/c")
        // 두 번째 A 요청의 401 처리가 끝나 갱신을 기다리는 상태가 될 때까지 기다립니다.
        await new Promise((resolve) => setTimeout(resolve))
        expect(refreshes).toHaveLength(2)

        refreshes[0](renewed)
        expect((await first).data).toBe("ok")
        expect((await second).data).toBe("ok")
        refreshes[1](createToken("other", 2))
        expect((await otherError).response?.status).toBe(401)
        expect(client.getAccessToken()).toBe(renewed)
    })

    it("다른 탭이 교체한 토큰으로 다시 보낸 요청이 또 401이면 갱신이나 재전송을 반복하지 않는다", async () => {
        const client = await loadClient(async () => {
            window.localStorage.setItem("accessToken", renewed)
            return { status: 401 }
        })
        const error = await catchError(client.apiClient.post("/a"))

        expect(error.response?.status).toBe(401)
        expect(client.requests).toEqual(["/a", "/a"])
        expect(client.getAccessToken()).toBe(renewed)
    })
})

describe("세션 변경 전파", () => {
    it("서버 응답 전에 토큰을 삭제하고, 삭제 전 토큰으로 로그아웃을 요청한다", async () => {
        const client = await loadClient(async () => ({ status: 200 }))
        const fetchMock = vi.fn(() => new Promise<Response>(() => {}))
        vi.stubGlobal("fetch", fetchMock)
        const listener = vi.fn()
        const unsubscribe = client.subscribeAuthChange(listener)

        void client.endSession()
        unsubscribe()

        expect(client.getSessionKey()).toBeNull()
        expect(listener).toHaveBeenCalledTimes(1)
        expect(fetchMock).toHaveBeenCalledWith(
            expect.stringContaining("/auth/logout"),
            expect.objectContaining({
                method: "POST",
                keepalive: true,
                headers: expect.objectContaining({ Authorization: `Bearer ${expired}` }),
            }),
        )
    })

    it("다른 탭의 토큰 변경과 저장소 전체 삭제만 구독자에게 전달한다", async () => {
        const client = await loadClient(async () => ({ status: 200 }))
        const listener = vi.fn()
        const unsubscribe = client.subscribeAuthChange(listener)

        window.dispatchEvent(new StorageEvent("storage", { key: "rememberLoginId" }))
        expect(listener).not.toHaveBeenCalled()

        window.dispatchEvent(new StorageEvent("storage", { key: "accessToken" }))
        expect(listener).toHaveBeenCalled()

        listener.mockClear()
        window.dispatchEvent(new StorageEvent("storage", { key: null }))
        expect(listener).toHaveBeenCalled()
        unsubscribe()
    })

    it("같은 계정의 재발급에서는 세션 키가 유지되고 계정이 바뀌면 달라진다", async () => {
        const client = await loadClient(async () => ({ status: 200 }))
        const key = client.getSessionKey()

        client.setAccessToken(renewed)
        expect(client.getSessionKey()).toBe(key)

        client.setAccessToken(createToken("other", 1))
        expect(client.getSessionKey()).not.toBe(key)
    })
})

describe("보호 화면 가드", () => {
    it.each([
        ["관리자", () => import("@/features/admin/AdminAccessGuard")],
        ["공통공간", () => import("@/features/public/commonSpace/CommonSpaceAccessGuard")],
    ])("%s 화면은 계정이 A→B→A로 바뀌면 다시 확인할 때까지 숨긴다", async (_, loadGuard) => {
        vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
        /** 응답 시점을 직접 정하기 위해 모아 둔 프로필 조회입니다. */
        const profiles: Array<() => void> = []
        const client = await loadClient(
            () =>
                new Promise((resolve) => {
                    const data = { sso: {}, roles: [{ level: "STAFF", active: true }] }
                    profiles.push(() => resolve({ status: 200, data }))
                }),
        )
        const { default: Guard } = await loadGuard()
        const container = document.createElement("div")
        const root = createRoot(container)
        /** 토큰을 바꾸고 가드가 변경을 반영할 때까지 기다립니다. */
        const switchTo = (token: string) => act(async () => client.setAccessToken(token))

        await act(async () => root.render(createElement(Guard, null, "보호 데이터")))
        expect(container.textContent).not.toContain("보호 데이터")
        await act(async () => profiles[0]())
        expect(container.textContent).toBe("보호 데이터")

        await switchTo(renewed)
        expect(container.textContent).toBe("보호 데이터")

        await switchTo(createToken("other", 1))
        expect(container.textContent).not.toContain("보호 데이터")
        await switchTo(expired)
        expect(container.textContent).not.toContain("보호 데이터")

        await act(async () => profiles[1]())
        expect(container.textContent).not.toContain("보호 데이터")
        await act(async () => profiles[2]())
        expect(container.textContent).toBe("보호 데이터")

        await act(async () => client.clearAccessToken())
        expect(container.textContent).not.toContain("보호 데이터")
        expect(router.replace).toHaveBeenLastCalledWith("/auth")
        await act(async () => root.unmount())
    })
})
