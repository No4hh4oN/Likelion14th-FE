// @vitest-environment jsdom
import { act, createElement, type ReactElement } from "react";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import LoginPage from "./auth/LoginPage";
import AssignmentSubmitDialog from "./commonSpace/components/AssignmentSubmitDialog";
import FaqHeroSection from "./faq/sections/HeroSection";
import GallerySection from "./home/sections/GallerySection";
import MyPage from "./mypage/MyPage";
import EditSection from "./mypage/sections/EditSection";
import MyActivityTab from "./mypage/sections/MyActivityTab";
import MyAssignmentsTab from "./mypage/sections/MyAssignmentsTab";
import MyAttendanceTab from "./mypage/sections/MyAttendanceTab";
import MyCalendarSection from "./mypage/sections/MyCalendarSection";
import type { MyPageUser } from "./mypage/types";

/** 화면이 보내는 요청과 로그인 토큰, 화면 이동을 기록하는 대역입니다. */
const { get, session, router } = vi.hoisted(() => ({
  get: vi.fn(),
  session: { token: "token" as string | null },
  router: { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() },
}));

vi.mock("@/lib/axios", () => ({
  UPLOAD_TIMEOUT_MS: 120_000,
  apiClient: { get, post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  getAccessToken: () => session.token,
  setAccessToken: vi.fn(),
  clearAccessToken: vi.fn(),
  getSessionKey: () => null,
  subscribeAuthChange: () => () => {},
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

/** 아이디 기억하기가 사용하는 저장소 키입니다. */
const REMEMBER_KEY = "rememberLoginId";

/** GET 경로별 응답입니다. 없는 경로는 실패로 처리합니다. */
let responses: Record<string, (params?: Record<string, unknown>) => unknown>;
/** 화면을 렌더링하는 문서 안의 요소입니다. */
let container: HTMLDivElement;
/** container에 연결한 React 루트입니다. */
let root: Root;

/** Node 버전에 따라 내장 localStorage가 jsdom 저장소를 가리므로 테스트용 메모리 저장소로 대체합니다. */
function createMemoryStorage() {
  /** 저장한 값입니다. */
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
}

/** 대기 중인 요청과 상태 갱신을 모두 반영합니다. */
async function flush() {
  for (let count = 0; count < 3; count += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

/** 화면을 렌더링하고 완료된 응답을 반영합니다. */
async function render(element: ReactElement | null) {
  await act(async () => root.render(element));
  await flush();
}

/** 포털을 포함해 현재 문서에 표시된 전체 문구입니다. */
const text = () => document.body.textContent ?? "";

/** 문구가 일치하는 버튼을 찾습니다. */
const findButton = (label: string) =>
  [...document.querySelectorAll("button")].find((item) => item.textContent?.trim() === label);

/** 문구가 일치하는 첫 버튼을 누르고 결과를 반영합니다. */
async function click(label: string) {
  expect(findButton(label), label).toBeDefined();
  await act(async () => findButton(label)!.click());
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

/** 필요한 값만 바꾼 마이페이지 사용자를 만듭니다. */
const createUser = (values: Partial<MyPageUser> = {}): MyPageUser => ({
  name: "사자",
  major: "",
  generation: "",
  role: "아기사자",
  track: null,
  profileImageUrl: null,
  ...values,
});

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("localStorage", createMemoryStorage());
  session.token = "token";
  responses = {};
  get.mockImplementation(async (url: string, config?: { params?: Record<string, unknown> }) => {
    if (!(url in responses)) throw new Error(`응답 없음: ${url}`);
    return { data: await responses[url](config?.params) };
  });
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  window.history.replaceState(null, "", "/");
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("로그인 아이디 기억하기", () => {
  /** 아이디 입력란입니다. */
  const idInput = () => container.querySelector<HTMLInputElement>("input[type=text]")!;
  /** 기억하기 체크박스입니다. */
  const checkbox = () => container.querySelector<HTMLInputElement>("input[type=checkbox]")!;

  it("서버에서 만든 화면을 이어받아도 저장된 아이디를 잃지 않고 채운다", async () => {
    localStorage.setItem(REMEMBER_KEY, "lion");
    await act(async () => root.unmount());
    container.innerHTML = renderToString(createElement(LoginPage));
    expect(idInput().value).toBe("");
    /** hydration 불일치 등 복구된 오류입니다. */
    const onRecoverableError = vi.fn();
    await act(async () => {
      root = hydrateRoot(container, createElement(LoginPage), { onRecoverableError });
    });

    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(idInput().value).toBe("lion");
    expect(checkbox().checked).toBe(true);
    expect(localStorage.getItem(REMEMBER_KEY)).toBe("lion");
  });

  it("체크한 동안 입력한 아이디만 저장하고, 체크를 풀면 입력값은 남기고 저장값만 지운다", async () => {
    await render(createElement(LoginPage));
    expect(checkbox().checked).toBe(false);
    await change(idInput(), "li");
    expect(localStorage.getItem(REMEMBER_KEY)).toBeNull();

    await act(async () => checkbox().click());
    expect(localStorage.getItem(REMEMBER_KEY)).toBe("li");
    await change(idInput(), "lion");
    expect(localStorage.getItem(REMEMBER_KEY)).toBe("lion");

    await act(async () => checkbox().click());
    expect(localStorage.getItem(REMEMBER_KEY)).toBeNull();
    expect(idInput().value).toBe("lion");
    await change(idInput(), "");
    expect(idInput().value).toBe("");
  });

  it("저장된 아이디를 지우거나 체크를 풀어도 이전 값으로 되돌아가지 않는다", async () => {
    localStorage.setItem(REMEMBER_KEY, "lion");
    await render(createElement(LoginPage));
    await change(idInput(), "");
    expect(idInput().value).toBe("");
    expect(checkbox().checked).toBe(true);

    await change(idInput(), "bear");
    await act(async () => checkbox().click());
    expect(checkbox().checked).toBe(false);
    expect(idInput().value).toBe("bear");
  });
});

describe("마이페이지 진입", () => {
  it("로그인하지 않았으면 조회하지 않고 화면을 비운 채 복귀 경로와 함께 이동한다", async () => {
    session.token = null;
    window.history.replaceState(null, "", "/mypage");
    await render(createElement(MyPage));
    expect(container.innerHTML).toBe("");
    expect(get).not.toHaveBeenCalled();
    expect(router.replace.mock.calls).toEqual([["/auth?next=%2Fmypage"]]);
  });

  it("조회 중에는 안내를 표시하고, 조회에 실패하면 화면을 비우고 로그인으로 보낸다", async () => {
    /** 회원 정보 조회를 실패시키는 함수입니다. */
    let fail!: (reason: Error) => void;
    responses["/users/me"] = () => new Promise((_, reject) => (fail = reject));
    await render(createElement(MyPage));
    expect(text()).toContain("내 정보를 불러오는 중입니다.");
    fail(new Error("장애"));
    await flush();
    expect(container.innerHTML).toBe("");
    expect(router.replace).toHaveBeenCalledWith("/auth");
  });
});

describe("마이페이지 목록 페이지", () => {
  it("내가 쓴 글을 여섯 개씩 나누고 페이지 이동과 경계 버튼 비활성화를 유지한다", async () => {
    /** 내가 쓴 질문 13건입니다. */
    const questions = Array.from({ length: 13 }, (_, index) => ({
      qnaId: index + 1,
      title: `질문 ${index + 1}번`,
      createdAt: `2027-03-${String(28 - index).padStart(2, "0")}T00:00:00`,
    }));
    responses["/community/qna"] = () => ({ qnaList: questions });
    questions.forEach(({ qnaId }) => {
      responses[`/community/qna/${qnaId}`] = () => ({
        qna: { qnaId },
        author: { name: "사자" },
        files: [],
        answers: [],
      });
    });
    await render(createElement(MyActivityTab, { user: createUser() }));
    /** 현재 페이지에 표시된 글 제목입니다. */
    const titles = () => text().match(/질문 \d+번/g);

    expect(titles()).toHaveLength(6);
    expect(findButton("이전")!.disabled).toBe(true);
    await click("3");
    expect(titles()).toEqual(["질문 13번"]);
    expect(findButton("다음")!.disabled).toBe(true);
    await click("이전");
    expect(titles()?.[0]).toBe("질문 7번");
    await click("다음");
    expect(titles()).toEqual(["질문 13번"]);
  });

  it("지난 과제가 줄어 현재 페이지가 없어지면 마지막 페이지로 옮기고, 화면이 갱신돼도 표를 다시 만들지 않는다", async () => {
    /** 지정한 수만큼 지난 과제를 만듭니다. */
    const createProjects = (length: number) =>
      Array.from({ length }, (_, index) => ({
        id: index + 1,
        title: `지난 과제 ${index + 1}번`,
        description: "",
        track: null,
        startDate: "2020-01-01T00:00:00",
        deadline: `2020-02-${String(28 - index).padStart(2, "0")}T00:00:00`,
        status: "ACTIVE",
      }));
    responses["/projects"] = () => createProjects(13);
    await render(createElement(MyAssignmentsTab, { user: createUser() }));
    /** 현재 페이지에 표시된 과제 제목입니다. */
    const titles = () => text().match(/지난 과제 \d+번/g);

    await click("3");
    expect(titles()).toEqual(["지난 과제 13번"]);
    expect(findButton("다음")!.disabled).toBe(true);

    responses["/projects"] = () => createProjects(7);
    await click("다시 시도");
    expect(titles()).toEqual(["지난 과제 7번"]);
    expect(findButton("2")!.className).toContain("bg-main-1");

    // 과제가 다시 늘어도 사용자가 보고 있던 2페이지에서 3페이지로 튀지 않아야 합니다.
    responses["/projects"] = () => createProjects(13);
    await click("다시 시도");
    expect(titles()).toHaveLength(6);
    expect(findButton("2")!.className).toContain("bg-main-1");
    expect(findButton("3")!.className).not.toContain("bg-main-1");
    await click("이전");
    expect(titles()).toHaveLength(6);

    /** 다시 조회하기 전의 과제명 버튼입니다. 새로 만들어지면 키보드 초점을 잃습니다. */
    const titleButton = findButton("지난 과제 1번");
    titleButton!.focus();
    await click("다시 시도");
    expect(findButton("지난 과제 1번")).toBe(titleButton);
    expect(document.activeElement).toBe(titleButton);

    await click("지난 과제 1번");
    expect(router.push).toHaveBeenCalledTimes(1);
  });
});

describe("마이페이지 출결 탭", () => {
  it("아기사자가 아니면 조회하지 않고 안내하며, 아기사자가 되면 조회한다", async () => {
    responses["/attendance/me"] = () => [{ date: "2027-03-02", status: "PRESENT" }];
    responses["/attendance/me/date"] = (params) => ({
      date: params?.date,
      recorded: true,
      status: "LATE",
    });
    await render(createElement(MyAttendanceTab, { user: createUser({ role: "게스트" }) }));
    expect(text()).toBe("출결내역은 아기사자 계정에서만 확인할 수 있습니다.");
    expect(get).not.toHaveBeenCalled();

    await render(createElement(MyAttendanceTab, { user: createUser() }));
    expect(text()).toContain("총 1회");
    expect(text()).toContain("지각");
    expect(text()).not.toContain("중입니다.");

    await click("2027.03.02출석");
    expect(get).toHaveBeenLastCalledWith("/attendance/me/date", { params: { date: "2027-03-02" } });
    expect(get.mock.calls.filter(([url]) => url === "/attendance/me")).toHaveLength(1);
  });
});

describe("마이페이지 달력", () => {
  it("운영진이 고른 트랙은 같은 사용자에게 유지하고, 역할이나 트랙이 바뀌면 기본값으로 되돌린다", async () => {
    responses["/calendar"] = () => ({ events: [] });
    responses["/projects"] = () => [];
    /** 마지막 일정 조회에 사용한 트랙입니다. */
    const lastTrack = () =>
      get.mock.calls.findLast(([url]) => url === "/calendar")![1].params.track;
    await render(createElement(MyCalendarSection, { user: createUser({ role: "운영진" }) }));
    expect(lastTrack()).toBeUndefined();

    await change(container.querySelector("select")!, "BACKEND");
    expect(lastTrack()).toBe("BACKEND");
    await render(
      createElement(MyCalendarSection, {
        user: createUser({ role: "운영진", profileImageUrl: "/new.png" }),
      }),
    );
    expect(container.querySelector("select")!.value).toBe("BACKEND");

    await render(createElement(MyCalendarSection, { user: createUser({ track: "FRONTEND" }) }));
    expect(lastTrack()).toBe("FRONTEND");
    await render(createElement(MyCalendarSection, { user: createUser({ role: "운영진" }) }));
    expect(container.querySelector("select")!.value).toBe("ALL");
  });
});

describe("과제 제출 팝업 초기화", () => {
  it("다시 열거나 서버의 제출 내용이 바뀌면 작성 내용을 초기화하고, 단순 재렌더링에서는 유지한다", async () => {
    /** 기존 제출 파일입니다. 참조가 바뀌면 서버 값이 바뀐 것으로 봅니다. */
    const initialFiles = [{ name: "old.pdf", url: "/old.pdf" }];
    const onClose = vi.fn();
    /** 바꿀 값만 지정해 팝업을 렌더링합니다. */
    const show = (props: object) =>
      render(
        createElement(AssignmentSubmitDialog, {
          isOpen: true,
          onClose,
          initialContent: "기존 내용",
          initialFiles,
          ...props,
        } as never),
      );
    /** 제출 본문 입력란입니다. */
    const content = () => document.querySelector("textarea")!;

    await show({});
    expect(content().value).toBe("기존 내용");
    await change(content(), "작성 중");
    await click("삭제");
    await show({ submitButtonLabel: "수정 제출" });
    expect(content().value).toBe("작성 중");
    expect(text()).not.toContain("old.pdf");

    await show({ isOpen: false });
    expect(document.querySelector("[role=dialog]")).toBeNull();
    await show({});
    expect(content().value).toBe("기존 내용");
    expect(text()).toContain("old.pdf");

    await change(content(), "작성 중");
    await show({ initialContent: "서버에서 바뀐 내용" });
    expect(content().value).toBe("서버에서 바뀐 내용");
    await show({ initialContent: "서버에서 바뀐 내용", initialFiles: [{ name: "new.pdf" }] });
    expect(text()).toContain("new.pdf");
    expect(text()).not.toContain("old.pdf");
  });
});

describe("이미지 렌더링", () => {
  /** 최적화 주소에서도 원본 경로를 읽습니다. */
  const sourceOf = (image: HTMLImageElement) => {
    const src = image.getAttribute("src")!;
    return new URLSearchParams(src.split("?")[1] ?? "").get("url") ?? src;
  };

  it.each([
    ["CDN", "https://cdn.syu-likelion.org/profile.png?v=1"],
    ["허용 목록에 없는 외부 호스트", "http://images.example.com/profile.png"],
    ["data URL", "data:image/png;base64,iVBORw0KGgo="],
    ["blob URL", "blob:http://localhost/1b2c"],
    ["같은 출처 경로", "/uploads/profile.png"],
  ])("프로필 미리보기는 %s를 원본 주소 그대로 표시한다", async (_, url) => {
    responses["/users/me"] = () => ({
      sso: {},
      homepage: { profileImage: { url } },
      roles: [],
    });
    await render(createElement(EditSection, { user: createUser(), onBack: vi.fn() } as never));
    const image = container.querySelector<HTMLImageElement>('img[alt="프로필 미리보기"]')!;

    expect(image.getAttribute("src")).toBe(url);
    expect(image.hasAttribute("srcset")).toBe(false);
    expect(image.getAttribute("loading")).not.toBe("lazy");
    expect(image.className).toContain("object-cover");
  });

  it("FAQ 상단은 모바일과 데스크톱 사자를 네 개씩 즉시 불러온다", async () => {
    await render(createElement(FaqHeroSection, { recruitmentStatus: { kind: "loading" } } as never));
    const images = [...container.querySelectorAll("img")];

    expect(images.map((image) => image.alt)).toEqual(["#", "#", "#", "#", "", "", "", ""]);
    expect(images.map(sourceOf)).toEqual(
      [...Array(2)].flatMap(() =>
        ["back", "design", "ai", "front"].map((part) => `/images/lions/head-${part}.webp`),
      ),
    );
    images.forEach((image) => {
      expect(image.className).toBe("h-full w-full object-contain");
      expect(image.getAttribute("loading")).not.toBe("lazy");
    });
  });

  it("홈 활동 카드는 네 활동 사진을 카드 안에 채워 표시한다", async () => {
    await render(createElement(GallerySection));
    const images = [...container.querySelectorAll<HTMLImageElement>("img.object-cover")];

    expect(images.map((image) => [image.alt, sourceOf(image)])).toEqual([
      ["정기세션", "/images/home/act-1.jpg"],
      ["아이디어톤", "/images/home/act-2.png"],
      ["중앙해커톤", "/images/home/act-3.jpg"],
      ["연합해커톤", "/images/home/act-4.jpg"],
    ]);
    images.forEach((image) => {
      expect(image.className).toContain("object-[50%_100%]");
      expect(image.className).toContain("group-hover:scale-110");
      expect(image.getAttribute("loading")).not.toBe("lazy");
    });
  });
});
