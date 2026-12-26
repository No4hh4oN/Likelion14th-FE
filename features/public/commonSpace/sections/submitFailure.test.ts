// @vitest-environment jsdom
import { AxiosError, AxiosHeaders, type AxiosResponse } from "axios";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { UPLOAD_TIMEOUT_MESSAGE } from "@/lib/uploadValidation";
import AssignmentDetailSection from "./AssignmentDetailSection";
import AssignmentSection from "./AssignmentSection";
import HomeSection from "./HomeSection";
import NoticeDetailSection from "./NoticeDetailSection";
import QnaDetailSection from "./QnaDetailSection";
import QnaWriteSection from "./QnaWriteSection";

/** 화면이 보내는 요청을 기록하고 실패를 주입하는 HTTP 경계와 라우터 대역입니다. */
const { request, push } = vi.hoisted(() => ({ request: vi.fn(), push: vi.fn() }));

vi.mock("@/lib/axios", () => ({
  UPLOAD_TIMEOUT_MS: 120_000,
  getAccessToken: () => null,
  apiClient: {
    get: (url: string, config?: unknown) => request("GET", url, undefined, config),
    post: (url: string, body: unknown, config?: unknown) => request("POST", url, body, config),
    put: (url: string, body: unknown, config?: unknown) => request("PUT", url, body, config),
    delete: (url: string) => request("DELETE", url),
  },
}));
/** 렌더링마다 바뀌지 않는 라우터입니다. */
const router = { push };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("next/image", () => ({ default: () => null }));

/** 제출 후 목록 재조회만 실패했을 때의 확정 문구입니다. */
const LIST_REFRESH_ERROR =
  "과제 제출은 완료되었으나 최신 목록을 불러오지 못했습니다. 새로고침하거나 다시 시도해 주세요.";
/** 제출 후 상세 재조회만 실패했을 때의 확정 문구입니다. */
const DETAIL_REFRESH_ERROR =
  "과제 제출은 완료되었으나 최신 제출 정보를 불러오지 못했습니다. 새로고침하거나 다시 시도해 주세요.";
/** 내 제출 조회에 실패했을 때의 확정 문구입니다. */
const UNKNOWN_MESSAGE =
  "제출 상태를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.";
/** 제출 취소 후 재조회만 실패했을 때의 확정 문구입니다. */
const CANCEL_REFRESH_ERROR =
  "과제 제출 취소는 완료되었으나 최신 정보를 불러오지 못했습니다. 새로고침하거나 다시 시도해 주세요.";
/** 답변 이미지 일부만 실패했을 때의 확정 문구입니다. */
const PARTIAL_IMAGE_ERROR =
  "답변은 등록되었으나 일부 첨부 이미지 업로드에 실패했습니다. 실패한 이미지만 다시 시도해 주세요.";
/** 답변 이미지가 모두 실패했을 때의 확정 문구입니다. */
const IMAGE_ERROR =
  "답변은 등록되었으나 첨부 이미지 업로드에 실패했습니다. 이미지만 다시 시도해 주세요.";
/** 질문 첨부 일부만 실패했을 때의 확정 문구입니다. */
const PARTIAL_UPLOAD_ERROR =
  "질문은 등록되었으나 일부 첨부파일 업로드에 실패했습니다. 실패한 파일만 다시 업로드하거나 등록된 질문으로 이동할 수 있습니다.";
/** 질문 첨부가 모두 실패했을 때의 확정 문구입니다. */
const UPLOAD_ERROR =
  "질문은 등록되었으나 첨부파일 업로드에 실패했습니다. 첨부파일만 다시 업로드하거나 등록된 질문으로 이동할 수 있습니다.";

/** `메서드 경로`별 응답입니다. 테스트마다 필요한 항목만 바꿔 실패를 재현합니다. */
let handlers: Record<string, (body: unknown) => unknown>;
/** 화면을 렌더링하는 문서 안의 요소입니다. */
let container: HTMLDivElement;
/** container에 연결한 React 루트입니다. */
let root: Root;

/**
 * 서버가 상태 코드와 본문으로 응답한 실패를 만듭니다.
 *
 * @param status HTTP 상태 코드
 * @param message 응답 본문의 실패 사유
 */
function httpError(status: number, message?: string) {
  return new AxiosError("failed", "ERR", { headers: new AxiosHeaders() }, null, {
    status,
    data: { message },
  } as AxiosResponse);
}

/** 업로드 전용 제한 시간을 넘긴 오류를 만듭니다. */
function uploadTimeout() {
  return new AxiosError("timeout of 120000ms exceeded", "ECONNABORTED", {
    headers: new AxiosHeaders(),
    timeout: 120_000,
  });
}

/** 외부에서 완료 시점을 정하는 응답입니다. 요청이 진행 중인 화면을 재현합니다. */
function deferred() {
  let resolve!: (value: unknown) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/**
 * 주어진 오류로 거부되는 응답을 만듭니다.
 *
 * @param error 요청이 거부될 때 전달할 오류
 */
const fail = (error: unknown) => () => Promise.reject(error);

/** 대기 중인 요청과 상태 갱신을 모두 반영합니다. */
async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/**
 * 화면을 렌더링하고 첫 조회까지 반영합니다. 다시 호출하면 같은 루트에서 속성만 바꿔 화면 전환을 재현합니다.
 *
 * @param element 렌더링할 화면
 */
async function render(element: ReactElement) {
  await act(async () => root.render(element));
  await flush();
}

/** 제출 팝업(Portal)까지 포함한 화면 전체 문구입니다. */
const text = () => document.body.textContent ?? "";

/**
 * 문구가 정확히 일치하는 버튼을 모두 찾습니다.
 *
 * @param label 버튼 문구
 */
function buttons(label: string) {
  return [...document.body.querySelectorAll("button")].filter(
    (button) => button.textContent === label,
  );
}

/**
 * 문구가 일치하는 버튼을 누르고 결과를 반영합니다.
 *
 * @param label 버튼 문구
 * @param index 같은 문구의 버튼이 여러 개일 때 누를 순서
 */
async function click(label: string, index = 0) {
  const button = buttons(label)[index];
  expect(button, label).toBeDefined();
  await act(async () => button.click());
  await flush();
}

/**
 * React가 감지하도록 입력창의 값을 바꿉니다.
 *
 * @param selector 입력창 선택자
 * @param value 입력할 값
 */
async function type(selector: string, value: string) {
  const field = document.body.querySelector<HTMLTextAreaElement | HTMLInputElement>(selector)!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value")!.set!.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

/**
 * 파일 입력에서 파일을 선택합니다.
 *
 * @param selector 파일 입력 선택자
 * @param names 선택할 파일 이름
 * @param mimeType 선택할 파일의 MIME 타입
 */
async function attach(selector: string, names: string[], mimeType = "image/png") {
  const input = document.body.querySelector<HTMLInputElement>(selector)!;
  Object.defineProperty(input, "files", {
    configurable: true,
    value: names.map((name) => new File(["x"], name, { type: mimeType })),
  });
  await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));
}

/**
 * 특정 요청의 본문을 요청 순서대로 반환합니다.
 *
 * @param method HTTP 메서드
 * @param url 요청 경로
 */
function bodies(method: string, url: string) {
  return request.mock.calls
    .filter(([calledMethod, calledUrl]) => calledMethod === method && calledUrl === url)
    .map(([, , body]) => body);
}

/**
 * 업로드 요청에 담긴 파일 이름을 요청별로 반환합니다.
 *
 * @param url 업로드 경로
 */
function uploadedNames(url: string) {
  return bodies("POST", url).map((body) =>
    (body as FormData).getAll("files").map((file) => (file as File).name),
  );
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  URL.createObjectURL = () => "blob:preview";
  URL.revokeObjectURL = () => {};

  /** 목록과 상세 API에 공통인 과제 필드입니다. */
  const project = {
    title: "과제 하나",
    description: "설명",
    startDate: "2026-01-01T00:00:00",
    status: "ACTIVE",
  };
  /** 질문 상세 API의 질문 본문입니다. */
  const qna = {
    qnaId: 5,
    title: "질문",
    content: "본문",
    isSecret: false,
    part: "ETC",
    status: "ACTIVE",
    createdAt: "2026-01-01T00:00:00",
    updatedAt: "2026-01-01T00:00:00",
  };
  /** 공지 상세 API의 공지 본문입니다. */
  const notice = {
    noticeId: 3,
    title: "공지",
    content: "본문",
    pinned: false,
    category: "NOTICE",
    noticePart: "ETC",
    part: "ETC",
    createdAt: "2026-01-01T00:00:00",
    fileCount: 0,
  };

  handlers = {
    "GET /projects": () => [{ ...project, id: 7, deadline: "2099-01-01T00:00:00" }],
    "GET /projects/7": () => ({
      ...project,
      projectId: 7,
      endDate: "2099-01-01T00:00:00",
      files: [],
    }),
    "GET /projects/7/submit": () => ({ submitted: false }),
    "POST /projects/7/submit": () => "ok",
    "PUT /projects/7/submit": () => "ok",
    "DELETE /projects/7/submit": () => "ok",
    "GET /notice": () => ({ noticeList: [], totalPages: 1, totalElements: 0 }),
    "GET /notice/3": () => ({ notice, files: [], comments: [] }),
    "POST /notice/3/comments": () => ({}),
    "GET /users/me": () => ({
      sso: { loginId: "staff" },
      homepage: { name: "운영", department: "컴공", studentNo: "2020" },
      roles: [{ level: "STAFF", active: true }],
    }),
    "GET /community/qna": () => ({ qnaList: [], totalPages: 1, totalElements: 0 }),
    "GET /community/qna/5": () => ({ qna, files: [], answers: [] }),
    "POST /community/qna": () => ({ result: "ok", qnaId: 5, status: "ACTIVE", createdAt: "" }),
    "POST /community/qna/5/files": () => ({ result: "ok", qnaId: 5, uploadedCount: 1 }),
    "POST /community/qna/5/answer": () => ({ result: "ok", answerId: 9, qnaId: 5 }),
  };
  request.mockImplementation(async (method: string, url: string, body: unknown) => {
    const handler = handlers[`${method} ${url}`];
    if (!handler) throw new Error(`준비하지 않은 요청: ${method} ${url}`);
    return { data: await handler(body) };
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

describe("내 과제 제출 상태 조회", () => {
  /** 과제 7번의 제출 상태를 표시하는 화면들입니다. */
  const screens = [
    ["목록", () => createElement(AssignmentSection, { partId: "all" })],
    ["상세", () => createElement(AssignmentDetailSection, { partId: "all", assignmentId: 7 })],
    ["홈", () => createElement(HomeSection, { partId: "all" })],
  ] as const;

  it.each(screens)("%s: 500이면 미제출 대신 확인 실패를 안내하고, 다시 시도하면 실제 상태를 복원한다", async (_, element) => {
    handlers["GET /projects/7/submit"] = fail(httpError(500));
    await render(element());

    expect(text()).toContain("상태 확인 실패");
    expect(text()).toContain(UNKNOWN_MESSAGE);
    expect(text()).not.toContain("미제출");
    expect(text()).not.toContain("아직 과제를 제출하지 않았습니다.");
    expect(buttons("과제 제출하기")).toHaveLength(0);

    // 다시 시도도 실패하면 안내와 버튼을 유지해야 합니다.
    await click("다시 시도");
    expect(text()).toContain(UNKNOWN_MESSAGE);

    handlers["GET /projects/7/submit"] = () => ({ submitted: true, status: "PENDING" });
    await click("다시 시도");
    expect(text()).toContain("제출함");
    expect(text()).not.toContain("상태 확인 실패");
    expect(buttons("다시 시도")).toHaveLength(0);
  });

  it.each([
    ["403", httpError(403), "상태 확인 실패"],
    ["네트워크 오류", new AxiosError("Network Error", "ERR_NETWORK"), "상태 확인 실패"],
    ["404", httpError(404), "미제출"],
  ])("내 제출 조회의 %s 응답을 미제출 또는 확인 실패로 구분한다", async (_, error, label) => {
    handlers["GET /projects/7/submit"] = fail(error);
    await render(createElement(AssignmentSection, { partId: "all" }));

    expect(text()).toContain(label);
    expect(text().includes("미제출")).toBe(label === "미제출");
  });

  it("마감된 과제도 조회에 실패하면 기한 내 미제출로 단정하지 않는다", async () => {
    const [project] = handlers["GET /projects"](undefined) as object[];
    handlers["GET /projects"] = () => [{ ...project, deadline: "2020-01-01T00:00:00" }];
    handlers["GET /projects/7/submit"] = fail(httpError(500));
    await render(createElement(AssignmentSection, { partId: "all" }));

    expect(text()).toContain("상태 확인 실패");
    expect(text()).not.toContain("기한 내에 과제를 제출하지 않았습니다.");
  });

  it.each([
    ["목록", LIST_REFRESH_ERROR, "GET /projects", screens[0][1]],
    ["목록의 내 제출", LIST_REFRESH_ERROR, "GET /projects/7/submit", screens[0][1]],
    ["상세", DETAIL_REFRESH_ERROR, "GET /projects/7", screens[1][1]],
    ["상세의 내 제출", DETAIL_REFRESH_ERROR, "GET /projects/7/submit", screens[1][1]],
    ["홈", LIST_REFRESH_ERROR, "GET /projects", screens[2][1]],
    ["홈의 내 제출", LIST_REFRESH_ERROR, "GET /projects/7/submit", screens[2][1]],
  ] as const)("제출 후 %s 재조회만 실패하면 제출 완료로 안내하고 다시 제출하지 않는다", async (_, message, key, element) => {
    await render(element());
    await act(async () => buttons("과제 제출하기")[0].click());
    await type('[role="dialog"] textarea', "제출 본문");

    const respond = handlers[key];
    handlers[key] = fail(httpError(500));
    await click("제출");

    expect(text()).toContain(message);
    expect(text()).not.toContain("과제 제출에 실패했습니다.");
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    expect(text()).toContain("제출함");
    expect(buttons("과제 제출하기")).toHaveLength(0);

    handlers[key] = respond;
    handlers["GET /projects/7/submit"] = () => ({ submitted: true, status: "APPROVED" });
    await click("다시 시도");
    expect(text()).not.toContain(message);
    expect(text()).toContain("평가 완료");
    expect(bodies("POST", "/projects/7/submit")).toHaveLength(1);
  });

  it.each([
    ["목록", "GET /projects", screens[0][1]],
    ["목록의 내 제출", "GET /projects/7/submit", screens[0][1]],
    ["상세", "GET /projects/7", screens[1][1]],
    ["상세의 내 제출", "GET /projects/7/submit", screens[1][1]],
    ["홈", "GET /projects", screens[2][1]],
    ["홈의 내 제출", "GET /projects/7/submit", screens[2][1]],
  ] as const)("제출 취소 후 %s 재조회만 실패하면 취소 완료로 안내하고 다시 취소하지 않는다", async (_, key, element) => {
    const alert = vi.fn();
    vi.stubGlobal("confirm", () => true);
    vi.stubGlobal("alert", alert);
    handlers["GET /projects/7/submit"] = () => ({ submitted: true, status: "PENDING" });
    await render(element());

    const respond = handlers[key];
    handlers[key] = fail(httpError(500));
    await click("제출 취소하기");
    expect(text()).toContain(CANCEL_REFRESH_ERROR);
    expect(alert).not.toHaveBeenCalled();
    expect(text()).toContain("미제출");
    expect(buttons("제출 취소하기")).toHaveLength(0);

    handlers[key] = respond;
    handlers["GET /projects/7/submit"] = () => ({ submitted: false });
    await click("다시 시도");
    expect(text()).not.toContain(CANCEL_REFRESH_ERROR);
    expect(text()).toContain("미제출");
    expect(bodies("DELETE", "/projects/7/submit")).toHaveLength(1);
  });

  it("제출 취소 자체가 실패하면 취소 실패로 안내하고 제출 상태를 유지한다", async () => {
    const alert = vi.fn();
    vi.stubGlobal("confirm", () => true);
    vi.stubGlobal("alert", alert);
    handlers["GET /projects/7/submit"] = () => ({ submitted: true, status: "PENDING" });
    handlers["DELETE /projects/7/submit"] = fail(httpError(500));
    await render(screens[0][1]());
    await click("제출 취소하기");

    expect(alert).toHaveBeenCalledWith("과제 제출 취소에 실패했습니다. 다시 시도해 주세요.");
    expect(text()).toContain("제출함");
    expect(text()).not.toContain(CANCEL_REFRESH_ERROR);
  });

  it("제출 자체가 실패하면 팝업과 작성 내용을 유지한다", async () => {
    handlers["POST /projects/7/submit"] = fail(httpError(500));
    await render(createElement(AssignmentSection, { partId: "all" }));
    await act(async () => buttons("과제 제출하기")[0].click());
    await type('[role="dialog"] textarea', "제출 본문");
    await click("제출");

    expect(text()).toContain("과제 제출에 실패했습니다. 다시 시도해 주세요.");
    expect(document.body.querySelector<HTMLTextAreaElement>('[role="dialog"] textarea')?.value).toBe("제출 본문");
    expect(text()).not.toContain(LIST_REFRESH_ERROR);
  });
});

describe("댓글·답변 등록 실패", () => {
  /** 등록 실패 처리를 공유하는 작성창의 이름, 등록 요청, 화면입니다. */
  const forms = [
    ["댓글", "POST /notice/3/comments", () => createElement(NoticeDetailSection, { partId: "all", noticeId: 3 })],
    ["답변", "POST /community/qna/5/answer", () => createElement(QnaDetailSection, { partId: "all", qnaId: 5 })],
  ] as const;
  /** 실패 종류와 응답, 화면에 표시할 문구입니다. */
  const errors = [
    ["403", httpError(403, "Forbidden"), (name: string) => `${name} 작성 권한이 없습니다.`],
    ["서버 사유", httpError(400, "내용이 너무 깁니다."), () => "내용이 너무 깁니다."],
    ["일반 실패", httpError(500, "Internal Server Error"), (name: string) => `${name} 등록에 실패했습니다. 잠시 후 다시 시도해 주세요.`],
    ["시간 초과", uploadTimeout(), () => UPLOAD_TIMEOUT_MESSAGE],
  ] as const;

  it.each(forms.flatMap((form) => errors.map((error) => [...form, ...error] as const)))(
    "%s(%s): 실패를 안내하고 본문과 첨부를 유지한다",
    async (name, key, element, _, error, message) => {
      handlers[key] = fail(error);
      await render(element());
      await type("textarea", "작성 중이던 문구");
      await attach('input[type="file"]', ["photo.png"]);
      await click("등록하기");

      expect(text()).toContain(message(name));
      expect(document.body.querySelector("textarea")?.value).toBe("작성 중이던 문구");
      expect(document.body.querySelector('img[alt="photo.png"]')).not.toBeNull();
      expect(buttons("등록하기")[0].disabled).toBe(false);
    },
  );

  it.each([
    ["댓글", "GET /notice/3", forms[0][2]],
    ["답변", "GET /community/qna/5", forms[1][2]],
  ] as const)("%s 등록 후 재조회만 실패하면 등록 완료를 안내하고 작성창을 비운다", async (name, key, element) => {
    await render(element());
    await type("textarea", "등록할 문구");
    handlers[key] = fail(httpError(500));
    await click("등록하기");

    expect(text()).toContain(`${name}은 등록되었으나 최신 목록을 불러오지 못했습니다. 새로고침해 주세요.`);
    expect(text()).not.toContain(`${name} 등록에 실패했습니다.`);
    expect(document.body.querySelector("textarea")?.value).toBe("");
  });

  it("답변은 등록되고 이미지만 실패하면 답변을 다시 만들지 않고 실패한 이미지만 올린다", async () => {
    let attempt = 0;
    handlers["POST /community/qna/5/files"] = () => {
      attempt += 1;
      return attempt === 2 ? Promise.reject(uploadTimeout()) : { uploadedCount: 1 };
    };
    await render(forms[1][2]());
    await type("textarea", "답변 문구");
    await attach('input[type="file"]', ["a.png", "b.png"]);
    await click("등록하기");
    expect(text()).toContain(PARTIAL_IMAGE_ERROR);
    expect(text()).toContain(UPLOAD_TIMEOUT_MESSAGE);
    expect(document.body.querySelector("textarea")?.readOnly).toBe(true);
    expect(buttons("등록하기")).toHaveLength(0);

    await click("이미지 다시 업로드");
    expect(bodies("POST", "/community/qna/5/answer")).toHaveLength(1);
    expect(uploadedNames("/community/qna/5/files")).toEqual([["a.png"], ["b.png"], ["b.png"]]);
    expect(document.body.querySelector("textarea")?.value).toBe("");
  });
});

describe("과제 두 건의 요청이 겹칠 때", () => {
  /** 카드를 여러 장 표시하는 화면들입니다. */
  const listScreens = [
    ["목록", () => createElement(AssignmentSection, { partId: "all" })],
    ["홈", () => createElement(HomeSection, { partId: "all" })],
  ] as const;

  beforeEach(() => {
    /** 7번과 같은 내용으로 만든 두 번째 과제의 목록 항목입니다. */
    const [project] = handlers["GET /projects"](undefined) as object[];
    handlers["GET /projects"] = () => [project, { ...project, id: 8, title: "과제 둘" }];
    handlers["GET /projects/8/submit"] = () => ({ submitted: false });
    handlers["DELETE /projects/8/submit"] = () => "ok";
  });

  it.each(listScreens)("%s: 다른 카드의 재시도로 상태를 알 수 없게 되면 열어 둔 팝업을 닫고 제출하지 않는다", async (_, element) => {
    handlers["GET /projects/8/submit"] = fail(httpError(500));
    await render(element());

    const refreshed = deferred();
    handlers["GET /projects/7/submit"] = () => refreshed.promise;
    await click("다시 시도");
    await click("과제 제출하기");
    await type('[role="dialog"] textarea', "제출 본문");
    await act(async () => refreshed.reject(httpError(500)));
    await flush();

    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    expect(buttons("제출")).toHaveLength(0);

    // 상태가 복원돼도 닫힌 팝업이 저절로 다시 열리면 안 됩니다.
    handlers["GET /projects/7/submit"] = () => ({ submitted: false });
    await click("다시 시도");
    expect(buttons("과제 제출하기").length).toBeGreaterThan(0);
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    expect(bodies("POST", "/projects/7/submit")).toHaveLength(0);
  });

  it("제출을 누른 뒤 기존 파일을 준비하는 사이 상태를 알 수 없게 돼도 제출하지 않는다", async () => {
    handlers["GET /projects/7/submit"] = () => ({
      submitted: true,
      status: "REJECTED",
      files: [{ fileId: 1, originalFileName: "old.txt", fileUrl: "/old.txt" }],
    });
    handlers["GET /projects/8/submit"] = fail(httpError(500));
    const existingFile = deferred();
    vi.stubGlobal("fetch", () => existingFile.promise);
    await render(listScreens[0][1]());

    const refreshed = deferred();
    handlers["GET /projects/7/submit"] = () => refreshed.promise;
    await click("다시 시도");
    await click("과제 수정하기");
    await click("수정 제출");
    await act(async () => refreshed.reject(httpError(500)));
    await flush();
    await act(async () => existingFile.resolve({ ok: true, blob: async () => new Blob(["x"]) }));
    await flush();

    expect(text()).toContain("상태 확인 실패");
    expect(bodies("PUT", "/projects/7/submit")).toHaveLength(0);
  });

  /**
   * 7번 과제의 수정 제출이 기존 파일을 기다리는 사이 상태를 알 수 없게 되어 팝업이 닫힌 뒤, 상태를 복원한다.
   *
   * @param element 과제 카드 두 장을 표시하는 화면
   * @param status 다시 시도로 복원할 7번 과제의 제출 상태
   * @returns 닫힌 팝업이 기다리던 기존 파일의 응답을 완료하는 함수
   */
  async function restoreAfterDialogClosed(element: ReactElement, status: string) {
    /** 첨부파일이 있어 수정 제출 전에 기존 파일을 내려받아야 하는 제출본입니다. */
    const submission = {
      submitted: true,
      files: [{ fileId: 1, originalFileName: "old.txt", fileUrl: "/old.txt" }],
    };
    const existingFile = deferred();
    vi.stubGlobal("fetch", () => existingFile.promise);
    handlers["GET /projects/7/submit"] = () => ({ ...submission, status: "REJECTED" });
    handlers["GET /projects/8/submit"] = fail(httpError(500));
    await render(element);

    const refreshed = deferred();
    handlers["GET /projects/7/submit"] = () => refreshed.promise;
    await click("다시 시도");
    await click("과제 수정하기");
    await click("수정 제출");
    await act(async () => refreshed.reject(httpError(500)));
    await flush();
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();

    handlers["GET /projects/7/submit"] = () => ({ ...submission, status });
    await click("다시 시도");

    return async () => {
      await act(async () => existingFile.resolve({ ok: true, blob: async () => new Blob(["x"]) }));
      await flush();
    };
  }

  it.each(listScreens)("%s: 닫힌 팝업의 늦은 제출은 평가 완료로 복원된 뒤에도 전송되지 않는다", async (_, element) => {
    const finishExistingFile = await restoreAfterDialogClosed(element(), "APPROVED");
    expect(text()).toContain("평가 완료");
    await finishExistingFile();

    expect(bodies("PUT", "/projects/7/submit")).toHaveLength(0);
    expect(bodies("POST", "/projects/7/submit")).toHaveLength(0);
  });

  it.each(listScreens)("%s: 닫힌 팝업의 늦은 제출·닫기가 새로 연 팝업과 작성 내용을 건드리지 않는다", async (_, element) => {
    const finishExistingFile = await restoreAfterDialogClosed(element(), "REJECTED");
    await click("과제 수정하기");
    await type('[role="dialog"] textarea', "새 팝업 본문");
    await finishExistingFile();

    expect(bodies("PUT", "/projects/7/submit")).toHaveLength(0);
    expect(document.body.querySelector<HTMLTextAreaElement>('[role="dialog"] textarea')?.value).toBe("새 팝업 본문");

    // 새 팝업의 제출과 닫기는 정상 동작해야 합니다.
    await click("수정 제출");
    expect(bodies("PUT", "/projects/7/submit")).toHaveLength(1);
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
  });

  it.each(listScreens)("%s: 재조회가 끝나도 내용이 그대로인 과제의 작성 중인 제출 본문을 유지한다", async (_, element) => {
    handlers["GET /projects/8/submit"] = fail(httpError(500));
    await render(element());

    const refreshed = deferred();
    handlers["GET /projects/8/submit"] = () => refreshed.promise;
    await click("다시 시도");
    await click("과제 제출하기");
    await type('[role="dialog"] textarea', "작성 중");
    await act(async () => refreshed.resolve({ submitted: true, status: "PENDING" }));
    await flush();

    expect(text()).toContain("제출함");
    expect(document.body.querySelector<HTMLTextAreaElement>('[role="dialog"] textarea')?.value).toBe("작성 중");
  });

  it.each(listScreens)("%s: 두 취소가 모두 성공하고 겹친 재조회가 모두 실패해도 둘 다 취소 상태를 유지한다", async (_, element) => {
    vi.stubGlobal("confirm", () => true);
    const pending = { submitted: true, status: "PENDING" };
    handlers["GET /projects/7/submit"] = () => pending;
    handlers["GET /projects/8/submit"] = () => pending;
    await render(element());
    const listProjects = handlers["GET /projects"];

    const first = deferred();
    handlers["GET /projects"] = () => first.promise;
    await click("제출 취소하기");
    const second = deferred();
    handlers["GET /projects"] = () => second.promise;
    await click("제출 취소하기");
    await act(async () => second.reject(httpError(500)));
    await act(async () => first.reject(httpError(500)));
    await flush();

    expect(text()).toContain(CANCEL_REFRESH_ERROR);
    expect(text()).not.toContain("제출함");
    expect(buttons("제출 취소하기")).toHaveLength(0);
    expect(bodies("DELETE", "/projects/7/submit")).toHaveLength(1);
    expect(bodies("DELETE", "/projects/8/submit")).toHaveLength(1);

    // 한 과제만 확인되면 확인되지 않은 과제의 완료 상태와 안내는 남아야 합니다.
    handlers["GET /projects"] = listProjects;
    handlers["GET /projects/7/submit"] = () => ({ submitted: false });
    handlers["GET /projects/8/submit"] = fail(httpError(500));
    await click("다시 시도");
    expect(text()).toContain(CANCEL_REFRESH_ERROR);
    expect(text()).not.toContain("상태 확인 실패");

    handlers["GET /projects/8/submit"] = () => ({ submitted: false });
    await click("다시 시도");
    expect(text()).not.toContain(CANCEL_REFRESH_ERROR);
  });
});

describe("요청이 끝나기 전에 다른 글로 이동할 때", () => {
  it.each([
    ["취소", "DELETE /projects/7/submit", "제출 취소하기"],
    ["취소 후 재조회", "GET /projects/7", "제출 취소하기"],
  ])("과제 A의 늦은 %s 결과가 과제 B 화면을 덮지 않는다", async (_, key, label) => {
    vi.stubGlobal("confirm", () => true);
    const detail = handlers["GET /projects/7"](undefined) as object;
    handlers["GET /projects/8"] = () => ({ ...detail, projectId: 8, title: "과제 둘" });
    handlers["GET /projects/8/submit"] = () => ({ submitted: true, status: "APPROVED" });
    handlers["GET /projects/7/submit"] = () => ({ submitted: true, status: "PENDING" });
    await render(createElement(AssignmentDetailSection, { partId: "all", assignmentId: 7 }));

    const late = deferred();
    handlers[key] = () => late.promise;
    await click(label);
    await render(createElement(AssignmentDetailSection, { partId: "all", assignmentId: 8 }));
    request.mockClear();
    await act(async () => late.resolve(key.startsWith("GET") ? detail : "ok"));
    await flush();

    expect(document.body.querySelector("h2")?.textContent).toBe("과제 둘");
    expect(text()).toContain("평가 완료");
    expect(text()).not.toContain(CANCEL_REFRESH_ERROR);
    expect(bodies("GET", "/projects/7")).toHaveLength(0);
  });

  it("과제 A의 취소가 B로 이동한 뒤 실패하면 B 화면에 취소 실패 알림을 띄우지 않는다", async () => {
    const alert = vi.fn();
    vi.stubGlobal("confirm", () => true);
    vi.stubGlobal("alert", alert);
    const detail = handlers["GET /projects/7"](undefined) as object;
    handlers["GET /projects/8"] = () => ({ ...detail, projectId: 8, title: "과제 둘" });
    handlers["GET /projects/8/submit"] = () => ({ submitted: true, status: "APPROVED" });
    handlers["GET /projects/7/submit"] = () => ({ submitted: true, status: "PENDING" });
    const late = deferred();
    handlers["DELETE /projects/7/submit"] = () => late.promise;
    await render(createElement(AssignmentDetailSection, { partId: "all", assignmentId: 7 }));
    await click("제출 취소하기");
    await render(createElement(AssignmentDetailSection, { partId: "all", assignmentId: 8 }));
    await act(async () => late.reject(httpError(500)));
    await flush();

    expect(alert).not.toHaveBeenCalled();
    expect(document.body.querySelector("h2")?.textContent).toBe("과제 둘");
  });

  it("질문 A의 늦은 이미지 재업로드가 질문 B를 덮지 않고, 다음 답변은 B에 새로 등록된다", async () => {
    const detail = handlers["GET /community/qna/5"](undefined) as { qna: object };
    handlers["GET /community/qna/6"] = () => ({ ...detail, qna: { ...detail.qna, qnaId: 6, title: "질문 둘" } });
    handlers["POST /community/qna/6/answer"] = () => ({ result: "ok", answerId: 10, qnaId: 6 });
    handlers["POST /community/qna/5/files"] = fail(httpError(500));
    await render(createElement(QnaDetailSection, { partId: "all", qnaId: 5 }));
    await type("textarea", "A 답변");
    await attach('input[type="file"]', ["a.png"]);
    await click("등록하기");

    const late = deferred();
    handlers["POST /community/qna/5/files"] = () => late.promise;
    await click("이미지 다시 업로드");
    await render(createElement(QnaDetailSection, { partId: "all", qnaId: 6 }));
    await act(async () => late.resolve({ uploadedCount: 1 }));
    await flush();

    expect(document.body.querySelector("h2")?.textContent).toBe("질문 둘");
    expect(document.body.querySelector("textarea")?.value).toBe("");
    await type("textarea", "B 답변");
    await click("등록하기");
    expect(bodies("POST", "/community/qna/6/answer")).toEqual([{ content: "B 답변" }]);
    expect(bodies("POST", "/community/qna/5/answer")).toHaveLength(1);
  });

  it("공지 A의 늦은 댓글 등록이 공지 B 화면을 덮지 않는다", async () => {
    const detail = handlers["GET /notice/3"](undefined) as { notice: object };
    handlers["GET /notice/4"] = () => ({ ...detail, notice: { ...detail.notice, noticeId: 4, title: "공지 둘" } });
    const late = deferred();
    handlers["POST /notice/3/comments"] = () => late.promise;
    await render(createElement(NoticeDetailSection, { partId: "all", noticeId: 3 }));
    await type("textarea", "A 댓글");
    await click("등록하기");
    await render(createElement(NoticeDetailSection, { partId: "all", noticeId: 4 }));
    await act(async () => late.resolve({}));
    await flush();

    expect(document.body.querySelector("h2")?.textContent).toBe("공지 둘");
  });
});

describe("답변 이미지 전체 실패", () => {
  it("본문 없이 이미지만 있던 답변도 실패한 이미지를 모두 제거하면 추가 등록 없이 마무리한다", async () => {
    handlers["POST /community/qna/5/files"] = fail(httpError(500));
    await render(createElement(QnaDetailSection, { partId: "all", qnaId: 5 }));
    await attach('input[type="file"]', ["a.png"]);
    await click("등록하기");
    expect(text()).toContain(IMAGE_ERROR);

    await act(async () => document.body.querySelector<HTMLButtonElement>('[aria-label="첨부 이미지 삭제"]')!.click());
    await click("등록하기");
    expect(text()).not.toContain(IMAGE_ERROR);
    expect(bodies("POST", "/community/qna/5/answer")).toHaveLength(1);
    expect(bodies("POST", "/community/qna/5/files")).toHaveLength(1);
  });
});

describe("등록 중 작성창 잠금과 응답 방어", () => {
  /** 댓글과 답변 작성창의 등록 요청, 재조회 요청, 화면입니다. */
  const forms = [
    ["댓글", "POST /notice/3/comments", "GET /notice/3", () => createElement(NoticeDetailSection, { partId: "all", noticeId: 3 })],
    ["답변", "POST /community/qna/5/answer", "GET /community/qna/5", () => createElement(QnaDetailSection, { partId: "all", qnaId: 5 })],
  ] as const;

  it.each(forms)("%s을 등록하는 동안 본문과 첨부를 바꿀 수 없고, 실패하면 다시 편집할 수 있다", async (_, key, _refresh, element) => {
    const pending = deferred();
    handlers[key] = () => pending.promise;
    await render(element());
    await type("textarea", "보낸 문구");
    await attach('input[type="file"]', ["a.png"]);
    await click("등록하기");

    /** 등록 중 잠가야 하는 입력들의 현재 잠금 여부를 반환합니다. */
    const locks = () => [
      document.body.querySelector("textarea")!.readOnly,
      document.body.querySelector<HTMLInputElement>('input[type="file"]')!.disabled,
      document.body.querySelector<HTMLButtonElement>('[aria-label="첨부 이미지 삭제"]')!.disabled,
    ];
    expect(locks()).toEqual([true, true, true]);

    await act(async () => pending.reject(httpError(500)));
    await flush();
    expect(locks()).toEqual([false, false, false]);
    expect(document.body.querySelector("textarea")!.value).toBe("보낸 문구");
  });

  it.each(forms)("%s 등록 후 빈 본문으로 재조회돼도 등록 실패로 오인해 다시 등록하지 않는다", async (name, key, refresh, element) => {
    await render(element());
    await type("textarea", "등록할 문구");
    handlers[refresh] = () => "";
    await click("등록하기");

    expect(text()).toContain(`${name}은 등록되었으나 최신 목록을 불러오지 못했습니다. 새로고침해 주세요.`);
    await click("등록하기");
    const [method, url] = key.split(" ");
    expect(bodies(method, url)).toHaveLength(1);
  });

  it("서버가 저장한 파일이 0개라고 응답하면 업로드 실패로 처리한다", async () => {
    handlers["POST /community/qna/5/files"] = () => ({ result: "ok", qnaId: 5, uploadedCount: 0 });
    await render(forms[1][3]());
    await type("textarea", "답변");
    await attach('input[type="file"]', ["a.png"]);
    await click("등록하기");
    expect(text()).toContain(IMAGE_ERROR);
  });
});

describe("질문 등록", () => {
  /**
   * 등록할 수 있는 상태까지 질문을 작성합니다.
   *
   * @param fileNames 첨부할 파일 이름
   */
  async function writeQuestion(fileNames: string[]) {
    await render(createElement(QnaWriteSection, { partId: "all" }));
    await act(async () => document.body.querySelector<HTMLButtonElement>('[aria-label="질문 트랙 선택"]')!.click());
    await act(async () => document.body.querySelector<HTMLButtonElement>('[role="option"]')!.click());
    await type('input[placeholder="제목을 입력하세요."]', "질문 제목");
    const editor = document.body.querySelector<HTMLDivElement>("[contenteditable]")!;
    await act(async () => {
      editor.innerHTML = "질문 본문";
      editor.dispatchEvent(new Event("input", { bubbles: true }));
    });
    if (fileNames.length > 0) await attach('input[type="file"]:not([accept])', fileNames);
  }

  it("질문과 첨부가 모두 끝난 뒤 상세 화면으로 이동한다", async () => {
    let finishUpload!: (value: unknown) => void;
    handlers["POST /community/qna/5/files"] = () => new Promise((resolve) => { finishUpload = resolve; });
    await writeQuestion(["a.pdf"]);
    await click("등록 하기");
    expect(push).not.toHaveBeenCalled();

    await act(async () => finishUpload({ uploadedCount: 1 }));
    await flush();
    expect(uploadedNames("/community/qna/5/files")).toEqual([["a.pdf"]]);
    expect(push).toHaveBeenCalledTimes(1);
    expect(push.mock.calls[0][0]).toContain("5");
    // 이동이 끝나기 전에 다시 눌러 같은 질문이 등록되면 안 됩니다.
    expect(buttons("등록 하기")).toHaveLength(0);
  });

  it("일부 첨부만 실패하면 질문을 다시 만들지 않고 실패한 파일만 재업로드한다", async () => {
    const failing = new Set(["b.pdf", "c.pdf"]);
    handlers["POST /community/qna/5/files"] = (body) => {
      const { name } = (body as FormData).get("files") as File;
      return failing.has(name) ? Promise.reject(httpError(500)) : { uploadedCount: 1 };
    };
    await writeQuestion(["a.pdf", "b.pdf", "c.pdf"]);
    await click("등록 하기");
    expect(text()).toContain(PARTIAL_UPLOAD_ERROR);
    expect(text()).not.toContain("a.pdf");
    expect(buttons("등록 하기")[0].disabled).toBe(true);
    expect(push).not.toHaveBeenCalled();

    failing.delete("b.pdf");
    await click("첨부파일 다시 업로드");
    expect(text()).toContain(PARTIAL_UPLOAD_ERROR);

    failing.clear();
    await click("첨부파일 다시 업로드");
    expect(uploadedNames("/community/qna/5/files").flat()).toEqual([
      "a.pdf", "b.pdf", "c.pdf", "b.pdf", "c.pdf", "c.pdf",
    ]);
    expect(bodies("POST", "/community/qna")).toHaveLength(1);
    expect(push).toHaveBeenCalledTimes(1);
  });

  it("등록하는 동안 제목·본문·첨부·편집 도구를 잠그고, 등록에 실패하면 다시 편집할 수 있다", async () => {
    const pending = deferred();
    handlers["POST /community/qna"] = () => pending.promise;
    await writeQuestion(["a.pdf"]);
    /** 등록 중 잠가야 하는 입력과 버튼들의 현재 잠금 여부를 중복 없이 반환합니다. */
    const locks = () => [
      ...new Set([
        document.body.querySelector<HTMLInputElement>('input[placeholder="제목을 입력하세요."]')!.readOnly,
        document.body.querySelector("[contenteditable]")!.getAttribute("contenteditable") === "false",
        ...[
          ...document.body.querySelectorAll<HTMLInputElement>('input[type="file"], input[type="checkbox"], input[type="color"]'),
          ...document.body.querySelectorAll<HTMLButtonElement>('button[title], [aria-label="질문 트랙 선택"]'),
          ...[...document.body.querySelectorAll("button")].filter((button) => button.textContent?.includes("a.pdf")),
        ].map((control) => control.disabled),
      ]),
    ];
    expect(locks()).toEqual([false]);

    await click("등록 하기");
    expect(locks()).toEqual([true]);

    await act(async () => pending.reject(httpError(500)));
    await flush();
    expect(locks()).toEqual([false]);
    expect(document.body.querySelector("[contenteditable]")?.textContent).toBe("질문 본문");
  });

  it("전체 첨부가 실패하면 원인을 함께 안내하고 등록된 질문으로 이동할 수 있다", async () => {
    handlers["POST /community/qna/5/files"] = fail(uploadTimeout());
    await writeQuestion(["a.pdf"]);
    await click("등록 하기");
    expect(text()).toContain(UPLOAD_ERROR);
    expect(text()).toContain(UPLOAD_TIMEOUT_MESSAGE);

    await click("등록된 질문 보기");
    expect(push).toHaveBeenCalledTimes(1);
    expect(bodies("POST", "/community/qna")).toHaveLength(1);
  });

  it.each([
    ["403", httpError(403), "질문 작성 권한이 없습니다."],
    ["500", httpError(500), "질문 등록에 실패했습니다. 잠시 후 다시 시도해 주세요."],
  ])("%s 응답으로 질문 등록이 실패하면 안내하고 작성 내용을 유지한다", async (_, error, message) => {
    handlers["POST /community/qna"] = fail(error);
    await writeQuestion(["a.pdf"]);
    await click("등록 하기");

    expect(text()).toContain(message);
    expect(document.body.querySelector<HTMLInputElement>('input[placeholder="제목을 입력하세요."]')?.value).toBe("질문 제목");
    expect(document.body.querySelector("[contenteditable]")?.textContent).toBe("질문 본문");
    expect(text()).toContain("a.pdf");
    expect(buttons("등록 하기")[0].disabled).toBe(false);
    expect(bodies("POST", "/community/qna/5/files")).toHaveLength(0);
  });
});
