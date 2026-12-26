import type {
  AdminApplicationStatus,
  AdminApplyPart,
  AdminEvaluationFilter,
} from "../type";

/** 지원자 관리 목록이 한 번에 조회하는 행 수입니다. */
export const LIST_PAGE_SIZE = 12;

/** 페이지 이동 버튼을 한 묶음에 표시하는 최대 개수입니다. */
export const PAGE_BUTTON_LIMIT = 10;

/** 조회 결과가 없을 때 이전 모집의 행과 인원 대신 표시하는 빈 목록입니다. */
export const EMPTY_LIST = {
  items: [],
  page: { page: 0, size: LIST_PAGE_SIZE, totalElements: 0, totalPages: 0 },
};

/** 전체 조건을 포함한 파트 필터 값입니다. */
export type PartFilter = "ALL" | AdminApplyPart;

/** 전체 조건을 포함한 지원 상태 필터 값입니다. */
export type StatusFilter = "ALL" | AdminApplicationStatus;

/** URL에서 허용하는 파트 필터 값입니다. */
const PART_FILTERS: readonly PartFilter[] = [
  "ALL",
  "FRONTEND",
  "BACKEND",
  "AI_ML",
  "PM_DESIGN",
];

/** URL에서 허용하는 지원 상태 필터 값입니다. */
const STATUS_FILTERS: readonly StatusFilter[] = [
  "ALL",
  "DRAFT",
  "SUBMITTED",
  "DOC_PASSED",
  "DOC_FAILED",
  "FINAL_PASSED",
  "FINAL_FAILED",
];

/** URL에서 허용하는 내 평가 여부 필터 값입니다. */
const EVALUATION_FILTERS: readonly AdminEvaluationFilter[] = [
  "ALL",
  "NOT_REVIEWED",
  "REVIEWED",
];

/**
 * 파트 쿼리를 검증하고 허용하지 않는 값은 전체 파트로 정규화합니다.
 *
 * @param value URL에서 읽은 원본 파트 값
 * @returns 화면에서 허용하는 파트 필터 값
 */
export function parsePartParam(value: string | null): PartFilter {
  return PART_FILTERS.find((filter) => filter === value) ?? "ALL";
}

/**
 * 지원 상태 쿼리를 검증하고 허용하지 않는 값은 전체 상태로 정규화합니다.
 *
 * @param value URL에서 읽은 원본 상태 값
 * @returns 화면에서 허용하는 상태 필터 값
 */
export function parseStatusParam(value: string | null): StatusFilter {
  return STATUS_FILTERS.find((filter) => filter === value) ?? "ALL";
}

/**
 * 내 평가 여부 쿼리를 검증하고 허용하지 않는 값은 전체로 정규화합니다.
 *
 * @param value URL에서 읽은 원본 평가 필터 값
 * @returns 화면에서 허용하는 평가 필터 값
 */
export function parseEvaluationFilterParam(value: string | null): AdminEvaluationFilter {
  return EVALUATION_FILTERS.find((filter) => filter === value) ?? "ALL";
}

/**
 * 상세로 연 지원서 ID를 검증합니다.
 *
 * @param value URL에서 읽은 원본 지원서 ID
 * @returns 양의 정수 ID 또는 상세를 열지 않아야 하면 null
 */
export function parseSelectedApplicationId(value: string | null) {
  /** 검증 전 숫자로 변환한 지원서 ID입니다. */
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** 목록 URL에 저장할 조건입니다. 화면에 없는 필터는 생략하거나 ALL로 전달합니다. */
export type ApplicantListQuery = {
  recruitmentId: number | null;
  page: number;
  part?: PartFilter;
  status?: StatusFilter;
  evaluationFilter: AdminEvaluationFilter;
  applicationId: number | null;
};

/**
 * 뒤로 가기와 새로고침으로 복원할 수 있는 목록 주소를 만듭니다.
 * 기본값인 첫 페이지와 ALL 필터는 주소에 남기지 않습니다.
 *
 * @param target 목록 경로와 하위 화면을 구분하는 view 쿼리 값
 * @param query 주소에 저장할 모집, 페이지, 필터, 선택 지원서
 * @returns 쿼리를 포함한 목록 경로
 */
export function buildApplicantListHref(
  target: { path: string; viewParam?: string },
  query: ApplicantListQuery,
) {
  /** 기본값을 제외하고 주소에 남길 조건입니다. */
  const params = new URLSearchParams();
  if (target.viewParam) params.set("view", target.viewParam);
  if (query.recruitmentId) params.set("recruitmentId", String(query.recruitmentId));
  if (query.page > 0) params.set("page", String(query.page));
  if (query.part && query.part !== "ALL") params.set("part", query.part);
  if (query.status && query.status !== "ALL") params.set("status", query.status);
  if (query.evaluationFilter !== "ALL") params.set("evaluation", query.evaluationFilter);
  if (query.applicationId !== null) {
    params.set("applicationId", String(query.applicationId));
  }

  /** 조건이 없으면 물음표도 붙이지 않기 위한 쿼리 문자열입니다. */
  const search = params.toString();
  return `${target.path}${search ? `?${search}` : ""}`;
}
