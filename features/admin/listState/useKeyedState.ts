import { useCallback, useState } from "react";

/**
 * 기준 값이 바뀌면 초기값으로 되돌아가는 state입니다.
 * 렌더링 중에 초기화하므로 이전 모집이나 이전 주소의 값이 한 프레임도 노출되지 않습니다.
 *
 * @param key 값의 유효 범위를 나타내는 기준 값 (예: URL 쿼리 문자열, 모집 ID)
 * @param getInitial 최초 렌더링과 기준 값 변경 시 사용할 초기값 계산 함수
 * @returns 현재 값과 값을 바꾸는 함수. 변경 함수의 참조는 유지됩니다.
 */
export function useKeyedState<T>(
  key: string | number | null,
  getInitial: () => T,
): [T, (value: T) => void] {
  /** 값이 어느 기준에서 만들어졌는지 함께 보관합니다. */
  const [state, setState] = useState(() => ({ key, value: getInitial() }));
  /** 비동기 처리 후 호출해도 그 시점의 기준에 값을 적용합니다. */
  const setValue = useCallback(
    (value: T) => setState((prev) => ({ key: prev.key, value })),
    [],
  );

  if (state.key !== key) {
    /** 바뀐 기준에서 새로 시작할 값입니다. */
    const next = { key, value: getInitial() };
    setState(next);
    return [next.value, setValue];
  }

  return [state.value, setValue];
}
