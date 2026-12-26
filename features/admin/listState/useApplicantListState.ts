import { useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import {
  getCurrentPendingResult,
  parseApplicantPage,
  resolveRecruitment,
  type getFinalizeTarget,
} from "../applicantFinalize";
import {
  getApplicantManagementViewMeta,
  type AdminApplicantListView,
} from "../applicantManagement";
import type { AdminApplicationStatus, AdminApplyPart, AdminEvaluationFilter } from "../type";
import {
  buildApplicantListHref,
  parseEvaluationFilterParam,
  parsePartParam,
  parseSelectedApplicationId,
  parseStatusParam,
  type ApplicantListQuery,
  type PartFilter,
  type StatusFilter,
} from "./listQuery";
import { useDecisionPermission, useRecruitments } from "./useApplicantListResources";
import { useKeyedState } from "./useKeyedState";
import { useLatestRequest } from "./useLatestRequest";

/** 목록 조회 한 번의 조건입니다. 화면에 표시하지 않는 필터는 undefined입니다. */
export type ApplicantListRequest<TView extends AdminApplicantListView> = {
  view: TView;
  recruitmentId: number;
  page: number;
  /** 같은 조건의 재조회를 구분하는 갱신 차수입니다. */
  reloadToken: number;
  part?: AdminApplyPart;
  status?: AdminApplicationStatus;
};

/** 서류·면접 화면이 공통 흐름에 전달하는 도메인별 설정입니다. */
type ApplicantListOptions<TView extends AdminApplicantListView, TResult> = {
  view: TView;
  /** 주소와 목록이 일치할 때만 조회해야 하는 예비 합격자 화면인지 여부입니다. */
  isPendingView: boolean;
  /** 현재 화면에 표시하고 조회 조건과 주소에 반영할 필터입니다. */
  filters: { part: boolean; status: boolean };
  /** view에 맞는 API를 호출하는 함수. 모듈 수준에 선언해 참조를 고정합니다. */
  load: (request: ApplicantListRequest<TView>) => Promise<TResult>;
};

/** 도메인별 합격 확정 규칙과 문구입니다. 공통 흐름은 실행 순서와 중복 방지만 담당합니다. */
type FinalizeAction = {
  /** getFinalizeTarget으로 판정한 대상. 확정할 수 없으면 null입니다. */
  target: ReturnType<typeof getFinalizeTarget>;
  /** 모집과 인원 요약 아래에 표시할 확인 문구입니다. */
  question: string;
  request: (payload: {
    recruitmentId: number;
  }) => Promise<{ ok: boolean; finalizedCount: number }>;
  failureMessage: string;
  getSuccessMessage: (finalizedCount: number) => string;
};

/**
 * 서류·면접 관리자 목록의 모집 선택, 필터, 페이지, URL 동기화, 조회, 확정 실행 상태를 관리합니다.
 * 조회 API, 합격 확정 조건, 화면 문구는 각 페이지가 설정과 콜백으로 전달합니다.
 *
 * @param options 현재 하위 화면과 필터 구성, 도메인별 조회 함수
 * @returns 목록 화면이 표시할 상태와 사용자 동작 처리 함수
 */
export function useApplicantListState<TView extends AdminApplicantListView, TResult>({
  view,
  isPendingView,
  filters,
  load,
}: ApplicantListOptions<TView, TResult>) {
  /** 목록 조건을 브라우저 이력에 남기는 라우터입니다. */
  const router = useRouter();
  /** 목록 조건을 복원할 현재 주소의 쿼리입니다. */
  const searchParams = useSearchParams();
  /** 주소가 바뀌면 필터와 페이지를 URL 값으로 복원하는 기준입니다. */
  const queryKey = searchParams.toString();
  /** 주소에 반영된 페이지 번호이며 아직 이동 중인 페이지와 구분합니다. */
  const queryPage = parseApplicantPage(searchParams.get("page"));
  /** 필터가 적용된 목록의 페이지 번호입니다. */
  const [page, setPage] = useKeyedState(queryKey, () => queryPage);
  /** 조회와 주소에 적용할 파트 필터입니다. */
  const [part, setPart] = useKeyedState(queryKey, () =>
    parsePartParam(searchParams.get("part")),
  );
  /** 조회와 주소에 적용할 지원 상태 필터입니다. */
  const [status, setStatus] = useKeyedState(queryKey, () =>
    parseStatusParam(searchParams.get("status")),
  );
  /** 화면에 없어도 주소에 유지해 다른 목록으로 이어지는 내 평가 필터입니다. */
  const [evaluationFilter, setEvaluationFilter] = useKeyedState(queryKey, () =>
    parseEvaluationFilterParam(searchParams.get("evaluation")),
  );
  /** 행 위치가 아닌 지원서 ID로 선택을 식별해 목록이 바뀌어도 다른 지원자에게 옮겨 가지 않습니다. */
  const selectedApplicationId = parseSelectedApplicationId(
    searchParams.get("applicationId"),
  );

  /** 합격 확정 버튼과 안내에 사용할 현재 사용자의 권한입니다. */
  const decisionPermission = useDecisionPermission();
  /** 모집 선택 목록과 조회 상태입니다. */
  const {
    recruitments,
    isLoading: isRecruitmentsLoading,
    hasError: hasRecruitmentsError,
  } = useRecruitments();
  /** 모집 목록에서 검증한 URL 값만 목록 및 확정 요청의 기준으로 사용합니다. */
  const selectedRecruitment = resolveRecruitment(
    searchParams.getAll("recruitmentId"),
    recruitments,
  );
  /** 잘못된 쿼리는 명시적으로 모집을 다시 조회하기 전까지 비워 둡니다. */
  const recruitmentId = selectedRecruitment?.recruitmentId ?? null;
  /** 미조회 선택값은 사용자가 변경할 당시의 모집에서만 유효합니다. */
  const [recruitmentDraft, setRecruitmentDraft] = useKeyedState<string | null>(
    recruitmentId,
    () => null,
  );
  /** 드롭다운에 표시할 모집 ID이며, 조회 전에는 목록에 적용된 모집과 다를 수 있습니다. */
  const selectedRecruitmentId = recruitmentDraft ?? String(recruitmentId ?? "");
  /** 확정 실패 안내입니다. 다른 모집으로 옮기면 지웁니다. */
  const [actionError, setActionError] = useKeyedState(recruitmentId, () => "");
  /** 확정 성공 안내입니다. 다른 모집으로 옮기면 지웁니다. */
  const [actionMessage, setActionMessage] = useKeyedState(recruitmentId, () => "");

  /** URL과 목록이 동기화될 때까지 예비 합격자 조회와 확정을 보류합니다. */
  const isPendingPageChanging = isPendingView && page !== queryPage;
  /** 조건이 같아도 확정이나 상세 저장 후 목록을 다시 조회하게 하는 갱신 차수입니다. */
  const [reloadToken, setReloadToken] = useState(0);
  /** 화면에 표시하지 않는 필터는 URL에 남아 있어도 조회 조건에서 제외합니다. */
  const requestPart = filters.part && part !== "ALL" ? part : undefined;
  /** 파트와 같은 기준으로 조회에 적용할 지원 상태입니다. */
  const requestStatus = filters.status && status !== "ALL" ? status : undefined;
  /** 현재 조회 조건입니다. 모집이 없거나 주소 반영을 기다리면 조회하지 않도록 null입니다. */
  const request = useMemo<ApplicantListRequest<TView> | null>(
    () =>
      recruitmentId === null || isPendingPageChanging
        ? null
        : {
            view,
            recruitmentId,
            page,
            reloadToken,
            part: requestPart,
            status: requestStatus,
          },
    [
      isPendingPageChanging,
      page,
      recruitmentId,
      reloadToken,
      requestPart,
      requestStatus,
      view,
    ],
  );
  /** 최신 요청만 반영한 조회 결과와 진행 상태입니다. */
  const { settled, isLoading, dismissError } = useLatestRequest(request, load);
  /** 하위 화면 전환 직후에는 이전 화면의 결과일 수 있어 페이지가 결과의 화면 구분을 확인해야 합니다. */
  const result = settled?.result ?? null;
  /** 모집, 페이지, 갱신 차수가 현재 조회와 모두 일치하는 결과이며 확정 판단에 사용합니다. */
  const currentResult =
    settled && result !== null && !isLoading
      ? getCurrentPendingResult(
          { ...settled.request, result },
          recruitmentId,
          page,
          reloadToken,
        )
      : undefined;
  /** 실패한 조회의 화면입니다. 새 조회가 시작되면 숨기고 조회할 수 없는 동안에는 유지합니다. */
  const failedView = settled?.hasError ? settled.request.view : null;

  /** 버튼이 다시 렌더링되기 전의 연속 클릭도 차단합니다. */
  const finalizeInFlight = useRef(false);
  /** 확정 요청 중 버튼과 모집 선택을 잠그는 표시 상태입니다. */
  const [isFinalizeLoading, setIsFinalizeLoading] = useState(false);

  /** 현재 목록 조건에 변경할 값만 덮어써 주소에 저장합니다. */
  const pushQuery = (next: Partial<ApplicantListQuery>) => {
    /** 변경할 조건을 반영한 목록 주소입니다. */
    const href = buildApplicantListHref(getApplicantManagementViewMeta(view), {
      recruitmentId,
      page,
      part: filters.part ? part : undefined,
      status: filters.status ? status : undefined,
      evaluationFilter,
      applicationId: selectedApplicationId,
      ...next,
    });
    router.push(href, { scroll: false });
  };

  /** 첫 페이지부터 같은 조건으로 다시 조회합니다. */
  const reloadFirstPage = () => {
    setPage(0);
    setReloadToken((prev) => prev + 1);
  };

  /** 선택한 모집을 URL에 적용하고 같은 모집의 재조회도 새로 요청합니다. */
  const applyRecruitment = () => {
    /** 드롭다운 값도 모집 목록과 대조합니다. */
    const recruitment = resolveRecruitment([selectedRecruitmentId], recruitments);
    if (!recruitment || finalizeInFlight.current) return;

    dismissError();
    setActionError("");
    setActionMessage("");
    if (recruitment.recruitmentId === recruitmentId) reloadFirstPage();
    pushQuery({ recruitmentId: recruitment.recruitmentId, page: 0, applicationId: null });
  };

  /** 파트를 바꾸고 첫 페이지를 조회합니다. 주소는 다음 이동이나 조회 때 갱신합니다. */
  const changePart = (nextPart: PartFilter) => {
    setPart(nextPart);
    setPage(0);
  };

  /** 지원 상태를 바꾸고 첫 페이지를 조회합니다. 주소는 다음 이동이나 조회 때 갱신합니다. */
  const changeStatus = (nextStatus: StatusFilter) => {
    setStatus(nextStatus);
    setPage(0);
  };

  /** 내 평가 필터를 바꾸고 열려 있는 상세를 유지한 채 첫 페이지로 이동합니다. */
  const changeEvaluationFilter = (nextFilter: AdminEvaluationFilter) => {
    setEvaluationFilter(nextFilter);
    setPage(0);
    pushQuery({ page: 0, evaluationFilter: nextFilter });
  };

  /** 열려 있는 상세를 유지한 채 목록 페이지를 이동합니다. */
  const changePage = (nextPage: number) => {
    setPage(nextPage);
    pushQuery({ page: nextPage });
  };

  /**
   * 확인창에서 검토한 모집 ID로만 합격을 확정하고 성공하면 첫 페이지를 다시 조회합니다.
   *
   * @param action 도메인별 확정 대상, API, 안내 문구
   */
  const finalize = async ({
    target,
    question,
    request: requestFinalize,
    failureMessage,
    getSuccessMessage,
  }: FinalizeAction) => {
    if (!target || finalizeInFlight.current) return;
    if (!window.confirm(`${target.summary}\n\n${question}`)) return;

    finalizeInFlight.current = true;
    setIsFinalizeLoading(true);
    setActionError("");
    setActionMessage("");

    try {
      /** 확정 성공 여부와 확정 인원입니다. */
      const response = await requestFinalize({ recruitmentId: target.recruitmentId });
      if (!response.ok) {
        setActionError(failureMessage);
        return;
      }
      setActionMessage(getSuccessMessage(response.finalizedCount));
      reloadFirstPage();
      pushQuery({ page: 0, applicationId: null });
    } catch {
      setActionError(failureMessage);
    } finally {
      finalizeInFlight.current = false;
      setIsFinalizeLoading(false);
    }
  };

  return {
    recruitments,
    isRecruitmentsLoading,
    hasRecruitmentsError,
    selectedRecruitment,
    recruitmentId,
    selectedRecruitmentId,
    /** 페이지 이동과 상세 열기 중에도 미조회 선택값을 유지합니다. */
    isRecruitmentDirty:
      recruitmentId !== null && selectedRecruitmentId !== String(recruitmentId),
    part,
    status,
    evaluationFilter,
    selectedApplicationId,
    result,
    currentResult,
    isLoading,
    isPendingPageChanging,
    failedView,
    decisionPermission,
    isFinalizeLoading,
    actionError,
    actionMessage,
    selectRecruitment: setRecruitmentDraft,
    applyRecruitment,
    changePart,
    changeStatus,
    changeEvaluationFilter,
    changePage,
    /** 돌아올 목록 페이지를 주소에 남기고 지원서 상세를 엽니다. */
    openApplication: (applicationId: number, listPage: number) =>
      pushQuery({ page: listPage, applicationId }),
    /** 보고 있던 목록 페이지를 유지한 채 상세를 닫습니다. */
    closeApplication: (listPage: number) =>
      pushQuery({ page: listPage, applicationId: null }),
    /** 상세에서 저장한 결과를 현재 페이지 목록에 반영합니다. */
    reload: () => setReloadToken((prev) => prev + 1),
    finalize,
  };
}
