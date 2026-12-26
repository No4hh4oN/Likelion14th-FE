import { describe, expect, it } from "vitest";

import {
  buildDraftPayload,
  createApplicationValues,
  emptyApplicationForm,
  hasEmptyAnswer,
  normalizeStatus,
  restoreApplicationValues,
} from "./applicationForm";
import type {
  ApplicationDetailResponse,
  ApplicationListItem,
  DocumentQuestion,
} from "./types";

/** 순서가 섞이고 화면에서 다루지 않는 카테고리도 포함한 질문입니다. */
const questions = [
  { questionId: 41, category: "PM_DESIGN", order: 4, content: "기획" },
  { questionId: 31, category: "AI_ML", order: 3, content: "인공지능" },
  { questionId: 1, category: "COMMON", order: 1, content: "공통" },
  { questionId: 99, category: "UNKNOWN", order: 0, content: "알 수 없음" },
] as DocumentQuestion[];

/** 질문만 채운 신규 지원서 내용입니다. */
const newValues = createApplicationValues(questions);

/** 목록에서 찾은 기존 지원서입니다. */
const application: ApplicationListItem = {
  applicationId: 30,
  recruitmentId: 7,
  applyPart: "PM_DESIGN",
  status: "DRAFT",
};

/** 기존 지원서의 상세입니다. 지금은 없는 질문의 답변도 포함합니다. */
const detail: ApplicationDetailResponse = {
  serverTime: "",
  applicationId: 30,
  recruitmentId: 7,
  applyPart: "PM_DESIGN",
  status: "SUBMITTED",
  submittedAt: "",
  portfolioUrl: "https://example.com",
  answers: [
    { questionId: 41, answer: "기획 답" },
    { questionId: 77, answer: "삭제된 질문의 답" },
  ],
  files: [{ fileId: 5, originalName: " a.pdf ", size: 1, url: "" }],
};

describe("createApplicationValues", () => {
  it("질문을 파트별로 나누고 질문이 있는 첫 파트를 선택한다", () => {
    expect(newValues).toMatchObject({
      applicationId: null,
      selectedPart: "ai-ml",
      commonQuestions: [{ questionId: 1, content: "공통" }],
      commonAnswers: [""],
      partAnswers: { "front-end": [], "back-end": [], "ai-ml": [""], "pm-design": [""] },
    });
    expect(createApplicationValues([]).selectedPart).toBe("front-end");
  });
});

describe("restoreApplicationValues", () => {
  it("현재 질문에 맞춰 답변과 첨부를 복원하고 상세의 상태를 우선한다", () => {
    expect(restoreApplicationValues(newValues, application, detail)).toMatchObject({
      applicationId: 30,
      applicationStatus: "SUBMITTED",
      isEditAllowed: true,
      isSubmitAllowed: true,
      selectedPart: "pm-design",
      commonAnswers: [""],
      partAnswers: { "ai-ml": [""], "pm-design": ["기획 답"] },
      uploadedFiles: [{ fileId: 5, originalName: "a.pdf" }],
    });
  });

  it("상세의 파트나 상태를 알 수 없으면 기존 값을 사용한다", () => {
    expect(
      restoreApplicationValues(
        newValues,
        { ...application, canEdit: false, canSubmit: false },
        { ...detail, applyPart: "UNKNOWN", status: "UNKNOWN" },
      ),
    ).toMatchObject({
      applicationStatus: "DRAFT",
      isEditAllowed: false,
      isSubmitAllowed: false,
      selectedPart: "ai-ml",
    });
    expect(normalizeStatus("DOC_PASSED")).toBeNull();
  });
});

describe("저장 요청과 빈 답변 검사", () => {
  /** 다른 파트의 답변은 비어 있고 선택한 파트에는 답한 입력 상태입니다. */
  const form = {
    ...emptyApplicationForm,
    ...restoreApplicationValues(newValues, application, detail),
    commonAnswers: ["공통 답"],
    portfolioUrl: " https://example.com ",
  };

  it("공통 질문과 선택한 파트의 답변만 요청에 담는다", () => {
    /** submittedAt을 포함하지 않는 기본 요청 본문입니다. */
    const payload = {
      applyPart: "PM_DESIGN",
      portfolioUrl: "https://example.com",
      answers: [
        { questionId: 1, answer: "공통 답" },
        { questionId: 41, answer: "기획 답" },
      ],
      fileIds: [5],
    };
    expect(buildDraftPayload(form)).toStrictEqual(payload);
    expect(buildDraftPayload(form, true)).toStrictEqual({
      ...payload,
      submittedAt: expect.stringMatching(/Z$/),
    });
  });

  it("선택하지 않은 파트의 빈 답변은 무시한다", () => {
    expect(hasEmptyAnswer(form)).toBe(false);
    expect(hasEmptyAnswer({ ...form, commonAnswers: [" "] })).toBe(true);
    expect(hasEmptyAnswer({ ...form, selectedPart: "ai-ml" })).toBe(true);
  });
});
