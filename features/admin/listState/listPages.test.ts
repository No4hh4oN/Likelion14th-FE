// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  getAdminApplications,
  getAdminDocumentPendingPasses,
  getAdminFinalPendingPasses,
  getAdminInterviewCandidates,
  getMyAdminDocumentScores,
  getMyAdminInterviewScore,
  getRecruitments,
  postAdminDocumentFinalize,
  postAdminFinalFinalize,
} from "@/features/admin/api";
import ApplicationsListPage from "@/features/admin/applications/ApplicationsListPage";
import InterviewCandidatesListPage from "@/features/admin/interviews/InterviewCandidatesListPage";
import { getMyInfo } from "@/features/public/api";

/** 실제 라우터처럼 주소 변경을 구독하고, 필요하면 주소 반영을 지연시키는 가짜 라우터입니다. */
const navigation = vi.hoisted(() => {
  /** 현재 주소의 쿼리입니다. 주소가 바뀔 때만 새 객체로 교체합니다. */
  let params = new URLSearchParams();
  /** 주소 변경을 기다리는 화면 구독자입니다. */
  const listeners = new Set<() => void>();
  return {
    pushed: [] as string[],
    isDeferred: false,
    getParams: () => params,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    navigate(href: string) {
      /** 이동할 주소의 쿼리이며 현재와 같으면 구독자에게 알리지 않습니다. */
      const next = new URLSearchParams(href.split("?")[1] ?? "");
      if (next.toString() === params.toString()) return;
      params = next;
      listeners.forEach((listener) => listener());
    },
  };
});

vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  /** 실제 useRouter처럼 렌더링 사이에 참조가 유지되는 라우터입니다. */
  const router = {
    push(href: string) {
      navigation.pushed.push(href);
      if (!navigation.isDeferred) navigation.navigate(href);
    },
  };
  return {
    useRouter: () => router,
    useSearchParams: () =>
      useSyncExternalStore(navigation.subscribe, navigation.getParams),
  };
});

vi.mock("next/link", async () => {
  const { createElement: create } = await import("react");
  return {
    default: ({ href, children }: { href: string; children: React.ReactNode }) =>
      create("a", { href }, children),
  };
});

vi.mock("@/features/admin/api", () => ({
  getAdminApplications: vi.fn(),
  getAdminDocumentPendingPasses: vi.fn(),
  getAdminFinalPendingPasses: vi.fn(),
  getAdminInterviewCandidates: vi.fn(),
  getMyAdminDocumentScores: vi.fn(),
  getMyAdminInterviewScore: vi.fn(),
  getRecruitments: vi.fn(),
  postAdminDocumentFinalize: vi.fn(),
  postAdminFinalFinalize: vi.fn(),
}));

vi.mock("@/features/public/api", () => ({ getMyInfo: vi.fn() }));

vi.mock("@/features/admin/applications/ApplicationDetailPage", async () => {
  const { createElement: create } = await import("react");
  return {
    default: (props: {
      applicationId: number;
      onClose: () => void;
      onStatusUpdated: () => void;
    }) =>
      create(
        "div",
        { "data-detail": props.applicationId },
        create("button", { onClick: props.onClose }, "상세 닫기"),
        create("button", { onClick: props.onStatusUpdated }, "상세 갱신"),
      ),
  };
});

vi.mock("@/features/admin/interviews/InterviewCandidateDetailPage", async () => {
  const { createElement: create } = await import("react");
  return {
    default: (props: {
      applicationId: number;
      onClose: () => void;
      onDecisionUpdated: () => void;
    }) =>
      create(
        "div",
        { "data-detail": props.applicationId },
        create("button", { onClick: props.onClose }, "상세 닫기"),
        create("button", { onClick: props.onDecisionUpdated }, "상세 갱신"),
      ),
  };
});

/** 지연 응답을 원하는 순서로 완료하기 위한 Promise 제어기입니다. */
function createDeferred<T>() {
  /** 조회 성공 시점을 정하는 함수입니다. */
  let resolve!: (value: T) => void;
  /** 조회 실패 시점을 정하는 함수입니다. */
  let reject!: (reason: unknown) => void;
  /** 화면에 전달할 지연 응답입니다. */
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

/** 응답이 끝나지 않은 조회를 표현합니다. */
const NEVER = new Promise<never>(() => {});

/** 지정한 단계의 두 모집을 목록 응답으로 만듭니다. */
function createRecruitments(phaseType: string) {
  /** 기본 모집과 이전 기수 모집입니다. */
  const items = [15, 14].map((recruitmentId) => ({
    recruitmentId,
    generation: recruitmentId + 2,
    title: "아기사자 모집",
    phaseType,
    docStartAt: "2027-02-01T00:00:00",
    docEndAt: "2027-02-14T23:59:59",
  }));
  return { items, page: { page: 0, size: 20, totalElements: 2, totalPages: 1 } };
}

/** 모든 목록 표에서 읽을 수 있는 필드를 채운 행 응답을 만듭니다. 학번 칸에 지원서 ID를 넣어 행을 식별합니다. */
function createRows(ids: number[], page = 0, overrides: Record<string, unknown> = {}) {
  return {
    items: ids.map((applicationId) => ({
      applicationId,
      name: `이름${applicationId}`,
      phone: "010-0000-0000",
      applyPart: "BACKEND",
      status: "SUBMITTED",
      submittedAt: "2027-02-03T10:00:00",
      slotStartAt: null,
      slotEndAt: null,
      docAvgScore: 4,
      interviewAvgScore: 4,
      department: "학과",
      studentNoPrefix: String(applicationId),
      grade: 3,
      enrollment: "ENROLLED",
      ...overrides,
    })),
    page: { page, size: 12, totalElements: 30, totalPages: 3 },
  };
}

/** 지정한 role level을 가진 내 정보 응답을 만듭니다. */
function createProfile(level: string) {
  return {
    sso: { ssoRole: "USER" },
    homepage: {},
    roles: [{ level, position: null }],
  };
}

/** 서류·면접 화면에서 서로 다른 API, 문구, 단계만 모아 같은 시나리오를 두 화면에 적용합니다. */
const DOMAINS = [
  {
    name: "서류 목록",
    Page: ApplicationsListPage,
    path: "/admin/applications",
    phase: "DOC_EVALUATING",
    otherPhase: "INTERVIEW_EVALUATING",
    pendingView: "document-pending",
    getList: vi.mocked(getAdminApplications),
    getScore: vi.mocked(getMyAdminDocumentScores),
    getPending: vi.mocked(getAdminDocumentPendingPasses),
    finalize: vi.mocked(postAdminDocumentFinalize),
    otherFinalize: vi.mocked(postAdminFinalFinalize),
    listError: "지원자 목록을 불러오지 못했습니다.",
    pendingError: "서류 예비 합격자 목록을 불러오지 못했습니다.",
    finalizeLabel: "서류 합격 일괄 처리",
    finalizeQuestion: "서류 합격을 일괄 확정하시겠습니까?",
    finalizeError: "서류 합격 일괄 처리에 실패했습니다.",
    finalizeSuccess: "서류 합격 일괄 처리를 완료했습니다. 3명을 확정했습니다.",
    phaseNotice: "서류 예비 합격 확정은 `DOC_EVALUATING` 단계에서만",
  },
  {
    name: "면접 목록",
    Page: InterviewCandidatesListPage,
    path: "/admin/interviews/candidates",
    phase: "INTERVIEW_EVALUATING",
    otherPhase: "DOC_EVALUATING",
    pendingView: "final-pending",
    getList: vi.mocked(getAdminInterviewCandidates),
    getScore: vi.mocked(getMyAdminInterviewScore),
    getPending: vi.mocked(getAdminFinalPendingPasses),
    finalize: vi.mocked(postAdminFinalFinalize),
    otherFinalize: vi.mocked(postAdminDocumentFinalize),
    listError: "서류 합격자 목록을 불러오지 못했습니다.",
    pendingError: "최종 예비 합격자 목록을 불러오지 못했습니다.",
    finalizeLabel: "최종 합격 일괄 처리",
    finalizeQuestion: "최종 합격을 일괄 확정하시겠습니까?",
    finalizeError: "최종 합격 일괄 처리에 실패했습니다.",
    finalizeSuccess: "최종 합격 일괄 처리를 완료했습니다. 3명을 확정했습니다.",
    phaseNotice: "최종 합격 확정은 `INTERVIEW_EVALUATING` 단계에서만",
  },
];

/** 테스트마다 새로 만드는 화면 컨테이너입니다. */
let container: HTMLDivElement;
/** 테스트가 끝나면 해제할 React 루트입니다. */
let root: Root;

/** 대기 중인 응답과 그 후속 렌더링을 모두 반영합니다. */
async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/** 지정한 주소로 화면을 열고 초기 조회를 마칩니다. */
async function open(Page: () => React.ReactNode, query = "") {
  navigation.navigate(query);
  act(() => root.render(createElement(Page)));
  await flush();
}

/** 뒤로 가기처럼 화면 밖에서 주소가 바뀌는 상황을 재현합니다. */
async function goTo(query: string) {
  act(() => navigation.navigate(query));
  await flush();
}

/** 표시 문구가 정확히 일치하는 버튼을 찾습니다. */
function findButton(label: string) {
  return [...container.querySelectorAll("button")].find(
    (button) => button.textContent === label,
  );
}

/** 버튼을 클릭하고 후속 조회를 반영합니다. */
async function click(label: string) {
  act(() => findButton(label)!.click());
  await flush();
}

/** 지정한 선택지를 가진 필터의 값을 바꿉니다. 여러 필터에 있는 값은 가장 뒤의 필터에 적용합니다. */
async function choose(value: string) {
  /** 값을 바꿀 필터입니다. */
  const select = [...container.querySelectorAll("select")].findLast((element) =>
    [...element.options].some((option) => option.value === value),
  )!;
  act(() => {
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await flush();
}

/** 필터 선택값을 화면 순서대로 읽습니다. */
function readFilters() {
  return [...container.querySelectorAll("select")].map((select) => select.value);
}

/** 표에 보이는 지원서 ID를 순서대로 읽습니다. 안내 행은 제외합니다. */
function readRowIds() {
  return [...container.querySelectorAll("tbody tr")]
    .map((row) => /\b10\d\b/.exec([...row.children].map((cell) => cell.textContent).join(" ")))
    .flatMap((match) => (match ? [Number(match[0])] : []));
}

/** 표에서 지원서 행을 클릭합니다. */
async function clickRow(applicationId: number) {
  /** 지원서 ID가 표시된 행입니다. */
  const row = [...container.querySelectorAll("tbody tr")].find((element) =>
    [...element.children].some((cell) => cell.textContent === String(applicationId)),
  ) as HTMLElement;
  act(() => row.click());
  await flush();
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("confirm", vi.fn(() => true));
  vi.resetAllMocks();
  vi.mocked(window.confirm).mockReturnValue(true);
  navigation.pushed.length = 0;
  navigation.isDeferred = false;
  vi.mocked(getMyInfo).mockResolvedValue(createProfile("ADMIN") as never);
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  navigation.navigate("");
  vi.unstubAllGlobals();
});

describe.each(DOMAINS)("$name 공통 흐름", (domain) => {
  beforeEach(() => {
    vi.mocked(getRecruitments).mockResolvedValue(createRecruitments(domain.phase));
    domain.getList.mockImplementation(
      async ({ page = 0 }) => createRows([101 + page * 2, 102 + page * 2], page) as never,
    );
    domain.getPending.mockImplementation(
      async ({ page = 0 }) => createRows([101 + page * 2, 102 + page * 2], page) as never,
    );
    domain.getScore.mockImplementation(
      async (applicationId) => ({ exists: applicationId % 2 === 1 }) as never,
    );
    domain.finalize.mockResolvedValue({ ok: true, finalizedCount: 3 });
  });

  it("쿼리가 없으면 기본 모집의 첫 페이지를 조회한다", async () => {
    await open(domain.Page);
    expect(domain.getList).toHaveBeenLastCalledWith(
      expect.objectContaining({ recruitmentId: 15, page: 0, size: 12 }),
    );
    expect(readRowIds()).toEqual([101, 102]);
    expect(container.textContent).toContain("총 30명");
  });

  it("URL의 모집, 페이지, 내 평가 필터를 복원한다", async () => {
    await open(domain.Page, "?recruitmentId=14&page=2&evaluation=REVIEWED");
    expect(domain.getList).toHaveBeenLastCalledWith(
      expect.objectContaining({ recruitmentId: 14, page: 2 }),
    );
    expect(readFilters()[0]).toBe("14");
    expect(readFilters().at(-1)).toBe("REVIEWED");
    expect(readRowIds()).toEqual([105]);
  });

  it("페이지를 이동하면 URL과 목록을 함께 갱신하고 뒤로 가면 복원한다", async () => {
    await open(domain.Page);
    await click("2");
    expect(navigation.pushed).toEqual([`${domain.path}?recruitmentId=15&page=1`]);
    expect(readRowIds()).toEqual([103, 104]);
    await goTo("");
    expect(readRowIds()).toEqual([101, 102]);
  });

  it("모집 선택은 조회를 눌러야 적용되고 뒤로 가면 미조회 선택값을 버린다", async () => {
    await open(domain.Page, "?recruitmentId=15&page=1");
    await choose("14");
    expect(navigation.pushed).toEqual([]);
    await click("조회");
    expect(navigation.pushed).toEqual([`${domain.path}?recruitmentId=14`]);
    expect(domain.getList).toHaveBeenLastCalledWith(
      expect.objectContaining({ recruitmentId: 14, page: 0 }),
    );
    await choose("15");
    await goTo("?recruitmentId=15&page=1");
    await goTo("?recruitmentId=14");
    expect(readFilters()[0]).toBe("14");
  });

  it("같은 모집을 다시 조회하면 첫 페이지를 새로 요청한다", async () => {
    await open(domain.Page);
    const callCount = domain.getList.mock.calls.length;
    await click("조회");
    expect(domain.getList).toHaveBeenCalledTimes(callCount + 1);
  });

  it("유효하지 않은 모집 ID는 조회하지 않고 다시 선택하도록 안내한다", async () => {
    await open(domain.Page, "?recruitmentId=999");
    expect(domain.getList).not.toHaveBeenCalled();
    expect(container.textContent).toContain("유효하지 않은 모집 ID입니다.");
  });

  it("행을 선택하면 필터를 유지한 채 상세를 열고 닫으면 목록으로 돌아온다", async () => {
    await open(domain.Page, "?page=1&evaluation=REVIEWED");
    await clickRow(103);
    expect(navigation.pushed.at(-1)).toBe(
      `${domain.path}?recruitmentId=15&page=1&evaluation=REVIEWED&applicationId=103`,
    );
    expect(container.querySelector("[data-detail]")?.getAttribute("data-detail")).toBe("103");
    expect(container.querySelectorAll("tr.bg-\\[\\#3a404d\\]")).toHaveLength(1);

    await click("상세 닫기");
    expect(navigation.pushed.at(-1)).toBe(
      `${domain.path}?recruitmentId=15&page=1&evaluation=REVIEWED`,
    );
    expect(container.querySelector("[data-detail]")).toBeNull();
  });

  it("상세를 연 채 페이지를 옮겨도 선택한 지원서 ID가 다른 행에 적용되지 않는다", async () => {
    await open(domain.Page, "?recruitmentId=15&applicationId=101");
    await click("2");
    expect(navigation.pushed.at(-1)).toBe(
      `${domain.path}?recruitmentId=15&page=1&applicationId=101`,
    );
    expect(readRowIds()).toEqual([103, 104]);
    expect(container.querySelectorAll("tr.bg-\\[\\#3a404d\\]")).toHaveLength(0);
    expect(container.querySelector("[data-detail]")?.getAttribute("data-detail")).toBe("101");
  });

  it("상세에서 처리 결과를 저장하면 같은 목록과 내 평가 상태를 다시 조회한다", async () => {
    await open(domain.Page, "?evaluation=REVIEWED&applicationId=101");
    const listCalls = domain.getList.mock.calls.length;
    const scoreCalls = domain.getScore.mock.calls.length;
    domain.getScore.mockResolvedValue({ exists: true } as never);
    await click("상세 갱신");
    expect(domain.getList).toHaveBeenCalledTimes(listCalls + 1);
    expect(domain.getScore).toHaveBeenCalledTimes(scoreCalls + 2);
    expect(readRowIds()).toEqual([101, 102]);
  });

  it("내 평가 필터를 바꾸면 첫 페이지로 이동하고 현재 페이지의 행만 거른다", async () => {
    await open(domain.Page, "?recruitmentId=15&page=1");
    expect(domain.getScore).not.toHaveBeenCalled();
    await choose("NOT_REVIEWED");
    expect(navigation.pushed).toEqual([
      `${domain.path}?recruitmentId=15&evaluation=NOT_REVIEWED`,
    ]);
    expect(readRowIds()).toEqual([102]);
    const callCount = domain.getScore.mock.calls.length;
    await choose("REVIEWED");
    expect(readRowIds()).toEqual([101]);
    expect(domain.getScore).toHaveBeenCalledTimes(callCount);
    await choose("ALL");
    expect(readRowIds()).toEqual([101, 102]);
  });

  it("일부 평가 조회가 실패하면 미평가로 두고 안내를 표시한다", async () => {
    domain.getScore.mockImplementation(async (applicationId) => {
      if (applicationId === 101) throw new Error("평가 조회 실패");
      return { exists: true } as never;
    });
    await open(domain.Page, "?evaluation=NOT_REVIEWED");
    expect(readRowIds()).toEqual([101]);
    expect(container.textContent).toContain("일부 지원자의 내 평가 상태를 확인하지 못했습니다.");
    await choose("ALL");
    expect(container.textContent).not.toContain("일부 지원자의 내 평가 상태를");
  });

  it("평가 상태를 확인하는 동안에는 행을 숨기고 이전 목록의 늦은 응답은 버린다", async () => {
    const slow = createDeferred<never>();
    domain.getScore.mockImplementation((applicationId) =>
      applicationId < 103 ? slow.promise : Promise.resolve({ exists: true } as never),
    );
    await open(domain.Page, "?evaluation=REVIEWED");
    expect(readRowIds()).toEqual([]);
    expect(container.textContent).toContain("불러오는 중");

    await goTo("?evaluation=REVIEWED&page=1");
    expect(readRowIds()).toEqual([103, 104]);
    slow.reject(new Error("늦은 실패"));
    await flush();
    expect(readRowIds()).toEqual([103, 104]);
    expect(container.textContent).not.toContain("일부 지원자의 내 평가 상태를");
  });

  it("먼저 보낸 목록 요청이 나중에 끝나도 최신 목록을 덮어쓰지 않는다", async () => {
    const slow = createDeferred<never>();
    domain.getList.mockImplementation(({ page = 0 }) =>
      page === 0 ? slow.promise : Promise.resolve(createRows([103, 104], page) as never),
    );
    await open(domain.Page);
    await goTo("?page=1");
    expect(readRowIds()).toEqual([103, 104]);
    slow.resolve(createRows([101, 102]) as never);
    await flush();
    expect(readRowIds()).toEqual([103, 104]);
  });

  it("먼저 보낸 목록 요청이 늦게 실패해도 최신 목록에 오류를 표시하지 않는다", async () => {
    const slow = createDeferred<never>();
    domain.getList.mockImplementation(({ page = 0 }) =>
      page === 0 ? slow.promise : Promise.resolve(createRows([103, 104], page) as never),
    );
    await open(domain.Page);
    await goTo("?page=1");
    slow.reject(new Error("늦은 실패"));
    await flush();
    expect(readRowIds()).toEqual([103, 104]);
    expect(container.textContent).not.toContain(domain.listError);
  });

  it("다음 페이지 조회가 실패하면 이전 행을 비우고 선택할 수 없게 한다", async () => {
    await open(domain.Page);
    domain.getList.mockRejectedValue(new Error("조회 실패"));
    await click("2");
    expect(container.textContent).toContain(domain.listError);
    expect(readRowIds()).toEqual([]);
    expect(container.textContent).toContain("총 0명");

    domain.getList.mockResolvedValue(createRows([101, 102]) as never);
    await click("조회");
    expect(container.textContent).not.toContain(domain.listError);
    expect(readRowIds()).toEqual([101, 102]);
  });

  it("목록 실패 후 유효하지 않은 모집으로 이동하면 기존 오류를 유지한다", async () => {
    domain.getList.mockRejectedValue(new Error("조회 실패"));
    await open(domain.Page);
    await goTo("?recruitmentId=999");
    expect(container.textContent).toContain(domain.listError);
    expect(container.textContent).toContain("유효하지 않은 모집 ID입니다.");
  });

  it("새 조회로 사라진 오류는 그 조회가 끝나기 전에 유효하지 않은 모집으로 이동해도 되살아나지 않는다", async () => {
    domain.getList.mockRejectedValue(new Error("조회 실패"));
    await open(domain.Page);
    expect(container.textContent).toContain(domain.listError);

    domain.getPending.mockReturnValue(NEVER);
    await goTo(`?view=${domain.pendingView}&recruitmentId=14`);
    await goTo("?recruitmentId=999");
    expect(container.textContent).not.toContain(domain.listError);
    expect(container.textContent).toContain("유효하지 않은 모집 ID입니다.");
  });

  it("유효하지 않은 모집을 거치면 이전 목록의 인원을 다시 노출하지 않는다", async () => {
    await open(domain.Page);
    await goTo("?recruitmentId=999");
    expect(container.textContent).toContain("총 0명");
    domain.getList.mockReturnValue(NEVER);
    await goTo("?recruitmentId=15");
    expect(container.textContent).toContain("총 0명");
    expect(readRowIds()).toEqual([]);
  });

  it.each([
    ["조회에 실패하면", () => Promise.reject(new Error("모집 조회 실패"))],
    ["응답이 비어 있으면", () => Promise.resolve(null)],
  ])("모집 목록 %s 안내하고 지원자 목록을 요청하지 않는다", async (_, response) => {
    vi.mocked(getRecruitments).mockImplementation(response as never);
    await open(domain.Page);
    expect(container.textContent).toContain("모집 목록을 불러오지 못했습니다.");
    expect(container.textContent).not.toContain("모집을 선택해 주세요.");
    expect(domain.getList).not.toHaveBeenCalled();
  });

  it("일반 목록에는 일괄 확정 버튼을 표시하지 않는다", async () => {
    await open(domain.Page);
    expect(findButton(domain.finalizeLabel)).toBeUndefined();
  });

  describe("예비 합격자 일괄 확정", () => {
    /** 예비 합격자 화면의 쿼리입니다. */
    const pendingQuery = `view=${domain.pendingView}`;

    it("확인한 모집만 해당 도메인 API로 확정하고 첫 페이지를 다시 조회한다", async () => {
      await open(domain.Page, `?${pendingQuery}&recruitmentId=14&page=1`);
      expect(readRowIds()).toEqual([103, 104]);
      expect(domain.getList).not.toHaveBeenCalled();
      const callCount = domain.getPending.mock.calls.length;
      await click(domain.finalizeLabel);

      expect(window.confirm).toHaveBeenCalledWith(
        `[16기] 아기사자 모집 (모집 ID: 14)\n예비 합격자 총 30명\n\n${domain.finalizeQuestion}`,
      );
      expect(domain.finalize.mock.calls).toEqual([[{ recruitmentId: 14 }]]);
      expect(domain.otherFinalize).not.toHaveBeenCalled();
      expect(navigation.pushed).toEqual([`${domain.path}?${pendingQuery}&recruitmentId=14`]);
      expect(domain.getPending).toHaveBeenCalledTimes(callCount + 1);
      expect(domain.getPending).toHaveBeenLastCalledWith({
        recruitmentId: 14,
        page: 0,
        size: 12,
      });
      expect(container.textContent).toContain(domain.finalizeSuccess);

      await goTo(`?${pendingQuery}&recruitmentId=15`);
      expect(container.textContent).not.toContain(domain.finalizeSuccess);
    });

    it("확인창을 취소하면 확정하지 않는다", async () => {
      vi.mocked(window.confirm).mockReturnValue(false);
      await open(domain.Page, `?${pendingQuery}`);
      await click(domain.finalizeLabel);
      expect(domain.finalize).not.toHaveBeenCalled();
    });

    it("처리 중에는 연속 클릭과 재조회를 막는다", async () => {
      const slow = createDeferred<{ ok: boolean; finalizedCount: number }>();
      domain.finalize.mockReturnValue(slow.promise);
      await open(domain.Page, `?${pendingQuery}`);
      act(() => {
        const button = findButton(domain.finalizeLabel)!;
        button.click();
        button.click();
        findButton("조회")!.click();
      });
      expect(domain.finalize).toHaveBeenCalledTimes(1);
      expect(navigation.pushed).toEqual([]);
      expect(findButton("조회")!.disabled).toBe(true);
      expect(container.textContent).toContain("처리 중");
      slow.resolve({ ok: true, finalizedCount: 3 });
      await flush();
      expect(findButton("조회")!.disabled).toBe(false);
    });

    it.each([
      ["요청 실패", () => Promise.reject(new Error("확정 실패"))],
      ["ok가 false인 응답", () => Promise.resolve({ ok: false, finalizedCount: 0 })],
    ])("%s 시 오류를 표시하고 목록을 유지한다", async (_, finalize) => {
      domain.finalize.mockImplementation(finalize);
      await open(domain.Page, `?${pendingQuery}`);
      await click(domain.finalizeLabel);
      expect(container.textContent).toContain(domain.finalizeError);
      expect(navigation.pushed).toEqual([]);
      expect(readRowIds()).toEqual([101, 102]);
    });

    it.each([
      ["권한 없음", () => Promise.resolve(createProfile("STAFF")), "합격을 일괄 확정할 권한이 없습니다."],
      ["권한 조회 실패", () => Promise.reject(new Error("실패")), "확정 권한을 확인하지 못했습니다."],
      [
        "역할이 없는 비정상 프로필",
        () => Promise.resolve({ ...createProfile("STAFF"), roles: null }),
        "확정 권한을 확인하지 못했습니다.",
      ],
    ])("%s 상태에서는 확정할 수 없고 이유를 안내한다", async (_, profile, notice) => {
      vi.mocked(getMyInfo).mockImplementation(profile as never);
      await open(domain.Page, `?${pendingQuery}`);
      expect(findButton(domain.finalizeLabel)!.disabled).toBe(true);
      expect(container.textContent).toContain(notice);
    });

    it("다른 도메인의 평가 단계에서는 확정할 수 없다", async () => {
      vi.mocked(getRecruitments).mockResolvedValue(createRecruitments(domain.otherPhase));
      await open(domain.Page, `?${pendingQuery}`);
      expect(findButton(domain.finalizeLabel)!.disabled).toBe(true);
      expect(container.textContent).toContain(domain.phaseNotice);
    });

    it("조회하지 않은 모집을 선택하면 확정을 막는다", async () => {
      await open(domain.Page, `?${pendingQuery}`);
      expect(findButton(domain.finalizeLabel)!.disabled).toBe(false);
      await choose("14");
      expect(findButton(domain.finalizeLabel)!.disabled).toBe(true);
      expect(container.textContent).toContain("모집 조건이 변경되었습니다.");
    });

    it("조회에 실패하면 이전 인원으로 확정할 수 없다", async () => {
      await open(domain.Page, `?${pendingQuery}`);
      domain.getPending.mockRejectedValue(new Error("조회 실패"));
      await click("2");
      expect(container.textContent).toContain(domain.pendingError);
      expect(readRowIds()).toEqual([]);
      expect(findButton(domain.finalizeLabel)!.disabled).toBe(true);
    });

    it("모집을 옮긴 직후에는 이전 모집의 늦은 응답으로 확정할 수 없다", async () => {
      const slow = createDeferred<never>();
      domain.getPending.mockImplementation(({ recruitmentId }) =>
        recruitmentId === 15 ? slow.promise : NEVER,
      );
      await open(domain.Page, `?${pendingQuery}&recruitmentId=15`);
      await goTo(`?${pendingQuery}&recruitmentId=14`);
      slow.resolve(createRows([101, 102]) as never);
      await flush();
      expect(readRowIds()).toEqual([]);
      expect(findButton(domain.finalizeLabel)!.disabled).toBe(true);
    });

    it("다른 페이지를 거쳐 돌아오면 이전에 조회한 인원을 재사용하지 않는다", async () => {
      await open(domain.Page, `?${pendingQuery}`);
      domain.getPending.mockReturnValue(NEVER);
      await goTo(`?${pendingQuery}&page=1`);
      await goTo(`?${pendingQuery}`);
      expect(container.textContent).toContain("총 0명");
      expect(findButton(domain.finalizeLabel)!.disabled).toBe(true);
    });

    it("주소가 바뀌기 전에는 다음 페이지를 조회하지 않고 확정도 막는다", async () => {
      await open(domain.Page, `?${pendingQuery}`);
      navigation.isDeferred = true;
      const callCount = domain.getPending.mock.calls.length;
      await click("2");
      expect(domain.getPending).toHaveBeenCalledTimes(callCount);
      expect(findButton(domain.finalizeLabel)!.disabled).toBe(true);
      expect(container.textContent).toContain("불러오는 중입니다.");

      await goTo(navigation.pushed.at(-1)!);
      expect(readRowIds()).toEqual([103, 104]);
      expect(findButton(domain.finalizeLabel)!.disabled).toBe(false);
    });
  });
});

describe("서류 목록 고유 규칙", () => {
  beforeEach(() => {
    vi.mocked(getRecruitments).mockResolvedValue(createRecruitments("DOC_EVALUATING"));
    vi.mocked(getAdminApplications).mockResolvedValue(createRows([101, 102]) as never);
  });

  it("URL의 파트와 상태를 복원하고 파트·상태 변경은 첫 페이지를 바로 조회한다", async () => {
    await open(ApplicationsListPage, "?page=2&part=BACKEND&status=SUBMITTED");
    expect(getAdminApplications).toHaveBeenLastCalledWith({
      recruitmentId: 15,
      part: "BACKEND",
      status: "SUBMITTED",
      page: 2,
      size: 12,
    });
    expect(readFilters()).toEqual(["15", "BACKEND", "SUBMITTED", "ALL"]);

    await choose("FRONTEND");
    await choose("DOC_PASSED");
    expect(navigation.pushed).toEqual([]);
    expect(getAdminApplications).toHaveBeenLastCalledWith({
      recruitmentId: 15,
      part: "FRONTEND",
      status: "DOC_PASSED",
      page: 0,
      size: 12,
    });

    await click("조회");
    expect(navigation.pushed).toEqual([
      "/admin/applications?recruitmentId=15&part=FRONTEND&status=DOC_PASSED",
    ]);
  });

  it("허용하지 않는 필터 값은 전체 조건으로 조회한다", async () => {
    await open(ApplicationsListPage, "?page=-1&part=ETC&status=UNKNOWN&evaluation=x");
    expect(getAdminApplications).toHaveBeenLastCalledWith({
      recruitmentId: 15,
      part: undefined,
      status: undefined,
      page: 0,
      size: 12,
    });
    expect(readFilters()).toEqual(["15", "ALL", "ALL", "ALL"]);
  });

  it("임시 저장 지원서는 평가를 조회하지 않고 미평가로 분류한다", async () => {
    vi.mocked(getAdminApplications).mockResolvedValue(
      createRows([101, 102], 0, { status: "DRAFT" }) as never,
    );
    await open(ApplicationsListPage, "?evaluation=NOT_REVIEWED");
    expect(getMyAdminDocumentScores).not.toHaveBeenCalled();
    expect(readRowIds()).toEqual([101, 102]);
  });
});

describe("면접 목록 고유 규칙", () => {
  beforeEach(() => {
    vi.mocked(getRecruitments).mockResolvedValue(createRecruitments("INTERVIEW_SELECT"));
    vi.mocked(getAdminInterviewCandidates).mockResolvedValue(createRows([101, 102]) as never);
    vi.mocked(getAdminApplications).mockResolvedValue(createRows([103, 104]) as never);
  });

  it("최종 합격자는 고정 상태와 파트 필터로 조회한다", async () => {
    await open(InterviewCandidatesListPage, "?view=final-passed&part=BACKEND&evaluation=REVIEWED");
    expect(getAdminApplications).toHaveBeenLastCalledWith({
      recruitmentId: 15,
      part: "BACKEND",
      status: "FINAL_PASSED",
      page: 0,
      size: 12,
    });
    expect(readFilters()).toEqual(["15", "BACKEND"]);
    expect(readRowIds()).toEqual([103, 104]);
    expect(getMyAdminInterviewScore).not.toHaveBeenCalled();

    await clickRow(103);
    expect(navigation.pushed).toEqual([
      "/admin/interviews/candidates?view=final-passed&recruitmentId=15&part=BACKEND&evaluation=REVIEWED&applicationId=103",
    ]);
  });

  it("최종 합격자 조회 실패는 전용 문구로 안내한다", async () => {
    vi.mocked(getAdminApplications).mockRejectedValue(new Error("조회 실패"));
    await open(InterviewCandidatesListPage, "?view=final-passed");
    expect(container.textContent).toContain("최종 합격자 목록을 불러오지 못했습니다.");
  });

  it("화면을 전환하면 이전 화면의 행과 인원을 표시하지 않는다", async () => {
    await open(InterviewCandidatesListPage);
    expect(container.textContent).toContain("현재 모집 단계는 `INTERVIEW_SELECT`입니다.");
    vi.mocked(getAdminApplications).mockReturnValue(NEVER);
    await goTo("?view=final-passed");
    expect(readRowIds()).toEqual([]);
    expect(container.textContent).toContain("총 0명");
  });
});
