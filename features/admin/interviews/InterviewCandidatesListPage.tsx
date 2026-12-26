"use client";

import { getMyInfo } from "@/features/public/api";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  getApplicantManagementViewMeta,
  getFixedStatusForView,
  getInterviewsListView,
} from "../applicantManagement";
import {
  getAdminApplications,
  getAdminFinalPendingPasses,
  getAdminInterviewCandidates,
  getMyAdminInterviewScore,
  getRecruitments,
  postAdminFinalFinalize,
} from "../api";
import {
  getCurrentPendingResult,
  getFinalizeTarget,
  parseApplicantPage,
  resolveRecruitment,
  type PendingPassLoad,
} from "../applicantFinalize";
import ApplicantFilters from "../components/ApplicantFilters";
import ApplicantManagementNav from "../components/ApplicantManagementNav";
import ApplicantPagination from "../components/ApplicantPagination";
import ApplicantTable from "../components/ApplicantTable";
import FinalPendingPassTable from "../components/FinalPendingPassTable";
import InterviewCandidateTable from "../components/InterviewCandidateTable";
import { canManageApplicantDecisions } from "../permissions";
import type {
  AdminApplicationListResponse,
  AdminApplyPart,
  AdminEvaluationFilter,
  AdminFinalPendingPassListResponse,
  AdminInterviewCandidateListResponse,
  AdminRecruitmentListItem,
} from "../type";
import InterviewCandidateDetailPage from "./InterviewCandidateDetailPage";

const PAGE_SIZE = 12;
const PAGE_BUTTON_LIMIT = 10;

const EMPTY_APPLICATION_PAGE: AdminApplicationListResponse = {
  items: [],
  page: {
    page: 0,
    size: PAGE_SIZE,
    totalElements: 0,
    totalPages: 0,
  },
};

const EMPTY_CANDIDATE_PAGE: AdminInterviewCandidateListResponse = {
  items: [],
  page: {
    page: 0,
    size: PAGE_SIZE,
    totalElements: 0,
    totalPages: 0,
  },
};

const EMPTY_FINAL_PENDING_PAGE: AdminFinalPendingPassListResponse = {
  items: [],
  page: {
    page: 0,
    size: PAGE_SIZE,
    totalElements: 0,
    totalPages: 0,
  },
};

function parsePartParam(value: string | null) {
  if (
    value === "ALL" ||
    value === "FRONTEND" ||
    value === "BACKEND" ||
    value === "AI_ML" ||
    value === "PM_DESIGN"
  ) {
    return value;
  }

  return "ALL";
}

function parseEvaluationFilterParam(value: string | null): AdminEvaluationFilter {
  if (value === "NOT_REVIEWED" || value === "REVIEWED") {
    return value;
  }

  return "ALL";
}

/** 면접 대상자 목록을 조회하고 조회가 끝난 모집에 한해 최종 합격을 확정합니다. */
export default function InterviewCandidatesListPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeView = useMemo(
    () => getInterviewsListView(searchParams.get("view")),
    [searchParams],
  );
  const viewMeta = getApplicantManagementViewMeta(activeView);
  const [recruitments, setRecruitments] = useState<AdminRecruitmentListItem[]>([]);
  const [isRecruitmentsLoading, setIsRecruitmentsLoading] = useState(false);
  /** 미조회 선택값은 사용자가 변경할 당시의 모집에서만 유효합니다. */
  const [recruitmentDraft, setRecruitmentDraft] = useState<{
    baseId: number | null;
    value: string;
  } | null>(null);
  const [part, setPart] = useState<"ALL" | AdminApplyPart>("ALL");
  const [evaluationFilter, setEvaluationFilter] =
    useState<AdminEvaluationFilter>("ALL");
  /** 필터가 적용된 목록의 페이지 번호입니다. */
  const [page, setPage] = useState(0);
  /** 모집과 페이지를 함께 이동할 때 이전 페이지 조회를 방지합니다. */
  const queryPage = parseApplicantPage(searchParams.get("page"));
  /** URL과 목록이 동기화될 때까지 예비 합격자 조회와 확정을 보류합니다. */
  const isPendingPageChanging = activeView === "FINAL_PENDING" && page !== queryPage;
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [candidateResult, setCandidateResult] =
    useState<AdminInterviewCandidateListResponse>(EMPTY_CANDIDATE_PAGE);
  const [applicationResult, setApplicationResult] =
    useState<AdminApplicationListResponse>(EMPTY_APPLICATION_PAGE);
  /** 현재 조회와 대조할 최종 예비 합격자 목록의 마지막 성공 응답입니다. */
  const [pendingLoad, setPendingLoad] =
    useState<PendingPassLoad<AdminFinalPendingPassListResponse> | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  /** 권한 조회 중에는 거절 안내를 숨기고 조회 실패와 권한 없음을 구분합니다. */
  const [decisionPermission, setDecisionPermission] = useState<
    "loading" | "allowed" | "denied" | "error"
  >("loading");
  /** 버튼이 다시 렌더링되기 전의 연속 클릭도 차단합니다. */
  const finalizeInFlight = useRef(false);
  const [isFinalizeLoading, setIsFinalizeLoading] = useState(false);
  const [actionError, setActionError] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const [evaluationStatusMap, setEvaluationStatusMap] = useState<Record<number, boolean>>(
    {},
  );
  const [isEvaluationStatusLoading, setIsEvaluationStatusLoading] = useState(false);
  const [evaluationError, setEvaluationError] = useState("");

  const selectedApplicationId = useMemo(() => {
    const parsed = Number(searchParams.get("applicationId"));
    if (!Number.isInteger(parsed) || parsed <= 0) return null;
    return parsed;
  }, [searchParams]);

  /** 모집 목록에서 검증한 URL 값만 목록 및 확정 요청의 기준으로 사용합니다. */
  const selectedRecruitment = resolveRecruitment(
    searchParams.getAll("recruitmentId"),
    recruitments,
  );
  /** 잘못된 쿼리는 명시적으로 모집을 다시 조회하기 전까지 비워 둡니다. */
  const recruitmentId = selectedRecruitment?.recruitmentId ?? null;
  /** 최초 진입과 이력 이동 시 이전 모집의 선택값을 한 프레임도 노출하지 않습니다. */
  const selectedRecruitmentId =
    recruitmentDraft?.baseId === recruitmentId
      ? recruitmentDraft.value
      : String(recruitmentId ?? "");
  /** 페이지 이동과 상세 열기 중에도 미조회 선택값을 유지합니다. */
  const isRecruitmentDirty =
    recruitmentId !== null && selectedRecruitmentId !== String(recruitmentId);
  /** 현재 조회에 대응하는 응답이 없으면 인원을 확정할 수 없습니다. */
  const currentPending = getCurrentPendingResult(
    pendingLoad,
    recruitmentId,
    page,
    reloadToken,
  );
  /** 조회 전에는 이전 모집의 인원과 행을 표시하지 않습니다. */
  const finalPendingResult = currentPending ?? EMPTY_FINAL_PENDING_PAGE;
  const isInterviewEvaluating =
    selectedRecruitment?.phaseType === "INTERVIEW_EVALUATING";
  const showPartFilter = activeView === "FINAL_PASSED";
  const showEvaluationFilter = activeView === "INTERVIEW_CANDIDATES";
  const isEvaluationFilteringActive =
    showEvaluationFilter && evaluationFilter !== "ALL";
  const resolvedPart = showPartFilter && part !== "ALL" ? part : undefined;
  /** 권한, 모집 단계, 조회 상태를 버튼과 요청 핸들러에 함께 적용합니다. */
  const finalizeTarget = getFinalizeTarget({
    recruitment: selectedRecruitment,
    selectedRecruitmentId,
    pendingCount:
      activeView === "FINAL_PENDING" ? currentPending?.page.totalElements : undefined,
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

  useEffect(() => {
    setPage(queryPage);
    setPart(parsePartParam(searchParams.get("part")));
    setEvaluationFilter(parseEvaluationFilterParam(searchParams.get("evaluation")));
  }, [queryPage, searchParams]);

  useEffect(() => {
    let mounted = true;

    /** 프로필에서 확정 권한을 확인하고 실패 시 재시도 방법을 안내합니다. */
    const loadPermissions = async () => {
      try {
        const profile = await getMyInfo();
        if (!mounted) return;
        setDecisionPermission(
          canManageApplicantDecisions(profile) ? "allowed" : "denied",
        );
      } catch {
        if (!mounted) return;
        setDecisionPermission("error");
      }
    };

    void loadPermissions();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    const loadRecruitments = async () => {
      setIsRecruitmentsLoading(true);
      try {
        const response = await getRecruitments({ page: 0, size: 20 });
        if (!mounted) return;
        setRecruitments(response.items);
      } catch {
        if (!mounted) return;
        setRecruitments([]);
        setError("모집 목록을 불러오지 못했습니다.");
      } finally {
        if (!mounted) return;
        setIsRecruitmentsLoading(false);
      }
    };

    void loadRecruitments();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    setRecruitmentDraft(null);
    setActionError("");
    setActionMessage("");
  }, [recruitmentId]);

  useEffect(() => {
    if (!recruitmentId) {
      setPendingLoad(null);
      setIsLoading(false);
      setApplicationResult(EMPTY_APPLICATION_PAGE);
      setCandidateResult(EMPTY_CANDIDATE_PAGE);
      return;
    }

    if (isPendingPageChanging) return;

    let mounted = true;
    /** 무효화된 조회 응답은 버리고 현재 모집의 성공 결과만 확정에 사용합니다. */
    const load = async () => {
      setPendingLoad(null);
      setIsLoading(true);
      setError("");

      try {
        if (activeView === "INTERVIEW_CANDIDATES") {
          const response = await getAdminInterviewCandidates({
            recruitmentId,
            page,
            size: PAGE_SIZE,
          });
          if (!mounted) return;
          setCandidateResult(response);
          setApplicationResult(EMPTY_APPLICATION_PAGE);
          return;
        }

        if (activeView === "FINAL_PENDING") {
          const response = await getAdminFinalPendingPasses({
            recruitmentId,
            page,
            size: PAGE_SIZE,
          });
          if (!mounted) return;
          setPendingLoad({ recruitmentId, page, reloadToken, result: response });
          setCandidateResult(EMPTY_CANDIDATE_PAGE);
          setApplicationResult(EMPTY_APPLICATION_PAGE);
          return;
        }

        const response = await getAdminApplications({
          recruitmentId,
          part: resolvedPart,
          status: getFixedStatusForView(activeView),
          page,
          size: PAGE_SIZE,
        });
        if (!mounted) return;
        setApplicationResult(response);
        setCandidateResult(EMPTY_CANDIDATE_PAGE);
      } catch {
        if (!mounted) return;
        setError(
          activeView === "FINAL_PENDING"
            ? "최종 예비 합격자 목록을 불러오지 못했습니다."
            : activeView === "FINAL_PASSED"
              ? "최종 합격자 목록을 불러오지 못했습니다."
              : "서류 합격자 목록을 불러오지 못했습니다.",
        );
        setCandidateResult(EMPTY_CANDIDATE_PAGE);
        setApplicationResult(EMPTY_APPLICATION_PAGE);
      } finally {
        if (!mounted) return;
        setIsLoading(false);
      }
    };

    void load();
    return () => {
      mounted = false;
    };
  }, [
    activeView,
    isPendingPageChanging,
    page,
    recruitmentId,
    reloadToken,
    resolvedPart,
  ]);

  useEffect(() => {
    if (
      activeView !== "INTERVIEW_CANDIDATES" ||
      !showEvaluationFilter ||
      !isEvaluationFilteringActive
    ) {
      setIsEvaluationStatusLoading(false);
      setEvaluationError("");
      return;
    }

    if (candidateResult.items.length === 0) {
      setEvaluationStatusMap({});
      setIsEvaluationStatusLoading(false);
      setEvaluationError("");
      return;
    }

    let mounted = true;

    const loadEvaluationStatuses = async () => {
      setIsEvaluationStatusLoading(true);
      setEvaluationError("");

      const results = await Promise.allSettled(
        candidateResult.items.map(async (item) => {
          const response = await getMyAdminInterviewScore(item.applicationId);
          return { applicationId: item.applicationId, exists: response.exists };
        }),
      );

      if (!mounted) return;

      const nextMap: Record<number, boolean> = {};
      let hasFailure = false;

      results.forEach((result, index) => {
        const fallbackId = candidateResult.items[index]?.applicationId;

        if (result.status === "fulfilled") {
          nextMap[result.value.applicationId] = result.value.exists;
          return;
        }

        if (typeof fallbackId === "number") {
          nextMap[fallbackId] = false;
        }
        hasFailure = true;
      });

      setEvaluationStatusMap(nextMap);
      setEvaluationError(
        hasFailure
          ? "일부 지원자의 내 평가 상태를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요."
          : "",
      );
      setIsEvaluationStatusLoading(false);
    };

    void loadEvaluationStatuses();
    return () => {
      mounted = false;
    };
  }, [
    activeView,
    candidateResult.items,
    isEvaluationFilteringActive,
    showEvaluationFilter,
  ]);

  const displayedCandidateResult = useMemo<AdminInterviewCandidateListResponse>(() => {
    if (!isEvaluationFilteringActive) {
      return candidateResult;
    }

    return {
      ...candidateResult,
      items: candidateResult.items.filter((item) => {
        const hasReviewed = evaluationStatusMap[item.applicationId] === true;
        return evaluationFilter === "REVIEWED" ? hasReviewed : !hasReviewed;
      }),
    };
  }, [
    candidateResult,
    evaluationFilter,
    evaluationStatusMap,
    isEvaluationFilteringActive,
  ]);
  const hasEvaluationStatusesForCurrentItems = useMemo(() => {
    if (!isEvaluationFilteringActive) {
      return true;
    }

    return candidateResult.items.every((item) =>
      Object.prototype.hasOwnProperty.call(evaluationStatusMap, item.applicationId),
    );
  }, [candidateResult.items, evaluationStatusMap, isEvaluationFilteringActive]);
  const isTableLoading =
    isLoading ||
    isEvaluationStatusLoading ||
    (isEvaluationFilteringActive && !hasEvaluationStatusesForCurrentItems);

  const buildListHref = (next: {
    recruitmentId?: number | null;
    page?: number;
    part?: "ALL" | AdminApplyPart;
    evaluationFilter?: AdminEvaluationFilter;
    applicationId?: number | null;
  }) => {
    const params = new URLSearchParams();
    const nextRecruitmentId =
      next.recruitmentId !== undefined ? next.recruitmentId : recruitmentId;
    const nextPage = typeof next.page === "number" ? next.page : page;
    const nextPart = next.part ?? part;
    const nextEvaluationFilter = next.evaluationFilter ?? evaluationFilter;

    if (activeView === "FINAL_PENDING") {
      params.set("view", "final-pending");
    }

    if (activeView === "FINAL_PASSED") {
      params.set("view", "final-passed");
    }

    if (nextRecruitmentId) {
      params.set("recruitmentId", String(nextRecruitmentId));
    }

    if (nextPage > 0) {
      params.set("page", String(nextPage));
    }

    if (showPartFilter && nextPart !== "ALL") {
      params.set("part", nextPart);
    }

    if (nextEvaluationFilter !== "ALL") {
      params.set("evaluation", nextEvaluationFilter);
    }

    if (typeof next.applicationId === "number") {
      params.set("applicationId", String(next.applicationId));
    }

    const query = params.toString();
    return `${viewMeta.path}${query ? `?${query}` : ""}`;
  };

  const updateQuery = (next: {
    recruitmentId?: number | null;
    page?: number;
    part?: "ALL" | AdminApplyPart;
    evaluationFilter?: AdminEvaluationFilter;
    applicationId?: number | null;
  }) => {
    router.push(buildListHref(next), { scroll: false });
  };

  /** 선택한 모집을 URL에 적용하고 같은 모집의 재조회도 새로 요청합니다. */
  const handleApplyRecruitmentId = () => {
    /** 드롭다운 값도 모집 목록과 대조합니다. */
    const recruitment = resolveRecruitment([selectedRecruitmentId], recruitments);
    if (!recruitment || finalizeInFlight.current) return;

    setError("");
    setActionError("");
    setActionMessage("");
    if (recruitment.recruitmentId === recruitmentId) {
      setPage(0);
      setReloadToken((prev) => prev + 1);
    }
    updateQuery({
      recruitmentId: recruitment.recruitmentId,
      page: 0,
      part,
      evaluationFilter,
      applicationId: null,
    });
  };

  const handleSelectApplication = (applicationId: number) => {
    updateQuery({
      recruitmentId,
      page: currentPageInfo.page,
      part,
      evaluationFilter,
      applicationId,
    });
  };

  const handleCloseViewer = () => {
    updateQuery({
      recruitmentId,
      page: currentPageInfo.page,
      part,
      evaluationFilter,
      applicationId: null,
    });
  };

  /** 확인창에서 검토한 모집 ID로만 최종 합격을 일괄 확정합니다. */
  const handleFinalizeResults = async () => {
    if (!finalizeTarget || finalizeInFlight.current) return;
    if (
      !window.confirm(`${finalizeTarget.summary}\n\n최종 합격을 일괄 확정하시겠습니까?`)
    ) {
      return;
    }

    finalizeInFlight.current = true;
    setIsFinalizeLoading(true);
    setActionError("");
    setActionMessage("");

    try {
      const response = await postAdminFinalFinalize({
        recruitmentId: finalizeTarget.recruitmentId,
      });
      if (!response.ok) {
        setActionError("최종 합격 일괄 처리에 실패했습니다.");
        return;
      }
      setActionMessage(
        `최종 합격 일괄 처리를 완료했습니다. ${response.finalizedCount}명을 확정했습니다.`,
      );
      setPage(0);
      setReloadToken((prev) => prev + 1);
      updateQuery({
        recruitmentId,
        page: 0,
        part,
        evaluationFilter,
        applicationId: null,
      });
    } catch {
      setActionError("최종 합격 일괄 처리에 실패했습니다.");
    } finally {
      finalizeInFlight.current = false;
      setIsFinalizeLoading(false);
    }
  };

  /** 예비 합격자 페이지를 전환하는 동안에는 빈 목록 대신 로딩 상태를 표시합니다. */
  const renderTable = (compact: boolean) => {
    if (activeView === "INTERVIEW_CANDIDATES") {
      return (
        <InterviewCandidateTable
          result={displayedCandidateResult}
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
        onRecruitmentChange={(value) =>
          setRecruitmentDraft({ baseId: recruitmentId, value })
        }
        onPartChange={
          showPartFilter
            ? (nextPart) => {
                setPart(nextPart);
                setPage(0);
              }
            : undefined
        }
        onEvaluationFilterChange={
          showEvaluationFilter
            ? (nextEvaluationFilter) => {
                setEvaluationFilter(nextEvaluationFilter);
                setPage(0);
                updateQuery({
                  recruitmentId,
                  page: 0,
                  part,
                  evaluationFilter: nextEvaluationFilter,
                  applicationId: compact ? selectedApplicationId : null,
                });
              }
            : undefined
        }
        onApply={handleApplyRecruitmentId}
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
      {evaluationError && <p className="mt-2 text-sm text-[#ff9ea8]">{evaluationError}</p>}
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
        onChangePage={(nextPage) => {
          setPage(nextPage);
          updateQuery({
            recruitmentId,
            page: nextPage,
            part,
            evaluationFilter,
            applicationId: compact ? selectedApplicationId : null,
          });
        }}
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
                onClose={handleCloseViewer}
                onDecisionUpdated={() => setReloadToken((prev) => prev + 1)}
                recruitmentId={recruitmentId}
              />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
