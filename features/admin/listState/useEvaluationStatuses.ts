import { useMemo } from "react";

import type { AdminEvaluationFilter } from "../type";
import { useLatestRequest } from "./useLatestRequest";

/** 내 평가 상태를 조회할 수 있는 목록 행의 최소 조건입니다. */
type EvaluationTarget = { applicationId: number };

/** 한 페이지의 내 평가 상태입니다. 조회에 실패한 행은 미평가로 두고 실패 여부를 따로 알립니다. */
export type EvaluationStatuses = {
  reviewedIds: ReadonlySet<number>;
  hasFailure: boolean;
};

/** 평가 상태를 조회할 행과 도메인별 조회 방법입니다. */
type EvaluationRequest<TItem> = {
  items: TItem[];
  checkReviewed: (item: TItem) => Promise<boolean>;
};

/**
 * 모든 행의 내 평가 여부를 조회합니다. 일부가 실패해도 나머지 결과는 사용합니다.
 *
 * @param request 현재 페이지의 행과 도메인별 평가 조회 함수
 * @returns 평가를 마친 지원서 ID와 일부 조회 실패 여부
 */
export async function loadEvaluationStatuses<TItem extends EvaluationTarget>({
  items,
  checkReviewed,
}: EvaluationRequest<TItem>): Promise<EvaluationStatuses> {
  /** 행 순서를 유지한 개별 조회 결과입니다. */
  const results = await Promise.allSettled(items.map(checkReviewed));
  /** 조회에 성공했고 내가 평가를 마친 지원서 ID입니다. */
  const reviewedIds = new Set<number>();
  results.forEach((result, index) => {
    if (result.status === "fulfilled" && result.value) {
      reviewedIds.add(items[index].applicationId);
    }
  });
  return {
    reviewedIds,
    hasFailure: results.some((result) => result.status === "rejected"),
  };
}

/**
 * 내 평가 여부 필터에 맞는 행만 남깁니다.
 *
 * @param items 현재 페이지의 행
 * @param filter 화면에 적용할 평가 필터
 * @param reviewedIds 내가 평가를 마친 지원서 ID
 * @returns 필터에 해당하는 행. 전체 조건이면 원본을 그대로 반환합니다.
 */
export function filterByEvaluation<TItem extends EvaluationTarget>(
  items: TItem[],
  filter: AdminEvaluationFilter,
  reviewedIds: ReadonlySet<number>,
) {
  if (filter === "ALL") return items;
  return items.filter(
    (item) => reviewedIds.has(item.applicationId) === (filter === "REVIEWED"),
  );
}

/** 평가 상태를 아직 조회하지 않은 목록에 사용하는 빈 집합입니다. */
const NO_REVIEWED_IDS: ReadonlySet<number> = new Set();

/**
 * 평가 필터를 사용할 때만 현재 페이지의 내 평가 상태를 조회해 행을 거릅니다.
 * 목록이 바뀌면 이전 목록의 평가 응답은 무시합니다.
 *
 * @param items 현재 페이지의 행. 조회 응답의 배열 참조를 그대로 전달해야 합니다.
 * @param filter 화면에 적용할 평가 필터. 필터를 제공하지 않는 화면은 ALL을 전달합니다.
 * @param checkReviewed 도메인별 평가 조회 함수. 모듈 수준에 선언해 참조를 고정합니다.
 * @returns 필터를 적용한 행, 평가 상태 확인 중 여부, 일부 조회 실패 여부
 */
export function useEvaluationStatuses<TItem extends EvaluationTarget>(
  items: TItem[],
  filter: AdminEvaluationFilter,
  checkReviewed: (item: TItem) => Promise<boolean>,
) {
  /** 완료·미완료 필터 사이를 오갈 때는 이미 조회한 평가 상태를 재사용합니다. */
  const isActive = filter !== "ALL";
  /** 필터를 사용하고 조회할 행이 있을 때만 평가 상태를 요청합니다. */
  const request = useMemo(
    () => (isActive && items.length > 0 ? { items, checkReviewed } : null),
    [checkReviewed, isActive, items],
  );
  /** 현재 행에 대한 평가 상태 조회 결과입니다. */
  const { settled, isLoading } = useLatestRequest<
    EvaluationRequest<TItem>,
    EvaluationStatuses
  >(request, loadEvaluationStatuses);
  /** 조회 중에는 이전 목록의 평가 상태를 현재 행에 적용하지 않습니다. */
  const statuses = isLoading ? null : settled?.result;

  return {
    items: filterByEvaluation(items, filter, statuses?.reviewedIds ?? NO_REVIEWED_IDS),
    isLoading,
    hasFailure: statuses?.hasFailure ?? false,
  };
}
