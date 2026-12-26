"use client";

import { useSearchParams } from "next/navigation";
import {
  getApplicantManagementViewMeta,
  getFixedStatusForView,
  getInterviewsListView,
  type AdminInterviewsListView,
} from "../applicantManagement";
import {
  getAdminApplications,
  getAdminFinalPendingPasses,
  getAdminInterviewCandidates,
  getMyAdminInterviewScore,
  postAdminFinalFinalize,
} from "../api";
import { getFinalizeTarget } from "../applicantFinalize";
import ApplicantFilters from "../components/ApplicantFilters";
import ApplicantManagementNav from "../components/ApplicantManagementNav";
import ApplicantPagination from "../components/ApplicantPagination";
import ApplicantTable from "../components/ApplicantTable";
import FinalPendingPassTable from "../components/FinalPendingPassTable";
import InterviewCandidateTable from "../components/InterviewCandidateTable";
import { EMPTY_LIST, LIST_PAGE_SIZE, PAGE_BUTTON_LIMIT } from "../listState/listQuery";
import {
  useApplicantListState,
  type ApplicantListRequest,
} from "../listState/useApplicantListState";
import { useEvaluationStatuses } from "../listState/useEvaluationStatuses";
import type {
  AdminApplicationListResponse,
  AdminFinalPendingPassListResponse,
  AdminInterviewCandidateListItem,
  AdminInterviewCandidateListResponse,
} from "../type";
import InterviewCandidateDetailPage from "./InterviewCandidateDetailPage";

/** 면접 대상자, 최종 예비 합격자, 최종 합격자 응답을 하위 화면별로 구분한 조회 결과입니다. */
type InterviewsListResult =
  | { view: "INTERVIEW_CANDIDATES"; list: AdminInterviewCandidateListResponse }
  | { view: "FINAL_PENDING"; list: AdminFinalPendingPassListResponse }
  | { view: "FINAL_PASSED"; list: AdminApplicationListResponse };

/** 하위 화면별 목록 조회 실패 안내입니다. */
const LIST_ERROR_MESSAGES: Record<AdminInterviewsListView, string> = {
  INTERVIEW_CANDIDATES: "서류 합격자 목록을 불러오지 못했습니다.",
  FINAL_PENDING: "최종 예비 합격자 목록을 불러오지 못했습니다.",
  FINAL_PASSED: "최종 합격자 목록을 불러오지 못했습니다.",
};

/**
 * 하위 화면에 맞는 API로 면접 대상자, 최종 예비 합격자, 최종 합격자를 조회합니다.
 *
 * @param request 공통 목록 흐름에서 검증한 조회 조건
 * @returns 조회한 하위 화면이 표시된 목록 응답
 */
async function loadInterviewsList({
  view,
  recruitmentId,
  page,
  part,
}: ApplicantListRequest<AdminInterviewsListView>): Promise<InterviewsListResult> {
  if (view === "INTERVIEW_CANDIDATES") {
    return {
      view,
      list: await getAdminInterviewCandidates({
        recruitmentId,
        page,
        size: LIST_PAGE_SIZE,
      }),
    };
  }

  if (view === "FINAL_PENDING") {
    return {
      view,
      list: await getAdminFinalPendingPasses({
        recruitmentId,
        page,
        size: LIST_PAGE_SIZE,
      }),
    };
  }

  return {
    view,
    list: await getAdminApplications({
      recruitmentId,
      part,
      status: getFixedStatusForView(view),
      page,
      size: LIST_PAGE_SIZE,
    }),
  };
}

/**
 * 내 면접 평가 여부를 확인합니다.
 *
 * @param item 현재 페이지의 면접 대상자
 * @returns 내가 면접 평가를 저장했으면 true
 */
async function checkInterviewReviewed(item: AdminInterviewCandidateListItem) {
  return (await getMyAdminInterviewScore(item.applicationId)).exists;
}

/** 면접 대상자 목록을 조회하고 조회가 끝난 모집에 한해 최종 합격을 확정합니다. */
export default function InterviewCandidatesListPage() {
  const searchParams = useSearchParams();
  const activeView = getInterviewsListView(searchParams.get("view"));
  const viewMeta = getApplicantManagementViewMeta(activeView);
  const showPartFilter = activeView === "FINAL_PASSED";
  const showEvaluationFilter = activeView === "INTERVIEW_CANDIDATES";
  const {
    recruitments,
    isRecruitmentsLoading,
    hasRecruitmentsError,
    selectedRecruitment,
    recruitmentId,
    selectedRecruitmentId,
    isRecruitmentDirty,
    part,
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
    selectRecruitment,
    applyRecruitment,
    changePart,
    changeEvaluationFilter,
    changePage,
    openApplication,
    closeApplication,
    reload,
    finalize,
  } = useApplicantListState({
    view: activeView,
    isPendingView: activeView === "FINAL_PENDING",
    filters: { part: showPartFilter, status: false },
    load: loadInterviewsList,
  });
  /** 모집 목록 조회 실패를 지원자 목록 조회 실패보다 먼저 안내합니다. */
  const error = hasRecruitmentsError
    ? "모집 목록을 불러오지 못했습니다."
    : failedView
      ? LIST_ERROR_MESSAGES[failedView]
      : "";
  /** 면접 대상자 화면의 마지막 성공 응답입니다. */
  const candidateResult: AdminInterviewCandidateListResponse =
    result?.view === "INTERVIEW_CANDIDATES" ? result.list : EMPTY_LIST;
  /** 최종 합격자 화면의 마지막 성공 응답입니다. */
  const applicationResult: AdminApplicationListResponse =
    result?.view === "FINAL_PASSED" ? result.list : EMPTY_LIST;
  /** 현재 조회에 대응하는 응답이 없으면 인원을 확정할 수 없습니다. */
  const currentPending =
    currentResult?.view === "FINAL_PENDING" ? currentResult.list : undefined;
  /** 조회 전에는 이전 모집의 인원과 행을 표시하지 않습니다. */
  const finalPendingResult: AdminFinalPendingPassListResponse =
    currentPending ?? EMPTY_LIST;
  /** 내 평가 필터를 적용한 행과 평가 상태 조회 상태입니다. */
  const evaluation = useEvaluationStatuses(
    candidateResult.items,
    showEvaluationFilter ? evaluationFilter : "ALL",
    checkInterviewReviewed,
  );
  /** 목록과 내 평가 상태가 모두 준비될 때까지 행 표시와 페이지 이동을 보류합니다. */
  const isTableLoading = isLoading || evaluation.isLoading;
  const isInterviewEvaluating =
    selectedRecruitment?.phaseType === "INTERVIEW_EVALUATING";
  /** 권한, 모집 단계, 조회 상태를 버튼과 요청 핸들러에 함께 적용합니다. */
  const finalizeTarget = getFinalizeTarget({
    recruitment: selectedRecruitment,
    selectedRecruitmentId,
    pendingCount: currentPending?.page.totalElements,
    canManageDecisions: decisionPermission === "allowed",
    isEvaluating: isInterviewEvaluating,
    isBusy:
      isRecruitmentsLoading || isPendingPageChanging || isLoading || isFinalizeLoading,
  });
  const currentPageInfo =
    activeView === "INTERVIEW_CANDIDATES"
      ? candidateResult.page
      : activeView === "FINAL_PENDING"
        ? finalPendingResult.page
        : applicationResult.page;
  const currentTotalElements = currentPageInfo.totalElements;

  /** 현재 목록 페이지를 주소에 남기고 선택한 지원서 상세를 엽니다. */
  const handleSelectApplication = (applicationId: number) =>
    openApplication(applicationId, currentPageInfo.page);

  /** 확인창에서 검토한 모집 ID로만 최종 합격을 일괄 확정합니다. */
  const handleFinalizeResults = () =>
    finalize({
      target: finalizeTarget,
      question: "최종 합격을 일괄 확정하시겠습니까?",
      request: postAdminFinalFinalize,
      failureMessage: "최종 합격 일괄 처리에 실패했습니다.",
      getSuccessMessage: (finalizedCount) =>
        `최종 합격 일괄 처리를 완료했습니다. ${finalizedCount}명을 확정했습니다.`,
    });

  /** 예비 합격자 페이지를 전환하는 동안에는 빈 목록 대신 로딩 상태를 표시합니다. */
  const renderTable = (compact: boolean) => {
    if (activeView === "INTERVIEW_CANDIDATES") {
      return (
        <InterviewCandidateTable
          result={{ ...candidateResult, items: evaluation.items }}
          isLoading={isTableLoading}
          hasRecruitmentId={Boolean(recruitmentId)}
          selectedApplicationId={compact ? selectedApplicationId : null}
          compact={compact}
          onSelectApplication={handleSelectApplication}
        />
      );
    }

    if (activeView === "FINAL_PENDING") {
      return (
        <FinalPendingPassTable
          result={finalPendingResult}
          isLoading={
            isLoading ||
            isPendingPageChanging ||
            (recruitmentId !== null && !currentPending && !error)
          }
          hasRecruitmentId={Boolean(recruitmentId)}
          selectedApplicationId={compact ? selectedApplicationId : null}
          compact={compact}
          onSelectApplication={handleSelectApplication}
        />
      );
    }

    return (
      <ApplicantTable
        result={applicationResult}
        isLoading={isLoading}
        hasRecruitmentId={Boolean(recruitmentId)}
        selectedApplicationId={compact ? selectedApplicationId : null}
        compact={compact}
        onSelectApplication={handleSelectApplication}
      />
    );
  };

  /** 일반 목록과 상세 옆 목록에 동일한 확정 제한과 안내를 표시합니다. */
  const renderListCard = (compact: boolean) => (
    <div className="min-w-0 rounded-2xl border border-[#3a3d45] bg-[#2d3037] p-4 lg:p-6">
      <ApplicantFilters
        recruitments={recruitments}
        selectedRecruitmentId={selectedRecruitmentId}
        isRecruitmentsLoading={isRecruitmentsLoading}
        isFinalizing={isFinalizeLoading}
        compact={compact}
        part={showPartFilter ? part : undefined}
        evaluationFilter={showEvaluationFilter ? evaluationFilter : undefined}
        onRecruitmentChange={selectRecruitment}
        onPartChange={showPartFilter ? changePart : undefined}
        onEvaluationFilterChange={
          showEvaluationFilter ? changeEvaluationFilter : undefined
        }
        onApply={applyRecruitment}
      />

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-gray-3">{viewMeta.label}</p>
        <div className="flex flex-wrap items-center gap-3">
          {activeView === "FINAL_PENDING" && (
            <button
              type="button"
              onClick={handleFinalizeResults}
              disabled={!finalizeTarget}
              className="rounded-lg bg-main-1 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
            >
              {isFinalizeLoading ? "처리 중.." : "최종 합격 일괄 처리"}
            </button>
          )}
          <p className="text-xs text-gray-4">
            총 {currentTotalElements.toLocaleString("ko-KR")}명
          </p>
        </div>
      </div>

      {activeView === "FINAL_PENDING" &&
        selectedRecruitment &&
        !isInterviewEvaluating && (
          <p className="mt-3 text-sm text-gray-4">
            현재 모집 단계는 `{selectedRecruitment.phaseType}`입니다. 최종 합격
            확정은 `INTERVIEW_EVALUATING` 단계에서만 진행할 수 있습니다.
          </p>
        )}

      {activeView === "INTERVIEW_CANDIDATES" &&
        selectedRecruitment &&
        selectedRecruitment.phaseType === "INTERVIEW_SELECT" && (
          <p className="mt-3 text-sm text-gray-4">
            현재 모집 단계는 `INTERVIEW_SELECT`입니다. 면접 평가는
            `INTERVIEW_EVALUATING` 단계부터 입력하는 흐름을 권장합니다.
          </p>
        )}

      {!recruitmentId && recruitments.length > 0 && (
        <p role="alert" className="mt-3 text-sm text-[#ff9ea8]">
          유효하지 않은 모집 ID입니다. 모집을 선택한 뒤 ‘조회’를 눌러 주세요.
        </p>
      )}
      {activeView === "FINAL_PENDING" &&
        (decisionPermission === "denied" || decisionPermission === "error") && (
          <p role="status" className="mt-3 text-sm text-gray-4">
            {decisionPermission === "denied"
              ? "합격을 일괄 확정할 권한이 없습니다."
              : "확정 권한을 확인하지 못했습니다. 페이지를 새로고침해 주세요."}
          </p>
        )}
      {activeView === "FINAL_PENDING" && isRecruitmentDirty && (
        <p role="status" className="mt-3 text-sm text-[#ff9ea8]">
          모집 조건이 변경되었습니다. 먼저 ‘조회’를 눌러 목록을 갱신한 뒤 확정해 주세요.
        </p>
      )}
      {error && <p className="mt-3 text-sm text-[#ff9ea8]">{error}</p>}
      {showEvaluationFilter && (
        <p className="mt-3 text-xs text-gray-4">
          내 평가 상태 필터는 현재 불러온 페이지 기준으로 적용됩니다.
        </p>
      )}
      {evaluation.hasFailure && (
        <p className="mt-2 text-sm text-[#ff9ea8]">
          일부 지원자의 내 평가 상태를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.
        </p>
      )}
      {actionError && <p className="mt-3 text-sm text-[#ff9ea8]">{actionError}</p>}
      {actionMessage && <p className="mt-3 text-sm text-[#8fd3ff]">{actionMessage}</p>}
      {!recruitmentId && recruitments.length === 0 && !error && (
        <p className="mt-3 text-sm text-gray-4">모집을 선택해 주세요.</p>
      )}

      {renderTable(compact)}

      <ApplicantPagination
        page={currentPageInfo.page}
        totalPages={currentPageInfo.totalPages}
        isLoading={isTableLoading}
        disabled={!recruitmentId || isFinalizeLoading}
        pageButtonLimit={PAGE_BUTTON_LIMIT}
        onChangePage={changePage}
      />
    </div>
  );

  return (
    <section className="bg-background px-4 pb-10 pt-24 text-white lg:px-8 lg:pb-14 lg:pt-28 print:bg-white print:px-0 print:py-0 print:text-black">
      <div className="mx-auto max-w-[1200px]">
        <h1 className="text-[34px] font-bold tracking-[-0.02em] print:hidden">
          {viewMeta.pageTitle}
        </h1>

        {!selectedApplicationId && (
          <div className="mt-8 grid items-start gap-4 lg:grid-cols-[220px_1fr] print:hidden">
            <ApplicantManagementNav
              activeView={activeView}
              recruitmentId={recruitmentId}
              part={showPartFilter ? part : null}
              evaluationFilter={showEvaluationFilter ? evaluationFilter : null}
            />
            {renderListCard(false)}
          </div>
        )}

        {selectedApplicationId && (
          <div className="mt-8 grid items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,7fr)] print:mt-0 print:block">
            <div className="min-w-0 space-y-4 self-start print:hidden">
              <ApplicantManagementNav
                activeView={activeView}
                recruitmentId={recruitmentId}
                part={showPartFilter ? part : null}
                evaluationFilter={showEvaluationFilter ? evaluationFilter : null}
              />
              {renderListCard(true)}
            </div>

            <div className="min-w-0 self-start print:w-full">
              <InterviewCandidateDetailPage
                applicationId={selectedApplicationId}
                embedded
                onClose={() => closeApplication(currentPageInfo.page)}
                onDecisionUpdated={reload}
                recruitmentId={recruitmentId}
              />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
