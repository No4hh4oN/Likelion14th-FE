import { useEffect, useRef, useState } from "react";
import type {
  CommonSpaceAssignmentListItem,
  CommonSpaceUnconfirmedAssignment,
} from "./types";

/**
 * 과제를 다시 조회한 결과다. 조회에 실패했으면 null,
 * 더 늦게 시작한 조회가 있어 결과를 버려야 하면 undefined다.
 */
export type AssignmentRefreshResult =
  | CommonSpaceAssignmentListItem[]
  | null
  | undefined;

/**
 * 제출·취소가 끝난 과제를 서버의 최신 상태로 확인할 때까지 과제별로 보관한다.
 * 재조회가 겹치거나 모두 실패해도 이미 끝난 제출이나 취소가 이전 상태로 돌아가 보이지 않게 한다.
 *
 * @param reloadItems 과제를 다시 조회해 화면에 반영하는 함수. 실패해도 예외를 던지지 않아야 한다.
 * @returns 표시할 과제 상태와 제출·취소 완료 처리, 재조회 동작
 */
export function useUnconfirmedAssignments(
  reloadItems: () => Promise<AssignmentRefreshResult>,
) {
  /** 과제마다 하나씩 보관하는 미확인 작업이다. */
  const [entries, setEntries] = useState<CommonSpaceUnconfirmedAssignment[]>(
    [],
  );

  /** 완료 안내의 다시 시도로 재조회하는 중인지 여부다. */
  const [isRetrying, setIsRetrying] = useState(false);

  /** 화면을 떠난 뒤 끝난 제출이나 취소가 재조회를 시작하지 않도록 확인하는 값이다. */
  const isMountedRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;

    return () => {
      isMountedRef.current = false;
    };
  }, []);

  /**
   * 과제를 다시 조회한다. 서버 상태를 확인한 과제는 보관을 끝내고, 확인하지 못한 과제는 안내 대상으로 표시한다.
   */
  async function refresh() {
    const nextItems = await reloadItems();

    if (nextItems === undefined) {
      return;
    }

    setEntries((previousEntries) =>
      previousEntries
        .filter(
          ({ item }) =>
            !nextItems ||
            nextItems.some(
              (nextItem) =>
                nextItem.id === item.id &&
                nextItem.submissionState === "unknown",
            ),
        )
        .map((entry) => ({ ...entry, isRefreshFailed: true })),
    );
  }

  /**
   * 서버에서 끝난 제출이나 취소를 즉시 화면에 반영하고 최신 상태를 조회한다.
   * 재조회 결과는 호출자에게 전달하지 않으므로 제출·취소 실패로 오인되지 않는다.
   *
   * @param action 완료된 작업
   * @param item 재조회로 확인할 때까지 표시할 과제
   */
  function complete(
    action: CommonSpaceUnconfirmedAssignment["action"],
    item: CommonSpaceAssignmentListItem,
  ) {
    if (!isMountedRef.current) {
      return;
    }

    setEntries((previousEntries) => [
      ...previousEntries.filter((entry) => entry.item.id !== item.id),
      { action, item, isRefreshFailed: false },
    ]);
    void refresh();
  }

  /**
   * 완료 안내의 다시 시도를 처리한다.
   */
  async function retry() {
    setIsRetrying(true);
    await refresh();
    setIsRetrying(false);
  }

  /**
   * 미확인 작업이 있는 과제면 완료된 상태로 바꿔 반환한다.
   *
   * @param assignment 마지막으로 조회한 과제
   * @returns 화면에 표시할 과제
   */
  function resolveItem(assignment: CommonSpaceAssignmentListItem) {
    return (
      entries.find(({ item }) => item.id === assignment.id)?.item ?? assignment
    );
  }

  return {
    /** 재조회에 실패해 안내가 필요한 작업 종류다. 중복은 제거한다. */
    failedActions: [
      ...new Set(
        entries
          .filter((entry) => entry.isRefreshFailed)
          .map((entry) => entry.action),
      ),
    ],
    isRetrying,
    refresh,
    complete,
    retry,
    resolveItem,
  };
}
