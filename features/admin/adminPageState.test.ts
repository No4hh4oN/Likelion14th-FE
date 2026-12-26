// @vitest-environment jsdom
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import BabyLionsProjectDetailPage from "./babyLions/BabyLionsProjectDetailPage";
import BabyLionsProjectsPage from "./babyLions/BabyLionsProjectsPage";
import BabyLionsSubmissionDetailPage from "./babyLions/BabyLionsSubmissionDetailPage";
import InterviewCandidateTable from "./components/InterviewCandidateTable";
import NoticeDetailPage from "./staffTasks/NoticeDetailPage";
import NoticeManagePage from "./staffTasks/NoticeManagePage";
import UsersDummyPage from "./users/UsersDummyPage";

/** 화면이 보내는 요청을 기록하고 응답 시점을 정하는 HTTP 경계 대역입니다. */
const { request } = vi.hoisted(() => ({ request: vi.fn() }));

vi.mock("@/lib/axios", () => ({
  UPLOAD_TIMEOUT_MS: 120_000,
  apiClient: {
    get: (url: string, config?: { params?: unknown }) => request("GET", url, config?.params),
    post: (url: string) => request("POST", url),
    put: (url: string) => request("PUT", url),
    patch: (url: string) => request("PATCH", url),
    delete: (url: string) => request("DELETE", url),
  },
}));

/** 화면이 바꾼 주소를 다시 화면에 전달하는 가짜 라우터입니다. */
const navigation = vi.hoisted(() => {
  /** 현재 주소의 쿼리입니다. 주소가 바뀔 때만 새 객체로 교체합니다. */
  let params = new URLSearchParams();
  /** 주소 변경을 기다리는 화면 구독자입니다. */
  const listeners = new Set<() => void>();
  return {
    /** 화면이 읽을 현재 쿼리를 반환합니다. 주소가 바뀌기 전에는 참조가 유지됩니다. */
    getParams: () => params,
    /**
     * 주소 변경을 구독합니다.
     *
     * @param listener 주소가 바뀔 때 실행할 함수
     * @returns 구독을 해제하는 함수
     */
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /**
     * 이력을 남기지 않고 주소를 바꾼 뒤 구독자에게 알립니다.
     *
     * @param href 이동할 주소. 쿼리만 사용합니다.
     */
    replace(href: string) {
      params = new URLSearchParams(href.split("?")[1] ?? "");
      listeners.forEach((listener) => listener());
    },
  };
});

vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  /** 렌더링마다 바뀌지 않는 라우터입니다. */
  const router = { push: vi.fn(), replace: navigation.replace };
  return {
    useRouter: () => router,
    usePathname: () => "/admin",
    useSearchParams: () => useSyncExternalStore(navigation.subscribe, navigation.getParams),
  };
});

vi.mock("next/link", async () => {
  const { createElement: create } = await import("react");
  return {
    default: ({ href, children }: { href: string; children: React.ReactNode }) =>
      create("a", { href }, children),
  };
});

/** 조회 중에 표시하는 문구입니다. */
const LOADING = "불러오는 중...";

/** `메서드 경로 쿼리` 형식의 요청별 응답입니다. 함수가 Promise를 반환하면 응답 시점을 늦출 수 있습니다. */
let responses: Record<string, () => unknown>;
/** 화면을 렌더링하는 문서 안의 요소입니다. */
let container: HTMLDivElement;
/** container에 연결한 React 루트입니다. */
let root: Root;

/** 대기 중인 요청과 상태 갱신을 모두 반영합니다. */
async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/** 현재 화면에 표시된 전체 문구입니다. */
const text = () => container.textContent ?? "";

/**
 * 응답을 원하는 시점에 완료하는 요청을 등록합니다.
 *
 * @param key 응답을 늦출 요청
 * @returns 응답을 완료하고 화면에 반영하는 함수
 */
function defer(key: string) {
  /** 대기 중인 요청을 완료하는 함수입니다. */
  let settle!: (value: unknown) => void;
  const promise = new Promise((resolve) => {
    settle = resolve;
  });
  responses[key] = () => promise;
  return async (value: unknown) => {
    settle(value);
    await flush();
  };
}

/** 화면을 렌더링하고 완료된 응답을 반영합니다. */
async function render(element: ReactElement) {
  await act(async () => root.render(element));
  await flush();
}

/** 문구가 일치하는 첫 버튼을 누르고 결과를 반영합니다. */
async function click(label: string) {
  const button = [...container.querySelectorAll("button")].find(
    (item) => item.textContent?.trim() === label,
  );
  expect(button, label).toBeDefined();
  await act(async () => button!.click());
  await flush();
}

/** 입력란, 본문 또는 선택 상자의 값을 바꾸고 결과를 반영합니다. */
async function change(
  element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  value: string,
) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), "value")!.set!.call(
      element,
      value,
    );
    element.dispatchEvent(
      new Event(element instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }),
    );
  });
  await flush();
}

/** 화면에 있는 마지막 선택 상자 중 지정한 값을 가진 것을 찾습니다. */
const findSelect = (value: string) =>
  [...container.querySelectorAll("select")].findLast((select) =>
    [...select.options].some((option) => option.value === value),
  )!;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("confirm", () => true);
  responses = {};
  request.mockImplementation(async (method: string, url: string, params?: object) => {
    /** 값이 없는 조건을 뺀 요청 이름입니다. */
    const query = new URLSearchParams(JSON.parse(JSON.stringify(params ?? {}))).toString();
    const key = `${method} ${url}${query && `?${query}`}`;
    if (!(key in responses)) throw new Error(`응답 없음: ${key}`);
    return { data: await responses[key]() };
  });
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  navigation.replace("");
  request.mockReset();
  vi.unstubAllGlobals();
});

describe("과제 상세", () => {
  /** 제목만 바꿔 쓰는 과제 상세 응답을 만듭니다. */
  const createDetail = (title: string) => ({
    id: 1,
    title,
    description: "설명",
    track: "COMMON",
    startDate: "2027-03-01T00:00:00",
    endDate: "2027-03-14T23:59:00",
    files: [{ fileId: 9, fileUrl: "/a.pdf", originalFileName: "a.pdf" }],
  });

  it("조회 중 안내를 표시한 뒤 폼을 채우고, 새로고침하면 서버 값으로 되돌린다", async () => {
    const finish = defer("GET /projects/1");
    responses["GET /projects/1/status"] = () => [];
    await render(createElement(BabyLionsProjectDetailPage, { projectId: 1 }));
    expect(text()).toContain(LOADING);

    await finish(createDetail("첫 제목"));
    expect(text()).not.toContain(LOADING);
    /** 과제 제목 입력란입니다. */
    const titleInput = () => container.querySelector<HTMLInputElement>("form input")!;
    expect(titleInput().value).toBe("첫 제목");

    await change(titleInput(), "작성 중");
    expect(titleInput().value).toBe("작성 중");
    const finishReload = defer("GET /projects/1");
    await click("새로고침");
    expect(text()).toContain(LOADING);
    expect(container.querySelector("form")).toBeNull();
    await finishReload(createDetail("새 제목"));
    expect(titleInput().value).toBe("새 제목");
  });

  it("상세 조회 실패와 현황판만의 실패를 구분하고, 다시 조회하면 이전 안내를 지운다", async () => {
    await render(createElement(BabyLionsProjectDetailPage, { projectId: 1 }));
    expect(text()).toContain("과제 상세 정보를 불러오지 못했습니다.");
    expect(text()).not.toContain(LOADING);

    responses["GET /projects/1"] = () => createDetail("제목");
    await click("새로고침");
    expect(text()).not.toContain("과제 상세 정보를 불러오지 못했습니다.");
    expect(text()).toContain("제출 현황판을 불러오지 못했습니다. 과제 수정은 가능합니다.");

    responses["GET /projects/1/status"] = () => [];
    await click("새로고침");
    expect(text()).not.toContain("제출 현황판을 불러오지 못했습니다.");
  });
});

describe("과제 목록", () => {
  /** 제목만 바꿔 쓰는 과제 목록 응답을 만듭니다. */
  const createList = (title: string) => [
    {
      id: 1,
      title,
      description: "",
      track: "COMMON",
      startDate: "2027-03-01T00:00:00",
      deadline: "2027-03-14T23:59:00",
      status: "ACTIVE",
    },
  ];

  it("필터를 바꾸면 이전 목록을 유지한 채 다시 조회하고 이전 오류를 지운다", async () => {
    responses["GET /projects"] = () => createList("전체 과제");
    await render(createElement(BabyLionsProjectsPage));
    expect(text()).toContain("전체 과제");

    await change(findSelect("ALL"), "BACKEND");
    expect(text()).toContain("과제 목록을 불러오지 못했습니다.");
    expect(text()).not.toContain("전체 과제");

    const finish = defer("GET /projects?track=FRONTEND");
    await change(findSelect("ALL"), "FRONTEND");
    expect(text()).toContain(LOADING);
    expect(text()).not.toContain("과제 목록을 불러오지 못했습니다.");
    await finish([]);
    expect(text()).toContain("생성된 과제가 없습니다.");

    const finishAll = defer("GET /projects");
    await click("새로고침");
    await change(findSelect("ALL"), "ALL");
    expect(text()).toContain(LOADING);
    await finishAll(createList("다시 조회한 과제"));
    expect(text()).toContain("다시 조회한 과제");
    expect(text()).not.toContain(LOADING);
  });

  it("필터를 바꾼 뒤 늦게 도착한 이전 목록이나 새로고침 응답은 버린다", async () => {
    const finishAll = defer("GET /projects");
    const finishBackend = defer("GET /projects?track=BACKEND");
    await render(createElement(BabyLionsProjectsPage));
    await click("새로고침");
    await change(findSelect("ALL"), "BACKEND");
    await finishBackend(createList("백엔드 과제"));
    await finishAll(createList("전체 과제"));

    expect(text()).toContain("백엔드 과제");
    expect(text()).not.toContain("전체 과제");
    expect(text()).not.toContain(LOADING);
  });

  /**
   * 새 과제 폼을 채워 제출합니다.
   *
   * @returns 제출한 생성 버튼
   */
  async function submitProject() {
    const [title, start, end] = container.querySelectorAll<HTMLInputElement>(
      "form input:not([type=file])",
    );
    await change(title, "새 과제");
    await change(start, "2027-03-01T00:00");
    await change(end, "2027-03-02T00:00");
    await change(container.querySelector("form textarea")!, "설명");
    const submit = container.querySelector<HTMLButtonElement>("form button[type=submit]")!;
    await act(async () => submit.click());
    await flush();
    return submit;
  }

  it("과제를 생성하는 동안 필터를 바꾸면 이전 필터가 아닌 현재 필터의 목록을 다시 조회해 표시한다", async () => {
    responses["GET /projects"] = () => createList("전체 과제");
    await render(createElement(BabyLionsProjectsPage));
    const finishCreate = defer("POST /projects");
    const submit = await submitProject();
    const finishBackend = defer("GET /projects?track=BACKEND");
    await change(findSelect("ALL"), "BACKEND");
    await finishCreate("생성 완료");
    expect(text()).toContain("생성 완료");
    expect(submit.disabled).toBe(true);

    await finishBackend(createList("백엔드 과제"));
    expect(findSelect("ALL").value).toBe("BACKEND");
    expect(text()).toContain("백엔드 과제");
    expect(text()).not.toContain("전체 과제");
    expect(text()).not.toContain(LOADING);
    expect(submit.textContent).not.toContain("중");
    expect(
      request.mock.calls
        .filter(([method]) => method === "GET")
        .map(([, , params]) => params?.track),
    ).toEqual([undefined, "BACKEND", "BACKEND"]);
  });

  it("과제를 생성하면 목록 재조회가 끝날 때까지 생성 버튼을 잠근다", async () => {
    responses["GET /projects"] = () => [];
    await render(createElement(BabyLionsProjectsPage));
    responses["POST /projects"] = () => "생성 완료";
    const finish = defer("GET /projects");
    const submit = await submitProject();
    expect(submit.disabled).toBe(true);
    expect(text()).toContain("생성 완료");
    expect(text()).toContain(LOADING);

    await finish(createList("새 과제"));
    expect(container.querySelector("table")?.textContent).toContain("새 과제");
    expect(submit.textContent).not.toContain("중");
  });
});

describe("제출물 상세", () => {
  it("서버 평가로 폼을 채우고 저장 후 다시 조회한 값을 표시한다", async () => {
    /** 상태와 피드백을 바꿔 쓰는 제출물 응답입니다. */
    const createSubmission = (status: string, feedback: string) => ({
      studentName: "사자",
      studentNo: "2020",
      status,
      content: "내용",
      submittedAt: "2027-03-01T00:00:00",
      feedback,
    });
    const finish = defer("GET /projects/submissions/3");
    await render(createElement(BabyLionsSubmissionDetailPage, { submissionId: 3 }));
    expect(text()).toContain(LOADING);
    await finish(createSubmission("REJECTED", "사유"));

    expect(text()).not.toContain(LOADING);
    expect(container.querySelector("textarea")!.value).toBe("사유");
    expect(
      [...container.querySelectorAll<HTMLInputElement>("input[type=radio]")].map(
        (radio) => radio.checked,
      ),
    ).toEqual([false, true]);

    responses["POST /projects/submissions/3/evaluate"] = () => "저장 완료";
    responses["GET /projects/submissions/3"] = () => createSubmission("APPROVED", "수고했습니다");
    await click("평가 저장");
    expect(text()).toContain("저장 완료");
    expect(container.querySelector("textarea")!.value).toBe("수고했습니다");
  });

  it("조회하지 못하면 평가 폼 없이 오류만 표시한다", async () => {
    await render(createElement(BabyLionsSubmissionDetailPage, { submissionId: 3 }));
    expect(text()).toContain("제출물 상세를 불러오지 못했습니다.");
    expect(container.querySelector("textarea")).toBeNull();
  });
});

describe("공지 상세", () => {
  /** 제목과 상태를 바꿔 쓰는 공지 상세 응답을 만듭니다. */
  const createNotice = (title: string, status = "ACTIVE") => ({
    notice: {
      title,
      content: "본문",
      category: "NOTICE",
      noticePart: "BACKEND",
      pinned: true,
      status,
      createdAt: "2027-03-01T00:00:00",
      updatedAt: "2027-03-01T00:00:00",
    },
    files: [],
  });

  it("조회한 값으로 폼을 채우고 삭제 후 재조회한 상태를 표시한다", async () => {
    const finish = defer("GET /notice/7");
    await render(createElement(NoticeDetailPage, { noticeId: 7 }));
    expect(text()).toContain(LOADING);
    expect(container.querySelector("textarea")).toBeNull();
    await finish(createNotice("공지 제목"));

    expect(container.querySelector<HTMLInputElement>("input:not([type])")!.value).toBe("공지 제목");
    expect(findSelect("BACKEND").value).toBe("BACKEND");
    expect(text()).not.toContain("공지 복구");

    responses["DELETE /notice/7"] = () => "삭제 완료";
    responses["GET /notice/7"] = () => createNotice("공지 제목", "INACTIVE");
    await click("삭제(비활성화)");
    expect(text()).toContain("삭제 완료");
    expect(text()).toContain("공지 복구");
    expect(text()).not.toContain("처리 중...");
  });

  it.each([
    ["실패하면", undefined],
    ["비정상 응답을 받으면", {}],
  ])("조회에 %s 오류와 함께 폼을 표시한다", async (_, response) => {
    if (response) responses["GET /notice/7"] = () => response;
    await render(createElement(NoticeDetailPage, { noticeId: 7 }));
    expect(text()).toContain("공지사항 상세를 불러오지 못했습니다.");
    expect(text()).not.toContain(LOADING);
    expect(container.querySelector("textarea")).not.toBeNull();
  });
});

describe("공지 목록", () => {
  /** 제목만 바꿔 쓰는 두 페이지짜리 공지 목록 응답을 만듭니다. */
  const createPage = (title: string) => ({
    noticeList: [
      {
        noticeId: 1,
        title,
        category: "NOTICE",
        part: "BACKEND",
        pinned: false,
        fileCount: 0,
        createdAt: "2027-03-01T00:00:00",
      },
    ],
    totalPages: 2,
    totalElements: 11,
  });

  it("페이지를 옮기고 필터를 바꾸면 첫 페이지부터 다시 조회하며 이전 행은 응답까지 유지한다", async () => {
    responses["GET /notice?page=0&size=10"] = () => createPage("첫 페이지 공지");
    await render(createElement(NoticeManagePage));
    expect(text()).toContain("첫 페이지 공지");
    expect(text()).toContain("총 11건");

    const finish = defer("GET /notice?page=1&size=10");
    await click("다음");
    expect(text()).toContain(LOADING);
    expect(text()).toContain("첫 페이지 공지");
    await finish(createPage("둘째 페이지 공지"));
    expect(text()).toContain("둘째 페이지 공지");
    expect(text()).toContain("2 / 2");

    await change(findSelect("SESSION_DATA"), "SESSION_DATA");
    expect(text()).toContain("공지사항 목록을 불러오지 못했습니다.");
    expect(text()).toContain("1 / 1");
    expect(text()).toContain("총 0건");

    const finishAll = defer("GET /notice?page=0&size=10");
    await change(findSelect("SESSION_DATA"), "ALL");
    expect(text()).not.toContain("공지사항 목록을 불러오지 못했습니다.");
    await finishAll(createPage("돌아온 공지"));
    expect(text()).toContain("돌아온 공지");
    expect(text()).not.toContain(LOADING);
  });

  it("공지를 작성하는 동안 페이지와 필터를 바꾸면 현재 조건의 목록을 다시 조회해 표시한다", async () => {
    responses["GET /notice?page=0&size=10"] = () => createPage("전체 공지");
    responses["GET /notice?page=1&size=10"] = () => createPage("둘째 페이지 공지");
    await render(createElement(NoticeManagePage));
    await change(container.querySelector("form input:not([type])")!, "새 공지");
    await change(container.querySelector("form textarea")!, "본문");
    const finishCreate = defer("POST /notice");
    await click("게시글 작성");

    await click("다음");
    const finishFiltered = defer("GET /notice?page=0&size=10&category=SESSION_DATA");
    await change(findSelect("SESSION_DATA"), "SESSION_DATA");
    await finishCreate({ noticeId: 2, result: "작성 완료" });
    expect(text()).toContain("작성 완료");
    expect(text()).toContain("작성 중...");

    await finishFiltered(createPage("세션 자료"));
    expect(text()).toContain("세션 자료");
    expect(text()).toContain("1 / 2");
    expect(text()).not.toContain("전체 공지");
    expect(text()).not.toContain(LOADING);
    expect(text()).not.toContain("작성 중...");
    expect(
      request.mock.calls
        .filter(([method]) => method === "GET")
        .map(([, , params]) => [params.page, params.category]),
    ).toEqual([
      [0, undefined],
      [1, undefined],
      [0, "SESSION_DATA"],
      [0, "SESSION_DATA"],
    ]);
  });
});

describe("사용자 관리", () => {
  /** 목록과 상세에 공통인 사용자 필드를 만듭니다. */
  const createUser = (loginId: string) => ({
    loginId,
    name: `이름-${loginId}`,
    department: "학과",
    studentNo: "2020",
    level: "STAFF",
    email: `${loginId}@example.com`,
  });

  it("주소의 사용자를 상세로 열고, 닫았다가 다시 열면 받은 상세를 다시 요청하지 않는다", async () => {
    responses["GET /admin/users"] = () => ({
      users: [createUser("lion"), createUser("bear")],
      totalCount: 2,
    });
    const finish = defer("GET /admin/users/lion");
    navigation.replace("/admin/users?loginId=lion");
    await render(createElement(UsersDummyPage));
    expect(text()).toContain("상세 불러오는 중...");
    await finish({ user: createUser("lion") });
    expect(text()).toContain("lion@example.com");
    expect(text()).not.toContain("상세 불러오는 중...");

    await act(async () => navigation.replace("/admin/users"));
    expect(text()).not.toContain("lion@example.com");
    await click("lion");
    expect(text()).toContain("lion@example.com");
    expect(request.mock.calls.filter(([, url]) => url === "/admin/users/lion")).toHaveLength(1);
  });

  it("실패하거나 조회 중인 사용자에서 이미 받은 사용자로 옮기면 바로 상세를 표시한다", async () => {
    responses["GET /admin/users"] = () => ({
      users: [createUser("lion"), createUser("bear"), createUser("wolf")],
      totalCount: 3,
    });
    responses["GET /admin/users/lion"] = () => ({ user: createUser("lion") });
    const finish = defer("GET /admin/users/wolf");
    await render(createElement(UsersDummyPage));
    await click("lion");

    for (const loginId of ["bear", "wolf"]) {
      await click(loginId);
      expect(text()).not.toContain("lion@example.com");
      await click("lion");
      expect(text()).toContain("lion@example.com");
    }
    await finish({ user: createUser("wolf") });
    expect(text()).toContain("lion@example.com");
    expect(text()).not.toContain("wolf@example.com");
  });

  it("상세 조회에 실패한 사용자를 다시 열면 오류를 지우고 다시 조회한다", async () => {
    /** 상세 조회 실패 문구입니다. */
    const detailError = "유저 상세 정보를 불러오지 못했습니다.";
    responses["GET /admin/users"] = () => ({ users: [createUser("bear")], totalCount: 1 });
    await render(createElement(UsersDummyPage));
    await click("bear");
    expect(text()).toContain(detailError);

    await act(async () => navigation.replace("/admin/users"));
    expect(text()).not.toContain(detailError);
    const finish = defer("GET /admin/users/bear");
    await click("bear");
    expect(text()).toContain("상세 불러오는 중...");
    expect(text()).not.toContain(detailError);
    await finish({ user: createUser("bear") });
    expect(text()).toContain("bear@example.com");
  });
});

describe("면접 시각 정렬", () => {
  it("시간대 표기가 섞여 있어도 한국 시간 순서로 정렬하고 예약이 없으면 항상 마지막에 둔다", async () => {
    /** 이름과 면접 시각만 의미가 있는 면접 대상자입니다. */
    const items = [
      ["미예약", null],
      ["셋째", "2027-03-14T15:00:00Z"],
      ["첫째", "2027-03-14T22:00:00"],
      ["둘째", "2027-03-14T23:00:00+09:00"],
    ].map(([name, slotStartAt], index) => ({
      applicationId: index,
      name,
      slotStartAt,
      department: "학과",
      studentNoPrefix: "20",
      applyPart: "BACKEND",
      grade: 1,
      enrollment: "ENROLLED",
      docAvgScore: 1,
    }));
    await render(
      createElement(InterviewCandidateTable, {
        result: { items, page: { page: 0, size: 12, totalElements: 4, totalPages: 1 } } as never,
        isLoading: false,
        hasRecruitmentId: true,
      }),
    );
    /** 표에 표시된 순서대로 읽은 이름입니다. */
    const names = () =>
      [...container.querySelectorAll("tbody tr")].map(
        (row) => /미예약|첫째|둘째|셋째/.exec(row.textContent ?? "")?.[0],
      );
    /** 면접 시각 열의 정렬 버튼입니다. */
    const sortButton = [...container.querySelectorAll<HTMLButtonElement>("th button")].find(
      (button) => button.textContent?.includes("면접"),
    )!;

    await act(async () => sortButton.click());
    expect(names()).toEqual(["첫째", "둘째", "셋째", "미예약"]);
    await act(async () => sortButton.click());
    expect(names()).toEqual(["셋째", "둘째", "첫째", "미예약"]);
  });
});
