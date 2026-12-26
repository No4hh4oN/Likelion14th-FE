// @vitest-environment jsdom
import { act, createElement, useRef, useState, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { focused, getTabbableElements, press, tabTo } from "@/components/common/keyboardTestUtils";
import { useDialogFocus } from "@/components/common/useDialogFocus";
import AssignmentDetailSection from "./AssignmentDetailSection";
import AssignmentSection from "./AssignmentSection";
import QnaWriteSection from "./QnaWriteSection";

/** 화면이 보내는 요청을 기록하는 HTTP 경계와 라우터 대역입니다. */
const { request, push } = vi.hoisted(() => ({ request: vi.fn(), push: vi.fn() }));

vi.mock("@/lib/axios", () => ({
  UPLOAD_TIMEOUT_MS: 120_000,
  getAccessToken: () => null,
  apiClient: {
    get: (url: string) => request("GET", url),
    post: (url: string, body: unknown) => request("POST", url, body),
    put: (url: string, body: unknown) => request("PUT", url, body),
    delete: (url: string) => request("DELETE", url),
  },
}));
/** 렌더링마다 바뀌지 않는 라우터입니다. */
const router = { push };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("next/image", () => ({ default: () => null }));

/** 제출 자체가 실패했을 때의 확정 문구입니다. */
const SUBMIT_ERROR = "과제 제출에 실패했습니다. 다시 시도해 주세요.";

/** `메서드 경로`별 응답입니다. */
let handlers: Record<string, () => unknown>;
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

/**
 * 화면을 렌더링하고 첫 조회까지 반영합니다.
 *
 * @param element 렌더링할 화면
 */
async function render(element: ReactElement) {
  await act(async () => root.render(element));
  await flush();
}

/** 외부에서 완료 시점을 정하는 응답입니다. 제출 요청이 진행 중인 화면을 재현합니다. */
function deferred() {
  let resolve!: (value: unknown) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** 열려 있는 제출 팝업입니다. */
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
/** 제출 팝업의 본문 입력창입니다. */
const textarea = () => dialog()!.querySelector("textarea")!;
/** 문구가 일치하는 요소인지 확인하는 조건을 만듭니다. */
const hasText = (label: string) => (element: HTMLElement) => element.textContent === label;
/** 과제 7번에 보낸 제출 요청 수입니다. */
const submitCount = () =>
  request.mock.calls.filter(([method, url]) => method === "POST" && url === "/projects/7/submit").length;

/**
 * 초점이 있는 입력창에 값을 입력합니다.
 *
 * @param value 입력할 값
 */
async function typeInFocused(value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(focused()), "value")!.set!.call(focused(), value);
    focused().dispatchEvent(new Event("input", { bubbles: true }));
  });
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  /** 목록과 상세 API에 공통인 과제 필드입니다. */
  const project = { title: "과제 하나", description: "설명", startDate: "2026-01-01T00:00:00", status: "ACTIVE" };
  handlers = {
    "GET /projects": () => [{ ...project, id: 7, deadline: "2099-01-01T00:00:00" }],
    "GET /projects/7": () => ({ ...project, projectId: 7, endDate: "2099-01-01T00:00:00", files: [] }),
    "GET /projects/7/submit": () => ({ submitted: false }),
    "POST /projects/7/submit": () => "ok",
    "GET /notice": () => ({ noticeList: [], totalPages: 1, totalElements: 0 }),
    "GET /users/me": () => ({ homepage: { name: "사자", department: "컴공", studentNo: "2020" }, roles: [] }),
    "POST /community/qna": () => ({ result: "ok", qnaId: 5, status: "ACTIVE", createdAt: "" }),
  };
  request.mockImplementation(async (method: string, url: string) => {
    const handler = handlers[`${method} ${url}`];
    if (!handler) throw new Error(`준비하지 않은 요청: ${method} ${url}`);
    return { data: await handler() };
  });
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  request.mockReset();
  push.mockReset();
  vi.unstubAllGlobals();
});

describe("과제 제출 팝업", () => {
  /** 카드 전체가 상세로 이동하는 목록과, 이동하지 않는 상세 화면입니다. */
  const screens = [
    ["목록", () => createElement(AssignmentSection, { partId: "all" })],
    ["상세", () => createElement(AssignmentDetailSection, { partId: "all", assignmentId: 7 })],
  ] as const;

  /** 키보드만으로 제출 팝업을 열고 본문을 작성한 뒤 제출 버튼에 초점을 둡니다. */
  async function writeWithKeyboard() {
    await tabTo(hasText("과제 제출하기"));
    await press("Enter");
    await tabTo((element) => element.tagName === "TEXTAREA");
    await typeInFocused("제출 본문");
    await tabTo(hasText("제출"));
  }

  it.each(screens)("%s: Tab과 Enter만으로 팝업을 열어 제출하고, 사라진 버튼 대신 카드로 초점을 옮긴다", async (_, element) => {
    await render(element());
    // hover용으로 겹쳐 두던 버튼 없이 항상 보이는 버튼 하나만 있어야 합니다.
    expect([...document.querySelectorAll<HTMLElement>("button")].filter(hasText("과제 제출하기"))).toHaveLength(1);

    await writeWithKeyboard();
    handlers["GET /projects/7/submit"] = () => ({ submitted: true, status: "PENDING" });
    await press("Enter");
    await flush();

    expect(submitCount()).toBe(1);
    expect(dialog()).toBeNull();
    expect(document.body.textContent).toContain("제출함");
    expect(push).not.toHaveBeenCalled();
    expect(focused().tagName).toBe("LI");
  });

  it("열리면 초점을 안에서 순환시키고 Escape·취소로 닫으면 제출 버튼으로 되돌린다", async () => {
    await render(screens[0][1]());
    await tabTo(hasText("과제 제출하기"));
    const trigger = focused();
    await press("Enter");

    expect(dialog()?.getAttribute("aria-modal")).toBe("true");
    expect(document.getElementById(dialog()!.getAttribute("aria-labelledby")!)?.textContent).toBe("과제 제출");
    expect(focused().getAttribute("aria-label")).toBe("닫기");
    await press("Tab", { shiftKey: true });
    // 본문과 파일이 없으면 제출 버튼은 비활성화되어 취소가 마지막입니다.
    expect(focused().textContent).toBe("취소");
    await press("Tab");
    expect(focused().getAttribute("aria-label")).toBe("닫기");

    // 한글 조합을 취소하는 Escape는 팝업을 닫지 않아야 합니다.
    await press("Escape", { isComposing: true });
    expect(dialog()).not.toBeNull();
    await press("Escape");
    expect(dialog()).toBeNull();
    expect(focused()).toBe(trigger);

    await press("Enter");
    await tabTo(hasText("취소"));
    await press("Enter");
    expect(dialog()).toBeNull();
    expect(focused()).toBe(trigger);
    expect(push).not.toHaveBeenCalled();
  });

  it("제출 중에는 Escape·배경·버튼으로 닫히지 않고 중복 요청이나 입력 유실이 없으며, 실패하면 이어서 다시 제출할 수 있다", async () => {
    const pending = deferred();
    handlers["POST /projects/7/submit"] = () => pending.promise;
    await render(screens[0][1]());
    await writeWithKeyboard();
    await press("Enter");
    expect(submitCount()).toBe(1);
    expect(dialog()!.contains(focused())).toBe(true);

    await press("Escape");
    await act(async () => dialog()!.parentElement!.click());
    await act(async () => dialog()!.querySelector<HTMLButtonElement>('[aria-label="닫기"]')!.click());
    for (const button of dialog()!.querySelectorAll("button")) await act(async () => button.click());
    await press("Enter");
    // 비활성화된 버튼 때문에 초점이 문서로 빠져도 Escape를 막고 Tab은 팝업으로 돌아와야 합니다.
    await act(async () => focused().blur());
    await press("Escape");
    await press("Tab");

    expect(dialog()!.contains(focused())).toBe(true);
    expect(submitCount()).toBe(1);
    expect(textarea().value).toBe("제출 본문");
    expect(textarea().readOnly).toBe(true);

    await act(async () => pending.reject(new Error("서버 오류")));
    await flush();
    expect(dialog()?.textContent).toContain(SUBMIT_ERROR);
    expect(textarea().value).toBe("제출 본문");
    expect(textarea().readOnly).toBe(false);

    handlers["POST /projects/7/submit"] = () => "ok";
    await tabTo(hasText("제출"));
    await press("Enter");
    await flush();
    expect(submitCount()).toBe(2);
    expect(dialog()).toBeNull();
  });

  it.each([
    ["초점을 옮기지 않으면 제출 버튼으로 돌아온다", () => {}, "제출"],
    ["초점이 문서로 빠지면 제출 버튼으로 돌아온다", () => focused().blur(), "제출"],
    ["본문으로 옮긴 초점은 그대로 둔다", () => textarea().focus(), "제출 본문"],
  ])("제출에 실패했을 때 %s", async (_, moveFocus, expected) => {
    const pending = deferred();
    handlers["POST /projects/7/submit"] = () => pending.promise;
    await render(screens[0][1]());
    await writeWithKeyboard();
    await press("Enter");
    await act(async () => moveFocus());
    await act(async () => pending.reject(new Error("서버 오류")));
    await flush();
    expect(focused().textContent).toBe(expected);
  });

  it("접힌 평가 영역의 수정·취소 버튼은 펼친 뒤에만 초점을 받는다", async () => {
    handlers["GET /projects/7/submit"] = () => ({ submitted: true, status: "PENDING" });
    await render(screens[0][1]());
    /** Tab으로 닿을 수 있는 버튼 문구에 제출 취소가 있는지 확인합니다. */
    const canReachCancel = () => getTabbableElements().some(hasText("제출 취소하기"));
    expect(canReachCancel()).toBe(false);

    await tabTo((element) => Boolean(element.matches("button") && element.textContent?.includes("과제 평가")));
    expect(focused().getAttribute("aria-expanded")).toBe("false");
    await press("Enter");
    expect(focused().getAttribute("aria-expanded")).toBe("true");
    expect(canReachCancel()).toBe(true);
  });
});

describe("대화상자의 비활성화된 요소", () => {
  /** 처음과 끝에 비활성 버튼이 있는 대화상자를 앞뒤의 바깥 버튼 사이에 열고, 닫으면 연 버튼도 비활성화되는 화면입니다. */
  function DisabledDialog() {
    const [state, setState] = useState<"before" | "open" | "closed">("before");
    const dialogRef = useRef<HTMLDivElement | null>(null);
    const fallbackFocusRef = useRef<HTMLParagraphElement | null>(null);
    useDialogFocus({
      isOpen: state === "open",
      dialogRef,
      onEscape: () => setState("closed"),
      fallbackFocusRef,
    });

    return createElement(
      "div",
      null,
      createElement("button", { disabled: state === "closed", onClick: () => setState("open") }, "열기"),
      createElement("p", { ref: fallbackFocusRef, tabIndex: -1 }, "대신 받을 곳"),
      state === "open" &&
        createElement(
          "div",
          { ref: dialogRef, tabIndex: -1 },
          createElement("button", { disabled: true, tabIndex: 0 }, "비활성 처음"),
          createElement("button", null, "처음"),
          createElement("button", null, "끝"),
          createElement("button", { disabled: true, tabIndex: 0 }, "비활성 끝"),
        ),
      createElement("button", null, "바깥"),
    );
  }

  it("tabIndex가 0이어도 순환에서 제외하고, 연 버튼이 비활성화되면 대신 지정한 요소로 복원한다", async () => {
    await render(createElement(DisabledDialog));
    await tabTo(hasText("열기"));
    await press("Enter");
    expect(focused().textContent).toBe("처음");
    await press("Tab", { shiftKey: true });
    expect(focused().textContent).toBe("끝");
    await press("Tab");
    expect(focused().textContent).toBe("처음");

    await press("Escape");
    expect(focused().textContent).toBe("대신 받을 곳");
  });

  it.each([
    ["Shift+Tab", true],
    ["Tab", false],
  ])("초점이 있던 첫 버튼이 비활성화된 직후 %s을 눌러도 대화상자 안에서 순환한다", async (_, shiftKey) => {
    await render(createElement(DisabledDialog));
    await tabTo(hasText("열기"));
    await press("Enter");
    const first = focused() as HTMLButtonElement;
    expect(first.textContent).toBe("처음");
    // 브라우저가 초점을 옮기기 전이라 비활성 버튼이 아직 activeElement인 순간입니다.
    first.disabled = true;
    expect(focused()).toBe(first);

    await press("Tab", { shiftKey });
    expect(focused().textContent).toBe("끝");
  });
});

describe("질문 본문 편집기", () => {
  /** 서식 명령 실행을 기록합니다. jsdom에는 execCommand가 없습니다. */
  const execCommand = vi.fn();
  /** 이름이 일치하는 요소를 찾습니다. */
  const named = (label: string) => document.querySelector<HTMLElement>(`[aria-label="${label}"]`)!;

  beforeEach(async () => {
    execCommand.mockReset();
    Object.defineProperty(document, "execCommand", { configurable: true, value: execCommand });
    await render(createElement(QnaWriteSection, { partId: "all" }));
  });

  afterEach(() => {
    Reflect.deleteProperty(document, "execCommand");
  });

  it("도구 모음과 편집 영역에 역할과 이름이 있다", () => {
    expect(named("본문 서식 도구").getAttribute("role")).toBe("toolbar");
    expect([...named("본문 서식 도구").querySelectorAll("button")].map((button) => button.getAttribute("aria-label"))).toEqual([
      "굵게", "밑줄", "취소선", "글자 색상 변경", "왼쪽 정렬", "가운데 정렬", "오른쪽 정렬", "양쪽 정렬",
    ]);
    expect(named("질문 본문 입력").getAttribute("role")).toBe("textbox");
    expect(named("질문 본문 입력").getAttribute("aria-multiline")).toBe("true");
  });

  it.each([
    ["굵게", "bold"],
    ["밑줄", "underline"],
    ["취소선", "strikeThrough"],
    ["왼쪽 정렬", "justifyLeft"],
    ["가운데 정렬", "justifyCenter"],
    ["오른쪽 정렬", "justifyRight"],
    ["양쪽 정렬", "justifyFull"],
  ])("%s을 키보드로 실행하면 본문의 선택 영역에 적용한다", async (label, command) => {
    const editor = named("질문 본문 입력");
    await act(async () => {
      editor.innerHTML = "질문 본문";
      editor.dispatchEvent(new Event("input", { bubbles: true }));
      editor.focus();
      window.getSelection()!.setBaseAndExtent(editor.firstChild!, 0, editor.firstChild!, 2);
    });
    /** 명령을 실행하는 순간 선택된 글자입니다. */
    const selected: string[] = [];
    execCommand.mockImplementation(() => selected.push(String(window.getSelection())));

    for (const key of ["Enter", " "]) {
      await act(async () => named(label).focus());
      window.getSelection()!.removeAllRanges();
      await press(key);
    }
    expect(execCommand.mock.calls.map(([name]) => name)).toEqual([command, command]);
    expect(selected).toEqual(["질문", "질문"]);
  });

  it("마우스로 누르면 선택 영역을 지키고 서식은 한 번만 적용한다", async () => {
    const mouseDown = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    await act(async () => named("굵게").dispatchEvent(mouseDown));
    expect(mouseDown.defaultPrevented).toBe(true);
    expect(execCommand).not.toHaveBeenCalled();
    await act(async () => named("굵게").click());
    expect(execCommand).toHaveBeenCalledTimes(1);
  });

  it("이미지·파일 첨부는 이름을 가진 채 Tab으로 이동할 수 있고, 글자 색상은 버튼으로 연다", async () => {
    await tabTo((element) => element === named("이미지 첨부"));
    await press("Tab");
    expect(focused()).toBe(named("파일 첨부"));
    for (const label of ["이미지 첨부", "파일 첨부"]) {
      expect((named(label) as HTMLInputElement).type).toBe("file");
      expect(named(label).classList.contains("hidden")).toBe(false);
    }

    const openPicker = vi.fn();
    document.querySelector('input[type="color"]')!.addEventListener("click", openPicker);
    await act(async () => named("글자 색상 변경").focus());
    await press("Enter");
    expect(openPicker).toHaveBeenCalledTimes(1);
  });
});
