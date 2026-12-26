"use client"

import Image from "next/image"
import Link from "next/link"
import { FormEvent, useState, useSyncExternalStore } from "react"
import { useRouter } from "next/navigation"
import { isAxiosError } from "axios"
import { login } from "@/features/public/api"
import { AUTH_REDIRECT_PARAM, resolveSafeRedirectPath } from "@/lib/authRedirect"

/** 기억할 아이디를 보관하는 localStorage 키입니다. */
const REMEMBER_LOGIN_ID_KEY = "rememberLoginId"

/** hydration 여부는 한 번 정해지면 바뀌지 않으므로 구독할 대상이 없습니다. */
const subscribeNothing = () => () => {}

/** 아이디나 비밀번호가 맞지 않아 로그인이 거절되었을 때의 안내 문구입니다. */
const INVALID_CREDENTIALS_MESSAGE = "아이디 또는 비밀번호가 올바르지 않습니다."
/** 서버 장애나 연결 문제로 로그인하지 못했을 때의 안내 문구입니다. */
const LOGIN_UNAVAILABLE_MESSAGE = "일시적인 오류가 발생했습니다. 잠시 후 다시 시도해 주세요."

/**
 * 로그인 실패 원인에 맞는 안내 문구를 고릅니다.
 *
 * @param error 로그인 요청에서 발생한 예외
 * @returns 400·401이면 인증 실패 안내, 5xx·네트워크 오류·시간 초과 등 나머지는 장애 안내
 */
function getLoginErrorMessage(error: unknown): string {
    const status = isAxiosError(error) ? error.response?.status : undefined
    return status === 400 || status === 401
        ? INVALID_CREDENTIALS_MESSAGE
        : LOGIN_UNAVAILABLE_MESSAGE
}

/**
 * 로그인 화면입니다. 로그인하면 `next` 쿼리의 내부 경로로 돌아가고, 없거나 안전하지 않으면 메인으로 이동합니다.
 */
export default function LoginPageFeature() {
    const router = useRouter()
    const [loginId, setLoginId] = useState("")
    const [password, setPassword] = useState("")
    /** 아이디를 이 브라우저에 저장할지 여부입니다. */
    const [rememberLoginInfo, setRememberLoginInfo] = useState(false)
    /** 저장된 아이디를 입력란에 채웠는지 여부입니다. 이후에는 사용자의 입력만 따릅니다. */
    const [isLoginIdRestored, setIsLoginIdRestored] = useState(false)
    /** 서버가 읽을 수 없는 localStorage를 사용해도 되는 시점인지 나타냅니다. */
    const isHydrated = useSyncExternalStore(
        subscribeNothing,
        () => true,
        () => false,
    )
    const [errorMessage, setErrorMessage] = useState("")
    const [isSubmitting, setIsSubmitting] = useState(false)
    const authInputClass =
        "h-12.5 w-80.75 rounded-[14px] border border-[#484d5a] bg-gray-6 px-6 text-base text-gray-4 outline-none md:h-20 md:w-122 md:rounded-2xl md:text-xl"

    if (isHydrated && !isLoginIdRestored) {
        setIsLoginIdRestored(true)
        /** 이전에 기억하도록 저장한 아이디입니다. */
        const savedLoginId = window.localStorage.getItem(REMEMBER_LOGIN_ID_KEY)
        if (savedLoginId) {
            setLoginId(savedLoginId)
            setRememberLoginInfo(true)
        }
    }

    /**
     * 입력한 아이디를 반영하고, 기억하기를 선택했으면 저장된 아이디도 함께 바꿉니다.
     *
     * @param nextLoginId 새로 입력한 아이디
     */
    const handleLoginIdChange = (nextLoginId: string) => {
        setLoginId(nextLoginId)
        if (rememberLoginInfo) {
            window.localStorage.setItem(REMEMBER_LOGIN_ID_KEY, nextLoginId)
        }
    }

    /**
     * 기억하기 선택을 반영하고 현재 아이디를 저장하거나 저장된 아이디를 지웁니다.
     *
     * @param shouldRemember 아이디를 기억할지 여부
     */
    const handleRememberChange = (shouldRemember: boolean) => {
        setRememberLoginInfo(shouldRemember)
        if (shouldRemember) {
            window.localStorage.setItem(REMEMBER_LOGIN_ID_KEY, loginId)
        } else {
            window.localStorage.removeItem(REMEMBER_LOGIN_ID_KEY)
        }
    }

    /** 로그인을 요청하고 성공하면 원래 보려던 화면으로, 실패하면 원인에 맞는 안내로 이어 갑니다. */
    const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        setErrorMessage("")
        setIsSubmitting(true)

        try {
            await login({ loginId, password })
            router.push(
                resolveSafeRedirectPath(
                    new URLSearchParams(window.location.search).get(AUTH_REDIRECT_PARAM),
                ),
            )
            router.refresh()
        } catch (error) {
            setErrorMessage(getLoginErrorMessage(error))
        } finally {
            setIsSubmitting(false)
        }
    }

    return (
        <div className="relative mx-auto mt-27 w-full max-w-4xl pt-28">
            <Image
                className="pointer-events-none absolute left-1/2 top-20 z-0 h-[108px] w-[82px] -translate-x-1/2 -translate-y-1/2 md:h-[216px] md:w-[164px]"
                src="/images/authLion.webp"
                alt="authLion"
                width={164}
                height={216}
                priority
            />

            <section className="relative z-10 min-h-[calc(100dvh-220px)] w-full rounded-t-[56px] bg-[linear-gradient(180deg,#484D5A_-23.29%,#303136_46.27%)] px-4 pb-9 pt-16 md:rounded-t-[225px]">
                <form onSubmit={handleSubmit} className="flex flex-col items-center justify-center space-y-4">
                    <div className="flex h-[73px] w-[73px] items-center justify-center justify-self-center rounded-full bg-foreground p-[6px] md:h-[243px] md:w-[243px] md:p-[23px]">
                        <Image
                            src="/images/syuLikelion.webp"
                            alt="LIKELION 14TH"
                            width={197}
                            height={197}
                            className="h-[61px] w-[61px] md:h-[197px] md:w-[197px]"
                            priority
                        />
                    </div>

                    <label className="block w-80.75 md:w-122">
                        <div className="mb-2 flex items-center justify-between">
                            <span className="text-lg font-bold text-foreground md:text-xl">ID</span>
                            <span className="inline-flex items-center gap-2 text-base font-normal text-gray-2">
                                <input
                                    type="checkbox"
                                    checked={rememberLoginInfo}
                                    onChange={(event) => handleRememberChange(event.target.checked)}
                                    className="h-6 w-6 accent-main-1"
                                />
                                로그인 정보 기억하기
                            </span>
                        </div>
                        <input
                            type="text"
                            value={loginId}
                            onChange={(event) => handleLoginIdChange(event.target.value)}
                            required
                            placeholder="아이디를 입력해 주세요."
                            className={authInputClass}
                        />
                    </label>

                    <label className="block">
                        <span className="mb-2 block text-lg font-bold text-foreground md:text-xl">PASSWORD</span>
                        <input
                            type="password"
                            value={password}
                            onChange={(event) => setPassword(event.target.value)}
                            required
                            placeholder="비밀번호를 입력해 주세요."
                            className={authInputClass}
                        />
                    </label>

                    {errorMessage ? <p role="alert" className="text-sm text-[#ff9b43]">{errorMessage}</p> : null}

                    <div className="flex items-center justify-center gap-2 text-sm font-normal text-gray-2 md:text-base">
                        <Link href="/findid">아이디 찾기</Link>|<Link href="/findpw">비밀번호 재설정</Link>|<Link href="/signup">회원가입</Link>
                    </div>

                    <button
                        type="submit"
                        disabled={isSubmitting}
                        className="mt-8 inline-flex h-[50px] w-auto items-center justify-center rounded-[14px] bg-[#0b7de2] px-10 py-3 text-lg font-bold text-white disabled:opacity-50 md:h-11 md:rounded-full md:text-2xl"
                    >
                        {isSubmitting ? "WAIT..." : "LOGIN"}
                    </button>
                </form>
            </section>
        </div>
    )
}
