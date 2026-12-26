"use client";

import { getMyInfo } from "@/features/public/api";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  getApplicationsListView,
  type ExtendedAdminApplicationStatus,
} from "../applicantManagement";
import {
  getAdminApplicationDetail,
  getAdminDocumentScoresDetail,
  getMyAdminDocumentScores,
  postAdminDocumentPendingDecision,
  upsertMyAdminDocumentScores,
} from "../api";
import ApplicantManagementNav from "../components/ApplicantManagementNav";
import {
  MY_SCORE_LOAD_ERROR,
  SCORE_DETAIL_LOAD_ERROR,
  getScoreInputError,
  getScoreSaveErrorMessage,
  getScoreSaveResponseError,
  hasSavedScore,
  parseScoreInput,
  toScoreInput,
  type MyScoreStatus,
} from "../evaluationScores";
import { canManageApplicantDecisions } from "../permissions";
import type {
  AdminApplicationDetailResponse,
  AdminApplyPart,
  AdminDocumentScoresDetailResponse,
  AdminEvaluationFilter,
} from "../type";

type ApplicationDetailPageProps = {
  applicationId: number;
  embedded?: boolean;
  onClose?: () => void;
  onStatusUpdated?: () => void;
};

/** 상세 화면에서 선택할 수 있는 탭입니다. */
type DetailTab = "document" | "score" | "review";

const DOCUMENT_QUESTION_MAX_SCORES = [10, 10, 10, 20, 20, 30] as const;
const DEFAULT_DOCUMENT_QUESTION_MAX_SCORE = 30;

const getDocumentQuestionMaxScore = (index: number) =>
  DOCUMENT_QUESTION_MAX_SCORES[index] ?? DEFAULT_DOCUMENT_QUESTION_MAX_SCORE;

function formatPart(value: string) {
  if (value === "FRONTEND") return "FRONTEND";
  if (value === "BACKEND") return "BACKEND";
  if (value === "AI_ML") return "AI/ML";
  if (value === "PM_DESIGN") return "PM/DESIGN";
  return value;
}

function formatEnrollment(value: string) {
  const upper = value.toUpperCase();
  if (upper === "ENROLLED") return "재학";
  if (upper === "LEAVE") return "휴학";
  if (upper === "GRADUATED") return "졸업";
  return value;
}

function formatDateTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("ko-KR", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Seoul",
  }).format(date);
}

function formatFileSize(size: number) {
  if (!Number.isFinite(size) || size <= 0) return "-";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function getTabLabel(tab: DetailTab) {
  if (tab === "document") return "서류 보기";
  if (tab === "score") return "점수 매기기";
  return "점수 현황";
}

function isDraftApplicationStatus(value?: string | null) {
  return (value?.toUpperCase?.() ?? "") === "DRAFT";
}

/** 문항 ID별 점수 입력값입니다. 값이 없거나 빈 문자열이면 미입력이며 0점과 다릅니다. */
type DocumentScoreInputs = Record<number, string>;

/**
 * 내 서류 평가를 조회해 입력 폼 값으로 변환합니다.
 * 응답 형식이 잘못된 경우에도 예외를 던져 호출자가 조회 실패로 처리하게 합니다.
 *
 * @param applicationId 평가 대상 지원서 ID
 * @returns 저장된 점수와 의견. 미평가 상태이면 모두 빈 값
 */
async function loadMyDocumentScoreForm(
  applicationId: number,
): Promise<{ scores: DocumentScoreInputs; comment: string }> {
  const response = await getMyAdminDocumentScores(applicationId);
  if (!hasSavedScore(response)) return { scores: {}, comment: "" };

  return {
    scores: Object.fromEntries(
      response.scores.map((item) => [item.questionId, toScoreInput(item.score)]),
    ),
    comment: response.comment ?? "",
  };
}

/**
 * 지원서 내용, 내 서류 평가 입력, 운영진 전체 점수 현황을 보여주는 관리자 상세 화면입니다.
 * 내 점수를 정상적으로 조회한 경우에만 평가를 저장할 수 있습니다.
 *
 * @param applicationId 조회하고 평가할 지원서 ID
 * @param embedded 목록 화면 안에 표시하는지 여부
 * @param onClose 목록 안의 상세 영역을 닫을 때 호출
 * @param onStatusUpdated 예비 합격 상태나 평균 점수가 바뀌어 목록 갱신이 필요할 때 호출
 */
export default function ApplicationDetailPage(props: ApplicationDetailPageProps) {
  /** 지원서를 전환해도 유지하는 선택 탭입니다. */
  const [activeTab, setActiveTab] = useState<DetailTab>("document");

  return (
    <ApplicationDetailContent
      key={props.applicationId}
      {...props}
      activeTab={activeTab}
      onTabChange={setActiveTab}
    />
  );
}

/** 지원서별 상세 화면의 속성입니다. 선택 탭은 지원서 전환 후에도 남도록 상위에서 관리합니다. */
type ApplicationDetailContentProps = ApplicationDetailPageProps & {
  activeTab: DetailTab;
  onTabChange: (tab: DetailTab) => void;
};

/**
 * 지원서 한 건의 조회, 평가, 예비 합격 상태를 관리합니다.
 * 이전 지원서의 점수나 늦은 응답이 섞이지 않도록 반드시 applicationId를 key로 지정해 렌더링합니다.
 */
function ApplicationDetailContent({
  applicationId,
  embedded = false,
  onClose,
  onStatusUpdated,
  activeTab,
  onTabChange,
}: ApplicationDetailContentProps) {
  const searchParams = useSearchParams();
  const listQuery = searchParams.toString();
  const listHref = `/admin/applications${listQuery ? `?${listQuery}` : ""}`;
  const activeView = useMemo(
    () => getApplicationsListView(searchParams.get("view")),
    [searchParams],
  );

  /** 상세와 평가 정보를 처음 조회하는 중인지 나타냅니다. */
  const [isLoading, setIsLoading] = useState(true);
  /** 평가 저장 요청이 진행 중인지 나타내며, 진행 중에는 입력과 중복 저장을 막습니다. */
  const [isSaving, setIsSaving] = useState(false);
  /** 지원서 상세 조회 실패 안내입니다. */
  const [detailError, setDetailError] = useState("");
  /** 예비 합격 처리 실패 안내입니다. */
  const [pendingDecisionError, setPendingDecisionError] = useState("");
  /** 입력 검증 또는 저장 요청 실패 안내입니다. */
  const [saveError, setSaveError] = useState("");
  /** 평가 저장 완료 안내입니다. 입력을 수정하면 지웁니다. */
  const [saveMessage, setSaveMessage] = useState("");
  /** 조회한 지원서 상세입니다. 조회 전이거나 실패하면 null입니다. */
  const [detail, setDetail] = useState<AdminApplicationDetailResponse | null>(
    null,
  );
  /** 문항별 내 점수 입력값입니다. 저장에 실패해도 유지합니다. */
  const [scores, setScores] = useState<DocumentScoreInputs>({});
  /** 내 점수 조회 상태입니다. ready가 아니면 입력과 저장을 막습니다. */
  const [myScoreStatus, setMyScoreStatus] = useState<MyScoreStatus>("loading");
  /** 저장을 시도한 뒤에만 잘못된 입력란을 강조합니다. */
  const [showInputErrors, setShowInputErrors] = useState(false);
  /** 내 평가의 총평 입력값입니다. 저장에 실패해도 유지합니다. */
  const [comment, setComment] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [isPendingDecisionLoading, setIsPendingDecisionLoading] = useState(false);
  const [pendingDecisionMessage, setPendingDecisionMessage] = useState("");
  /** 운영진 전체의 서류 평가 목록과 평균입니다. 조회 전이거나 최초 조회에 실패하면 null입니다. */
  const [documentScoreDetail, setDocumentScoreDetail] =
    useState<AdminDocumentScoresDetailResponse | null>(null);
  /** 점수 현황의 최초 조회나 저장 직후 재조회가 실패했는지 나타냅니다. */
  const [isScoreDetailFailed, setIsScoreDetailFailed] = useState(false);
  /** 연속 저장 시 가장 마지막 점수 현황 응답만 반영하기 위한 조회 차수입니다. */
  const scoreDetailRequestRef = useRef(0);
  /** 본문이 화면에 남아 있는지 나타냅니다. 지원서 전환 후 도착한 응답의 상태 갱신과 재조회를 막습니다. */
  const isMountedRef = useRef(false);
  const canManageDocumentPendingDecision = isAdmin;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let mounted = true;

    /** 지원서와 평가 정보를 조회합니다. 화면을 벗어난 뒤 도착한 응답은 버립니다. */
    const load = async () => {
      try {
        const detailResponse = await getAdminApplicationDetail(applicationId);
        if (!mounted) return;
        setDetail(detailResponse);
        const isDraft = isDraftApplicationStatus(detailResponse.status);
        const meResult = await Promise.allSettled([getMyInfo()]);

        if (!mounted) return;

        if (meResult[0]?.status === "fulfilled") {
          setIsAdmin(canManageApplicantDecisions(meResult[0].value));
        } else {
          setIsAdmin(false);
        }

        if (isDraft) return;

        const [myScoreResult, scoreDetailResult] = await Promise.allSettled([
          loadMyDocumentScoreForm(applicationId),
          getAdminDocumentScoresDetail(applicationId),
        ]);

        if (!mounted) return;

        if (myScoreResult.status === "fulfilled") {
          setScores(myScoreResult.value.scores);
          setComment(myScoreResult.value.comment);
          setMyScoreStatus("ready");
        } else {
          setMyScoreStatus("failed");
        }

        if (scoreDetailResult.status === "fulfilled") {
          setDocumentScoreDetail(scoreDetailResult.value);
        } else {
          setIsScoreDetailFailed(true);
        }
      } catch {
        if (!mounted) return;
        setDetailError("지원서 상세를 불러오지 못했습니다.");
      } finally {
        if (!mounted) return;
        setIsLoading(false);
      }
    };

    void load();
    return () => {
      mounted = false;
    };
  }, [applicationId]);

  /** 문항별 답변, 허용 최대 점수, 현재 입력값입니다. 입력하지 않은 점수는 빈 문자열로 둡니다. */
  const scoredQuestions = useMemo(() => {
    if (!detail) return [];
    return detail.answers.map((answer, index) => ({
      questionId: answer.questionId,
      content: answer.content,
      answer: answer.answer,
      value: scores[answer.questionId] ?? "",
      maxScore: getDocumentQuestionMaxScore(index),
    }));
  }, [detail, scores]);
  /** 평가할 수 없는 임시저장 지원서인지 나타냅니다. */
  const isDraftApplication = isDraftApplicationStatus(detail?.status);
  /** 내 점수를 조회한 제출 완료 지원서만 편집할 수 있으며, 저장 중에는 입력을 잠급니다. */
  const canEditScores =
    myScoreStatus === "ready" && !isDraftApplication && !isSaving;
  /** 저장할 문항이 있는 편집 가능한 상태입니다. 버튼과 저장 핸들러가 함께 사용합니다. */
  const canSaveScores = canEditScores && scoredQuestions.length > 0;

  /** 내 점수만 다시 조회하며, 성공해야 입력과 저장을 허용합니다. */
  const handleRetryMyScores = async () => {
    if (myScoreStatus !== "failed") return;
    setMyScoreStatus("loading");

    try {
      const form = await loadMyDocumentScoreForm(applicationId);
      if (!isMountedRef.current) return;
      setScores(form.scores);
      setComment(form.comment);
      setMyScoreStatus("ready");
    } catch {
      if (!isMountedRef.current) return;
      setMyScoreStatus("failed");
    }
  };

  /** 저장 결과가 반영된 운영진 점수 현황을 조회합니다. 실패하면 기존 현황을 유지하고 안내합니다. */
  const refreshScoreDetail = async () => {
    scoreDetailRequestRef.current += 1;
    const request = scoreDetailRequestRef.current;

    try {
      const response = await getAdminDocumentScoresDetail(applicationId);
      if (!isMountedRef.current || scoreDetailRequestRef.current !== request) return;
      setDocumentScoreDetail(response);
      setIsScoreDetailFailed(false);
    } catch {
      if (!isMountedRef.current || scoreDetailRequestRef.current !== request) return;
      setIsScoreDetailFailed(true);
    }
  };

  /**
   * 모든 문항이 허용 범위의 정수일 때만 평가를 저장하고 점수 현황을 갱신합니다.
   * 저장에 실패하면 입력한 점수와 의견을 그대로 유지합니다.
   */
  const handleSave = async () => {
    if (!canSaveScores) return;
    setSaveMessage("");
    setSaveError("");

    const inputError = getScoreInputError(scoredQuestions);
    setShowInputErrors(inputError !== null);
    if (inputError) {
      setSaveError(inputError);
      return;
    }

    setIsSaving(true);

    try {
      const response = await upsertMyAdminDocumentScores(applicationId, {
        scores: scoredQuestions.map((item) => ({
          questionId: item.questionId,
          score: Number(item.value),
        })),
        comment,
      });
      const responseError = getScoreSaveResponseError(response);
      if (responseError) {
        if (isMountedRef.current) setSaveError(responseError);
        return;
      }
    } catch (error) {
      if (!isMountedRef.current) return;
      setSaveError(getScoreSaveErrorMessage(error));
      return;
    } finally {
      if (isMountedRef.current) setIsSaving(false);
    }

    // 지원서를 전환했더라도 목록의 평균 점수는 저장 결과에 맞게 갱신합니다.
    onStatusUpdated?.();
    if (!isMountedRef.current) return;
    setSaveMessage("점수를 저장했습니다.");
    await refreshScoreDetail();
  };

  /** 현재 지원서를 서류 예비 합격으로 처리하거나 취소합니다. */
  const handlePendingDecision = async (decision: "PASS" | "FAIL") => {
    if (!detail || !isAdmin || isPendingDecisionLoading || isDraftApplication) return;
    setIsPendingDecisionLoading(true);
    setPendingDecisionMessage("");
    setPendingDecisionError("");

    try {
      await postAdminDocumentPendingDecision({
        recruitmentId: detail.recruitmentId,
        passIds: decision === "PASS" ? [detail.applicationId] : [],
        failIds: decision === "FAIL" ? [detail.applicationId] : [],
      });
      // 지원서를 전환했더라도 목록에는 처리 결과를 반영합니다.
      onStatusUpdated?.();
      if (!isMountedRef.current) return;
      setPendingDecisionMessage(
        decision === "PASS"
          ? "서류 예비 합격으로 처리했습니다."
          : "서류 예비 합격을 취소했습니다.",
      );
    } catch {
      if (!isMountedRef.current) return;
      setPendingDecisionError("서류 예비 합격 처리에 실패했습니다.");
    } finally {
      if (isMountedRef.current) setIsPendingDecisionLoading(false);
    }
  };

  const detailBody = (
    <div
      className={`${embedded ? "" : "mt-6"} rounded-2xl bg-[#323640] p-6 lg:p-8 print:rounded-none print:bg-transparent print:p-0 print:text-black`}
    >
      <h2 className="text-[36px] font-bold lg:text-[44px]">
        {formatPart(detail?.applyPart ?? "-")}
      </h2>

      {detail && (
        <>
          <dl className="mt-6 grid grid-cols-[110px_1fr] gap-y-2 text-sm text-gray-3 lg:max-w-[520px]">
            <dt className="font-semibold text-gray-2">학과</dt>
            <dd>{detail.applicant.department}</dd>
            <dt className="font-semibold text-gray-2">학번</dt>
            <dd>{detail.applicant.studentNoPrefix}학번</dd>
            <dt className="font-semibold text-gray-2">학적상태</dt>
            <dd>
              {detail.applicant.grade}학년 {formatEnrollment(detail.applicant.enrollment)}
            </dd>
            <dt className="font-semibold text-gray-2">지원일시</dt>
            <dd>{formatDateTime(detail.submittedAt)}</dd>
          </dl>

          {documentScoreDetail && (
            <p className="mt-4 text-sm text-gray-4">
              평균 {documentScoreDetail.reviewCount}명 평균 점수{" "}
              {documentScoreDetail.average.toFixed(2)}
            </p>
          )}
        </>
      )}

      <div className="mt-6 flex flex-wrap gap-2 border-b border-[#606673] pb-4 print:hidden">
        {(["document", "score", "review"] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => onTabChange(tab)}
            disabled={isDraftApplication && tab !== "document"}
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
              activeTab === tab
                ? "bg-main-1 text-white"
                : "bg-[#454c5a] text-gray-2 hover:bg-[#565f70]"
            } ${isDraftApplication && tab !== "document" ? "cursor-not-allowed opacity-50 hover:bg-[#454c5a]" : ""}`}
          >
            {getTabLabel(tab)}
          </button>
        ))}
      </div>

      {isLoading && <p className="mt-6 text-sm text-gray-3">로딩 중입니다.</p>}
      {!isLoading && detailError && (
        <p className="mt-6 text-sm text-[#ff9ea8]">{detailError}</p>
      )}

      {!isLoading && detail && activeTab === "document" && (
        <div className="mt-8 space-y-8">
          <article className="space-y-3">
            <h3 className="text-lg font-semibold">포트폴리오</h3>
            <div className="rounded-lg bg-[#404654] p-4 text-sm text-gray-2">
              <dl className="space-y-3">
                <div className="grid grid-cols-[90px_1fr] items-start gap-2">
                  <dt className="text-gray-4">링크</dt>
                  <dd className="min-w-0">
                    {detail.portfolioUrl && detail.portfolioUrl.trim().length > 0 ? (
                      <a
                        href={detail.portfolioUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="break-all text-[#8fd3ff] underline underline-offset-2"
                      >
                        {detail.portfolioUrl}
                      </a>
                    ) : (
                      <span className="text-gray-4">-</span>
                    )}
                  </dd>
                </div>
                <div className="grid grid-cols-[90px_1fr] items-start gap-2">
                  <dt className="text-gray-4">첨부 파일</dt>
                  <dd className="min-w-0">
                    {detail.files.length > 0 ? (
                      <ul className="space-y-2">
                        {detail.files.map((file) => (
                          <li key={file.fileId}>
                            {file.url && file.url.trim().length > 0 ? (
                              <a
                                href={file.url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex max-w-full items-center gap-2 text-[#8fd3ff] underline underline-offset-2"
                              >
                                <span className="truncate">{file.originalName}</span>
                                <span className="shrink-0 text-xs text-gray-4">
                                  ({formatFileSize(file.size)})
                                </span>
                              </a>
                            ) : (
                              <span className="inline-flex max-w-full items-center gap-2 text-gray-2">
                                <span className="truncate">{file.originalName}</span>
                                <span className="shrink-0 text-xs text-gray-4">
                                  ({formatFileSize(file.size)})
                                </span>
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <span className="text-gray-4">-</span>
                    )}
                  </dd>
                </div>
              </dl>
            </div>
          </article>

          {detail.answers.map((answer, index) => (
            <article key={answer.questionId} className="space-y-3">
              <h3 className="text-lg font-semibold">
                문항 {index + 1}. {answer.content}
              </h3>
              <p className="whitespace-pre-wrap rounded-lg bg-[#404654] p-4 text-sm text-gray-2">
                {answer.answer}
              </p>
            </article>
          ))}
        </div>
      )}

      {!isLoading && detail && activeTab === "score" && (
        <div className="mt-8">
          {isDraftApplication && (
            <p className="mb-6 rounded-lg border border-[#5d6473] bg-[#404654] px-4 py-3 text-sm text-gray-2">
              임시저장 지원서는 점수를 매길 수 없습니다. 제출 완료 후 평가를 진행해
              주세요.
            </p>
          )}
          {!isDraftApplication && myScoreStatus !== "ready" && (
            <div
              role="alert"
              className="mb-6 flex flex-wrap items-center gap-3 rounded-lg border border-[#5d6473] bg-[#404654] px-4 py-3 text-sm text-[#ff9ea8]"
            >
              <p>{MY_SCORE_LOAD_ERROR}</p>
              <button
                type="button"
                onClick={handleRetryMyScores}
                disabled={myScoreStatus === "loading"}
                className="rounded-md bg-[#565f70] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
              >
                다시 시도
              </button>
            </div>
          )}
          <div className="space-y-8">
            {scoredQuestions.map((item, index) => {
              /** 문항 라벨과 입력란을 연결하는 ID입니다. */
              const inputId = `document-score-${item.questionId}`;
              /** 저장 시도 후에도 남아 있는 미입력 또는 허용 범위 밖의 점수인지 나타냅니다. */
              const isInvalid =
                showInputErrors &&
                parseScoreInput(item.value, item.maxScore) === null;

              return (
                <article key={item.questionId} className="space-y-3">
                  <h3 className="text-lg font-semibold">
                    문항 {index + 1}. {item.content}
                  </h3>
                  <p className="whitespace-pre-wrap rounded-lg bg-[#404654] p-4 text-sm text-gray-2">
                    {item.answer}
                  </p>
                  <div className="flex items-center gap-3">
                    <label htmlFor={inputId} className="text-sm text-gray-3">
                      문항 점수 (최대 {item.maxScore}점)
                    </label>
                    <input
                      id={inputId}
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      value={item.value}
                      disabled={!canEditScores}
                      aria-invalid={isInvalid}
                      onChange={(event) => {
                        const { value } = event.target;
                        setScores((prev) => ({
                          ...prev,
                          [item.questionId]: value,
                        }));
                        setSaveMessage("");
                      }}
                      className={`h-9 w-24 rounded-md border bg-[#505767] px-3 text-sm outline-none focus:border-main-1 disabled:opacity-60 ${
                        isInvalid ? "border-[#ff9ea8]" : "border-[#666d7d]"
                      }`}
                    />
                  </div>
                </article>
              );
            })}
          </div>

          <div className="my-8 h-px bg-[#606673]" />

          <div className="space-y-3">
            <h3 className="text-[22px] font-semibold">총평 코멘트</h3>
            <textarea
              value={comment}
              onChange={(event) => {
                setComment(event.target.value);
                setSaveMessage("");
              }}
              rows={5}
              placeholder="코멘트를 입력해 주세요."
              disabled={!canEditScores}
              className="w-full resize-none rounded-xl border border-[#62697A] bg-[#4C5262] p-4 text-sm text-white placeholder:text-gray-4 outline-none focus:border-main-1"
            />
          </div>

          <div className="mt-8 flex justify-center">
            <button
              type="button"
              onClick={handleSave}
              disabled={!canSaveScores}
              className="rounded-lg bg-main-1 px-10 py-3 text-sm font-semibold disabled:opacity-60"
            >
              {isSaving ? "저장 중..." : "점수 저장"}
            </button>
          </div>
          {saveError && (
            <p role="alert" className="mt-4 text-center text-sm text-[#ff9ea8]">
              {saveError}
            </p>
          )}
        </div>
      )}

      {!isLoading && detail && activeTab === "review" && (
        <div className="mt-8 space-y-5">
          {isDraftApplication && (
            <p className="rounded-lg border border-[#5d6473] bg-[#404654] px-4 py-3 text-sm text-gray-2">
              임시저장 지원서는 평가 내역을 조회할 수 없습니다.
            </p>
          )}
          {!isDraftApplication && documentScoreDetail ? (
            <>
              <div className="rounded-lg bg-[#404654] px-4 py-3 text-sm text-gray-2">
                리뷰어 {documentScoreDetail.reviewCount}명 평균:{" "}
                {documentScoreDetail.average.toFixed(2)}
              </div>

              {documentScoreDetail.canViewOthersScores &&
                documentScoreDetail.reviews.map((review, idx) => (
                  <article
                    key={`${review.reviewer.name}-${idx}`}
                    className="rounded-xl border border-[#4a5162] bg-[#3a404d] p-4"
                  >
                    <p className="text-sm font-semibold">
                      {review.reviewer.name} ({review.reviewer.part})
                    </p>
                    <p className="mt-1 text-xs text-gray-4">총점: {review.total}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {review.scores.map((score) => (
                        <span
                          key={score.questionId}
                          className="rounded-md bg-[#4f5668] px-2 py-1 text-xs"
                        >
                          Q{score.questionId}: {score.score}
                        </span>
                      ))}
                    </div>
                    <p className="mt-3 whitespace-pre-wrap rounded-md bg-[#454c5a] p-3 text-sm text-gray-2">
                      {review.comment || "-"}
                    </p>
                  </article>
                ))}

              {canManageDocumentPendingDecision && !isDraftApplication && (
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => handlePendingDecision("PASS")}
                    disabled={isPendingDecisionLoading}
                    className="rounded-lg bg-[#1f9d55] px-6 py-2.5 text-sm font-semibold disabled:opacity-60"
                  >
                    서류 예비 합격
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePendingDecision("FAIL")}
                    disabled={isPendingDecisionLoading}
                    className="rounded-lg bg-[#cc3a3a] px-6 py-2.5 text-sm font-semibold disabled:opacity-60"
                  >
                    서류 예비 합격 취소
                  </button>
                </div>
              )}
            </>
          ) : !isDraftApplication ? (
            <p className="text-sm text-gray-3">점수 상세 정보를 불러오지 못했습니다.</p>
          ) : null}
        </div>
      )}

      {isScoreDetailFailed && (
        <p className="mt-4 text-sm text-[#ff9ea8] print:hidden">
          {SCORE_DETAIL_LOAD_ERROR}
        </p>
      )}
      {pendingDecisionError && (
        <p className="mt-4 text-sm text-[#ff9ea8] print:hidden">{pendingDecisionError}</p>
      )}
      {saveMessage && <p className="mt-2 text-sm text-[#8fd3ff] print:hidden">{saveMessage}</p>}
      {pendingDecisionMessage && (
        <p className="mt-2 text-sm text-[#8fd3ff] print:hidden">{pendingDecisionMessage}</p>
      )}
    </div>
  );

  if (embedded) {
    return (
      <div className="rounded-2xl border border-[#3a3d45] bg-[#2d3037] p-4 print:rounded-none print:border-0 print:bg-transparent print:p-0">
        <div className="mb-3 flex items-center justify-between print:hidden">
          <h3 className="text-sm font-semibold text-gray-2">지원서 상세</h3>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-md bg-[#454c5a] px-3 py-1.5 text-xs"
            >
              닫기
            </button>
          )}
        </div>
        {detailBody}
      </div>
    );
  }

  return (
    <section className="bg-background px-4 pb-10 pt-24 text-white lg:px-8 lg:pb-14 lg:pt-28 print:py-0">
      <div className="mx-auto max-w-[1200px]">
        <div className="grid gap-4 lg:grid-cols-[220px_1fr]">
          <ApplicantManagementNav
            activeView={activeView}
            recruitmentId={detail?.recruitmentId}
            part={searchParams.get("part") as "ALL" | AdminApplyPart | null}
            status={
              searchParams.get("status") as
                | "ALL"
                | ExtendedAdminApplicationStatus
                | null
            }
            evaluationFilter={
              searchParams.get("evaluation") as AdminEvaluationFilter | null
            }
          />

          <div className="rounded-2xl border border-[#3a3d45] bg-[#2d3037] p-4 lg:p-6">
            <div className="flex justify-end">
              <Link
                href={listHref}
                className="rounded-lg bg-main-1 px-6 py-3 text-sm font-semibold"
              >
                목록 보기
              </Link>
            </div>
            {detailBody}
          </div>
        </div>
      </div>
    </section>
  );
}
