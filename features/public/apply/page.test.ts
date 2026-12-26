// @vitest-environment jsdom
import { AxiosError, type InternalAxiosRequestConfig } from "axios";
import { act, createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AUTH_CHANGED_EVENT, UPLOAD_TIMEOUT_MS } from "@/lib/axios";
import { UPLOAD_TIMEOUT_MESSAGE } from "@/lib/uploadValidation";
import {
  createApplicationDraft,
  getActiveRecruitment,
  getApplicationDetail,
  getApplications,
  getDocumentQuestions,
  submitApplication,
  updateApplicationDraft,
  updateSubmittedApplication,
  uploadApplicationFile,
} from "./api";
import ApplyPage from "./page";
import { portfolioErrorMessages } from "./portfolioValidation";
import type {
  ActiveRecruitmentResponse,
  ApplicationDetailResponse,
  ApplicationListItem,
} from "./types";

/** 화면이 요청한 이동을 기록하고 주소의 쿼리를 바꿀 수 있는 가짜 라우터입니다. */
const navigation = vi.hoisted(() => ({
  params: new URLSearchParams(),
  replace: vi.fn(),
}));

vi.mock("next/navigation", () => {
  /** 실제 useRouter처럼 렌더링 사이에 참조가 유지되는 라우터입니다. */
  const router = { replace: navigation.replace };
  return {
    useRouter: () => router,
    useSearchParams: () => navigation.params,
  };
});

vi.mock("next/image", async () => {
  const { createElement: create } = await import("react");
  return {
    default: ({ src, alt }: { src: string; alt: string }) =>
      create("img", { src, alt }),
  };
});

vi.mock("./api", () => ({
  createApplicationDraft: vi.fn(),
  getActiveRecruitment: vi.fn(),
  getApplicationDetail: vi.fn(),
  getApplications: vi.fn(),
  getDocumentQuestions: vi.fn(),
  submitApplication: vi.fn(),
  updateApplicationDraft: vi.fn(),
  updateSubmittedApplication: vi.fn(),
  uploadApplicationFile: vi.fn(),
}));

/** 테스트마다 새로 만드는 React 루트입니다. */
let root: Root;
/** 화면을 렌더링하고 조회할 DOM 요소입니다. */
let container: HTMLDivElement;

/** 화면이 저장이나 제출을 위해 호출하는 모든 쓰기 API입니다. */
const writeApis = [
  createApplicationDraft,
  submitApplication,
  updateApplicationDraft,
  updateSubmittedApplication,
  uploadApplicationFile,
];

/** 지연 응답을 원하는 순서로 완료하기 위한 Promise 제어기입니다. */
function createDeferred<T>() {
  /** 요청 성공 시점을 정하는 함수입니다. */
  let resolve!: (value: T) => void;
  /** 요청 실패 시점을 정하는 함수입니다. */
  let reject!: (reason: unknown) => void;
  /** 화면에 전달할 지연 응답입니다. */
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

/**
 * 지정한 정보를 UTF-8 payload에 담은 JWT를 만듭니다. 서명은 화면이 읽지 않아 임의 값을 넣습니다.
 *
 * @param claims payload에 담을 값
 * @param signature 같은 계정의 재발급 토큰을 구분할 서명
 */
const createToken = (claims: Record<string, unknown>, signature = "sign") =>
  `header.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.${signature}`;

/** Node 버전에 따라 내장 localStorage가 jsdom 저장소를 가리므로 테스트용 메모리 저장소로 대체합니다. */
function createMemoryStorage(): Pick<Storage, "getItem" | "setItem" | "removeItem"> {
  /** 저장한 키와 값입니다. */
  const items = new Map<string, string>();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
  };
}

/** 상태 변경과 이어지는 비동기 응답 처리를 모두 반영합니다. */
async function run(action: () => unknown = () => {}) {
  await act(async () => {
    await action();
    // 여러 단계로 이어지는 조회와 저장이 끝나도록 매크로태스크까지 기다립니다.
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/** 지원서 화면을 렌더링하고 초기 조회를 반영합니다. */
const renderPage = () => run(() => root.render(createElement(ApplyPage)));

/** 저장된 토큰을 바꾸고 화면에 바로 알립니다. 이어지는 비동기 처리는 기다리지 않습니다. */
function dispatchToken(token: string | null, eventName = AUTH_CHANGED_EVENT) {
  if (token === null) {
    localStorage.removeItem("accessToken");
  } else {
    localStorage.setItem("accessToken", token);
  }
  window.dispatchEvent(new Event(eventName));
}

/** 저장된 토큰을 바꾸고 이어지는 재조회까지 반영합니다. */
const changeToken = (...args: Parameters<typeof dispatchToken>) =>
  run(() => dispatchToken(...args));

/** 화면에 표시된 문자열입니다. */
const getText = () => container.textContent ?? "";

/** 문구가 정확히 일치하는 버튼을 모두 찾습니다. */
const findButtons = (label: string) =>
  [...container.querySelectorAll("button")].filter(
    (button) => button.textContent === label,
  );

/** 문구가 정확히 일치하는 첫 버튼입니다. 없으면 테스트를 실패시킵니다. */
function getButton(label: string) {
  const [button] = findButtons(label);
  if (!button) throw new Error(`버튼을 찾을 수 없음: ${label}`);
  return button;
}

/** 문구가 일치하는 첫 버튼을 누릅니다. */
const click = (label: string) => run(() => getButton(label).click());

/** 답변 입력란의 현재 값입니다. 공통 질문이 먼저, 선택한 파트의 질문이 나중에 나옵니다. */
const getAnswers = () =>
  [...container.querySelectorAll("textarea")].map((textarea) => textarea.value);

/** 사용자가 입력한 것처럼 값을 바꾸고 change 핸들러를 실행합니다. */
const type = (element: HTMLInputElement | HTMLTextAreaElement, value: string) =>
  run(() => {
    // React가 추적하는 값과 달라야 change로 인식하므로 원래 setter를 직접 호출합니다.
    Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(element),
      "value",
    )!.set!.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });

/** 순서로 지정한 답변 입력란에 값을 입력합니다. */
const typeAnswer = (index: number, value: string) =>
  type(container.querySelectorAll("textarea")[index], value);

/** 포트폴리오 링크 입력란입니다. */
const getUrlInput = () =>
  container.querySelector<HTMLInputElement>("#portfolio-url")!;

/** 첫 번째는 새 파일을 추가하는 입력, 두 번째는 기존 파일을 교체하는 입력입니다. */
const getFileInputs = () => [
  ...container.querySelectorAll<HTMLInputElement>('input[type="file"]'),
];

/** 파일 입력의 change 핸들러를 바로 실행합니다. 이어지는 업로드는 기다리지 않습니다. */
function dispatchFiles(input: HTMLInputElement, files: File[]) {
  Object.defineProperty(input, "files", { value: files, configurable: true });
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

/** 파일 입력에서 파일을 선택하고 이어지는 업로드까지 반영합니다. */
const selectFiles = (input: HTMLInputElement, files: File[]) =>
  run(() => dispatchFiles(input, files));

/** 내용이 있는 PDF 파일을 만듭니다. */
const createPdf = (name: string) =>
  new File(["내용"], name, { type: "application/pdf" });

/** 업로드 전용 제한 시간을 넘긴 요청의 오류를 만듭니다. */
const createUploadTimeoutError = () =>
  new AxiosError("timeout exceeded", "ECONNABORTED", {
    timeout: UPLOAD_TIMEOUT_MS,
  } as InternalAxiosRequestConfig);

/** 서류 접수 중인 모집입니다. 실행 시점과 무관하게 지원 기간에 포함됩니다. */
const recruitment: ActiveRecruitmentResponse = {
  recruitmentId: 7,
  phaseType: "DOC_OPEN",
  startAt: "2020-01-01T00:00:00",
  endAt: "2099-12-31T23:59:59",
};

/** 순서가 섞인 질문 목록입니다. 화면은 order 순서로 표시해야 합니다. */
const questions = [
  { questionId: 21, category: "BACKEND", order: 5, content: "백엔드 질문" },
  { questionId: 2, category: "COMMON", order: 2, content: "공통 둘째" },
  { questionId: 1, category: "COMMON", order: 1, content: "공통 첫째" },
  {
    questionId: 12,
    category: "FRONTEND",
    order: 4,
    content: "프론트 코드\\n\\n```python\nfor i in 1:\n  print('a')\n```",
  },
  { questionId: 11, category: "FRONTEND", order: 3, content: "프론트 첫째" },
  { questionId: 41, category: "PM_DESIGN", order: 6, content: "기획 질문" },
] as const;

/** 목록과 상세 조회에 함께 사용할 기존 지원서를 준비합니다. */
function mockApplication(
  detail: Partial<ApplicationDetailResponse> = {},
  item: Partial<ApplicationListItem> = {},
) {
  vi.mocked(getApplications).mockResolvedValue({
    items: [
      { applicationId: 3, recruitmentId: 1, applyPart: "AI_ML", status: "SUBMITTED" },
      {
        applicationId: 30,
        recruitmentId: 7,
        applyPart: "BACKEND",
        status: "DRAFT",
        ...item,
      },
    ],
    page: { page: 0, size: 20, totalElements: 2, totalPages: 1 },
  });
  vi.mocked(getApplicationDetail).mockResolvedValue({
    serverTime: "2026-01-01T00:00:00",
    applicationId: 30,
    recruitmentId: 7,
    applyPart: "BACKEND",
    status: "DRAFT",
    submittedAt: "",
    portfolioUrl: "https://example.com/me",
    answers: [
      { questionId: 21, answer: "백엔드 답" },
      { questionId: 1, answer: "공통 답1" },
      { questionId: 2, answer: "공통 답2" },
    ],
    files: [{ fileId: 100, originalName: "기존.pdf", size: 1, url: "" }],
    ...detail,
  });
}

/** 저장 API로 마지막에 보낸 요청 본문입니다. */
const getLastPayload = (api: typeof updateApplicationDraft) =>
  vi.mocked(api).mock.lastCall?.[1];

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // jsdom이 구현하지 않은 모달과 스크롤 동작을 화면이 확인하는 만큼만 대신합니다.
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.open = true;
  });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.open = false;
  });
  Element.prototype.scrollIntoView = vi.fn();

  vi.stubGlobal("localStorage", createMemoryStorage());
  localStorage.setItem("accessToken", createToken({ loginId: "kim" }));
  navigation.params = new URLSearchParams();
  vi.mocked(getActiveRecruitment).mockResolvedValue(recruitment);
  vi.mocked(getDocumentQuestions).mockResolvedValue({
    recruitmentId: 7,
    questions: [...questions],
  });
  vi.mocked(getApplications).mockResolvedValue({
    items: [],
    page: { page: 0, size: 20, totalElements: 0, totalPages: 0 },
  });
  vi.mocked(createApplicationDraft).mockResolvedValue({ applicationId: 50 });
  vi.mocked(updateApplicationDraft).mockImplementation(async (applicationId) => ({
    applicationId,
    status: "DRAFT",
    updatedAt: "",
    portfolioUrl: "",
  }));
  vi.mocked(updateSubmittedApplication).mockImplementation(async (applicationId) => ({
    applicationId,
    status: "SUBMITTED",
    updatedAt: "",
    portfolioUrl: "",
  }));
  vi.mocked(submitApplication).mockImplementation(async (applicationId) => ({
    applicationId,
    status: "SUBMITTED",
    submittedAt: "",
    portfolioUrl: "",
  }));
  /** 업로드할 때마다 1씩 증가하는 서버 파일 ID입니다. */
  let nextFileId = 500;
  vi.mocked(uploadApplicationFile).mockImplementation(async (_id, file) => ({
    fileId: (nextFileId += 1),
    originalName: file.name,
    size: file.size,
  }));

  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await run(() => root.unmount());
  container.remove();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

describe("초기 조회", () => {
  it("로그인하지 않았으면 조회하지 않고 로그인 화면으로 보낸다", async () => {
    localStorage.removeItem("accessToken");
    await renderPage();
    expect(navigation.replace.mock.calls).toEqual([["/auth"]]);
    expect(getActiveRecruitment).not.toHaveBeenCalled();
    expect(getText()).toBe("모집 정보를 불러오는 중입니다.");
  });

  it("진행 중인 모집이 없거나 모집·질문 조회에 실패하면 폼 대신 안내를 표시한다", async () => {
    vi.mocked(getActiveRecruitment).mockResolvedValueOnce(null);
    await renderPage();
    expect(getText()).toBe("현재 진행중인 모집이 없습니다.");

    vi.mocked(getDocumentQuestions).mockRejectedValueOnce(new Error("실패"));
    await changeToken(createToken({ loginId: "lee" }));
    expect(getText()).toBe(
      "모집 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.",
    );
    expect(getApplications).not.toHaveBeenCalled();
  });

  it("지원 기간 전이면 KST 모집 기간을 안내한다", async () => {
    vi.mocked(getActiveRecruitment).mockResolvedValue({
      ...recruitment,
      startAt: "2098-03-01T09:00:00",
      endAt: "2098-03-10T15:00:00Z",
    });
    await renderPage();
    // 시각 표기는 실행 환경의 언어 데이터마다 달라, KST로 바뀐 날짜만 확인합니다.
    expect(getText()).toMatch(
      /^현재는 지원 기간이 아닙니다\.모집 기간: 2098\. 3\. 1\. .+ ~ 2098\. 3\. 11\. /,
    );
    expect(getDocumentQuestions).not.toHaveBeenCalled();
  });

  it.each([
    ["접수 단계가 아니면", { phaseType: "DOC_CLOSED" as const }],
    ["지원 기간이 끝났으면", { endAt: "2020-01-02T00:00:00" }],
  ])("%s 요청한 지원서 ID를 유지해 결과 화면으로 보낸다", async (_name, change) => {
    navigation.params = new URLSearchParams("applicationId=30");
    vi.mocked(getActiveRecruitment).mockResolvedValue({ ...recruitment, ...change });
    await renderPage();
    expect(navigation.replace.mock.calls).toEqual([
      ["/14/result?applicationId=30&recruitmentId=7"],
    ]);
    expect(getDocumentQuestions).not.toHaveBeenCalled();
  });

  it.each([
    ["미래 시작·잘못된 종료", "2098-02-01T09:00:00", "2098-02-29T10:00:00"],
    ["지난 시작·잘못된 종료", "2020-01-01T00:00:00", "2099-02-30T00:00:00"],
    ["잘못된 시작·미래 종료", "invalid", "2099-12-31T23:59:59"],
    ["빈 시작과 종료", "", ""],
    ["시작과 종료가 뒤바뀜", "2099-12-31T23:59:59", "2020-01-01T00:00:00"],
    ["시작과 종료가 같음", "2020-01-01T00:00:00", "2020-01-01T00:00:00"],
  ])("모집 기간이 유효하지 않으면(%s) 질문을 조회하지 않고 작성을 막는다", async (_name, startAt, endAt) => {
    vi.mocked(getActiveRecruitment).mockResolvedValue({ ...recruitment, startAt, endAt });
    await renderPage();
    expect(getText()).toMatch(/^현재는 지원 기간이 아닙니다\.모집 기간: /);
    expect(getText()).not.toMatch(/Invalid|NaN/);
    expect(getDocumentQuestions).not.toHaveBeenCalled();
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  it("종료 직전까지 질문을 조회하고 종료 시각부터는 결과 화면으로 보낸다", async () => {
    /** 한국 시간 2099년 12월 31일 23시 59분 59초인 종료 시각(ms)입니다. */
    const end = Date.parse("2099-12-31T14:59:59Z");
    /** 화면이 지원 기간과 비교하는 현재 시각입니다. */
    const clock = vi.spyOn(Date, "now").mockReturnValue(end - 1);
    await renderPage();
    expect(getDocumentQuestions).toHaveBeenCalledTimes(1);
    expect(navigation.replace).not.toHaveBeenCalled();

    clock.mockReturnValue(end);
    await changeToken(createToken({ loginId: "lee" }));
    clock.mockRestore();
    expect(getDocumentQuestions).toHaveBeenCalledTimes(1);
    expect(navigation.replace.mock.calls).toEqual([["/14/result?recruitmentId=7"]]);
  });

  it("신규 작성이면 질문을 순서대로 표시하고 질문이 있는 첫 파트를 선택한다", async () => {
    await renderPage();
    expect(getAnswers()).toEqual(["", "", "", ""]);
    expect(getText()).toMatch(
      /공통 첫째.*공통 둘째.*파트별 질문.*프론트 첫째.*프론트 코드.*QuestionCodePYTHON/,
    );
    expect(container.querySelector("code")?.textContent).toBe("for i in 1:");
    expect(getButton("FRONT-END").className).toContain("bg-main-1");
    expect(getApplicationDetail).not.toHaveBeenCalled();

    vi.mocked(getDocumentQuestions).mockResolvedValue({
      recruitmentId: 7,
      questions: questions.filter(({ category }) => category !== "FRONTEND"),
    });
    await changeToken(createToken({ loginId: "lee" }));
    expect(getButton("BACK-END").className).toContain("bg-main-1");
  });

  it("기존 지원서의 파트, 답변, 링크, 첨부를 복원한다", async () => {
    mockApplication({
      files: [
        { fileId: 100, originalName: "기존.pdf", size: 1, url: "" },
        { fileId: 101, originalName: " ", size: 1, url: "" },
      ],
    });
    await renderPage();
    expect(getApplicationDetail).toHaveBeenCalledExactlyOnceWith(30);
    expect(getButton("BACK-END").className).toContain("bg-main-1");
    expect(getAnswers()).toEqual(["공통 답1", "공통 답2", "백엔드 답"]);
    expect(getUrlInput().value).toBe("https://example.com/me");
    expect(getText()).toContain("2/3개 파일 업로드됨");
    expect(getText()).toContain("1. 기존.pdf");
    expect(getText()).toContain("2. 첨부파일-101");
  });

  it("제출한 지원서는 상세를 조회하지 않고 완료 화면으로 보낸다", async () => {
    mockApplication({}, { status: "SUBMITTED" });
    await renderPage();
    expect(navigation.replace.mock.calls).toEqual([
      ["/14/apply/complete?applicationId=30"],
    ]);
    expect(getApplicationDetail).not.toHaveBeenCalled();
  });

  it("목록은 DRAFT여도 상세가 SUBMITTED이면 완료 화면으로 보내고 폼을 열지 않는다", async () => {
    mockApplication({ status: "SUBMITTED" });
    await renderPage();
    expect(navigation.replace.mock.calls).toEqual([
      ["/14/apply/complete?applicationId=30"],
    ]);
    expect(getText()).toBe("모집 정보를 불러오는 중입니다.");
  });

  it("URL로 요청한 제출 지원서는 수정 화면을 연다", async () => {
    navigation.params = new URLSearchParams("applicationId=30");
    mockApplication({ status: "SUBMITTED" }, { status: "SUBMITTED" });
    await renderPage();
    expect(navigation.replace).not.toHaveBeenCalled();
    expect(getButton("수정하기").disabled).toBe(false);
    expect(findButtons("제출하기")).toHaveLength(0);
  });

  it("서버가 금지한 수정과 제출을 비활성화한다", async () => {
    mockApplication({}, { canEdit: false, canSubmit: false });
    await renderPage();
    expect(getButton("지원서 임시 저장하기").disabled).toBe(true);
    expect(getButton("제출하기").disabled).toBe(true);
    expect(getButton("FRONT-END").disabled).toBe(true);
    expect(getUrlInput().disabled).toBe(true);
    expect([...container.querySelectorAll("textarea")].every((item) => item.disabled)).toBe(true);
    expect(getFileInputs().every((input) => input.disabled)).toBe(true);
  });

  it.each([
    ["목록", getApplications],
    ["상세", getApplicationDetail],
  ])("기존 지원서 %s 조회에 실패하면 폼을 막고 다시 시도로 복원한다", async (_name, api) => {
    mockApplication();
    vi.mocked(api).mockRejectedValueOnce(new Error("실패"));
    await renderPage();
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      "기존 지원서를 불러오지 못했습니다.일시적인 오류가 발생해 작성 중인 지원서 정보를 확인하지 못했습니다. 기존 답변이 덮어씌워지지 않도록 저장과 제출이 일시 중단되었습니다.다시 시도",
    );
    expect(container.querySelectorAll("textarea, input")).toHaveLength(0);
    expect(container.querySelectorAll("button")).toHaveLength(1);

    await click("다시 시도");
    expect(getAnswers()).toEqual(["공통 답1", "공통 답2", "백엔드 답"]);
    writeApis.forEach((write) => expect(write).not.toHaveBeenCalled());
  });
});

describe("계정과 조회 순번 보호", () => {
  it("같은 계정의 토큰 재발급에서는 작성 중인 답변을 유지한다", async () => {
    await renderPage();
    await typeAnswer(0, "작성 중");
    await changeToken(createToken({ loginId: " kim ", exp: 2 }, "new"));
    await changeToken(createToken({ loginId: "kim", exp: 3 }), "storage");
    expect(getAnswers()[0]).toBe("작성 중");
    expect(getActiveRecruitment).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["한글 아이디가 다르면", { loginId: "김멋사" }, { loginId: "이멋사" }],
    ["식별자 필드가 다르면", { sub: "7" }, { userId: 7 }],
    ["빈 loginId를 건너뛴 값이 다르면", { loginId: " ", sub: "a" }, { loginId: " ", sub: "b" }],
    ["식별자가 없는 토큰이 바뀌면", { exp: 1 }, { exp: 2 }],
  ])("%s 다른 계정으로 보고 입력을 비운 뒤 다시 조회한다", async (_name, before, after) => {
    localStorage.setItem("accessToken", createToken(before));
    await renderPage();
    await typeAnswer(0, "이전 계정 답변");
    await type(getUrlInput(), "https://old.example.com");
    await changeToken(createToken(after), "storage");
    expect(getActiveRecruitment).toHaveBeenCalledTimes(2);
    expect(getAnswers()).toEqual(["", "", "", ""]);
    expect(getUrlInput().value).toBe("");
  });

  it("로그아웃하면 입력을 즉시 가리고 로그인 화면으로 보낸다", async () => {
    await renderPage();
    await typeAnswer(0, "작성 중");
    await changeToken(null);
    expect(getText()).toBe("모집 정보를 불러오는 중입니다.");
    expect(navigation.replace.mock.calls).toEqual([["/auth"]]);
  });

  it("이전 계정의 늦은 조회 응답을 새 계정 화면에 반영하지 않는다", async () => {
    mockApplication();
    /** 계정을 바꾼 뒤에 도착시킬 이전 계정의 상세 응답입니다. */
    const late = createDeferred<ApplicationDetailResponse>();
    /** 두 계정의 응답을 만들 기존 지원서 상세입니다. */
    const detail = await getApplicationDetail(30);
    vi.mocked(getApplicationDetail).mockReturnValueOnce(late.promise);
    await renderPage();

    vi.mocked(getApplicationDetail).mockResolvedValue({
      ...detail,
      answers: [{ questionId: 1, answer: "새 계정 답" }],
    });
    await changeToken(createToken({ loginId: "lee" }));
    await run(() => late.resolve(detail));
    expect(getAnswers()).toEqual(["새 계정 답", "", ""]);
  });

  it("이벤트보다 먼저 저장소의 계정이 바뀌면 늦은 응답과 새 저장을 모두 막는다", async () => {
    await renderPage();
    localStorage.setItem("accessToken", createToken({ loginId: "lee" }));
    await click("지원서 임시 저장하기");
    writeApis.forEach((write) => expect(write).not.toHaveBeenCalled());
  });

  it.each([
    ["로그아웃", () => changeToken(null)],
    ["계정 전환", () => changeToken(createToken({ loginId: "lee" }))],
    ["언마운트", () => run(() => root.render(null))],
  ])("%s 뒤에는 늦은 저장 응답으로 제출이나 완료 이동을 이어 가지 않는다", async (_name, invalidate) => {
    mockApplication();
    /** 완료 시점을 직접 정하는 저장 응답입니다. */
    const saved = createDeferred<Awaited<ReturnType<typeof updateApplicationDraft>>>();
    vi.mocked(updateApplicationDraft).mockReturnValueOnce(saved.promise);
    await renderPage();
    await click("제출하기");
    await click("최종 제출");
    expect(updateApplicationDraft).toHaveBeenCalledTimes(1);

    await invalidate();
    expect(container.querySelector("dialog")).toBeNull();
    await run(() =>
      saved.resolve({ applicationId: 30, status: "DRAFT", updatedAt: "", portfolioUrl: "" }),
    );
    expect(submitApplication).not.toHaveBeenCalled();
    expect(navigation.replace.mock.calls.flat().join()).not.toContain("complete");
  });

  it("제출 응답이 계정 전환보다 늦으면 완료 화면으로 이동하지 않는다", async () => {
    mockApplication();
    /** 완료 시점을 직접 정하는 제출 응답입니다. */
    const submitted = createDeferred<Awaited<ReturnType<typeof submitApplication>>>();
    vi.mocked(submitApplication).mockReturnValueOnce(submitted.promise);
    await renderPage();
    await click("제출하기");
    await click("최종 제출");
    await changeToken(createToken({ loginId: "lee" }));
    await run(() =>
      submitted.resolve({ applicationId: 30, status: "SUBMITTED", submittedAt: "", portfolioUrl: "" }),
    );
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  it("재조회는 진행 중인 저장이 끝난 뒤 시작하고, 늦은 DRAFT 응답이 SUBMITTED를 덮지 않는다", async () => {
    mockApplication();
    /** 완료 시점을 직접 정하는 저장 응답입니다. */
    const saved = createDeferred<Awaited<ReturnType<typeof updateApplicationDraft>>>();
    vi.mocked(updateApplicationDraft).mockReturnValueOnce(saved.promise);
    await renderPage();
    await click("지원서 임시 저장하기");
    expect(getButton("저장 중...").disabled).toBe(true);

    navigation.params = new URLSearchParams("applicationId=30");
    mockApplication({ status: "SUBMITTED" }, { status: "SUBMITTED" });
    await renderPage();
    expect(getActiveRecruitment).toHaveBeenCalledTimes(1);
    expect(getText()).toBe("모집 정보를 불러오는 중입니다.");

    await run(() =>
      saved.resolve({ applicationId: 30, status: "DRAFT", updatedAt: "", portfolioUrl: "" }),
    );
    expect(getActiveRecruitment).toHaveBeenCalledTimes(2);
    expect(getButton("수정하기").disabled).toBe(false);
    expect(getText()).not.toContain("임시 저장이 완료되었습니다.");
  });
});

describe("저장과 제출", () => {
  it("첫 저장은 지원서를 생성하고 이후에는 같은 지원서를 수정한다", async () => {
    await renderPage();
    await typeAnswer(0, "공통");
    await typeAnswer(3, "프론트");
    await type(getUrlInput(), "  https://example.com ");
    await click("지원서 임시 저장하기");
    expect(createApplicationDraft).toHaveBeenCalledExactlyOnceWith(7, {
      applyPart: "FRONTEND",
      portfolioUrl: "https://example.com",
      answers: [
        { questionId: 1, answer: "공통" },
        { questionId: 2, answer: "" },
        { questionId: 11, answer: "" },
        { questionId: 12, answer: "프론트" },
      ],
      fileIds: [],
      submittedAt: expect.any(String),
    });
    expect(getText()).toContain("임시 저장이 완료되었습니다.");

    await click("BACK-END");
    await typeAnswer(2, "백엔드");
    await click("지원서 임시 저장하기");
    expect(createApplicationDraft).toHaveBeenCalledTimes(1);
    expect(updateApplicationDraft).toHaveBeenCalledExactlyOnceWith(50, {
      applyPart: "BACKEND",
      portfolioUrl: "https://example.com",
      answers: [
        { questionId: 1, answer: "공통" },
        { questionId: 2, answer: "" },
        { questionId: 21, answer: "백엔드" },
      ],
      fileIds: [],
    });

    await click("FRONT-END");
    expect(getAnswers()).toEqual(["공통", "", "", "프론트"]);
  });

  it("저장에 실패하면 문구를 표시하고 다시 저장할 수 있다", async () => {
    vi.mocked(createApplicationDraft).mockRejectedValueOnce(new Error("실패"));
    await renderPage();
    await click("지원서 임시 저장하기");
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      "임시 저장에 실패했습니다. 잠시 후 다시 시도해주세요.",
    );
    await click("지원서 임시 저장하기");
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(getText()).toContain("임시 저장이 완료되었습니다.");
  });

  it("빈 답변이 있으면 확인 모달을 열지 않는다", async () => {
    mockApplication({ answers: [{ questionId: 1, answer: "답" }, { questionId: 2, answer: " " }] });
    await renderPage();
    await click("제출하기");
    expect(getText()).toContain("필수 질문 답변을 모두 작성한 뒤 제출해주세요.");
    expect(container.querySelector("dialog")).toBeNull();
  });

  it("기획/디자인 파트는 포트폴리오 누락과 잘못된 링크를 막고 링크 입력란으로 이동한다", async () => {
    mockApplication({
      applyPart: "PM_DESIGN",
      portfolioUrl: "",
      files: [],
      answers: [1, 2, 41].map((questionId) => ({ questionId, answer: "답" })),
    });
    await renderPage();
    expect(getUrlInput().getAttribute("aria-invalid")).toBe("false");
    await click("제출하기");
    /** 포트폴리오 영역에 표시된 오류 문구입니다. 없으면 undefined입니다. */
    const getError = () => container.querySelector("#portfolio-error")?.textContent;
    expect(getError()).toBe(portfolioErrorMessages.missing);
    expect(getUrlInput().getAttribute("aria-describedby")).toBe("portfolio-error");
    expect(document.activeElement).toBe(getUrlInput());
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ block: "center" });

    await run(() => container.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
    expect(getError()).toBeUndefined();
    await type(getUrlInput(), "example.com");
    expect(getError()).toBe(portfolioErrorMessages.invalidUrl);
    await click("제출하기");
    expect(container.querySelector("dialog")).toBeNull();

    await type(getUrlInput(), "");
    await click("제출하기");
    expect([...container.querySelectorAll("dd")].map((item) => item.textContent)).toEqual([
      "PM / DESIGN",
      "신입생으로 포트폴리오 제출 면제 대상입니다.",
    ]);
  });

  it("확인 모달은 Esc와 취소로 닫고, 확정하면 저장한 뒤 제출하고 완료 화면으로 이동한다", async () => {
    mockApplication();
    await renderPage();
    await click("제출하기");
    expect([...container.querySelectorAll("dd")].map((item) => item.textContent)).toEqual([
      "BACK-END",
      "https://example.com/me",
      "기존.pdf",
    ]);
    /** 확인 모달에서 Esc를 누른 것처럼 cancel 이벤트를 보냅니다. */
    const pressEscape = () =>
      run(() =>
        container.querySelector("dialog")!.dispatchEvent(new Event("cancel", { cancelable: true })),
      );
    await pressEscape();
    expect(container.querySelector("dialog")).toBeNull();
    await click("제출하기");
    await click("취소");
    expect(container.querySelector("dialog")).toBeNull();
    writeApis.forEach((write) => expect(write).not.toHaveBeenCalled());

    /** 완료 시점을 직접 정하는 제출 응답입니다. */
    const submitted = createDeferred<Awaited<ReturnType<typeof submitApplication>>>();
    vi.mocked(submitApplication).mockReturnValueOnce(submitted.promise);
    await click("제출하기");
    await click("최종 제출");
    expect(getLastPayload(updateApplicationDraft)).toMatchObject({ applyPart: "BACKEND", fileIds: [100] });
    expect(getLastPayload(updateApplicationDraft)).not.toHaveProperty("submittedAt");
    expect(getButton("최종 제출").disabled).toBe(true);
    expect(getButton("취소").disabled).toBe(true);
    expect(getButton("제출 중...").disabled).toBe(true);
    await pressEscape();
    expect(container.querySelector("dialog")).not.toBeNull();

    await run(() =>
      submitted.resolve({ applicationId: 30, status: "SUBMITTED", submittedAt: "", portfolioUrl: "" }),
    );
    expect(submitApplication).toHaveBeenCalledExactlyOnceWith(30);
    expect(navigation.replace.mock.calls).toEqual([["/14/apply/complete?applicationId=30"]]);
    expect(container.querySelector("dialog")).toBeNull();
  });

  it("신규 지원서 제출이 실패하면 모달을 닫고, 재시도는 생성한 지원서를 재사용한다", async () => {
    vi.mocked(submitApplication).mockRejectedValueOnce(new Error("실패"));
    await renderPage();
    for (const index of [0, 1, 2, 3]) await typeAnswer(index, "답");
    await click("제출하기");
    expect(container.querySelectorAll("dd")[1].textContent).toBe("-");
    await click("최종 제출");
    expect(container.querySelector("dialog")).toBeNull();
    expect(getText()).toContain("지원서 제출에 실패했습니다. 잠시 후 다시 시도해주세요.");
    expect(navigation.replace).not.toHaveBeenCalled();

    await click("제출하기");
    await click("최종 제출");
    expect(createApplicationDraft).toHaveBeenCalledTimes(1);
    expect(updateApplicationDraft).toHaveBeenCalledTimes(1);
    expect(navigation.replace.mock.calls).toEqual([["/14/apply/complete?applicationId=50"]]);
  });

  it("제출한 지원서는 제출용 API로 수정하고 포트폴리오를 다시 검증한다", async () => {
    navigation.params = new URLSearchParams("applicationId=30");
    mockApplication({ status: "SUBMITTED" }, { status: "SUBMITTED" });
    await renderPage();
    await type(getUrlInput(), "잘못된 링크");
    await click("수정하기");
    expect(getText()).toContain(portfolioErrorMessages.invalidUrl);
    expect(updateSubmittedApplication).not.toHaveBeenCalled();

    await type(getUrlInput(), "https://example.com/new");
    await click("수정하기");
    expect(updateSubmittedApplication).toHaveBeenCalledExactlyOnceWith(
      30,
      expect.objectContaining({ portfolioUrl: "https://example.com/new", fileIds: [100] }),
    );
    expect(updateApplicationDraft).not.toHaveBeenCalled();
    expect(getText()).toContain("지원서 수정이 완료되었습니다.");

    vi.mocked(updateSubmittedApplication).mockRejectedValueOnce(new Error("실패"));
    await click("수정하기");
    expect(getText()).toContain("지원서 수정에 실패했습니다. 잠시 후 다시 시도해주세요.");
  });
});

describe("포트폴리오 파일", () => {
  it("일부 파일만 실패하면 성공한 파일을 유지하고 실패한 파일만 다시 시도하거나 제거한다", async () => {
    await renderPage();
    vi.mocked(uploadApplicationFile)
      .mockRejectedValueOnce(createUploadTimeoutError())
      .mockResolvedValueOnce({ fileId: 201, originalName: "b.pdf", size: 1 })
      .mockRejectedValueOnce(new Error("실패"));
    await selectFiles(getFileInputs()[0], ["a.pdf", "b.pdf", "c.pdf"].map(createPdf));
    expect(createApplicationDraft).toHaveBeenCalledTimes(1);
    expect(getText()).toContain("1. b.pdf");
    expect(getText()).toContain(
      "일부 파일 업로드에 실패했습니다. 성공한 파일은 유지되었으며 실패한 파일만 다시 시도할 수 있습니다.",
    );
    expect(getText()).toContain(`a.pdf${UPLOAD_TIMEOUT_MESSAGE}`);
    expect(getText()).toContain("1개 파일 업로드 완료 (1/3)");
    expect(getText()).toContain("PDF만 업로드 가능 (최대 3개, 남은 0개)");
    expect(getFileInputs()[0].disabled).toBe(true);

    await click("지원서 임시 저장하기");
    expect(getLastPayload(updateApplicationDraft)?.fileIds).toEqual([201]);

    vi.mocked(uploadApplicationFile)
      .mockResolvedValueOnce({ fileId: 202, originalName: "a.pdf", size: 1 })
      .mockRejectedValueOnce(new Error("실패"));
    await click("실패 파일 다시 시도");
    expect(getText()).toContain("2. a.pdf");
    expect(findButtons("실패 파일 다시 시도")).toHaveLength(0);
    expect(findButtons("다시 시도")).toHaveLength(1);

    await click("제거");
    expect(findButtons("제거")).toHaveLength(0);
    expect(getText()).toContain("PDF만 업로드 가능 (최대 3개, 남은 1개)");
    await selectFiles(getFileInputs()[0], [createPdf("d.pdf")]);
    expect(getText()).toContain("최대 3개 업로드를 완료했습니다.");
    expect(getText()).toContain("업로드 완료");
    expect(createApplicationDraft).toHaveBeenCalledTimes(1);
  });

  it("모두 실패하면 전체 실패 안내를 표시하고 개별로 다시 시도한다", async () => {
    await renderPage();
    vi.mocked(uploadApplicationFile).mockRejectedValueOnce(new Error("실패"));
    await selectFiles(getFileInputs()[0], [createPdf("a.pdf")]);
    expect(getText()).toContain("파일 업로드에 실패했습니다. 잠시 후 다시 시도해주세요.");
    expect(getText()).not.toContain("파일 업로드 완료");
    await click("다시 시도");
    expect(getText()).toContain("1. a.pdf");
    expect(findButtons("다시 시도")).toHaveLength(0);
  });

  it("지원서를 생성하지 못하면 파일을 보내지 않는다", async () => {
    vi.mocked(createApplicationDraft).mockRejectedValueOnce(new Error("실패"));
    await renderPage();
    await selectFiles(getFileInputs()[0], [createPdf("a.pdf")]);
    expect(uploadApplicationFile).not.toHaveBeenCalled();
    expect(getText()).toContain("파일 업로드에 실패했습니다. 잠시 후 다시 시도해주세요.");
    expect(findButtons("제거")).toHaveLength(0);
  });

  it("PDF가 아니거나 50MB를 넘는 파일을 제외하고, 남은 개수를 넘으면 업로드하지 않는다", async () => {
    mockApplication();
    await renderPage();
    /** 실제로 메모리를 쓰지 않고 크기만 50MB를 넘긴 PDF입니다. */
    const large = createPdf("큰.pdf");
    Object.defineProperty(large, "size", { value: 50 * 1024 * 1024 + 1 });
    await selectFiles(getFileInputs()[0], [large]);
    expect(getText()).toContain("파일 용량이 최대 허용 크기(50MB)를 초과합니다: 큰.pdf");
    expect(uploadApplicationFile).not.toHaveBeenCalled();

    await selectFiles(getFileInputs()[0], ["a.pdf", "b.pdf", "c.pdf"].map(createPdf));
    expect(getText()).toContain(
      "포트폴리오 파일은 최대 3개까지 업로드할 수 있습니다. (남은 업로드 가능 수: 2개)",
    );
    expect(uploadApplicationFile).not.toHaveBeenCalled();

    await selectFiles(getFileInputs()[0], [new File(["x"], "그림.png"), createPdf("a.pdf")]);
    expect(getText()).toContain("지원하지 않는 파일 형식입니다: 그림.png");
    expect(uploadApplicationFile).toHaveBeenCalledExactlyOnceWith(30, expect.objectContaining({ name: "a.pdf" }));
  });

  it("교체에 성공하면 같은 자리를 바꾸고, 실패하거나 취소하면 기존 파일을 유지한다", async () => {
    mockApplication();
    await renderPage();
    const [, replaceInput] = getFileInputs();
    /** 교체 버튼이 파일 선택창을 여는지 확인하는 감시 함수입니다. */
    const openPicker = vi.spyOn(replaceInput, "click");

    await selectFiles(replaceInput, [createPdf("대상 없음.pdf")]);
    expect(uploadApplicationFile).not.toHaveBeenCalled();

    vi.mocked(uploadApplicationFile).mockRejectedValueOnce(new Error("실패"));
    await click("교체");
    expect(openPicker).toHaveBeenCalledTimes(1);
    await selectFiles(replaceInput, [createPdf("새.pdf")]);
    expect(getText()).toContain("파일 교체에 실패했습니다. 잠시 후 다시 시도해주세요.");
    expect(getText()).toContain("1. 기존.pdf");

    await click("교체");
    await selectFiles(replaceInput, [new File(["x"], "그림.png")]);
    expect(getText()).toContain("지원하지 않는 파일 형식입니다: 그림.png");
    await click("교체");
    await selectFiles(replaceInput, []);
    expect(uploadApplicationFile).toHaveBeenCalledTimes(1);

    await click("교체");
    await selectFiles(replaceInput, [createPdf("새.pdf")]);
    expect(getText()).toContain("1. 새.pdf");
    expect(getText()).toContain("파일을 교체했습니다. 저장/수정/제출 시 반영됩니다.");

    await click("삭제");
    expect(getText()).toContain("파일을 목록에서 삭제했습니다. 저장/수정/제출 시 반영됩니다.");
    expect(getText()).toContain("포트폴리오 파일을 선택해 주세요.");
    await click("지원서 임시 저장하기");
    expect(getLastPayload(updateApplicationDraft)?.fileIds).toEqual([]);
  });

  it("업로드 중 계정이 바뀌면 남은 파일을 보내지 않고 실패 목록도 비운다", async () => {
    await renderPage();
    vi.mocked(uploadApplicationFile).mockRejectedValueOnce(new Error("실패"));
    await selectFiles(getFileInputs()[0], [createPdf("a.pdf")]);
    /** 완료 시점을 직접 정하는 업로드 응답입니다. */
    const uploaded = createDeferred<Awaited<ReturnType<typeof uploadApplicationFile>>>();
    vi.mocked(uploadApplicationFile).mockReturnValueOnce(uploaded.promise);
    await selectFiles(getFileInputs()[0], [createPdf("b.pdf"), createPdf("c.pdf")]);
    expect(getText()).toContain("업로드 중...");
    expect(getButton("다시 시도").disabled).toBe(true);

    await changeToken(createToken({ loginId: "lee" }));
    await run(() => uploaded.resolve({ fileId: 300, originalName: "b.pdf", size: 1 }));
    expect(uploadApplicationFile).toHaveBeenCalledTimes(2);
    expect(getText()).toContain("포트폴리오 파일을 선택해 주세요.");
    expect(getText()).not.toMatch(/[abc]\.pdf/);
    expect(getButton("지원서 임시 저장하기").disabled).toBe(false);
  });

  describe.each([
    ["로그아웃", () => dispatchToken(null)],
    ["계정 전환", () => dispatchToken(createToken({ loginId: "lee" }))],
    ["다른 탭의 계정 전환", () => dispatchToken(createToken({ loginId: "lee" }), "storage")],
    ["언마운트", () => flushSync(() => root.render(null))],
  ])("업로드 직전 %s", (_name, invalidate) => {
    /** 업로드를 요청할 때마다 이미 무효화된 화면이었는지 기록합니다. */
    let uploads: boolean[];
    /** 화면을 무효화했는지 여부입니다. */
    let isInvalidated: boolean;
    /** 화면을 무효화하고, 이후의 업로드 요청을 구분하도록 표시합니다. */
    const invalidateScreen = () => {
      invalidate();
      isInvalidated = true;
    };

    beforeEach(() => {
      uploads = [];
      isInvalidated = false;
      vi.mocked(uploadApplicationFile).mockImplementation(async (_id, file) => {
        uploads.push(isInvalidated);
        return { fileId: 900, originalName: file.name, size: 1 };
      });
    });

    it.each([
      ["추가", 0],
      ["교체", 1],
    ])("파일 %s를 이전 지원서로 보내지 않는다", async (action, inputIndex) => {
      mockApplication();
      await renderPage();
      if (action === "교체") await click("교체");
      await run(() => {
        dispatchFiles(getFileInputs()[inputIndex], [createPdf("a.pdf")]);
        invalidateScreen();
      });
      expect(uploads).not.toContain(true);
    });

    it("방금 생성한 이전 지원서로 파일을 보내지 않는다", async () => {
      /** 완료 시점을 직접 정하는 지원서 생성 응답입니다. */
      const created = createDeferred<{ applicationId: number }>();
      vi.mocked(createApplicationDraft).mockReturnValueOnce(created.promise);
      await renderPage();
      await selectFiles(getFileInputs()[0], [createPdf("a.pdf")]);
      await run(async () => {
        created.resolve({ applicationId: 50 });
        // 화면이 생성 응답을 확인한 직후, 업로드를 시작하기 전에 무효화합니다.
        await Promise.resolve();
        invalidateScreen();
      });
      expect(createApplicationDraft).toHaveBeenCalledTimes(1);
      expect(uploads).not.toContain(true);
    });
  });
});

describe("마지막 문항 안내", () => {
  /** 현재 열려 있는 안내의 문자열입니다. 닫혀 있으면 undefined입니다. */
  const getGuide = () => container.querySelector('[role="note"]')?.textContent;
  /** 안내 버튼을 누릅니다. */
  const toggleGuide = () =>
    run(() =>
      container.querySelector<HTMLButtonElement>('[aria-label="마지막 문항 안내 보기"]')!.click(),
    );

  it("파트를 바꾸면 닫히고 같은 파트를 다시 누르면 유지한다", async () => {
    await renderPage();
    await toggleGuide();
    expect(getGuide()).toContain("본인이 프론트엔드라면");
    await click("FRONT-END");
    expect(getGuide()).toContain("본인이 프론트엔드라면");
    await click("BACK-END");
    expect(getGuide()).toBeUndefined();
    await click("FRONT-END");
    expect(getGuide()).toBeUndefined();
  });

  it("재조회로 화면이 다시 열려도 선택한 파트가 같으면 유지하고, 달라지면 닫는다", async () => {
    await renderPage();
    await toggleGuide();
    await changeToken(createToken({ loginId: "lee" }));
    expect(getGuide()).toContain("본인이 프론트엔드라면");

    mockApplication();
    await changeToken(createToken({ loginId: "park" }));
    expect(getButton("BACK-END").className).toContain("bg-main-1");
    expect(getGuide()).toBeUndefined();
  });
});
