"use client";

import { getMyInfo } from "@/features/public/api";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  getApplicantManagementViewMeta,
  getApplicationsListView,
  type ExtendedAdminApplicationStatus,
} from "../applicantManagement";
import {
  getAdminApplications,
  getAdminDocumentPendingPasses,
  getMyAdminDocumentScores,
  getRecruitments,
  postAdminDocumentFinalize,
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
import ApplicantPendingPassTable from "../components/ApplicantPendingPassTable";
import ApplicantTable from "../components/ApplicantTable";
import { canManageApplicantDecisions } from "../permissions";
import type {
  AdminApplicationListResponse,
  AdminApplicationStatus,
  AdminApplyPart,
  AdminDocumentPendingPassListResponse,
  AdminEvaluationFilter,
  AdminRecruitmentListItem,
} from "../type";
import ApplicationDetailPage from "./ApplicationDetailPage";

const PAGE_SIZE = 12;
const PAGE_BUTTON_LIMIT = 10;

const EMPTY_PAGE: AdminApplicationListResponse = {
  items: [],
  page: {
    page: 0,
    size: PAGE_SIZE,
    totalElements: 0,
    totalPages: 0,
  },
};

const EMPTY_PENDING_PAGE: AdminDocumentPendingPassListResponse = {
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

function parseStatusParam(value: string | null) {
  if (
    value === "ALL" ||
    value === "DRAFT" ||
    value === "SUBMITTED" ||
    value === "DOC_PASSED" ||
    value === "DOC_FAILED" ||
    value === "FINAL_PASSED" ||
    value === "FINAL_FAILED"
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

/** 지원자 목록을 조회하고 조회가 끝난 모집에 한해 서류 합격을 확정합니다. */
export default function ApplicationsListPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeView = useMemo(
    () => getApplicationsListView(searchParams.get("view")),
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
  const [status, setStatus] = useState<"ALL" | AdminApplicationStatus>("ALL");
  const [evaluationFilter, setEvaluationFilter] =
    useState<AdminEvaluationFilter>("ALL");
  /** 필터가 적용된 목록의 페이지 번호입니다. */
  const [page, setPage] = useState(0);
  /** 모집과 페이지를 함께 이동할 때 이전 페이지 조회를 방지합니다. */
  const queryPage = parseApplicantPage(searchParams.get("page"));
  /** URL과 목록이 동기화될 때까지 예비 합격자 조회와 확정을 보류합니다. */
  const isPendingPageChanging = activeView === "DOCUMENT_PENDING" && page !== queryPage;
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [applicationResult, setApplicationResult] =
    useState<AdminApplicationListResponse>(EMPTY_PAGE);
  /** 현재 조회와 대조할 서류 예비 합격자 목록의 마지막 성공 응답입니다. */
  const [pendingLoad, setPendingLoad] =
    useState<PendingPassLoad<AdminDocumentPendingPassListResponse> | null>(null);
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
  const pendingResult = currentPending ?? EMPTY_PENDING_PAGE;
  const isDocEvaluating = selectedRecruitment?.phaseType === "DOC_EVALUATING";
  const showPartFilter = activeView === "DOCUMENT_APPLICANTS";
  const showStatusFilter = activeView === "DOCUMENT_APPLICANTS";
  const showEvaluationFilter = activeView === "DOCUMENT_APPLICANTS";
  const isEvaluationFilteringActive =
    showEvaluationFilter && evaluationFilter !== "ALL";
  const resolvedPart = showPartFilter && part !== "ALL" ? part : undefined;
  const resolvedStatus = useMemo<ExtendedAdminApplicationStatus | undefined>(
    () => (status === "ALL" ? undefined : status),
    [status],
  );
  /** 권한, 모집 단계, 조회 상태를 버튼과 요청 핸들러에 함께 적용합니다. */
  const finalizeTarget = getFinalizeTarget({
    recruitment: selectedRecruitment,
    selectedRecruitmentId,
    pendingCount:
      activeView === "DOCUMENT_PENDING" ? currentPending?.page.totalElements : undefined,
    canManageDecisions: decisionPermission === "allowed",
    isEvaluating: isDocEvaluating,
    isBusy:
      isRecruitmentsLoading || isPendingPageChanging || isLoading || isFinalizeLoading,
  });
  const currentPageInfo =
    activeView === "DOCUMENT_PENDING" ? pendingResult.page : applicationResult.page;
  const currentTotalElements = currentPageInfo.totalElements;

  useEffect(() => {
    setPage(queryPage);
    setPart(parsePartParam(searchParams.get("part")));
    setStatus(parseStatusParam(searchParams.get("status")));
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
      setApplicationResult(EMPTY_PAGE);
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
        if (activeView === "DOCUMENT_PENDING") {
          const response = await getAdminDocumentPendingPasses({
            recruitmentId,
            page,
            size: PAGE_SIZE,
          });
          if (!mounted) return;
          setPendingLoad({ recruitmentId, page, reloadToken, result: response });
          setApplicationResult(EMPTY_PAGE);
          return;
        }

        const response = await getAdminApplications({
          recruitmentId,
          part: resolvedPart,
          status: resolvedStatus,
          page,
          size: PAGE_SIZE,
        });
        if (!mounted) return;
        setApplicationResult(response);
      } catch {
        if (!mounted) return;
        setError(
          activeView === "DOCUMENT_PENDING"
            ? "서류 예비 합격자 목록을 불러오지 못했습니다."
            : "지원자 목록을 불러오지 못했습니다.",
        );
        setApplicationResult(EMPTY_PAGE);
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
    resolvedStatus,
  ]);

  useEffect(() => {
    if (
      activeView !== "DOCUMENT_APPLICANTS" ||
      !showEvaluationFilter ||
      !isEvaluationFilteringActive
    ) {
      setIsEvaluationStatusLoading(false);
      setEvaluationError("");
      return;
    }

    if (applicationResult.items.length === 0) {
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
        applicationResult.items.map(async (item) => {
          const normalizedStatus = item.status?.toUpperCase?.() ?? "";

          if (normalizedStatus === "DRAFT") {
            return { applicationId: item.applicationId, exists: false };
          }

          const response = await getMyAdminDocumentScores(item.applicationId);
          return { applicationId: item.applicationId, exists: response.exists };
        }),
      );

      if (!mounted) return;

      const nextMap: Record<number, boolean> = {};
      let hasFailure = false;

      results.forEach((result, index) => {
        const fallbackId = applicationResult.items[index]?.applicationId;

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
    applicationResult.items,
    isEvaluationFilteringActive,
    showEvaluationFilter,
  ]);

  const displayedApplicationResult = useMemo<AdminApplicationListResponse>(() => {
    if (!isEvaluationFilteringActive) {
      return applicationResult;
    }

    return {
      ...applicationResult,
      items: applicationResult.items.filter((item) => {
        const hasReviewed = evaluationStatusMap[item.applicationId] === true;
        return evaluationFilter === "REVIEWED" ? hasReviewed : !hasReviewed;
      }),
    };
  }, [
    applicationResult,
    evaluationFilter,
    evaluationStatusMap,
    isEvaluationFilteringActive,
  ]);
  const hasEvaluationStatusesForCurrentItems = useMemo(() => {
    if (!isEvaluationFilteringActive) {
      return true;
    }

    return applicationResult.items.every((item) => {
      const normalizedStatus = item.status?.toUpperCase?.() ?? "";

      if (normalizedStatus === "DRAFT") {
        return true;
      }

      return Object.prototype.hasOwnProperty.call(
        evaluationStatusMap,
        item.applicationId,
      );
    });
  }, [applicationResult.items, evaluationStatusMap, isEvaluationFilteringActive]);
  const isTableLoading =
    isLoading ||
    isEvaluationStatusLoading ||
    (isEvaluationFilteringActive && !hasEvaluationStatusesForCurrentItems);

  const buildListHref = (next: {
    recruitmentId?: number | null;
    page?: number;
    part?: "ALL" | AdminApplyPart;
    status?: "ALL" | AdminApplicationStatus;
    evaluationFilter?: AdminEvaluationFilter;
    applicationId?: number | null;
  }) => {
    const params = new URLSearchParams();
    const nextRecruitmentId =
      next.recruitmentId !== undefined ? next.recruitmentId : recruitmentId;
    const nextPage = typeof next.page === "number" ? next.page : page;
    const nextPart = next.part ?? part;
    const nextStatus = next.status ?? status;
    const nextEvaluationFilter = next.evaluationFilter ?? evaluationFilter;

    if (activeView === "DOCUMENT_PENDING") {
      params.set("view", "document-pending");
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

    if (showStatusFilter && nextStatus !== "ALL") {
      params.set("status", nextStatus);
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
    status?: "ALL" | AdminApplicationStatus;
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
      status,
      evaluationFilter,
      applicationId: null,
    });
  };

  const handleSelectApplication = (applicationId: number) => {
    updateQuery({
      recruitmentId,
      page: currentPageInfo.page,
      part,
      status,
      evaluationFilter,
      applicationId,
    });
  };

  const handleCloseViewer = () => {
    updateQuery({
      recruitmentId,
      page: currentPageInfo.page,
      part,
      status,
      evaluationFilter,
      applicationId: null,
    });
  };

  /** 확인창에서 검토한 모집 ID로만 서류 합격을 일괄 확정합니다. */
  const handleFinalizeDocuments = async () => {
    if (!finalizeTarget || finalizeInFlight.current) return;
    if (
      !window.confirm(`${finalizeTarget.summary}\n\n서류 합격을 일괄 확정하시겠습니까?`)
    ) {
      return;
    }

    finalizeInFlight.current = true;
    setIsFinalizeLoading(true);
    setActionError("");
    setActionMessage("");

    try {
      const response = await postAdminDocumentFinalize({
        recruitmentId: finalizeTarget.recruitmentId,
      });
      if (!response.ok) {
        setActionError("서류 합격 일괄 처리에 실패했습니다.");
        return;
      }
      setActionMessage(
        `서류 합격 일괄 처리를 완료했습니다. ${response.finalizedCount}명을 확정했습니다.`,
      );
      setPage(0);
      setReloadToken((prev) => prev + 1);
      updateQuery({
        recruitmentId,
        page: 0,
        part,
        status,
        evaluationFilter,
        applicationId: null,
      });
    } catch {
      setActionError("서류 합격 일괄 처리에 실패했습니다.");
    } finally {
      finalizeInFlight.current = false;
      setIsFinalizeLoading(false);
    }
  };

  /** 예비 합격자 페이지를 전환하는 동안에는 빈 목록 대신 로딩 상태를 표시합니다. */
  const renderTable = (compact: boolean) => {
    if (activeView === "DOCUMENT_PENDING") {
      return (
        <ApplicantPendingPassTable
          result={pendingResult}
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
        result={displayedApplicationResult}
        isLoading={isTableLoading}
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
        status={showStatusFilter ? status : undefined}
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
        onStatusChange={
          showStatusFilter
            ? (nextStatus) => {
                setStatus(nextStatus);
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
                  status,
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
          {activeView === "DOCUMENT_PENDING" && (
            <button
              type="button"
              onClick={handleFinalizeDocuments}
              disabled={!finalizeTarget}
              className="rounded-lg bg-main-1 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
            >
              {isFinalizeLoading ? "처리 중..." : "서류 합격 일괄 처리"}
            </button>
          )}
          <p className="text-xs text-gray-4">
            총 {currentTotalElements.toLocaleString("ko-KR")}명
          </p>
        </div>
      </div>

      {activeView === "DOCUMENT_PENDING" && selectedRecruitment && !isDocEvaluating && (
        <p className="mt-3 text-sm text-gray-4">
          현재 모집 단계는 `{selectedRecruitment.phaseType}`입니다. 서류 예비 합격
          확정은 `DOC_EVALUATING` 단계에서만 진행할 수 있습니다.
        </p>
      )}

      {!recruitmentId && recruitments.length > 0 && (
        <p role="alert" className="mt-3 text-sm text-[#ff9ea8]">
          유효하지 않은 모집 ID입니다. 모집을 선택한 뒤 ‘조회’를 눌러 주세요.
        </p>
      )}
      {activeView === "DOCUMENT_PENDING" &&
        (decisionPermission === "denied" || decisionPermission === "error") && (
          <p role="status" className="mt-3 text-sm text-gray-4">
            {decisionPermission === "denied"
              ? "합격을 일괄 확정할 권한이 없습니다."
              : "확정 권한을 확인하지 못했습니다. 페이지를 새로고침해 주세요."}
          </p>
        )}
      {activeView === "DOCUMENT_PENDING" && isRecruitmentDirty && (
        <p role="status" className="mt-3 text-sm text-[#ff9ea8]">
          모집 조건이 변경되었습니다. 먼저 ‘조회’를 눌러 목록을 갱신한 뒤 확정해 주세요.
        </p>
      )}
      {error && <p className="mt-3 text-sm text-[#ff9ea8]">{error}</p>}
      {activeView === "DOCUMENT_APPLICANTS" && status === "SUBMITTED" && (
        <p className="mt-3 text-xs text-gray-4">
          서류 합격/불합격 처리가 아직 되지 않은 제출 완료 지원자만 보고 있습니다.
        </p>
      )}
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
            status,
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
              status={showStatusFilter ? status : null}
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
                status={showStatusFilter ? status : null}
                evaluationFilter={showEvaluationFilter ? evaluationFilter : null}
              />
              {renderListCard(true)}
            </div>

            <div className="min-w-0 self-start print:w-full">
              <ApplicationDetailPage
                applicationId={selectedApplicationId}
                embedded
                onClose={handleCloseViewer}
                onStatusUpdated={() => setReloadToken((prev) => prev + 1)}
              />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
