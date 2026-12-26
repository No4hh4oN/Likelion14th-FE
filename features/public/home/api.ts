import { apiClient } from "@/lib/axios";
import type { ActiveRecruitmentResponse } from "./types";

/**
 * 응답을 기다리는 활성 모집 요청입니다. 헤더와 페이지가 동시에 조회할 때 한 요청을 공유합니다.
 */
let pendingActiveRecruitment: Promise<ActiveRecruitmentResponse | null> | null =
  null;

/**
 * 현재 진행 중인 모집 정보를 조회합니다.
 * 진행 중인 같은 요청이 있으면 그 결과를 공유하며, 완료된 결과는 캐시하지 않습니다.
 * @returns 진행 중 모집 정보, 없으면 null
 */
export function getActiveRecruitment(): Promise<ActiveRecruitmentResponse | null> {
  pendingActiveRecruitment ??= requestActiveRecruitment().finally(() => {
    pendingActiveRecruitment = null;
  });

  return pendingActiveRecruitment;
}

/**
 * 활성 모집 API를 호출하고 204 응답을 null로 정규화합니다.
 * @returns 진행 중 모집 정보, 없으면 null
 */
async function requestActiveRecruitment(): Promise<ActiveRecruitmentResponse | null> {
  const response = await apiClient.get<ActiveRecruitmentResponse>(
    "/recruitments/active",
    {
      validateStatus: (status) => status === 200 || status === 204,
    },
  );

  if (response.status === 204) {
    return null;
  }

  return response.data;
}
