// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import HomeSection from "./HomeSection";
import MaterialSection from "./MaterialSection";
import type { CommonSpacePartId } from "../types";

/** 화면이 실제로 보내는 요청을 세고 실패를 주입하기 위한 HTTP 경계 대역입니다. */
const { get, remove } = vi.hoisted(() => ({ get: vi.fn(), remove: vi.fn() }));

vi.mock("@/lib/axios", () => ({
  apiClient: { get, delete: remove },
  getAccessToken: () => null,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/image", () => ({ default: () => null }));

/** 목록 요청에서 영역과 파트를 구분하는 데 사용하는 쿼리입니다. */
type RequestConfig = {
  params?: { category?: string; part?: string; track?: string };
};

/** 고정 공지와 전체 공지가 함께 사용하는 확정 오류 문구입니다. */
const NOTICE_ERROR = "공지사항을 불러오지 못했습니다.";
/** 세션 자료 영역의 확정 오류 문구입니다. */
const MATERIAL_ERROR = "세션 자료를 불러오지 못했습니다.";
/** 과제 영역의 확정 오류 문구입니다. */
const ASSIGNMENT_ERROR = "과제 목록을 불러오지 못했습니다.";

/** 요청 종류별 응답입니다. 테스트마다 필요한 항목만 바꿔 특정 영역의 실패를 재현합니다. */
let handlers: Record<
  "pinned" | "notices" | "materials" | "projects",
  (config: RequestConfig) => unknown
> & { detail: (id: number) => unknown; submission: () => unknown };
let container: HTMLDivElement;
let root: Root;

/** 목록 API의 자료·공지 항목을 만듭니다. id가 클수록 최신입니다. */
function summary(id: number, title: string, pinned = false) {
  return {
    noticeId: id,
    title,
    pinned,
    category: "NOTICE",
    part: "ETC",
    createdAt: new Date(Date.UTC(2026, 0, id)).toISOString(),
    fileCount: 0,
  };
}

/** 과제 목록 API의 항목을 만듭니다. */
function project(id: number, title: string) {
  return {
    id,
    title,
    description: "",
    startDate: "2026-01-01T00:00:00",
    deadline: "2099-01-01T00:00:00",
    status: "ACTIVE",
  };
}

/** 공지와 세션 자료가 함께 사용하는 목록 API 응답을 만듭니다. */
function list(items: ReturnType<typeof summary>[]) {
  return { noticeList: items, totalPages: 1, totalElements: items.length };
}

/** 외부에서 완료 시점을 정하는 응답입니다. */
function deferred() {
  let resolve!: (value: unknown) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** 서버 오류로 거부되는 응답입니다. */
const fail = () => Promise.reject(new Error("500"));

/** 대기 중인 요청과 그에 따른 상태 갱신을 모두 반영합니다. */
async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/** 홈을 렌더링합니다. 다시 호출하면 같은 화면에서 파트를 전환합니다. */
async function renderHome(partId: CommonSpacePartId = "all") {
  await act(async () => root.render(createElement(HomeSection, { partId })));
  await flush();
}

/** 현재 화면에 표시된 전체 문구입니다. */
function text() {
  return container.textContent ?? "";
}

/** 실패한 영역에만 있어야 하는 다시 시도 버튼 목록입니다. */
function retryButtons() {
  return [...container.querySelectorAll("button")].filter(
    (button) => button.textContent === "다시 시도",
  );
}

/** 과제 카드의 제출 취소 버튼 목록입니다. */
function cancelButtons() {
  return [...container.querySelectorAll("button")].filter(
    (button) => button.textContent === "제출 취소하기",
  );
}

/** 상세를 요청한 자료 식별자를 요청 순서대로 반환합니다. */
function detailRequestIds() {
  return get.mock.calls
    .map(([url]) => /^\/notice\/(\d+)$/.exec(url as string)?.[1])
    .filter((id) => id !== undefined)
    .map(Number);
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  handlers = {
    pinned: () => list([summary(50, "고정 공지", true), summary(1, "일반 공지")]),
    notices: () => list([summary(50, "고정 공지", true), summary(1, "일반 공지")]),
    // 서버 순서가 최신순이 아니어도 최신 4건을 골라야 합니다.
    materials: () =>
      list(Array.from({ length: 20 }, (_, index) => summary(index + 1, `자료${index + 1}번`))),
    projects: () => [project(7, "과제 하나")],
    submission: () => ({ submitted: false }),
    detail: (id) => ({
      notice: { ...summary(id, `자료${id}번`), noticePart: "ETC", content: `본문${id}` },
      files: [],
      comments: [],
    }),
  };
  get.mockImplementation(async (url: string, config: RequestConfig = {}) => {
    const detailId = /^\/notice\/(\d+)$/.exec(url)?.[1];
    if (detailId) return { data: await handlers.detail(Number(detailId)) };
    if (url === "/projects") return { data: await handlers.projects(config) };
    if (url === "/notice") {
      const { category, part } = config.params ?? {};
      if (category === "SESSION_DATA") return { data: await handlers.materials(config) };
      return { data: await (part ? handlers.notices : handlers.pinned)(config) };
    }
    return { data: await handlers.submission() };
  });
  remove.mockResolvedValue({ data: { message: "ok" } });
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  get.mockReset();
  remove.mockReset();
  vi.unstubAllGlobals();
});

describe("공통공간 홈", () => {
  it("최신 자료 4건을 상세 요청 없이 표시한다", async () => {
    await renderHome();

    const titles = [...container.querySelectorAll("img")].map((image) => image.alt);
    expect(titles).toEqual([20, 19, 18, 17].map((id) => `자료${id}번 썸네일`));
    expect(detailRequestIds()).toEqual([]);
  });

  it("고정 공지만 있으면 전체 공지 영역에 빈 상태를 안내한다", async () => {
    handlers.notices = () => list([summary(50, "고정 공지", true)]);
    await renderHome();

    expect(text().split("고정 공지")).toHaveLength(2);
    expect(text()).toContain("등록된 공통 공간 공지가 없습니다.");
    expect(retryButtons()).toHaveLength(0);
  });

  it("전체 공지가 로딩 중이어도 고정 공지 오류를 표시하고, 전체 공지도 실패하면 한 번만 안내한다", async () => {
    const pendingNotices = deferred();
    handlers.pinned = fail;
    handlers.notices = () => pendingNotices.promise;
    await renderHome();

    expect(text()).toContain("전체 공지를 불러오는 중입니다.");
    expect(text().split(NOTICE_ERROR)).toHaveLength(2);
    expect(retryButtons()).toHaveLength(1);

    await act(async () => pendingNotices.reject(new Error("500")));
    await flush();
    expect(text()).not.toContain("전체 공지를 불러오는 중입니다.");
    expect(text().split(NOTICE_ERROR)).toHaveLength(2);
    expect(retryButtons()).toHaveLength(1);
  });

  it.each([
    ["notices", NOTICE_ERROR, "일반 공지"],
    ["materials", MATERIAL_ERROR, "자료20번"],
    ["projects", ASSIGNMENT_ERROR, "과제 하나"],
  ] as const)("%s 조회 실패는 해당 영역에만 표시하고 그 영역만 재조회한다", async (key, message, title) => {
    const respond = handlers[key];
    handlers[key] = fail;
    await renderHome();

    const others = ["일반 공지", "자료20번", "과제 하나"].filter((item) => item !== title);
    others.forEach((item) => expect(text()).toContain(item));
    expect(text()).toContain(message);
    expect(text()).not.toContain(title);
    expect(retryButtons()).toHaveLength(1);

    handlers[key] = respond;
    get.mockClear();
    await act(async () => retryButtons()[0].click());
    await flush();

    expect(text()).toContain(title);
    expect(text()).not.toContain(message);
    const listRequests = get.mock.calls.filter(([url]) => url === "/notice" || url === "/projects");
    expect(listRequests).toHaveLength(1);
  });

  it("고정 공지만 실패하면 전체 공지를 유지하고 고정 공지만 재조회한다", async () => {
    const respond = handlers.pinned;
    handlers.pinned = fail;
    await renderHome();

    expect(text()).toContain("일반 공지");
    expect(text()).toContain("고정 공지");
    expect(text()).toContain(NOTICE_ERROR);

    handlers.pinned = respond;
    await act(async () => retryButtons()[0].click());
    await flush();
    expect(text()).not.toContain(NOTICE_ERROR);
    expect(text().split("고정 공지")).toHaveLength(2);
  });

  it("공지 두 요청이 모두 실패하면 문구를 한 번만 표시하고 함께 재조회한다", async () => {
    const { pinned, notices } = handlers;
    handlers.pinned = fail;
    handlers.notices = fail;
    await renderHome();
    expect(text().split(NOTICE_ERROR)).toHaveLength(2);

    Object.assign(handlers, { pinned, notices });
    await act(async () => retryButtons()[0].click());
    await flush();
    expect(text()).toContain("고정 공지");
    expect(text()).toContain("일반 공지");
  });

  it("느린 영역이 다른 영역의 표시를 막지 않고, 빈 목록은 오류와 구분한다", async () => {
    handlers.projects = () => new Promise(() => {});
    handlers.materials = () => list([]);
    await renderHome();

    expect(text()).toContain("일반 공지");
    expect(text()).toContain("과제 목록을 불러오는 중입니다.");
    expect(text()).toContain("등록된 공통 공간 세션 자료가 없습니다.");
    expect(retryButtons()).toHaveLength(0);
  });

  it("파트를 전환하면 새 응답이 오기 전에도 이전 파트의 목록을 표시하지 않는다", async () => {
    await renderHome("all");
    handlers.projects = () => new Promise(() => {});
    await renderHome("front-end");

    expect(text()).not.toContain("과제 하나");
    expect(text()).toContain("과제 목록을 불러오는 중입니다.");
  });

  it("파트 전환 뒤 도착한 이전 파트의 응답을 무시한다", async () => {
    const previous = deferred();
    const respond = handlers.projects;
    handlers.projects = ({ params }) =>
      params?.track === "COMMON" ? previous.promise : respond({});
    await renderHome("all");
    await renderHome("front-end");
    expect(text()).toContain("과제 하나");

    await act(async () => previous.reject(new Error("500")));
    await flush();
    expect(text()).toContain("과제 하나");
    expect(text()).not.toContain(ASSIGNMENT_ERROR);
  });

  it("제출 취소 뒤 과제 재조회가 실패하면 취소 완료와 재조회 실패를 구분해 안내한다", async () => {
    const alert = vi.fn();
    vi.stubGlobal("confirm", () => true);
    vi.stubGlobal("alert", alert);
    handlers.submission = () => ({ submitted: true, status: "PENDING" });
    await renderHome();

    handlers.projects = fail;
    get.mockClear();
    await act(async () => cancelButtons()[0].click());
    await flush();

    expect(remove).toHaveBeenCalledTimes(1);
    expect(alert).not.toHaveBeenCalled();
    expect(text()).toContain(
      "과제 제출 취소는 완료되었으나 최신 정보를 불러오지 못했습니다. 새로고침하거나 다시 시도해 주세요.",
    );
    expect(text()).toContain("과제 하나");
    expect(text()).toContain("일반 공지");
    expect(get.mock.calls.map(([url]) => url)).toEqual(["/projects"]);
  });

  it("먼저 시작한 재조회가 나중에 끝나도 최신 과제 목록을 덮어쓰지 않는다", async () => {
    vi.stubGlobal("confirm", () => true);
    handlers.submission = () => ({ submitted: true, status: "PENDING" });
    handlers.projects = () => [project(7, "과제 하나"), project(8, "과제 둘")];
    await renderHome();

    const older = deferred();
    handlers.projects = () => older.promise;
    await act(async () => cancelButtons()[0].click());
    handlers.projects = () => [project(9, "최신 과제")];
    await act(async () => cancelButtons().at(-1)?.click());
    await flush();
    expect(text()).toContain("최신 과제");

    await act(async () => older.resolve([project(7, "과제 하나")]));
    await flush();
    expect(text()).toContain("최신 과제");
    expect(text()).not.toContain("과제 하나");
  });
});

describe("세션 자료 목록", () => {
  it("상세 1건이 실패하면 해당 자료의 요약만 생략한다", async () => {
    const respond = handlers.detail;
    handlers.materials = () => list([4, 3, 2, 1].map((id) => summary(id, `자료${id}번`)));
    handlers.detail = (id) => (id === 3 ? fail() : respond(id));
    await act(async () => root.render(createElement(MaterialSection, { partId: "all" })));
    await flush();

    expect(detailRequestIds()).toEqual([4, 3, 2, 1]);
    [4, 3, 2, 1].forEach((id) => expect(text()).toContain(`자료${id}번`));
    [4, 2, 1].forEach((id) => expect(text()).toContain(`본문${id}`));
    expect(text()).not.toContain("본문3");
    expect(text()).not.toContain(MATERIAL_ERROR);
  });
});
