"use client";

import { getMyInfo } from "@/features/public/api";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { getInterviewsListView } from "../applicantManagement";
import {
  getAdminDocumentScoresDetail,
  getAdminInterviewCandidateDetail,
  getAdminInterviewScoreDetail,
  getMyAdminInterviewScore,
  postAdminFinalPendingDecision,
  upsertMyAdminInterviewScore,
} from "../api";
import ApplicantManagementNav from "../components/ApplicantManagementNav";
import {
  INT32_MAX_SCORE,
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
  AdminApplyPart,
  AdminDocumentScoresDetailResponse,
  AdminEvaluationFilter,
  AdminInterviewCandidateDetailResponse,
  AdminInterviewScoreDetailResponse,
} from "../type";

type InterviewCandidateDetailPageProps = {
  applicationId: number;
  embedded?: boolean;
  onClose?: () => void;
  onDecisionUpdated?: () => void;
  recruitmentId?: number | null;
};

/** 상세 화면에서 선택할 수 있는 탭입니다. */
type DetailTab = "document" | "score" | "review";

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
  if (tab === "document") return "지원서 보기";
  if (tab === "score") return "점수 매기기";
  return "점수 현황";
}

/**
 * URL의 모집 ID를 검증합니다.
 * 중복 값과 소수·지수 표기처럼 원문이 양의 정수가 아닌 값은 다른 모집으로 바꾸지 않고 거부합니다.
 *
 * @param values URL에서 읽은 모든 recruitmentId 값
 * @returns 유효한 모집 ID 또는 사용할 수 없으면 null
 */
function parseRecruitmentIdQuery(values: string[]): number | null {
  if (values.length !== 1 || !/^[1-9]\d*$/.test(values[0])) return null;

  const id = Number(values[0]);
  return Number.isSafeInteger(id) ? id : null;
}

/**
 * 내 면접 평가를 조회해 입력 폼 값으로 변환합니다.
 * 응답 형식이 잘못된 경우에도 예외를 던져 호출자가 조회 실패로 처리하게 합니다.
 *
 * @param applicationId 평가 대상 지원서 ID
 * @returns 저장된 점수와 의견. 미평가 상태이면 모두 빈 값
 */
async function loadMyInterviewScoreForm(
  applicationId: number,
): Promise<{ score: string; comment: string }> {
  const response = await getMyAdminInterviewScore(applicationId);
  if (!hasSavedScore(response)) return { score: "", comment: "" };

  return {
    score: toScoreInput(response.score),
    comment: response.comment ?? "",
  };
}

/**
 * 면접 대상자의 지원서, 내 면접 평가 입력, 운영진 전체 점수 현황을 보여주는 관리자 상세 화면입니다.
 * 내 점수를 정상적으로 조회한 경우에만 평가를 저장할 수 있습니다.
 *
 * @param applicationId 조회하고 평가할 지원서 ID
 * @param embedded 목록 화면 안에 표시하는지 여부
 * @param onClose 목록 안의 상세 영역을 닫을 때 호출
 * @param onDecisionUpdated 최종 예비 합격 상태가 바뀌었을 때 호출
 * @param recruitmentId 목록에서 검증한 모집 ID. 생략한 경우에만 URL 값을 사용
 */
export default function InterviewCandidateDetailPage(
  props: InterviewCandidateDetailPageProps,
) {
  /** 지원서를 전환해도 유지하는 선택 탭입니다. */
  const [activeTab, setActiveTab] = useState<DetailTab>("document");

  return (
    <InterviewCandidateDetailContent
      key={props.applicationId}
      {...props}
      activeTab={activeTab}
      onTabChange={setActiveTab}
    />
  );
}

/** 면접 대상자별 상세 화면의 속성입니다. 선택 탭은 대상자 전환 후에도 남도록 상위에서 관리합니다. */
type InterviewCandidateDetailContentProps = InterviewCandidateDetailPageProps & {
  activeTab: DetailTab;
  onTabChange: (tab: DetailTab) => void;
};

/**
 * 면접 대상자 한 명의 조회, 평가, 최종 예비 합격 상태를 관리합니다.
 * 이전 대상자의 점수나 늦은 응답이 섞이지 않도록 반드시 applicationId를 key로 지정해 렌더링합니다.
 */
function InterviewCandidateDetailContent({
  applicationId,
  embedded = false,
  onClose,
  onDecisionUpdated,
  recruitmentId,
  activeTab,
  onTabChange,
}: InterviewCandidateDetailContentProps) {
  const searchParams = useSearchParams();
  const listQuery = searchParams.toString();
  const listHref = `/admin/interviews/candidates${listQuery ? `?${listQuery}` : ""}`;
  const activeView = useMemo(
    () => getInterviewsListView(searchParams.get("view")),
    [searchParams],
  );
  /** 예비 합격 처리에 사용할 모집 ID입니다. 목록에서 거부한 값(null)을 URL 값으로 대체하지 않습니다. */
  const effectiveRecruitmentId =
    recruitmentId === undefined
      ? parseRecruitmentIdQuery(searchParams.getAll("recruitmentId"))
      : recruitmentId;
  /** 유효한 모집 ID가 있어 최종 예비 합격을 처리할 수 있는지 나타냅니다. */
  const canManageFinalPendingDecision = effectiveRecruitmentId !== null;

  /** 상세와 평가 정보를 처음 조회하는 중인지 나타냅니다. */
  const [isLoading, setIsLoading] = useState(true);
  /** 평가 저장 요청이 진행 중인지 나타내며, 진행 중에는 입력과 중복 저장을 막습니다. */
  const [isSaving, setIsSaving] = useState(false);
  /** 상세 조회 또는 최종 예비 합격 처리 실패 안내입니다. */
  const [error, setError] = useState("");
  /** 입력 검증 또는 저장 요청 실패 안내입니다. */
  const [saveError, setSaveError] = useState("");
  /** 평가 저장 완료 안내입니다. 입력을 수정하면 지웁니다. */
  const [saveMessage, setSaveMessage] = useState("");
  const [decisionMessage, setDecisionMessage] = useState("");
  /** 조회한 면접 대상자 상세입니다. 조회 전이거나 실패하면 null입니다. */
  const [detail, setDetail] = useState<AdminInterviewCandidateDetailResponse | null>(
    null,
  );
  /** 면접 점수 입력값입니다. 빈 문자열은 미입력이며 0점과 다릅니다. */
  const [score, setScore] = useState("");
  /** 내 점수 조회 상태입니다. ready가 아니면 입력과 저장을 막습니다. */
  const [myScoreStatus, setMyScoreStatus] = useState<MyScoreStatus>("loading");
  /** 저장을 시도한 뒤에만 잘못된 입력란을 강조합니다. */
  const [showInputErrors, setShowInputErrors] = useState(false);
  /** 내 평가의 총평 입력값입니다. 저장에 실패해도 유지합니다. */
  const [comment, setComment] = useState("");
  /** 운영진 전체의 면접 평가 목록과 평균입니다. 조회 전이거나 최초 조회에 실패하면 null입니다. */
  const [interviewScoreDetail, setInterviewScoreDetail] =
    useState<AdminInterviewScoreDetailResponse | null>(null);
  /** 점수 현황의 최초 조회나 저장 직후 재조회가 실패했는지 나타냅니다. */
  const [isScoreDetailFailed, setIsScoreDetailFailed] = useState(false);
  const [documentScoreDetail, setDocumentScoreDetail] =
    useState<AdminDocumentScoresDetailResponse | null>(null);
  const [canManageDecisions, setCanManageDecisions] = useState(false);
  const [isPendingDecisionLoading, setIsPendingDecisionLoading] = useState(false);
  /** 연속 저장 시 가장 마지막 점수 현황 응답만 반영하기 위한 조회 차수입니다. */
  const scoreDetailRequestRef = useRef(0);
  /** 본문이 화면에 남아 있는지 나타냅니다. 지원서 전환 후 도착한 응답의 상태 갱신과 재조회를 막습니다. */
  const isMountedRef = useRef(false);
  const portfolioLink =
    detail?.portfolioUrl?.trim() || detail?.portfolioLink?.trim() || "";

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let mounted = true;

    /** 면접 대상자와 평가 정보를 조회합니다. 화면을 벗어난 뒤 도착한 응답은 버립니다. */
    const load = async () => {
      try {
        const detailResponse = await getAdminInterviewCandidateDetail(applicationId);
        if (!mounted) return;
        setDetail(detailResponse);

        const [meResult, myScoreResult, scoreDetailResult, documentScoreResult] =
          await Promise.allSettled([
            getMyInfo(),
            loadMyInterviewScoreForm(applicationId),
            getAdminInterviewScoreDetail(applicationId),
            getAdminDocumentScoresDetail(applicationId),
          ]);

        if (!mounted) return;

        if (meResult.status === "fulfilled") {
          setCanManageDecisions(canManageApplicantDecisions(meResult.value));
        } else {
          setCanManageDecisions(false);
        }

        if (myScoreResult.status === "fulfilled") {
          setScore(myScoreResult.value.score);
          setComment(myScoreResult.value.comment);
          setMyScoreStatus("ready");
        } else {
          setMyScoreStatus("failed");
        }

        if (scoreDetailResult.status === "fulfilled") {
          setInterviewScoreDetail(scoreDetailResult.value);
        } else {
          setIsScoreDetailFailed(true);
        }

        if (documentScoreResult.status === "fulfilled") {
          setDocumentScoreDetail(documentScoreResult.value);
        } else {
          setDocumentScoreDetail(null);
        }
      } catch {
        if (!mounted) return;
        setError("면접 대상자 상세를 불러오지 못했습니다.");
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

  /** 내 점수를 조회했고 저장 중이 아닐 때만 입력과 저장을 허용합니다. */
  const canEditScore = myScoreStatus === "ready" && !isSaving;
  /** 저장 시도 후에도 남아 있는 미입력 또는 허용 범위 밖의 점수인지 나타냅니다. */
  const isScoreInvalid =
    showInputErrors && parseScoreInput(score, INT32_MAX_SCORE) === null;

  /** 내 점수만 다시 조회하며, 성공해야 입력과 저장을 허용합니다. */
  const handleRetryMyScore = async () => {
    if (myScoreStatus !== "failed") return;
    setMyScoreStatus("loading");

    try {
      const form = await loadMyInterviewScoreForm(applicationId);
      if (!isMountedRef.current) return;
      setScore(form.score);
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
      const response = await getAdminInterviewScoreDetail(applicationId);
      if (!isMountedRef.current || scoreDetailRequestRef.current !== request) return;
      setInterviewScoreDetail(response);
      setIsScoreDetailFailed(false);
    } catch {
      if (!isMountedRef.current || scoreDetailRequestRef.current !== request) return;
      setIsScoreDetailFailed(true);
    }
  };

  /**
   * 면접 점수가 허용 범위의 정수일 때만 평가를 저장하고 점수 현황을 갱신합니다.
   * 저장에 실패하면 입력한 점수와 의견을 그대로 유지합니다.
   */
  const handleSave = async () => {
    if (!canEditScore) return;
    setSaveMessage("");
    setDecisionMessage("");
    setError("");
    setSaveError("");

    const inputError = getScoreInputError([
      { value: score, maxScore: INT32_MAX_SCORE },
    ]);
    setShowInputErrors(inputError !== null);
    if (inputError) {
      setSaveError(inputError);
      return;
    }

    setIsSaving(true);

    try {
      const response = await upsertMyAdminInterviewScore(applicationId, {
        score: Number(score),
        comment: comment.trim(),
      });
      if (!isMountedRef.current) return;
      const responseError = getScoreSaveResponseError(response);
      if (responseError) {
        setSaveError(responseError);
        return;
      }
    } catch (saveFailure) {
      if (!isMountedRef.current) return;
      setSaveError(getScoreSaveErrorMessage(saveFailure));
      return;
    } finally {
      if (isMountedRef.current) setIsSaving(false);
    }

    setSaveMessage("면접 점수를 저장했습니다.");
    await refreshScoreDetail();
  };

  /** 현재 면접 대상자를 최종 예비 합격으로 처리하거나 취소합니다. */
  const handlePendingDecision = async (decision: "PASS" | "FAIL") => {
    if (
      !detail ||
      !canManageDecisions ||
      !canManageFinalPendingDecision ||
      !effectiveRecruitmentId ||
      isPendingDecisionLoading
    ) {
      return;
    }

    setIsPendingDecisionLoading(true);
    setDecisionMessage("");
    setSaveMessage("");
    setError("");

    try {
      await postAdminFinalPendingDecision({
        recruitmentId: effectiveRecruitmentId,
        passIds: decision === "PASS" ? [detail.applicationId] : [],
        failIds: decision === "FAIL" ? [detail.applicationId] : [],
      });
      // 지원서를 전환했더라도 목록에는 처리 결과를 반영합니다.
      onDecisionUpdated?.();
      if (!isMountedRef.current) return;
      setDecisionMessage(
        decision === "PASS"
          ? "최종 예비 합격으로 처리했습니다."
          : "최종 예비 합격을 취소했습니다.",
      );
    } catch {
      if (!isMountedRef.current) return;
      setError("최종 예비 합격 처리에 실패했습니다.");
    } finally {
      if (isMountedRef.current) setIsPendingDecisionLoading(false);
    }
  };

  const documentSectionClass =
    activeTab === "document"
      ? "mt-8 space-y-8"
      : "hidden print:block print:mt-8 print:space-y-8";

  /** 단독 화면과 목록 안에서 함께 쓰는 상세 본문입니다. 인쇄할 때는 숨겨진 목록 버튼과의 간격을 없앱니다. */
  const detailBody = (
    <div
      className={`${embedded ? "" : "mt-6 print:mt-0"} rounded-2xl bg-[#323640] p-6 lg:p-8 print:rounded-none print:bg-transparent print:p-0 print:text-black`}
    >
      {isLoading && <p className="text-sm text-gray-3">로딩 중입니다.</p>}
      {!isLoading && error && <p className="text-sm text-[#ff9ea8]">{error}</p>}

      {!isLoading && detail && (
        <>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-gray-4 print:text-gray-600">
            Interview Candidate
          </p>
          <h2 className="mt-2 text-[36px] font-bold lg:text-[44px]">
            {detail.applicant.name}
          </h2>
          <p className="mt-2 text-lg text-gray-3 print:text-gray-700">
            {formatPart(detail.applyPart)}
          </p>

          <dl className="mt-6 grid grid-cols-[110px_1fr] gap-y-2 text-sm text-gray-3 lg:max-w-[620px]">
            <dt className="font-semibold text-gray-2">이름</dt>
            <dd>{detail.applicant.name}</dd>
            <dt className="font-semibold text-gray-2">학과</dt>
            <dd>{detail.applicant.department}</dd>
            <dt className="font-semibold text-gray-2">학번</dt>
            <dd>{detail.applicant.studentNo}</dd>
            <dt className="font-semibold text-gray-2">학적상태</dt>
            <dd>
              {detail.applicant.grade}학년 {formatEnrollment(detail.applicant.enrollment)}
            </dd>
            <dt className="font-semibold text-gray-2">전화번호</dt>
            <dd>{detail.applicant.phone}</dd>
            <dt className="font-semibold text-gray-2">이메일</dt>
            <dd>{detail.applicant.email}</dd>
            <dt className="font-semibold text-gray-2">지원일시</dt>
            <dd>{formatDateTime(detail.submittedAt)}</dd>
          </dl>

          <div className="mt-6 flex flex-wrap gap-2 border-b border-[#606673] pb-4 print:hidden">
            {(["document", "score", "review"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => onTabChange(tab)}
                className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
                  activeTab === tab
                    ? "bg-main-1 text-white"
                    : "bg-[#454c5a] text-gray-2 hover:bg-[#565f70]"
                }`}
              >
                {getTabLabel(tab)}
              </button>
            ))}
          </div>

          <div className={documentSectionClass}>
            {detail.reservation && (
              <div className="rounded-lg bg-[#404654] px-4 py-3 text-sm text-gray-2 print:border print:border-black/20 print:bg-transparent print:text-black">
                면접 예약: {formatDateTime(detail.reservation.startAt)} -{" "}
                {formatDateTime(detail.reservation.endAt).slice(-5)}
              </div>
            )}

            <article className="space-y-3">
              <h3 className="text-lg font-semibold">포트폴리오</h3>
              <div className="rounded-lg bg-[#404654] p-4 text-sm text-gray-2 print:border print:border-black/20 print:bg-transparent print:text-black">
                <dl className="space-y-3">
                  <div className="grid grid-cols-[90px_1fr] items-start gap-2">
                    <dt className="text-gray-4 print:text-gray-700">링크</dt>
                    <dd className="min-w-0">
                      {portfolioLink ? (
                        <a
                          href={portfolioLink}
                          target="_blank"
                          rel="noreferrer"
                          className="break-all text-[#8fd3ff] underline underline-offset-2 print:text-black"
                        >
                          {portfolioLink}
                        </a>
                      ) : (
                        <span className="text-gray-4 print:text-gray-700">-</span>
                      )}
                    </dd>
                  </div>
                  <div className="grid grid-cols-[90px_1fr] items-start gap-2">
                    <dt className="text-gray-4 print:text-gray-700">첨부 파일</dt>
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
                                  className="inline-flex max-w-full items-center gap-2 text-[#8fd3ff] underline underline-offset-2 print:text-black"
                                >
                                  <span className="truncate">{file.originalName}</span>
                                  <span className="shrink-0 text-xs text-gray-4 print:text-gray-700">
                                    ({formatFileSize(file.size)})
                                  </span>
                                </a>
                              ) : (
                                <span className="inline-flex max-w-full items-center gap-2 text-gray-2 print:text-black">
                                  <span className="truncate">{file.originalName}</span>
                                  <span className="shrink-0 text-xs text-gray-4 print:text-gray-700">
                                    ({formatFileSize(file.size)})
                                  </span>
                                </span>
                              )}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <span className="text-gray-4 print:text-gray-700">-</span>
                      )}
                    </dd>
                  </div>
                </dl>
              </div>
            </article>

            <div className="space-y-8">
              {detail.answers.length === 0 && (
                <p className="text-sm text-gray-3 print:text-black">
                  등록된 지원서 답변이 없습니다.
                </p>
              )}
              {detail.answers.map((item, index) => (
                <article key={item.questionId} className="space-y-3">
                  <h3 className="text-lg font-semibold">
                    문항 {index + 1}. {item.content}
                  </h3>
                  <p className="whitespace-pre-wrap rounded-lg bg-[#404654] p-4 text-sm text-gray-2 print:border print:border-black/20 print:bg-transparent print:text-black">
                    {item.answer}
                  </p>
                </article>
              ))}
            </div>

            {documentScoreDetail && (
              <>
                <div className="h-px bg-[#606673] print:bg-black/20" />

                <section className="space-y-5">
                  <div>
                    <h3 className="text-[22px] font-semibold">서류 평가 요약</h3>
                    <p className="mt-2 text-sm text-gray-4 print:text-gray-700">
                      리뷰어 {documentScoreDetail.reviewCount}명, 평균 점수{" "}
                      {documentScoreDetail.average.toFixed(2)}
                    </p>
                  </div>

                  {documentScoreDetail.canViewOthersScores &&
                    documentScoreDetail.reviews.map((review, idx) => (
                      <article
                        key={`${review.reviewer.name}-${idx}`}
                        className="rounded-xl border border-[#4a5162] bg-[#3a404d] p-4 print:border-black/20 print:bg-transparent"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <p className="text-sm font-semibold">
                            {review.reviewer.name} ({review.reviewer.part})
                          </p>
                          <p className="text-xs text-gray-4 print:text-gray-700">
                            총점 {review.total}
                          </p>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          {review.scores.map((scoreItem) => (
                            <span
                              key={scoreItem.questionId}
                              className="rounded-md bg-[#4f5668] px-2 py-1 text-xs print:border print:border-black/20 print:bg-transparent"
                            >
                              Q{scoreItem.questionId}: {scoreItem.score}
                            </span>
                          ))}
                        </div>
                        <p className="mt-3 whitespace-pre-wrap rounded-md bg-[#454c5a] p-3 text-sm text-gray-2 print:border print:border-black/20 print:bg-transparent print:text-black">
                          {review.comment || "-"}
                        </p>
                      </article>
                    ))}
                </section>
              </>
            )}
          </div>

          {activeTab === "score" && (
            <div className="mt-8 print:hidden">
              {myScoreStatus !== "ready" && (
                <div
                  role="alert"
                  className="mb-6 flex flex-wrap items-center gap-3 rounded-lg border border-[#5d6473] bg-[#404654] px-4 py-3 text-sm text-[#ff9ea8]"
                >
                  <p>{MY_SCORE_LOAD_ERROR}</p>
                  <button
                    type="button"
                    onClick={handleRetryMyScore}
                    disabled={myScoreStatus === "loading"}
                    className="rounded-md bg-[#565f70] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
                  >
                    다시 시도
                  </button>
                </div>
              )}
              <div className="space-y-3">
                <h3 className="text-[22px] font-semibold">면접 점수 입력</h3>
                <div className="flex flex-wrap items-center gap-3">
                  <label htmlFor="interview-score" className="text-sm text-gray-3">
                    면접 점수
                  </label>
                  <input
                    id="interview-score"
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    value={score}
                    disabled={!canEditScore}
                    aria-invalid={isScoreInvalid}
                    onChange={(event) => {
                      setScore(event.target.value);
                      setSaveMessage("");
                    }}
                    className={`h-9 w-28 rounded-md border bg-[#505767] px-3 text-sm outline-none focus:border-main-1 disabled:opacity-60 ${
                      isScoreInvalid ? "border-[#ff9ea8]" : "border-[#666d7d]"
                    }`}
                  />
                </div>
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
                  disabled={!canEditScore}
                  rows={5}
                  placeholder="코멘트를 입력해 주세요."
                  className="w-full resize-none rounded-xl border border-[#62697A] bg-[#4C5262] p-4 text-sm text-white placeholder:text-gray-4 outline-none focus:border-main-1"
                />
              </div>

              <div className="mt-8 flex justify-center">
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={!canEditScore}
                  className="rounded-lg bg-main-1 px-10 py-3 text-sm font-semibold disabled:opacity-60"
                >
                  {isSaving ? "저장 중..." : "평가 저장"}
                </button>
              </div>
              {saveError && (
                <p role="alert" className="mt-4 text-center text-sm text-[#ff9ea8]">
                  {saveError}
                </p>
              )}
              {isScoreDetailFailed && (
                <p className="mt-4 text-center text-sm text-[#ff9ea8]">
                  {SCORE_DETAIL_LOAD_ERROR}
                </p>
              )}
            </div>
          )}

          {activeTab === "review" && (
            <div className="mt-8 space-y-5 print:hidden">
              {isScoreDetailFailed && (
                <p className="text-sm text-[#ff9ea8]">{SCORE_DETAIL_LOAD_ERROR}</p>
              )}
              {interviewScoreDetail && (
                <>
                  <div className="rounded-lg bg-[#404654] px-4 py-3 text-sm text-gray-2">
                    리뷰어 {interviewScoreDetail.reviewCount}명 평균:{" "}
                    {interviewScoreDetail.average.toFixed(2)}
                  </div>

                  {interviewScoreDetail.canViewOthersScores &&
                  interviewScoreDetail.reviews.length > 0 ? (
                    interviewScoreDetail.reviews.map((review, idx) => (
                      <article
                        key={`${review.reviewerUserUuid}-${idx}`}
                        className="rounded-xl border border-[#4a5162] bg-[#3a404d] p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <p className="text-sm font-semibold">
                            리뷰어 {idx + 1}
                          </p>
                          <p className="text-xs text-gray-4">총점: {review.score}</p>
                        </div>
                        <p className="mt-3 whitespace-pre-wrap rounded-md bg-[#454c5a] p-3 text-sm text-gray-2">
                          {review.comment || "-"}
                        </p>
                      </article>
                    ))
                  ) : (
                    <p className="text-sm text-gray-3">
                      {interviewScoreDetail.canViewOthersScores
                        ? "등록된 면접 평가가 없습니다."
                        : "다른 운영진의 평가 내역을 조회할 권한이 없습니다."}
                    </p>
                  )}
                </>
              )}

              {canManageDecisions &&
                activeView !== "FINAL_PASSED" &&
                canManageFinalPendingDecision && (
                  <div className="mt-6 flex flex-wrap justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => handlePendingDecision("PASS")}
                      disabled={isPendingDecisionLoading}
                      className="rounded-lg bg-[#1f9d55] px-6 py-2.5 text-sm font-semibold disabled:opacity-60"
                    >
                      최종 예비 합격
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePendingDecision("FAIL")}
                      disabled={isPendingDecisionLoading}
                      className="rounded-lg bg-[#cc3a3a] px-6 py-2.5 text-sm font-semibold disabled:opacity-60"
                    >
                      최종 예비 합격 취소
                    </button>
                  </div>
                )}

              {canManageDecisions && !effectiveRecruitmentId && (
                <p className="mt-4 text-sm text-gray-4">
                  recruitmentId가 없어 최종 예비 합격 처리를 실행할 수 없습니다.
                </p>
              )}
            </div>
          )}

          {saveMessage && (
            <p className="mt-3 text-center text-sm text-[#8fd3ff] print:hidden">
              {saveMessage}
            </p>
          )}
          {decisionMessage && (
            <p className="mt-3 text-center text-sm text-[#8fd3ff] print:hidden">
              {decisionMessage}
            </p>
          )}
        </>
      )}
    </div>
  );

  if (embedded) {
    return (
      <div className="rounded-2xl border border-[#3a3d45] bg-[#2d3037] p-4 print:rounded-none print:border-0 print:bg-transparent print:p-0">
        <div className="mb-3 flex items-center justify-between print:hidden">
          <h3 className="text-sm font-semibold text-gray-2">지원자 상세</h3>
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
    <section className="bg-background px-4 pb-10 pt-24 text-white lg:px-8 lg:pb-14 lg:pt-28 print:bg-white print:px-0 print:py-0 print:text-black">
      <div className="mx-auto max-w-[1200px]">
        <div className="grid gap-4 lg:grid-cols-[220px_1fr] print:block">
          <div className="print:hidden">
            <ApplicantManagementNav
              activeView={activeView}
              recruitmentId={effectiveRecruitmentId}
              part={searchParams.get("part") as "ALL" | AdminApplyPart | null}
              evaluationFilter={
                searchParams.get("evaluation") as AdminEvaluationFilter | null
              }
            />
          </div>

          <div className="rounded-2xl border border-[#3a3d45] bg-[#2d3037] p-4 lg:p-6 print:w-full print:rounded-none print:border-0 print:bg-transparent print:p-0">
            <div className="flex justify-end print:hidden">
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
