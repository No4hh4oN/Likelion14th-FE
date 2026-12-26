import { AxiosError, type InternalAxiosRequestConfig } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createProject, updateProject, submitProject, updateProjectSubmission } from "@/features/admin/babyLions/api";
import { updateAdminNotice, uploadAdminNoticeFiles } from "@/features/admin/api";
import { uploadProfileImage } from "@/features/public/api";
import { uploadApplicationFile } from "@/features/public/apply/api";
import {
  submitCommonSpaceAssignment,
  updateCommonSpaceAssignmentSubmission,
} from "@/features/public/commonSpace/assignments/api";
import { createCommonSpaceMaterialComment } from "@/features/public/commonSpace/materials/api";
import { createCommonSpaceNoticeComment } from "@/features/public/commonSpace/notices/api";
import { uploadCommonSpaceQnaFiles } from "@/features/public/commonSpace/qna/api";
import { updateMyProfileImage } from "@/features/public/mypage/api";
import { apiClient, UPLOAD_TIMEOUT_MS } from "./axios";
import {
  BYTES_PER_MB,
  DEFAULT_UPLOAD_RULE,
  getUploadErrorMessage,
  IMAGE_UPLOAD_RULE,
  syncFileInput,
  validateUploadFiles,
} from "./uploadValidation";

/** 실제 메모리를 사용하지 않고 크기만 지정한 파일을 만듭니다. */
function createFile(name: string, size = 1, type = ""): File {
  const file = new File(["x"], name, { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
}

/** 지원서 포트폴리오와 같은 PDF 50MB 기준입니다. */
const pdfRule = { maxSizeMb: 50, accept: ".pdf,application/pdf" };

/** 안내 문구만 비교할 때 사용합니다. */
const getMessage = (files: File[], rule = pdfRule) =>
  validateUploadFiles(files, rule).errorMessage;

describe("validateUploadFiles", () => {
  it("최대 용량과 같은 파일은 허용하고 1바이트라도 넘으면 제외한다", () => {
    const allowed = createFile("ok.pdf", 50 * BYTES_PER_MB);
    const oversized = createFile("big.pdf", 50 * BYTES_PER_MB + 1);

    expect(validateUploadFiles([allowed, oversized], pdfRule)).toEqual({
      acceptedFiles: [allowed],
      errorMessage: "파일 용량이 최대 허용 크기(50MB)를 초과합니다: big.pdf",
    });
  });

  it("같은 이유로 여러 파일을 제외하면 복수 문구에 파일명을 모두 표시한다", () => {
    expect(
      getMessage([
        createFile("a.pdf", 51 * BYTES_PER_MB),
        createFile("b.pdf", 60 * BYTES_PER_MB),
      ]),
    ).toBe("허용 용량(50MB)을 초과한 파일은 제외되었습니다: a.pdf, b.pdf");
    expect(getMessage([createFile("a.zip"), createFile("b.png")])).toBe(
      "지원하지 않는 형식의 파일은 제외되었습니다: a.zip, b.png",
    );
  });

  it("비허용 형식과 빈 파일을 각각 안내한다", () => {
    expect(getMessage([createFile("a.zip")])).toBe(
      "지원하지 않는 파일 형식입니다: a.zip",
    );
    expect(getMessage([createFile("empty.pdf", 0)])).toBe(
      "내용이 비어 있는 파일은 업로드할 수 없습니다: empty.pdf",
    );
  });

  it("제외 이유가 섞이면 파일마다 이유를 표시한다", () => {
    expect(
      getMessage([
        createFile("big.pdf", 51 * BYTES_PER_MB),
        createFile("a.zip"),
        createFile("empty.pdf", 0),
        createFile("ok.pdf"),
      ]),
    ).toBe(
      "허용되지 않는 파일은 제외되었습니다. (big.pdf - 용량 초과(최대 50MB), a.zip - 지원하지 않는 형식, empty.pdf - 빈 파일)",
    );
  });

  it("확장자 대소문자를 구분하지 않고 MIME 타입만 맞아도 허용한다", () => {
    expect(
      getMessage([createFile("A.PDF"), createFile("scan", 1, "application/pdf")]),
    ).toBe("");
  });

  it("이미지 입력은 MIME 타입이 없는 HEIC 사진을 허용하고 다른 형식은 막는다", () => {
    expect(
      getMessage(
        [createFile("a.png", 1, "image/png"), createFile("IMG_1.HEIC")],
        { accept: "", ...IMAGE_UPLOAD_RULE },
      ),
    ).toBe("");
    expect(
      getMessage([createFile("a.png", 1, "text/plain")], {
        accept: "",
        ...IMAGE_UPLOAD_RULE,
      }),
    ).toBe("지원하지 않는 파일 형식입니다: a.png");
  });

  it("형식 안내가 없는 입력은 100MB 초과와 빈 파일만 막는다", () => {
    const allowed = createFile("data.bin", 100 * BYTES_PER_MB);
    const oversized = createFile("work.zip", 101 * BYTES_PER_MB);

    expect(validateUploadFiles([allowed, oversized], DEFAULT_UPLOAD_RULE)).toEqual({
      acceptedFiles: [allowed],
      errorMessage: "파일 용량이 최대 허용 크기(100MB)를 초과합니다: work.zip",
    });
  });
});

describe("syncFileInput", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** 이전에 선택한 파일이 남아 있는 파일 입력을 대신합니다. */
  const createInput = () =>
    ({ value: "C:\\fakepath\\old.pdf", files: null }) as HTMLInputElement;

  it("DataTransfer를 지원하면 남은 파일만 입력에 반영한다", () => {
    vi.stubGlobal(
      "DataTransfer",
      class {
        files: File[] = [];
        items = { add: (file: File) => this.files.push(file) };
      },
    );
    const input = createInput();
    const remaining = [createFile("a.pdf"), createFile("b.pdf")];

    syncFileInput(input, remaining);

    expect(input.files).toEqual(remaining);
    expect(input.value).not.toBe("");
  });

  it("남은 파일이 없으면 DataTransfer를 사용하지 않고 입력을 비운다", () => {
    const dataTransfer = vi.fn();
    vi.stubGlobal("DataTransfer", dataTransfer);
    const input = createInput();

    syncFileInput(input, []);

    expect(input.value).toBe("");
    expect(dataTransfer).not.toHaveBeenCalled();
  });

  it.each([
    ["없으면", undefined],
    [
      "예외를 던지면",
      class {
        constructor() {
          throw new TypeError("Illegal constructor");
        }
      },
    ],
  ])("DataTransfer가 %s 예외 없이 입력을 비운다", (_, dataTransfer) => {
    vi.stubGlobal("DataTransfer", dataTransfer);
    const input = createInput();

    expect(() => syncFileInput(input, [createFile("a.pdf")])).not.toThrow();
    expect(input.value).toBe("");
  });
});

describe("getUploadErrorMessage", () => {
  /** 지정한 제한 시간과 코드로 실패한 Axios 오류를 만듭니다. */
  const createError = (timeout: number, code: string, message = "failed") =>
    new AxiosError(message, code, { timeout } as InternalAxiosRequestConfig);

  it("업로드 요청의 시간 초과만 확정 문구로 안내한다", () => {
    expect(
      getUploadErrorMessage(createError(UPLOAD_TIMEOUT_MS, "ECONNABORTED"), "실패"),
    ).toBe(
      "파일 업로드 시간이 초과되었습니다. 네트워크 상태를 확인한 뒤 다시 시도해 주세요.",
    );
    // 같은 작업에 포함된 일반 API의 시간 초과, 네트워크 오류, 브라우저의 요청 중단입니다.
    [
      createError(10_000, "ECONNABORTED"),
      createError(UPLOAD_TIMEOUT_MS, "ERR_NETWORK"),
      createError(UPLOAD_TIMEOUT_MS, "ECONNABORTED", "Request aborted"),
      new Error("failed"),
    ].forEach((error) => expect(getUploadErrorMessage(error, "실패")).toBe("실패"));
  });
});

describe("업로드 요청 제한 시간", () => {
  /** 테스트가 끝난 뒤 되돌릴 전송 방식입니다. */
  const originalAdapter = apiClient.defaults.adapter;
  /** 테스트가 끝난 뒤 되돌릴 FormData 구현입니다. */
  const originalEnv = apiClient.defaults.env;
  beforeEach(() => {
    // Node용 Axios의 postForm이 브라우저와 같은 표준 FormData를 만들게 합니다.
    apiClient.defaults.env = { ...originalEnv, FormData };
  });
  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter;
    apiClient.defaults.env = originalEnv;
  });

  const file = createFile("a.pdf");
  const request = { content: "" };
  /** FormData를 보내는 모든 API 함수입니다. 업로드 API를 추가하면 여기에도 추가합니다. */
  const uploads: [string, () => Promise<unknown>][] = [
    ["지원서 파일", () => uploadApplicationFile(1, file)],
    ["가입 프로필", () => uploadProfileImage(file)],
    ["마이페이지 프로필", () => updateMyProfileImage(file)],
    ["과제 제출", () => submitCommonSpaceAssignment(1, { request, files: [file] })],
    ["과제 제출 수정", () => updateCommonSpaceAssignmentSubmission(1, { request, files: [file] })],
    ["Q&A 첨부", () => uploadCommonSpaceQnaFiles(1, [file])],
    ["공지 댓글", () => createCommonSpaceNoticeComment(1, { content: "", files: [file] })],
    ["자료 댓글", () => createCommonSpaceMaterialComment(1, { content: "", files: [file] })],
    ["관리자 공지 수정", () => updateAdminNotice(1, { title: "", content: "" }, [file])],
    ["관리자 공지 첨부", () => uploadAdminNoticeFiles(1, [file])],
    ["관리자 과제 생성", () => createProject({}, [file])],
    ["관리자 과제 수정", () => updateProject(1, {}, [file])],
    ["관리자 API 과제 제출", () => submitProject(1, {}, [file])],
    ["관리자 API 제출 수정", () => updateProjectSubmission(1, {}, [file])],
  ];

  it.each(uploads)("%s 요청에 전용 제한 시간을 적용한다", async (_, upload) => {
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => ({
      status: 200,
      data: {},
      statusText: "",
      headers: {},
      config,
    }));
    apiClient.defaults.adapter = adapter;

    await upload();

    expect(adapter).toHaveBeenCalledOnce();
    expect(adapter.mock.calls[0][0].data).toBeInstanceOf(FormData);
    expect(adapter.mock.calls[0][0].timeout).toBe(120_000);
  });

  it("일반 API의 기본 제한 시간은 10초로 유지한다", () => {
    expect(apiClient.defaults.timeout).toBe(10_000);
  });
});
