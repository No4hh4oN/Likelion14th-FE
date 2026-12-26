import { useEffect, useState } from "react";

import { getMyInfo } from "@/features/public/api";

import { getRecruitments } from "../api";
import { canManageApplicantDecisions } from "../permissions";
import type { AdminRecruitmentListItem } from "../type";

/** 조회 중에는 거절 안내를 숨기고 조회 실패와 권한 없음을 구분하는 확정 권한 상태입니다. */
export type DecisionPermission = "loading" | "allowed" | "denied" | "error";

/**
 * 프로필에서 합격 확정 권한을 확인합니다. 권한 판단은 permissions.ts에 맡깁니다.
 *
 * @returns 현재 사용자의 확정 권한 상태
 */
export function useDecisionPermission() {
  const [permission, setPermission] = useState<DecisionPermission>("loading");

  useEffect(() => {
    /** 화면을 떠난 뒤 도착한 응답은 반영하지 않습니다. */
    let isMounted = true;
    getMyInfo().then(
      (profile) => {
        if (!isMounted) return;
        setPermission(canManageApplicantDecisions(profile) ? "allowed" : "denied");
      },
      () => {
        if (isMounted) setPermission("error");
      },
    );
    return () => {
      isMounted = false;
    };
  }, []);

  return permission;
}

/** 모집 선택 목록과 조회 상태입니다. 실패하면 목록은 비어 있습니다. */
type RecruitmentsState = {
  recruitments: AdminRecruitmentListItem[];
  isLoading: boolean;
  hasError: boolean;
};

/**
 * 화면에 진입할 때 관리자가 선택할 수 있는 모집 목록을 한 번 조회합니다.
 *
 * @returns 모집 목록, 조회 중 여부, 실패 여부
 */
export function useRecruitments() {
  const [state, setState] = useState<RecruitmentsState>({
    recruitments: [],
    isLoading: true,
    hasError: false,
  });

  useEffect(() => {
    /** 화면을 떠난 뒤 도착한 응답은 반영하지 않습니다. */
    let isMounted = true;
    getRecruitments({ page: 0, size: 20 }).then(
      (response) => {
        if (!isMounted) return;
        setState({ recruitments: response.items, isLoading: false, hasError: false });
      },
      () => {
        if (isMounted) setState({ recruitments: [], isLoading: false, hasError: true });
      },
    );
    return () => {
      isMounted = false;
    };
  }, []);

  return state;
}
