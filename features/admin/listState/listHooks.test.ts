// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { filterByEvaluation, loadEvaluationStatuses } from "./useEvaluationStatuses";
import { useKeyedState } from "./useKeyedState";
import { useLatestRequest } from "./useLatestRequest";

/** 테스트마다 새로 만들고 끝나면 해제하는 React 루트입니다. */
let root: Root;

/**
 * 훅을 렌더링하고 매 렌더링의 반환값을 기록합니다.
 *
 * @param useHook props로 훅을 호출하는 함수
 * @returns 확정된 렌더링 결과 기록과 props를 바꿔 다시 렌더링하는 함수
 */
function renderHook<TProps extends object, TValue>(
  useHook: (props: TProps) => TValue,
  initialProps: TProps,
) {
  /** 화면에 확정된 훅 반환값을 렌더링 순서대로 보관합니다. */
  const committed: TValue[] = [];
  /** 자식까지 렌더링된 값만 기록해 React가 버린 중간 렌더링을 제외합니다. */
  const Probe = ({ value }: { value: TValue }) => {
    committed.push(value);
    return null;
  };
  /** props를 훅에 전달하고 반환값을 기록용 자식에 넘기는 컴포넌트입니다. */
  const Host = (props: TProps) => createElement(Probe, { value: useHook(props) });
  /** 같은 훅 인스턴스를 유지한 채 props만 바꿔 다시 렌더링합니다. */
  const rerender = (props: TProps) => act(() => root.render(createElement(Host, props)));
  rerender(initialProps);
  return { committed, rerender, latest: () => committed.at(-1)! };
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  root = createRoot(document.createElement("div"));
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

describe("useKeyedState", () => {
  /** 기준 값마다 다른 초기값을 돌려주는 훅 호출입니다. */
  const useSubject = ({ id }: { id: string }) => useKeyedState(id, () => `초기 ${id}`);

  it("기준 값이 바뀌면 이전 값을 노출하지 않고 초기화한다", () => {
    const hook = renderHook(useSubject, { id: "A" });
    act(() => hook.latest()[1]("변경"));
    expect(hook.latest()[0]).toBe("변경");

    hook.committed.length = 0;
    hook.rerender({ id: "B" });
    expect(hook.committed.map(([value]) => value)).not.toContain("변경");
    expect(hook.latest()[0]).toBe("초기 B");
    hook.rerender({ id: "A" });
    expect(hook.latest()[0]).toBe("초기 A");
  });

  it("이전 렌더링에서 받은 변경 함수도 현재 기준에 값을 적용한다", () => {
    const hook = renderHook(useSubject, { id: "A" });
    const setValue = hook.latest()[1];
    hook.rerender({ id: "B" });
    act(() => setValue("늦은 변경"));
    expect(hook.latest()[0]).toBe("늦은 변경");
  });
});

describe("useLatestRequest", () => {
  /** 요청마다 직접 완료할 수 있는 조회 함수를 만듭니다. */
  function setup() {
    /** 응답 순서를 제어하도록 완료 함수를 요청 객체에 붙이는 가짜 조회입니다. */
    const load = vi.fn(
      (request: { resolve?: (value: string) => void; reject?: () => void }) =>
        new Promise<string>((resolve, reject) => {
          request.resolve = resolve;
          request.reject = () => reject(new Error("조회 실패"));
        }),
    );
    /** 참조로 구분되는 새 조회 조건을 만듭니다. */
    const createRequest = (): Parameters<typeof load>[0] => ({});
    /** 훅을 처음 렌더링할 때 보내는 요청입니다. */
    const first = createRequest();
    /** 요청을 바꿔 가며 확인할 훅 렌더링 결과입니다. */
    const hook = renderHook(
      ({ request }: { request: typeof first | null }) => useLatestRequest(request, load),
      { request: first as typeof first | null },
    );
    return { hook, load, first, createRequest };
  }

  it("늦게 끝난 이전 요청의 성공과 실패를 모두 무시한다", async () => {
    const { hook, first, createRequest } = setup();
    const second = createRequest();
    hook.rerender({ request: second });
    const third = createRequest();
    hook.rerender({ request: third });
    await act(async () => third.resolve!("최신"));
    await act(async () => first.resolve!("이전"));
    await act(async () => second.reject!());

    expect(hook.latest()).toMatchObject({
      isLoading: false,
      settled: { request: third, result: "최신", hasError: false },
    });
  });

  it("조건이 바뀐 렌더링부터 바로 조회 중으로 판단하고 이전 결과는 유지한다", async () => {
    const { hook, first, createRequest } = setup();
    expect(hook.committed[0].isLoading).toBe(true);
    await act(async () => first.resolve!("이전"));
    hook.committed.length = 0;
    hook.rerender({ request: createRequest() });
    expect(hook.committed.every(({ isLoading }) => isLoading)).toBe(true);
    expect(hook.latest().settled?.result).toBe("이전");
  });

  it("실패하면 이전 결과를 버리고 오류 안내만 따로 숨길 수 있다", async () => {
    const { hook, first, createRequest } = setup();
    await act(async () => first.resolve!("이전"));
    const second = createRequest();
    hook.rerender({ request: second });
    await act(async () => second.reject!());
    expect(hook.latest().settled).toEqual({ request: second, result: null, hasError: true });

    act(() => hook.latest().dismissError());
    expect(hook.latest().settled?.hasError).toBe(false);
    expect(hook.latest().isLoading).toBe(false);
  });

  it("새 요청이 시작되면 이전 오류를 지우고 요청이 중단되어도 되살리지 않는다", async () => {
    const { hook, first, createRequest } = setup();
    await act(async () => first.reject!());
    hook.rerender({ request: null });
    expect(hook.latest().settled?.hasError).toBe(true);

    hook.rerender({ request: createRequest() });
    expect(hook.latest()).toMatchObject({ isLoading: true, settled: { hasError: false } });
    hook.rerender({ request: null });
    expect(hook.latest().settled?.hasError).toBe(false);
  });

  it("조회할 조건이 없으면 이전 결과를 버리고 진행 중인 응답도 무시한다", async () => {
    const { hook, load, first, createRequest } = setup();
    await act(async () => first.resolve!("이전"));
    const second = createRequest();
    hook.rerender({ request: second });
    hook.rerender({ request: null });
    await act(async () => second.resolve!("늦은 응답"));
    expect(hook.latest()).toMatchObject({ isLoading: false, settled: { result: null } });
    expect(load).toHaveBeenCalledTimes(2);
  });
});

describe("내 평가 상태", () => {
  /** 현재 페이지의 행입니다. */
  const items = [{ applicationId: 1 }, { applicationId: 2 }, { applicationId: 3 }];

  it("일부 조회가 실패해도 나머지 결과를 사용하고 실패를 알린다", async () => {
    const statuses = await loadEvaluationStatuses({
      items,
      checkReviewed: async ({ applicationId }) => {
        if (applicationId === 2) throw new Error("평가 조회 실패");
        return applicationId === 1;
      },
    });
    expect(statuses).toEqual({ reviewedIds: new Set([1]), hasFailure: true });
  });

  it("평가 완료와 미평가 행을 구분하고 전체 조건은 원본을 유지한다", () => {
    const reviewedIds = new Set([1]);
    expect(filterByEvaluation(items, "REVIEWED", reviewedIds)).toEqual([items[0]]);
    expect(filterByEvaluation(items, "NOT_REVIEWED", reviewedIds)).toEqual(items.slice(1));
    expect(filterByEvaluation(items, "ALL", reviewedIds)).toBe(items);
  });
});
