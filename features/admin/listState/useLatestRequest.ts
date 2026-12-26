import { useCallback, useEffect, useState } from "react";

/** 마지막으로 끝난 요청과 그 결과입니다. 실패하면 result는 null입니다. */
export type SettledRequest<TRequest, TResult> = {
  request: TRequest;
  result: TResult | null;
  hasError: boolean;
};

/**
 * 가장 최근 요청의 응답만 반영하고 이전 요청의 늦은 성공·실패 응답은 버립니다.
 * 새 요청이 끝날 때까지 이전 결과를 유지하므로 호출자는 isLoading을 함께 확인해야 합니다.
 * 이전 오류는 새 요청이 시작될 때 지우므로 그 요청이 중단되어도 다시 나타나지 않습니다.
 *
 * @param request 조회 조건. 참조가 바뀔 때마다 새로 조회하므로 useMemo로 고정해야 하며,
 * 조회하지 않을 때는 null을 전달합니다. null이 되면 이전 결과는 버리고 오류만 유지합니다.
 * @param load 조건을 받아 조회하는 함수. 렌더링마다 바뀌지 않도록 모듈 수준에 선언합니다.
 * @returns 마지막으로 끝난 요청, 현재 요청의 진행 여부, 오류 안내를 숨기는 함수
 */
export function useLatestRequest<TRequest extends object, TResult>(
  request: TRequest | null,
  load: (request: TRequest) => Promise<TResult>,
) {
  /** 마지막으로 끝난 요청입니다. 현재 요청과 참조가 다르면 아직 조회 중입니다. */
  const [settled, setSettled] = useState<SettledRequest<TRequest, TResult> | null>(null);

  if (request === null && settled !== null && settled.result !== null) {
    setSettled({ ...settled, result: null });
  }
  if (request !== null && settled?.hasError && settled.request !== request) {
    setSettled({ ...settled, hasError: false });
  }

  useEffect(() => {
    if (!request) return;

    /** 조건이 바뀌거나 화면을 떠나면 이 요청의 응답을 무시합니다. */
    let isLatest = true;
    load(request).then(
      (result) => {
        if (isLatest) setSettled({ request, result, hasError: false });
      },
      () => {
        if (isLatest) setSettled({ request, result: null, hasError: true });
      },
    );
    return () => {
      isLatest = false;
    };
  }, [request, load]);

  /** 다음 응답을 기다리지 않고 이전 오류 안내를 숨깁니다. */
  const dismissError = useCallback(
    () => setSettled((prev) => (prev?.hasError ? { ...prev, hasError: false } : prev)),
    [],
  );

  return {
    settled,
    isLoading: request !== null && settled?.request !== request,
    dismissError,
  };
}
