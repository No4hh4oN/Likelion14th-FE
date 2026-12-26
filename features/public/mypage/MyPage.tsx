"use client";

import { buildAuthRedirectUrl } from "@/lib/authRedirect";
import { isAuthFailureError } from "@/lib/authSession";
import { getAccessToken } from "@/lib/axios";
import { logout } from "@/features/public/api";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { getMyProfile } from "./api";
import ProfileSection from "./sections/ProfileSection";
import EditSection from "./sections/EditSection";
import HistorySection from "./sections/HistorySection";
import type { MyPageSection, MyPageUser, MyPageUserApiResponse } from "./types";

/** 진입할 때의 로그인 여부만 확인하므로 이후의 토큰 변경은 구독하지 않습니다. */
const subscribeNothing = () => () => {};

/** 회원 정보에 값이 없을 때 대신 표시하는 기본값입니다. */
const DEFAULT_MY_PAGE_USER: MyPageUser = {
  name: "사용자",
  major: "-",
  generation: "학번 미등록",
  role: "게스트",
  track: null,
  profileImageUrl: null,
};

function mapRoleLevelToUserRole(
  level: string | undefined,
  fallbackRole: MyPageUser["role"],
): MyPageUser["role"] {
  if (level === "STAFF") {
    return "운영진" as MyPageUser["role"];
  }

  if (level === "BABY_LION") {
    return "아기사자" as MyPageUser["role"];
  }

  if (level === "OUTSIDER") {
    return "게스트" as MyPageUser["role"];
  }

  return fallbackRole;
}

function mapTrackToUserTrack(
  track: string | undefined,
  fallbackTrack: MyPageUser["track"],
): MyPageUser["track"] {
  if (
    track === "FRONTEND" ||
    track === "BACKEND" ||
    track === "AI_ML" ||
    track === "PM_DESIGN" ||
    track === "ETC"
  ) {
    return track;
  }

  return fallbackTrack;
}

function toStudentNoGeneration(
  studentNo: string | undefined,
  fallbackGeneration: string,
): string {
  const normalized = (studentNo ?? "").trim();

  //studentNo가 4~10자리 숫자인지 확인
  if (!/^\d{4,10}$/.test(normalized)) {
    return fallbackGeneration;
  }

  //앞자리 4개 slice후 19xx/20xx 패턴인지 확인
  const admissionYear = normalized.slice(0, 4);
  if (!/^(19|20)\d{2}$/.test(admissionYear)) {
    return fallbackGeneration;
  }

  return `${admissionYear.slice(2)}학번`;
}
function mapProfileToMyPageUser(profile: MyPageUserApiResponse): MyPageUser {
  const activeRole =
    profile.roles.find((role) => role.active) ?? profile.roles[0];
  const generation = toStudentNoGeneration(
    profile.homepage.studentNo,
    DEFAULT_MY_PAGE_USER.generation,
  );

  return {
    name:
      profile.homepage.name ||
      profile.sso.loginId ||
      DEFAULT_MY_PAGE_USER.name,
    major: profile.homepage.department || DEFAULT_MY_PAGE_USER.major,
    generation,
    role: mapRoleLevelToUserRole(activeRole?.level, DEFAULT_MY_PAGE_USER.role),
    track: mapTrackToUserTrack(activeRole?.track, DEFAULT_MY_PAGE_USER.track),
    profileImageUrl: profile.homepage.profileImage?.url ?? null,
  };
}

/**
 * 로그인한 회원의 프로필과 하위 메뉴를 보여 주는 마이페이지입니다.
 * 로그인하지 않았거나 세션이 만료되었으면 복귀 경로와 함께 로그인 화면으로 보냅니다.
 */
export default function MyPage() {
  const router = useRouter();
  const [currentSection, setCurrentSection] =
    useState<MyPageSection>("profile");
  const [user, setUser] = useState<MyPageUser | null>(null);
  /** 조회 실패나 로그아웃으로 로그인 화면에 이동하는 중인지 여부입니다. 이동을 마칠 때까지 화면을 비웁니다. */
  const [isLeaving, setIsLeaving] = useState(false);
  /** 회원 정보를 기다리는 중인지 여부입니다. 로그인하지 않았으면 조회하지 않으므로 계속 true입니다. */
  const [isProfileLoading, setIsProfileLoading] = useState(true);
  /** 액세스 토큰이 있는지 여부입니다. 서버는 토큰을 읽을 수 없어 우선 있다고 보고 조회 중 안내를 표시합니다. */
  const hasAccessToken = useSyncExternalStore(
    subscribeNothing,
    () => Boolean(getAccessToken()),
    () => true,
  );
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  useEffect(() => {
    if (!getAccessToken()) {
      router.replace(
        buildAuthRedirectUrl(window.location.pathname + window.location.search),
      );
      return;
    }

    /** 화면을 떠난 뒤 도착한 응답은 반영하지 않습니다. */
    let isMounted = true;

    /** 회원 정보를 조회하고, 실패하면 회원 정보를 비운 뒤 로그인 화면으로 이동합니다. */
    const fetchMyProfile = async () => {
      try {
        const response = await getMyProfile();
        if (!isMounted) {
          return;
        }
        setUser(mapProfileToMyPageUser(response));
      } catch (error) {
        if (!isMounted) {
          return;
        }
        setIsLeaving(true);
        setUser(null);
        // 서버 장애에 복귀 경로를 전달하면 로그인할 때마다 같은 실패로 되돌아오므로 인증 실패만 전달합니다.
        router.replace(
          isAuthFailureError(error)
            ? buildAuthRedirectUrl(
                window.location.pathname + window.location.search,
              )
            : "/auth",
        );
      } finally {
        if (isMounted) {
          setIsProfileLoading(false);
        }
      }
    };

    fetchMyProfile();

    return () => {
      isMounted = false;
    };
  }, [router]);

  if (isLeaving || (isProfileLoading && !hasAccessToken)) {
    return null;
  }

  if (isProfileLoading) {
    return (
      <div className="flex flex-col gap-[61px] mt-[110px] leading-[1.27] text-white-1 lg:mt-[137px]">
        <h1 className="text-center text-[22px] font-bold lg:text-[40px]">
          My Page
        </h1>
        <section className="min-h-screen bg-background px-4 text-white-1 lg:px-6">
          <div className="mx-auto w-full max-w-[760px] rounded-[10px] bg-gray-7 p-6 text-center text-[14px] text-white/80">
            내 정보를 불러오는 중입니다.
          </div>
        </section>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  /** 로컬 토큰 삭제 후 마이페이지의 회원 정보를 비우고 로그인 화면으로 이동합니다. */
  const handleLogout = async () => {
    if (isLoggingOut) {
      return;
    }

    setIsLoggingOut(true);

    try {
      await logout();
    } catch {
      // 서버 요청이 실패해도 logout에서 로컬 세션을 정리하므로 이동을 계속합니다.
    } finally {
      setIsLeaving(true);
      setUser(null);
      setIsLoggingOut(false);
      router.replace("/auth");
    }
  };

  /**
   * 정보 수정 화면에서 바꾼 프로필 사진을 회원 정보에 반영해 복귀한 화면에 이전 사진이 남지 않게 합니다.
   *
   * @param profileImageUrl 서버에 저장된 새 프로필 사진 주소
   */
  const handleProfileImageChange = (profileImageUrl: string) => {
    setUser((prev) => prev && { ...prev, profileImageUrl });
  };

  /** 선택한 메뉴에 해당하는 영역을 반환합니다. */
  const renderCurrentSection = () => {
    if (currentSection === "edit") {
      return (
        <EditSection
          user={user}
          onBack={() => setCurrentSection("profile")}
          onProfileImageChange={handleProfileImageChange}
        />
      );
    }

    if (currentSection === "history") {
      return <HistorySection onBack={() => setCurrentSection("profile")} />;
    }

    return (
      <ProfileSection
        user={user}
        onNavigate={setCurrentSection}
        onLogout={handleLogout}
        isLoggingOut={isLoggingOut}
      />
    );
  };

  return (
    <div className="flex flex-col gap-[61px] mt-[110px] leading-[1.27] text-white-1 lg:mt-[137px]">
      <h1 className="text-center text-[22px] font-bold lg:text-[40px]">
        My Page
      </h1>
      {renderCurrentSection()}
    </div>
  );
}
