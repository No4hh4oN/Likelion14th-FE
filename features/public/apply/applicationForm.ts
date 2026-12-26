import { getPortfolioError } from "./portfolioValidation";
import type { FailedPortfolioUpload } from "./portfolioUpload";
import type {
  ApplicationDetailResponse,
  ApplicationListItem,
  ApplicationStatus,
  ApplyAnswerPayload,
  ApplyPartKey,
  DocumentQuestion,
  SaveApplicationDraftRequest,
} from "./types";

/** 화면에서 사용하는 지원 파트 식별자입니다. */
export type PartKey = "front-end" | "back-end" | "ai-ml" | "pm-design";

/** 화면에 표시하고 답변을 연결할 때 필요한 질문 정보입니다. */
export type QuestionItem = Pick<DocumentQuestion, "questionId" | "content">;

/** 현재 지원서에 첨부된 포트폴리오 파일입니다. */
export type UploadedPortfolioFile = {
  fileId: number;
  originalName: string;
};

/** 조회한 질문과 기존 지원서로 채우는 지원서 내용입니다. */
export type ApplicationFormValues = {
  /**
   * 현재 편집 중인 지원서 ID입니다.
   * 저장 시 이 ID의 답변 전체를 덮어쓰므로, 기존 답변 복원을 마쳤거나 이 화면에서 새로 생성한 경우에만 설정합니다.
   */
  applicationId: number | null;
  /** 현재 지원서 상태입니다. 생성하기 전이거나 화면에서 다루지 않는 상태이면 null입니다. */
  applicationStatus: ApplicationStatus | null;
  /** 서버가 내려준 수정 허용 여부입니다. 화면에서는 조회 상태까지 반영한 canEdit을 사용합니다. */
  isEditAllowed: boolean;
  /** 서버가 내려준 제출 허용 여부입니다. 화면에서는 조회 상태까지 반영한 canSubmit을 사용합니다. */
  isSubmitAllowed: boolean;
  /** 현재 선택한 지원 파트입니다. */
  selectedPart: PartKey;
  /** 모든 파트가 답하는 공통 질문입니다. */
  commonQuestions: QuestionItem[];
  /** 파트별 질문입니다. */
  partQuestions: Record<PartKey, QuestionItem[]>;
  /** 공통 질문과 순서가 같은 답변입니다. */
  commonAnswers: string[];
  /** 파트별 질문과 순서가 같은 답변입니다. 파트를 바꿔도 다른 파트의 답변을 유지합니다. */
  partAnswers: Record<PartKey, string[]>;
  /** 입력한 포트폴리오 링크 원문입니다. */
  portfolioUrl: string;
  /** 현재 지원서에 연결된 포트폴리오 파일입니다. */
  uploadedFiles: UploadedPortfolioFile[];
};

/** 지원서 내용과, 저장하지 않고 화면에서만 쓰는 입력 상태입니다. */
export type ApplicationFormState = ApplicationFormValues & {
  /**
   * 지원자가 신입생 포트폴리오 면제 대상이라고 체크했는지 여부입니다.
   * API에 저장하는 항목이 없어 지원서를 다시 불러오면 초기화되고, 제출 전에 다시 체크해야 합니다.
   */
  isFreshmanExempt: boolean;
  /** 포트폴리오 오류 안내를 표시할지 여부입니다. 제출이나 수정을 시도한 뒤부터 현재 입력값 기준으로 표시합니다. */
  isPortfolioErrorShown: boolean;
  /** 업로드에 실패해 다시 시도하거나 제거할 수 있는 파일입니다. 서버에 없는 파일이므로 저장과 제출에는 포함하지 않습니다. */
  failedFiles: FailedPortfolioUpload[];
  /** 업로드하기 전에 제외한 파일의 안내입니다. 나머지 파일을 업로드하는 동안에도 유지합니다. */
  fileErrorMessage: string;
  /** 교체할 파일을 고르는 중인 첨부 파일의 ID입니다. */
  replaceTargetFileId: number | null;
  /** 파트별 마지막 질문의 안내를 펼쳤는지 여부입니다. */
  isPartGuideOpen: boolean;
};

/** 파트 선택 버튼과 제출 확인 모달에 표시하는 파트 이름입니다. */
export const partLabels: Record<PartKey, string> = {
  "front-end": "FRONT-END",
  "back-end": "BACK-END",
  "ai-ml": "AI / ML",
  "pm-design": "PM / DESIGN",
};

/** 화면 파트 식별자를 API 파트 값으로 변환합니다. */
export const partKeyToApplyPart: Record<PartKey, ApplyPartKey> = {
  "front-end": "FRONTEND",
  "back-end": "BACKEND",
  "ai-ml": "AI_ML",
  "pm-design": "PM_DESIGN",
};

/** API 파트 값을 화면 파트 식별자로 변환합니다. 파트별 질문의 카테고리도 같은 값을 사용합니다. */
const applyPartToPartKey: Record<ApplyPartKey, PartKey> = {
  FRONTEND: "front-end",
  BACKEND: "back-end",
  AI_ML: "ai-ml",
  PM_DESIGN: "pm-design",
};

/** 지원서를 조회하기 전이나 이전 계정의 입력을 비울 때 사용하는 빈 지원서입니다. */
export const emptyApplicationForm: ApplicationFormState = {
  applicationId: null,
  applicationStatus: null,
  isEditAllowed: true,
  isSubmitAllowed: true,
  selectedPart: "front-end",
  commonQuestions: [],
  partQuestions: { "front-end": [], "back-end": [], "ai-ml": [], "pm-design": [] },
  commonAnswers: [],
  partAnswers: { "front-end": [], "back-end": [], "ai-ml": [], "pm-design": [] },
  portfolioUrl: "",
  uploadedFiles: [],
  isFreshmanExempt: false,
  isPortfolioErrorShown: false,
  failedFiles: [],
  fileErrorMessage: "",
  replaceTargetFileId: null,
  isPartGuideOpen: false,
};

/**
 * 서버 상태 문자열을 지원서 화면에서 사용하는 상태로 정규화합니다.
 *
 * @param status 서버가 내려준 상태 문자열
 * @returns 화면에서 사용하는 상태(DRAFT/SUBMITTED) 또는 null
 */
export const normalizeStatus = (
  status: ApplicationStatus | string,
): ApplicationStatus | null => {
  if (status === "DRAFT" || status === "SUBMITTED") {
    return status;
  }
  return null;
};

/**
 * 서버의 파트 문자열을 화면 파트 식별자로 변환합니다.
 *
 * @param part 서버 파트 문자열
 * @returns 화면 파트 식별자. 알 수 없는 파트이면 null
 */
const toPartKey = (part: ApplyPartKey | string): PartKey | null => {
  if (part in applyPartToPartKey) {
    return applyPartToPartKey[part as ApplyPartKey];
  }
  return null;
};

/**
 * 첨부 파일의 표시 이름을 정합니다.
 *
 * @param fileId 서버 파일 ID
 * @param originalName 원본 파일 이름
 * @returns 앞뒤 공백을 제거한 이름. 비어 있으면 파일 ID로 만든 이름
 */
export const normalizePortfolioFileName = (
  fileId: number,
  originalName?: string,
) => {
  /** 앞뒤 공백을 제거한 원본 이름입니다. */
  const trimmed = originalName?.trim();
  if (trimmed) {
    return trimmed;
  }
  return `첨부파일-${fileId}`;
};

/**
 * 파트마다 같은 방식으로 계산한 값을 모읍니다.
 *
 * @param getValue 파트별 값을 계산하는 함수
 * @returns 네 파트의 값을 모두 담은 객체
 */
const mapParts = <Value>(
  getValue: (part: PartKey) => Value,
): Record<PartKey, Value> => ({
  "front-end": getValue("front-end"),
  "back-end": getValue("back-end"),
  "ai-ml": getValue("ai-ml"),
  "pm-design": getValue("pm-design"),
});

/**
 * 질문 순서에 맞춰 답변을 나열합니다.
 *
 * @param questions 화면에 표시할 질문
 * @param answers 질문 ID별 기존 답변. 신규 작성이면 생략합니다.
 * @returns 질문과 순서가 같은 답변. 기존 답변이 없는 질문은 빈 문자열
 */
const alignAnswers = (
  questions: QuestionItem[],
  answers?: Map<number, string>,
) => questions.map(({ questionId }) => answers?.get(questionId) ?? "");

/**
 * 서류 질문으로 신규 지원서의 내용을 만듭니다.
 *
 * @param questions 서버가 내려준 서류 질문. 순서가 정렬되어 있지 않아도 됩니다.
 * @returns 답변이 비어 있고, 질문이 있는 첫 파트를 선택한 지원서 내용
 */
export const createApplicationValues = (
  questions: DocumentQuestion[],
): ApplicationFormValues => {
  /** 공통 질문을 순서대로 모은 목록입니다. */
  const commonQuestions: QuestionItem[] = [];
  /** 파트별 질문을 순서대로 모은 목록입니다. */
  const partQuestions = mapParts<QuestionItem[]>(() => []);

  [...questions]
    .sort((a, b) => a.order - b.order)
    .forEach(({ category, questionId, content }) => {
      if (category === "COMMON") {
        commonQuestions.push({ questionId, content });
        return;
      }
      // 화면에서 다루지 않는 카테고리의 질문은 제외합니다.
      partQuestions[applyPartToPartKey[category]]?.push({ questionId, content });
    });

  return {
    applicationId: null,
    applicationStatus: null,
    isEditAllowed: true,
    isSubmitAllowed: true,
    selectedPart:
      (Object.keys(partQuestions) as PartKey[]).find(
        (part) => partQuestions[part].length > 0,
      ) ?? "front-end",
    commonQuestions,
    partQuestions,
    commonAnswers: alignAnswers(commonQuestions),
    partAnswers: mapParts((part) => alignAnswers(partQuestions[part])),
    portfolioUrl: "",
    uploadedFiles: [],
  };
};

/**
 * 신규 지원서 내용에 기존 지원서의 파트, 답변, 첨부를 복원합니다.
 *
 * @param values 같은 모집의 질문으로 만든 신규 지원서 내용
 * @param application 목록에서 찾은 기존 지원서. 수정·제출 허용 여부는 목록에만 있습니다.
 * @param detail 기존 지원서의 상세
 * @returns 복원을 마친 지원서 내용. 상태는 상세를 우선하고, 상세에 없으면 목록의 값을 사용
 */
export const restoreApplicationValues = (
  values: ApplicationFormValues,
  application: ApplicationListItem,
  detail: ApplicationDetailResponse,
): ApplicationFormValues => {
  /** 질문 ID별 기존 답변입니다. */
  const answers = new Map(
    detail.answers.map((item) => [item.questionId, item.answer]),
  );

  return {
    ...values,
    applicationId: application.applicationId,
    applicationStatus:
      normalizeStatus(detail.status) ?? normalizeStatus(application.status),
    isEditAllowed:
      typeof application.canEdit === "boolean" ? application.canEdit : true,
    isSubmitAllowed:
      typeof application.canSubmit === "boolean" ? application.canSubmit : true,
    selectedPart: toPartKey(detail.applyPart) ?? values.selectedPart,
    commonAnswers: alignAnswers(values.commonQuestions, answers),
    partAnswers: mapParts((part) =>
      alignAnswers(values.partQuestions[part], answers),
    ),
    portfolioUrl: detail.portfolioUrl ?? "",
    uploadedFiles: detail.files.map((file) => ({
      fileId: file.fileId,
      originalName: normalizePortfolioFileName(file.fileId, file.originalName),
    })),
  };
};

/**
 * 현재 화면의 공통 답변과 선택한 파트의 답변을 질문 ID에 연결합니다.
 *
 * @param form 현재 지원서 입력 상태
 * @returns 저장 API에 보낼 답변 배열
 */
const buildDraftAnswers = (form: ApplicationFormState): ApplyAnswerPayload[] => {
  /** 질문과 순서가 같은 답변을 요청 형식으로 바꿉니다. */
  const toPayload = (questions: QuestionItem[], answers: string[]) =>
    questions.map((question, index) => ({
      questionId: question.questionId,
      answer: answers[index] ?? "",
    }));

  return [
    ...toPayload(form.commonQuestions, form.commonAnswers),
    ...toPayload(
      form.partQuestions[form.selectedPart],
      form.partAnswers[form.selectedPart],
    ),
  ];
};

/**
 * 임시저장/수정 API 요청 바디를 생성합니다.
 *
 * @param form 현재 지원서 입력 상태
 * @param includeSubmittedAt 현재 시각을 submittedAt으로 함께 보낼지 여부
 * @returns 저장 요청 바디
 */
export const buildDraftPayload = (
  form: ApplicationFormState,
  includeSubmittedAt = false,
): SaveApplicationDraftRequest => {
  /** 모든 저장 요청에 공통으로 들어가는 바디입니다. */
  const payload = {
    applyPart: partKeyToApplyPart[form.selectedPart],
    portfolioUrl: form.portfolioUrl.trim(),
    answers: buildDraftAnswers(form),
    fileIds: form.uploadedFiles.map((file) => file.fileId),
  };

  return includeSubmittedAt
    ? { ...payload, submittedAt: new Date().toISOString() }
    : payload;
};

/**
 * 공통 질문이나 선택한 파트의 질문 중 답하지 않은 질문이 있는지 확인합니다.
 *
 * @param form 현재 지원서 입력 상태
 * @returns 공백만 입력한 답변을 포함해 빈 답변이 있으면 true
 */
export const hasEmptyAnswer = (form: ApplicationFormState) =>
  [...form.commonAnswers, ...form.partAnswers[form.selectedPart]].some(
    (answer) => answer.trim().length === 0,
  );

/**
 * 현재 입력값에서 제출을 막는 포트폴리오 문제를 찾습니다.
 *
 * @param form 현재 지원서 입력 상태
 * @returns 제출을 막는 문제. 제출할 수 있으면 null
 */
export const getFormPortfolioError = (form: ApplicationFormState) =>
  getPortfolioError({
    applyPart: partKeyToApplyPart[form.selectedPart],
    isFreshmanExempt: form.isFreshmanExempt,
    portfolioUrl: form.portfolioUrl,
    fileCount: form.uploadedFiles.length,
  });
