"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Sidebar from "@/components/layout/Sidebar";
import Login from "@/components/layout/Login";
import UserInfo from "@/components/layout/UserInfo";
import { getMyInfo } from "@/features/public/api";
import { canAccessAdmin } from "@/features/admin/permissions";
import type { MeResponse } from "@/features/public/type";
import { useActiveRecruitment } from "@/features/public/useActiveRecruitment";
import { AUTH_CHANGED_EVENT, getAccessToken } from "@/lib/axios";

function formatRemainingTime(diffMs: number) {
  const totalSeconds = Math.max(Math.floor(diffMs / 1000), 0);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return [hours, minutes, seconds]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
}

/**
 * 마감까지 남은 시간을 D-Day 문구로 변환합니다. 24시간 이내면 시:분:초로 표시합니다.
 *
 * @param diffMs 마감까지 남은 밀리초
 * @returns 화면에 표시할 마감 문구
 */
function formatDDayLabel(diffMs: number) {
  if (diffMs <= 0) {
    return "마감";
  }

  const dayMs = 1000 * 60 * 60 * 24;
  if (diffMs <= dayMs) {
    return formatRemainingTime(diffMs);
  }

  return `D-${Math.ceil(diffMs / dayMs) - 1}`;
}

/**
 * 마감까지 남은 시간을 1초마다 갱신해 표시합니다. 60분 이하로 남으면 강조색을 바꿉니다.
 *
 * @param props.end 활성 모집의 지원 마감 타임스탬프(ms)
 */
function DeadlineLabel({ end }: { end: number }) {
  const [now, setNow] = useState(() => Date.now());
  /** 마감까지 남은 밀리초 */
  const diffMs = end - now;

  useEffect(() => {
    const timerId = window.setInterval(() => setNow(Date.now()), 1000);

    return () => {
      window.clearInterval(timerId);
    };
  }, []);

  return (
    <span
      className={`font-bold ${
        diffMs > 0 && diffMs <= 1000 * 60 * 60
          ? "text-[#FF5A5A]"
          : "text-main-3"
      }`}
    >
      {formatDDayLabel(diffMs)}
    </span>
  );
}

/**
 * 공통 헤더입니다. 본문과 같은 모집 상태 판정을 사용해 서류 모집 중일 때만 마감 안내와 지원 버튼을 노출합니다.
 */
export default function Header() {
  const pathname = usePathname();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [me, setMe] = useState<MeResponse | null>(null);
  const recruitmentStatus = useActiveRecruitment();
  const isFaqPage = pathname.startsWith("/14/faq");

  /** 로그아웃 후 회원 조회의 401 응답으로 토큰이 다시 발급되지 않도록 합니다. */
  const checkAuth = useCallback(async () => {
    if (!getAccessToken()) {
      setMe(null);
      return;
    }

    try {
      const response = await getMyInfo();
      setMe(response);
    } catch {
      setMe(null);
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      void checkAuth();
    });
  }, [checkAuth]);

  useEffect(() => {
    const handleAuthChanged = () => {
      checkAuth();
    };

    window.addEventListener(AUTH_CHANGED_EVENT, handleAuthChanged);
    return () => {
      window.removeEventListener(AUTH_CHANGED_EVENT, handleAuthChanged);
    };
  }, [checkAuth]);

  useEffect(() => {
    if (isMenuOpen) {
      queueMicrotask(() => {
        void checkAuth();
      });
    }
  }, [isMenuOpen, checkAuth]);

  const activeRole = me?.roles.find((role) => role.active) ?? me?.roles[0];
  const canUseAdminPage = me ? canAccessAdmin(me) : false;

  const authSection = me ? (
    <UserInfo
      name={me.homepage.name}
      profileImageUrl={
        me.homepage.profileImage?.url ??
        me.homepage.profileImageUrl ??
        undefined
      }
      generation={activeRole?.generation}
      role={activeRole?.level}
      track={activeRole?.track}
      canAccessAdmin={canUseAdminPage}
      onLoggedOut={() => setMe(null)}
    />
  ) : (
    <Login />
  );

  return (
    <>
      <header className="fixed top-0 z-40 w-full bg-[#262529] print:hidden">
        <div className="mx-auto flex h-16 w-full max-w-[1168px] items-center justify-between px-4">
          <Link href="/" className="flex items-center">
            <Image
              src="/images/Logo.webp"
              alt="LIKELION 14TH"
              width={139}
              height={30}
              priority
            />
          </Link>

          <div className="flex items-center gap-3 lg:gap-8">
            {recruitmentStatus.kind === "open" ? (
              <>
                <p
                  className={`whitespace-nowrap text-[12px] font-medium text-white-1 sm:text-[14px] ${
                    isFaqPage ? "block" : "hidden md:block"
                  }`}
                >
                  지원 마감까지{" "}
                  <DeadlineLabel end={recruitmentStatus.period.end} />
                </p>
                <Link
                  href="/14/apply"
                  className="hidden md:inline-flex items-center rounded-full bg-white-1 px-4 py-2.5 text-[14px] font-bold text-main-1 hover:bg-main-1 hover:text-white-1"
                >
                  아기사자 지원하기
                </Link>
              </>
            ) : null}
            <button
              type="button"
              aria-label="Open menu"
              aria-expanded={isMenuOpen}
              onClick={() => setIsMenuOpen(true)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-none cursor-pointer"
            >
              <span className="sr-only">Open menu</span>
              <Image
                src="/images/hamburgerIcon.webp"
                alt=""
                width={49}
                height={49}
                priority
              />
            </button>
          </div>
        </div>
      </header>

      <div className="print:hidden">
        <Sidebar
          isOpen={isMenuOpen}
          onClose={() => setIsMenuOpen(false)}
          authSection={authSection}
        />
      </div>
    </>
  );
}

