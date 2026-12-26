"use client";

import { getMyProfile } from "@/features/public/mypage/api";
import { buildAuthRedirectUrl } from "@/lib/authRedirect";
import { isAuthFailureError } from "@/lib/authSession";
import { getSessionKey, subscribeAuthChange } from "@/lib/axios";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

/** 권한을 확인한 뒤에만 렌더링할 공통공간 화면입니다. */
type CommonSpaceAccessGuardProps = {
  children: ReactNode;
};

/** 현재 세션의 권한 확인 결과입니다. 확인 중, 접근 허용, 권한 없음, 일시 장애로 확인 실패를 구분합니다. */
type CommonSpaceAccess = "checking" | "allowed" | "denied" | "failed";

const COMMON_SPACE_ALLOWED_LEVELS = new Set([
  "STAFF",
  "ADMIN",
  "ROLE_STAFF",
  "ROLE_ADMIN",
  "BABY_LION",
  "BABYLION",
  "ROLE_BABY_LION",
]);

/**
 * 공통공간에 접근할 수 있는 역할인지 확인합니다. 메뉴 노출과 화면 진입이 같은 기준을 사용합니다.
 *
 * @param level 사용자의 활성 역할 등급
 * @returns 아기사자 또는 운영진 등급이면 true
 */
export function isCommonSpaceAllowed(level?: string) {
  const normalizedLevel = level?.trim().toUpperCase();

  if (!normalizedLevel) {
    return false;
  }

  return COMMON_SPACE_ALLOWED_LEVELS.has(normalizedLevel);
}

/** 공통공간 화면 대신 권한 확인 진행 상태나 접근 불가 안내를 표시하는 영역입니다. */
function CommonSpaceAccessNotice({ children }: { children: ReactNode }) {
  return (
    <section className="min-h-[calc(100dvh-4rem)] bg-background px-4 py-16 text-white-1">
      <div className="mx-auto w-full max-w-[720px] break-keep rounded-[10px] border border-white/10 bg-[#2E313A]/95 p-6 text-center text-[14px] text-white/80">
        {children}
      </div>
    </section>
  );
}

/**
 * 로그인한 한 세션의 공통공간 접근 권한을 확인합니다.
 * 확인 결과가 다른 세션에 재사용되지 않도록 호출자는 세션 키를 `key`로 지정해야 합니다.
 */
function CommonSpaceSessionVerifier({ children }: CommonSpaceAccessGuardProps) {
  const router = useRouter();
  /** 이 세션의 권한 확인 결과입니다. allowed일 때만 하위 화면을 렌더링합니다. */
  const [access, setAccess] = useState<CommonSpaceAccess>("checking");
  /** 사용자가 권한 확인을 다시 요청한 횟수입니다. */
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    /** 확인 중 세션이 바뀌거나 화면을 떠나면 false가 되어 늦은 응답을 무시합니다. */
    let isCurrent = true;

    /** 현재 세션의 활성 역할로 권한을 확인하고, 인증 실패와 일시 장애를 나눠 처리합니다. */
    const verifyAccess = async () => {
      try {
        const profile = await getMyProfile();
        if (!isCurrent) {
          return;
        }

        const activeRole =
          profile.roles.find((role) => role.active) ?? profile.roles[0];
        setAccess(
          isCommonSpaceAllowed(activeRole?.level) ? "allowed" : "denied",
        );
      } catch (error) {
        if (!isCurrent) {
          return;
        }

        if (isAuthFailureError(error)) {
          router.replace(
            buildAuthRedirectUrl(
              window.location.pathname + window.location.search,
            ),
          );
          return;
        }

        setAccess("failed");
      }
    };

    void verifyAccess();

    return () => {
      isCurrent = false;
    };
  }, [router, retryCount]);

  /** 실패 안내를 확인 중 상태로 되돌리고 권한을 다시 확인합니다. */
  const handleRetry = () => {
    setAccess("checking");
    setRetryCount((count) => count + 1);
  };

  if (access === "allowed") {
    return <>{children}</>;
  }

  return (
    <CommonSpaceAccessNotice>
      {access === "denied" ? (
        <div role="alert">
          <h2 className="text-[18px] font-bold text-white-1">
            공통공간에 접근할 권한이 없습니다.
          </h2>
          <p className="mt-2">
            아기사자 또는 운영진 계정으로 로그인한 뒤 이용해 주세요.
          </p>
          <Link
            href="/"
            className="mt-4 inline-block rounded-md bg-main-1 px-5 py-2.5 font-semibold text-white-1"
          >
            메인으로 이동
          </Link>
        </div>
      ) : access === "failed" ? (
        <div role="alert">
          <p>사용자 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p>
          <button
            type="button"
            onClick={handleRetry}
            className="mt-4 cursor-pointer rounded-md bg-main-1 px-5 py-2.5 font-semibold text-white-1"
          >
            다시 시도
          </button>
        </div>
      ) : (
        "공통 공간 접근 권한을 확인하는 중입니다."
      )}
    </CommonSpaceAccessNotice>
  );
}

/**
 * 로그인 상태와 공통공간 접근 권한을 확인한 뒤 공통공간 화면을 렌더링합니다.
 * 이 탭이나 다른 탭에서 로그아웃, 세션 만료, 계정 전환이 발생하면 하위 화면을 즉시 제거하고,
 * 로그인 후 보던 화면으로 돌아올 수 있도록 현재 경로를 로그인 화면에 전달합니다.
 */
export default function CommonSpaceAccessGuard({
  children,
}: CommonSpaceAccessGuardProps) {
  const router = useRouter();
  /** 현재 세션 키입니다. 로그아웃 상태는 null, 저장소를 읽을 수 없는 서버 렌더링 중에는 undefined입니다. */
  const sessionKey = useSyncExternalStore<string | null | undefined>(
    subscribeAuthChange,
    getSessionKey,
    () => undefined,
  );

  useEffect(() => {
    if (sessionKey === null) {
      router.replace(
        buildAuthRedirectUrl(window.location.pathname + window.location.search),
      );
    }
  }, [router, sessionKey]);

  if (!sessionKey) {
    return (
      <CommonSpaceAccessNotice>
        공통 공간 접근 권한을 확인하는 중입니다.
      </CommonSpaceAccessNotice>
    );
  }

  return (
    <CommonSpaceSessionVerifier key={sessionKey}>
      {children}
    </CommonSpaceSessionVerifier>
  );
}
