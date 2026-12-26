"use client";

import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import ErrorFallbackView from "./ErrorFallbackView";

/** hydration 여부는 한 번 정해지면 바뀌지 않으므로 구독할 대상이 없습니다. */
const subscribeNothing = () => () => {};

/**
 * 관리자 영역의 주소인지 확인합니다. `/admin-foo`처럼 이름만 비슷한 공개 주소는 제외합니다.
 *
 * @param pathname 쿼리를 제외한 현재 경로
 * @returns `/admin` 또는 그 하위 경로면 true
 */
function isAdminPathname(pathname: string): boolean {
  return pathname === "/admin" || pathname.startsWith("/admin/");
}

/**
 * 전역 404에서 요청 주소에 맞는 공개 또는 관리자 안내를 표시합니다.
 * 전역 404 문서는 빌드할 때 한 번만 생성되어 서버가 실제 주소를 알 수 없습니다.
 * hydration 불일치를 막기 위해 처음에는 공개 안내를 렌더링하고, hydration 직후 관리자 안내로 바꿉니다.
 */
export default function GlobalNotFoundView() {
  const pathname = usePathname();
  /** 브라우저의 실제 주소를 사용해도 되는 시점인지 나타냅니다. */
  const isHydrated = useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false,
  );

  return (
    <ErrorFallbackView
      kind="not-found"
      area={isHydrated && isAdminPathname(pathname) ? "admin" : "public"}
    />
  );
}
