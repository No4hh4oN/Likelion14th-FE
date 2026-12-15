import type { AdminRecruitmentListItem } from "./type";

/** 목록 URL의 페이지 번호를 검증하고 잘못된 값은 첫 페이지로 정규화합니다. */
export function parseApplicantPage(value: string | null) {
  const page = Number(value);
  return Number.isSafeInteger(page) && page >= 0 ? page : 0;
}

/**
 * 모집 쿼리가 생략된 경우에만 기본 모집을 사용합니다.
 * 중복 값이나 목록에 없는 ID는 다른 모집으로 대체하지 않습니다.
 *
 * @param values URL에서 읽은 모든 모집 ID 또는 필터 선택값 한 개
 * @param recruitments 관리자가 선택할 수 있는 모집 목록
 */
export function resolveRecruitment(
  values: string[],
  recruitments: AdminRecruitmentListItem[],
) {
  if (values.length > 1) return null;
  /** 명시된 값은 원문을 보존하고 생략된 경우에만 기본 모집 ID를 사용합니다. */
  const value = values[0] ?? String(recruitments[0]?.recruitmentId);
  /** API에서 정확하게 표현 가능한 양의 정수 ID만 허용합니다. */
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  // 정수로 변환되는 소수·지수 표기와 공백도 원문 대조로 거부합니다.
  if (value !== String(id)) return null;
  return recruitments.find((item) => item.recruitmentId === id) ?? null;
}

/** 예비 합격자 응답을 해당 조회의 모집, 페이지, 갱신 차수에 연결합니다. */
export type PendingPassLoad<T> = {
  recruitmentId: number;
  page: number;
  reloadToken: number;
  result: T;
};

/**
 * 조회 조건이 바뀐 직후에도 이전 목록의 인원으로 확정할 수 없도록 합니다.
 *
 * @param load 마지막으로 성공한 예비 합격자 조회의 조건과 응답
 * @param recruitmentId 현재 목록에 적용된 모집 ID 또는 미선택 시 null
 * @param page 0부터 시작하는 현재 목록 페이지 번호
 * @param reloadToken 같은 모집과 페이지의 재조회를 구분하는 갱신 차수
 * @returns 모든 조건이 일치하는 응답 또는 현재 조회 결과가 없으면 undefined
 */
export function getCurrentPendingResult<T>(
  load: PendingPassLoad<T> | null,
  recruitmentId: number | null,
  page: number,
  reloadToken: number,
) {
  if (
    !load ||
    load.recruitmentId !== recruitmentId ||
    load.page !== page ||
    load.reloadToken !== reloadToken
  ) {
    return undefined;
  }
  return load.result;
}

/** 확인창과 확정 요청에서 동일한 조회 결과를 사용하기 위한 조건입니다. */
type FinalizeConditions = {
  recruitment: AdminRecruitmentListItem | null;
  selectedRecruitmentId: string;
  pendingCount: number | undefined;
  canManageDecisions: boolean;
  isEvaluating: boolean;
  isBusy: boolean;
};

/**
 * 현재 조회가 완료되고 선택값과 일치할 때만 확인창에 표시할 모집과 인원을 반환합니다.
 * 버튼과 클릭 핸들러가 같은 판정 결과를 사용합니다.
 */
export function getFinalizeTarget({
  recruitment,
  selectedRecruitmentId,
  pendingCount,
  canManageDecisions,
  isEvaluating,
  isBusy,
}: FinalizeConditions) {
  if (
    !recruitment ||
    String(recruitment.recruitmentId) !== selectedRecruitmentId ||
    pendingCount === undefined ||
    !Number.isSafeInteger(pendingCount) ||
    pendingCount <= 0 ||
    !canManageDecisions ||
    !isEvaluating ||
    isBusy
  ) {
    return null;
  }

  const { recruitmentId, generation, title } = recruitment;
  return {
    recruitmentId,
    summary: `[${generation}기] ${title} (모집 ID: ${recruitmentId})\n예비 합격자 총 ${pendingCount.toLocaleString("ko-KR")}명`,
  };
}
