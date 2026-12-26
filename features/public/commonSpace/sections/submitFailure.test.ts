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

const LIST_REFRESH_ERROR =
  "과제 제출은 완료되었으나 최신 목록을 불러오지 못했습니다. 새로고침하거나 다시 시도해 주세요.";
const DETAIL_REFRESH_ERROR =
  "과제 제출은 완료되었으나 최신 제출 정보를 불러오지 못했습니다. 새로고침하거나 다시 시도해 주세요.";
const UNKNOWN_MESSAGE =
  "제출 상태를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.";
const CANCEL_REFRESH_ERROR =
  "과제 제출 취소는 완료되었으나 최신 정보를 불러오지 못했습니다. 새로고침하거나 다시 시도해 주세요.";
const PARTIAL_IMAGE_ERROR =
  "답변은 등록되었으나 일부 첨부 이미지 업로드에 실패했습니다. 실패한 이미지만 다시 시도해 주세요.";
const IMAGE_ERROR =
  "답변은 등록되었으나 첨부 이미지 업로드에 실패했습니다. 이미지만 다시 시도해 주세요.";
const PARTIAL_UPLOAD_ERROR =
  "질문은 등록되었으나 일부 첨부파일 업로드에 실패했습니다. 실패한 파일만 다시 업로드하거나 등록된 질문으로 이동할 수 있습니다.";
const UPLOAD_ERROR =
  "질문은 등록되었으나 첨부파일 업로드에 실패했습니다. 첨부파일만 다시 업로드하거나 등록된 질문으로 이동할 수 있습니다.";

/** `메서드 경로`별 응답입니다. 테스트마다 필요한 항목만 바꿔 실패를 재현합니다. */
let handlers: Record<string, (body: unknown) => unknown>;
let container: HTMLDivElement;
let root: Root;

/** 서버가 상태 코드와 본문으로 응답한 실패를 만듭니다. */
function httpError(status: number, message?: string, method = "post") {
  const config = { headers: new AxiosHeaders(), method };
  return new AxiosError("failed", "ERR", config, null, {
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

/** 주어진 오류로 거부되는 응답을 만듭니다. */
const fail = (error: unknown) => () => Promise.reject(error);

/** 대기 중인 요청과 상태 갱신을 모두 반영합니다. */
async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function render(element: ReactElement) {
  await act(async () => root.render(element));
  await flush();
}

/** 제출 팝업(Portal)까지 포함한 화면 전체 문구입니다. */
const text = () => document.body.textContent ?? "";

function buttons(label: string) {
  return [...document.body.querySelectorAll("button")].filter(
    (button) => button.textContent === label,
  );
}

async function click(label: string) {
  const [button] = buttons(label);
  expect(button, label).toBeDefined();
  await act(async () => button.click());
  await flush();
}

/** React가 감지하도록 입력창의 값을 바꿉니다. */
async function type(selector: string, value: string) {
  const field = document.body.querySelector<HTMLTextAreaElement | HTMLInputElement>(selector)!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value")!.set!.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function attach(selector: string, names: string[], mimeType = "image/png") {
  const input = document.body.querySelector<HTMLInputElement>(selector)!;
  Object.defineProperty(input, "files", {
    configurable: true,
    value: names.map((name) => new File(["x"], name, { type: mimeType })),
  });
  await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));
}

/** 특정 요청의 본문을 요청 순서대로 반환합니다. */
function bodies(method: string, url: string) {
  return request.mock.calls
    .filter(([calledMethod, calledUrl]) => calledMethod === method && calledUrl === url)
    .map(([, , body]) => body);
}

/** 업로드 요청에 담긴 파일 이름을 요청별로 반환합니다. */
function uploadedNames(url: string) {
  return bodies("POST", url).map((body) =>
    (body as FormData).getAll("files").map((file) => (file as File).name),
  );
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  URL.createObjectURL = () => "blob:preview";
  URL.revokeObjectURL = () => {};

  const project = {
    title: "과제 하나",
    description: "설명",
    startDate: "2026-01-01T00:00:00",
    status: "ACTIVE",
  };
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
  const screens = [
    ["목록", () => createElement(AssignmentSection, { partId: "all" })],
    ["상세", () => createElement(AssignmentDetailSection, { partId: "all", assignmentId: 7 })],
  ] as const;

  it.each([
    ...screens,
    ["홈", () => createElement(HomeSection, { partId: "all" })],
  ] as const)("%s: 500이면 미제출 대신 확인 실패를 안내하고, 다시 시도하면 실제 상태를 복원한다", async (_, element) => {
    handlers["GET /projects/7/submit"] = fail(httpError(500, undefined, "get"));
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
  const forms = [
    ["댓글", "POST /notice/3/comments", () => createElement(NoticeDetailSection, { partId: "all", noticeId: 3 })],
    ["답변", "POST /community/qna/5/answer", () => createElement(QnaDetailSection, { partId: "all", qnaId: 5 })],
  ] as const;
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
    handlers[key] = fail(httpError(500, undefined, "get"));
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

describe("질문 등록", () => {
  /** 등록할 수 있는 상태까지 작성합니다. */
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
