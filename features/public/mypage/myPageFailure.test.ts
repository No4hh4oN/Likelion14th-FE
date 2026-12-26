// @vitest-environment jsdom
import { AxiosError, AxiosHeaders, type AxiosResponse } from "axios";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { UPLOAD_TIMEOUT_MESSAGE } from "@/lib/uploadValidation";
import MyPage from "./MyPage";
import MyAssignmentsTab from "./sections/MyAssignmentsTab";

/** 화면이 보내는 요청을 기록하고 실패를 주입하는 HTTP 경계 대역입니다. */
const { get, post, patch } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }));

vi.mock("@/lib/axios", () => ({
  UPLOAD_TIMEOUT_MS: 120_000,
  apiClient: { get, post, patch },
  getAccessToken: () => "token",
  clearAccessToken: vi.fn(),
}));
/** 렌더링마다 바뀌지 않는 라우터입니다. */
const router = { push: vi.fn(), replace: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

/** 사진만 저장되고 기본 정보 저장은 실패했을 때의 확정 문구입니다. */
const PARTIAL_SAVE_ERROR =
  "프로필 사진은 변경되었으나 기본 정보 저장에 실패했습니다. 변경 내용을 확인한 뒤 다시 저장해 주세요.";
/** 사진 업로드에 실패했을 때의 확정 문구입니다. */
const PHOTO_ERROR = "프로필 사진 업로드에 실패했습니다. 잠시 후 다시 시도해 주세요.";
/** 내 제출 조회에 실패했을 때의 확정 문구입니다. */
const UNKNOWN_MESSAGE = "제출 상태를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.";

/** GET 경로별 응답입니다. */
let responses: Record<string, () => unknown>;
/** 화면을 렌더링하는 문서 안의 요소입니다. */
let container: HTMLDivElement;
/** container에 연결한 React 루트입니다. */
let root: Root;

/**
 * 서버가 상태 코드로 응답한 실패를 만듭니다.
 *
 * @param status HTTP 상태 코드
 */
function httpError(status: number) {
  return new AxiosError("failed", "ERR", { headers: new AxiosHeaders() }, null, {
    status,
    data: {},
  } as AxiosResponse);
}

/** 대기 중인 요청과 상태 갱신을 모두 반영합니다. */
async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/** 현재 화면에 표시된 전체 문구입니다. */
const text = () => container.textContent ?? "";

/**
 * 문구나 접근성 이름이 일치하는 첫 버튼을 누르고 결과를 반영합니다.
 *
 * @param label 버튼의 문구 또는 aria-label
 */
async function click(label: string) {
  const button = [...container.querySelectorAll("button")].find(
    (item) => item.textContent === label || item.getAttribute("aria-label") === label,
  );
  expect(button, label).toBeDefined();
  await act(async () => button!.click());
  await flush();
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  URL.createObjectURL = () => "blob:preview";
  URL.revokeObjectURL = () => {};
  responses = {
    "/users/me": () => ({
      sso: { loginId: "lion", email: "lion@example.com" },
      homepage: {
        name: "사자",
        department: "컴공",
        studentNo: "20200001",
        phone: "01011112222",
        profileImage: { url: "/old.png" },
      },
      roles: [{ level: "OUTSIDER", active: true }],
    }),
  };
  get.mockImplementation(async (url: string) => ({ data: await responses[url]() }));
  post.mockResolvedValue({ data: { ok: true, profileImage: { url: "/new.png" } } });
  patch.mockResolvedValue({ data: { ok: true } });
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  [get, post, patch].forEach((mock) => mock.mockReset());
  vi.unstubAllGlobals();
});

describe("마이페이지 프로필 수정", () => {
  /** 현재 화면에 표시된 프로필 사진 주소입니다. */
  const photoSrc = () => container.querySelector("img")?.getAttribute("src");

  /**
   * 정보 수정 화면에서 새 사진을 고르고 필요하면 전화번호도 바꿉니다.
   *
   * @param options.phone 새 전화번호. 없으면 사진만 바꿉니다.
   */
  async function editProfile({ phone }: { phone?: string }) {
    await act(async () => root.render(createElement(MyPage)));
    await flush();
    await click("정보 수정");
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, "files", {
      configurable: true,
      value: [new File(["x"], "me.png", { type: "image/png" })],
    });
    await act(async () => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    if (phone) {
      const field = container.querySelector<HTMLInputElement>("#edit-phone")!;
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, phone);
        field.dispatchEvent(new Event("input", { bubbles: true }));
      });
    }
  }

  it("사진만 저장되면 부분 성공을 안내하고 최신 사진을 동기화하며, 다시 저장할 때 사진을 또 올리지 않는다", async () => {
    patch.mockRejectedValueOnce(httpError(500));
    await editProfile({ phone: "01099998888" });
    await click("저장 하기");

    expect(text()).toContain(PARTIAL_SAVE_ERROR);
    expect(photoSrc()).toBe("/new.png");

    await click("저장 하기");
    expect(text()).toContain("내 정보가 수정되었습니다.");
    expect(text()).not.toContain(PARTIAL_SAVE_ERROR);
    expect(post).toHaveBeenCalledTimes(1);
    expect(patch).toHaveBeenCalledTimes(2);

    await click("닫기");
    expect(text()).toContain("정보 수정");
    expect(photoSrc()).toBe("/new.png");
  });

  it("같은 주소에 새 사진이 저장돼도 이전 캐시 대신 새 사진을 요청한다", async () => {
    post.mockResolvedValue({ data: { ok: true, profileImage: { url: "/old.png" } } });
    await editProfile({});
    await click("저장 하기");
    await click("닫기");

    expect(photoSrc()).toMatch(/^\/old\.png\?v=\d+$/);
    expect(patch).not.toHaveBeenCalled();
  });

  it.each([
    ["일반 실패", httpError(500), PHOTO_ERROR],
    [
      "시간 초과",
      new AxiosError("timeout of 120000ms exceeded", "ECONNABORTED", {
        headers: new AxiosHeaders(),
        timeout: 120_000,
      }),
      UPLOAD_TIMEOUT_MESSAGE,
    ],
  ])("사진 업로드 %s면 기본 정보를 저장하지 않고 이전 사진을 유지한다", async (_, error, message) => {
    post.mockRejectedValue(error);
    await editProfile({ phone: "01099998888" });
    await click("저장 하기");

    expect(text()).toContain(message);
    expect(patch).not.toHaveBeenCalled();
    await click("닫기");
    expect(photoSrc()).toBe("/old.png");
  });
});

describe("마이페이지 과제 탭", () => {
  it("제출 조회가 실패한 과제를 미제출로 표시하지 않고, 다시 시도하면 실제 상태를 복원한다", async () => {
    /** 두 과제에 공통인 목록 API 필드입니다. */
    const project = { description: "", startDate: "2020-01-01T00:00:00", status: "ACTIVE" };
    responses["/projects"] = () => [
      { ...project, id: 1, title: "진행 과제", deadline: "2099-01-01T00:00:00" },
      { ...project, id: 2, title: "지난 과제", deadline: "2020-02-01T00:00:00" },
    ];
    responses["/projects/1/submit"] = () => Promise.reject(httpError(500));
    responses["/projects/2/submit"] = () => Promise.reject(httpError(500));
    /** 공통 과제만 조회하도록 트랙이 없는 아기사자입니다. */
    const user = { name: "사자", major: "", generation: "", role: "아기사자", track: null } as const;
    await act(async () => root.render(createElement(MyAssignmentsTab, { user })));
    await flush();

    expect(text().split("상태 확인 실패")).toHaveLength(3);
    expect(text()).toContain(UNKNOWN_MESSAGE);
    ["미제출", "제출하기", "아직 제출하지 않은 과제가 있어요!"].forEach((wrong) =>
      expect(text()).not.toContain(wrong),
    );

    // 재시도에서 목록까지 실패해도 표시 중인 과제와 다시 시도 버튼이 사라지면 안 됩니다.
    /** 재시도 실패를 재현한 뒤 되돌릴 정상 목록 응답입니다. */
    const listProjects = responses["/projects"];
    responses["/projects"] = () => Promise.reject(httpError(500));
    await click("다시 시도");
    expect(text()).toContain("진행 과제");

    responses["/projects"] = listProjects;
    responses["/projects/1/submit"] = () => ({ submitted: true, status: "PENDING" });
    responses["/projects/2/submit"] = () => ({ submitted: false });
    await click("다시 시도");
    expect(text()).not.toContain(UNKNOWN_MESSAGE);
    expect(text()).toContain("제출 완료");
    expect(text()).toContain("미제출");
  });
});
