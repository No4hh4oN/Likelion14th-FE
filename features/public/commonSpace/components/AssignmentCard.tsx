"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import type { AssignmentItem, AssignmentSubmittedFile } from "../types";
import {
  ASSIGNMENT_SUBMISSION_UNKNOWN_LABEL,
  ASSIGNMENT_SUBMISSION_UNKNOWN_MESSAGE,
} from "../assignments/adapter";
import type { CommonSpaceAssignmentSubmissionRequest } from "../assignments/types";
import AssignmentReviewBadge from "./AssignmentReviewBadge";
import AssignmentSubmitDialog from "./AssignmentSubmitDialog";

/**
 * AssignmentCard 컴포넌트가 받을 props다.
 */
type AssignmentCardProps = {
  /** 카드에 표시할 과제 */
  assignment: AssignmentItem;
  /** 카드를 눌러 상세로 이동할 때 실행할 핸들러 */
  onClick?: () => void;
  /** 과제를 제출하거나 수정 제출할 때 실행할 핸들러 */
  onSubmit?: (
    payload: CommonSpaceAssignmentSubmissionRequest,
  ) => Promise<void> | void;
  /** 제출을 취소할 때 실행할 핸들러 */
  onCancelSubmission?: () => Promise<void> | void;
  /** 제출 상태를 다시 조회하는 핸들러. 없으면 조회 실패 안내만 표시하고 다시 시도 버튼은 숨긴다. */
  onRetrySubmissionStatus?: () => Promise<void>;
};

type FileIconProps = {
  className?: string;
};

function FileIcon({ className }: FileIconProps) {
  return (
    <svg
      width="17"
      height="18"
      viewBox="0 0 17 18"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M11.5215 9.62788H4.81808C4.65141 9.62788 4.49156 9.56173 4.3737 9.44397C4.25585 9.32622 4.18964 9.16651 4.18964 8.99998C4.18964 8.83345 4.25585 8.67374 4.3737 8.55598C4.49156 8.43822 4.65141 8.37207 4.81808 8.37207H11.5215C11.6882 8.37207 11.8481 8.43822 11.9659 8.55598C12.0838 8.67374 12.15 8.83345 12.15 8.99998C12.15 9.16651 12.0838 9.32622 11.9659 9.44397C11.8481 9.56173 11.6882 9.62788 11.5215 9.62788ZM8.16981 12.9767H4.81808C4.65141 12.9767 4.49156 12.9106 4.3737 12.7928C4.25585 12.6751 4.18964 12.5153 4.18964 12.3488C4.18964 12.1823 4.25585 12.0226 4.3737 11.9048C4.49156 11.7871 4.65141 11.7209 4.81808 11.7209H8.16981C8.33649 11.7209 8.49633 11.7871 8.61419 11.9048C8.73205 12.0226 8.79826 12.1823 8.79826 12.3488C8.79826 12.5153 8.73205 12.6751 8.61419 12.7928C8.49633 12.9106 8.33649 12.9767 8.16981 12.9767Z"
        fill="currentColor"
      />
      <path
        d="M13.1974 18H3.14224C2.30921 17.9989 1.51061 17.6678 0.921566 17.0792C0.332521 16.4907 0.0011085 15.6928 0 14.8605V3.13953C0.0011085 2.30722 0.332521 1.50931 0.921566 0.920772C1.51061 0.332235 2.30921 0.00110754 3.14224 0H10.3485C10.8085 0.00014577 11.263 0.101481 11.6795 0.296813C12.0959 0.492145 12.4643 0.776684 12.7583 1.13023L15.6115 4.55191C16.0814 5.11628 16.339 5.82707 16.3397 6.56121V14.8605C16.3386 15.6928 16.0071 16.4907 15.4181 17.0792C14.8291 17.6678 14.0305 17.9989 13.1974 18ZM3.14224 1.25581C2.64242 1.25648 2.16326 1.45515 1.80984 1.80828C1.45641 2.1614 1.25756 2.64015 1.2569 3.13953V14.8605C1.25756 15.3599 1.45641 15.8386 1.80984 16.1917C2.16326 16.5448 2.64242 16.7435 3.14224 16.7442H13.1974C13.6972 16.7435 14.1764 16.5448 14.5298 16.1917C14.8833 15.8386 15.0821 15.3599 15.0828 14.8605V6.56037C15.082 6.12001 14.9276 5.69368 14.6462 5.35479L11.7922 1.93395C11.6162 1.7219 11.3956 1.55121 11.146 1.434C10.8965 1.31679 10.6242 1.25596 10.3485 1.25581H3.14224Z"
        fill="currentColor"
      />
      <path
        d="M13.1974 6.27902C12.5864 6.27857 12.0006 6.03586 11.5685 5.60419C11.1365 5.17252 10.8936 4.58717 10.8931 3.97669V0.920876C10.8931 0.754344 10.9593 0.594634 11.0772 0.476878C11.1951 0.359123 11.3549 0.292969 11.5216 0.292969C11.6883 0.292969 11.8481 0.359123 11.966 0.476878C12.0838 0.594634 12.15 0.754344 12.15 0.920876V3.97669C12.1505 4.25411 12.261 4.52003 12.4573 4.7162C12.6536 4.91236 12.9198 5.02276 13.1974 5.0232C13.3641 5.0232 13.524 5.08936 13.6418 5.20711C13.7597 5.32487 13.8259 5.48458 13.8259 5.65111C13.8259 5.81764 13.7597 5.97735 13.6418 6.09511C13.524 6.21286 13.3641 6.27902 13.1974 6.27902Z"
        fill="currentColor"
      />
    </svg>
  );
}

/**
 * 제출 상태를 카드 상단의 라벨로 변환한다. 조회에 실패한 상태는 미제출과 구분한다.
 *
 * @param submissionState 과제 제출 상태
 * @returns 카드에 표시할 상태 라벨
 */
function getAssignmentStatusLabel(
  submissionState: AssignmentItem["submissionState"],
) {
  if (submissionState === "unknown") {
    return ASSIGNMENT_SUBMISSION_UNKNOWN_LABEL;
  }

  return submissionState === "submitted" || submissionState === "rejected"
    ? "제출함"
    : "미제출";
}

/**
 * 과제 한 건의 제출 상태와 평가를 표시하고 제출·수정·취소를 받는 카드를 렌더링한다.
 * 제출 상태를 확인하지 못한 과제는 중복 제출을 막기 위해 제출 버튼 없이 재조회만 제공한다.
 */
export default function AssignmentCard({
  assignment,
  onClick,
  onSubmit,
  onCancelSubmission,
  onRetrySubmissionStatus,
}: AssignmentCardProps) {
  const [isReviewOpen, setIsReviewOpen] = useState(
    assignment.defaultReviewOpen ?? false,
  );
  /** 열려 있는 제출 팝업의 세대 번호다. 팝업을 열 때마다 새 번호를 쓰며, 닫혀 있으면 null이다. */
  const [dialogGeneration, setDialogGeneration] = useState<number | null>(null);
  /** 마지막으로 연 제출 팝업의 세대 번호다. */
  const lastDialogGenerationRef = useRef(0);
  /** 제출과 닫기를 허용할 팝업의 세대 번호다. 닫힌 팝업에서 늦게 실행된 콜백을 걸러낸다. */
  const activeDialogGenerationRef = useRef<number | null>(null);
  /** 화면을 떠난 뒤 실패한 취소를 다른 화면에서 안내하지 않도록 확인하는 값이다. */
  const isMountedRef = useRef(false);
  const [isCancellingSubmission, setIsCancellingSubmission] = useState(false);
  /** 제출 상태를 다시 조회하는 중인지 여부다. */
  const [isRetryingStatus, setIsRetryingStatus] = useState(false);

  const hasSubmission =
    assignment.submissionState === "submitted" ||
    assignment.submissionState === "rejected";
  /** 내 제출 조회에 실패해 제출 여부를 알 수 없는지 여부다. */
  const isUnknownSubmission = assignment.submissionState === "unknown";
  const isClosedAssignment = assignment.submissionState === "closed";
  const isUnsubmittedCard =
    assignment.submissionState === "notSubmitted" || isClosedAssignment;
  const isSubmittableAssignment = assignment.submissionState === "notSubmitted";
  const cardShadowClassName = isUnsubmittedCard
    ? "shadow-[0_0_18px_rgba(251,29,29,0.55)]"
    : "shadow-[0_0_18px_rgba(99,125,255,0.55)]";
  const isRejectedSubmission = assignment.submissionState === "rejected";
  const hasReviewContent =
    assignment.reviewState === "published" && Boolean(assignment.reviewContent);
  const submissionStatusLabel = getAssignmentStatusLabel(
    assignment.submissionState,
  );
  /** 제출 파일 목록의 내용이다. 재조회로 객체만 바뀌었는지 비교하는 데 사용한다. */
  const submissionFilesKey = JSON.stringify(assignment.submissionFiles ?? []);
  /**
   * 카드와 제출 팝업에 표시할 제출 파일이다.
   * 재조회해도 내용이 같으면 참조를 유지해, 열어 둔 제출 팝업의 작성 내용이 초기화되지 않게 한다.
   */
  const submissionFiles = useMemo(
    () => JSON.parse(submissionFilesKey) as AssignmentSubmittedFile[],
    [submissionFilesKey],
  );
  const unsubmittedBodyMessage =
    assignment.bodyMessage ?? "아직 과제를 제출하지 않았습니다.";
  const canModifySubmission = Boolean(assignment.canResubmit);
  const canCancelSubmission = Boolean(assignment.canCancelSubmission);
  const submitDialogButtonLabel = hasSubmission ? "수정 제출" : "제출";

  useEffect(() => {
    isMountedRef.current = true;

    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // 팝업이 화면에서 바뀌는 즉시 이전 세대의 콜백을 무효화하도록 화면을 그리기 전에 반영한다.
  useLayoutEffect(() => {
    activeDialogGenerationRef.current = dialogGeneration;
  }, [dialogGeneration]);

  // 제출 여부를 알 수 없게 되면 팝업을 닫는다. 상태가 복원돼도 저절로 다시 열리지 않게 열림 상태 자체를 바꾼다.
  if (isUnknownSubmission && dialogGeneration !== null) {
    setDialogGeneration(null);
  }

  /**
   * 카드 자체에 초점이 있을 때만 Enter·Space 입력을 상세 이동으로 처리한다.
   * 카드 내부 버튼·링크와 Portal로 렌더링된 제출 팝업의 입력도 React 트리를 따라
   * 버블링되므로, 해당 입력의 기본 동작을 막지 않도록 카드에서 발생한 이벤트만 받는다.
   *
   * @param event 카드 또는 카드의 React 하위 요소에서 전달된 키보드 이벤트
   */
  function handleCardKeyDown(event: React.KeyboardEvent<HTMLElement>) {
    if (!onClick || event.target !== event.currentTarget) {
      return;
    }

    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onClick();
    }
  }

  /**
   * 새 세대의 제출 팝업을 연다. 카드의 상세 이동이 함께 실행되지 않게 막는다.
   *
   * @param event 제출 또는 수정 버튼 클릭 이벤트
   */
  function handleOpenSubmitDialog(event: React.MouseEvent<HTMLButtonElement>) {
    event.stopPropagation();
    lastDialogGenerationRef.current += 1;
    setDialogGeneration(lastDialogGenerationRef.current);
  }

  /**
   * 제출 팝업을 닫는다. 이미 닫힌 팝업의 늦은 요청이면 새로 연 팝업을 닫지 않도록 무시한다.
   *
   * @param generation 닫기를 요청한 팝업의 세대 번호
   */
  function handleCloseSubmitDialog(generation: number) {
    if (activeDialogGenerationRef.current !== generation) {
      return;
    }

    activeDialogGenerationRef.current = null;
    setDialogGeneration(null);
  }

  /**
   * 팝업에서 작성한 내용을 제출한다.
   * 기존 파일을 준비하는 사이 팝업이 닫혔으면, 이후 제출 상태가 복원됐더라도 보내지 않는다.
   *
   * @param generation 제출을 요청한 팝업의 세대 번호
   * @param payload 제출 본문과 파일
   */
  function handleSubmit(
    generation: number,
    payload: CommonSpaceAssignmentSubmissionRequest,
  ) {
    if (activeDialogGenerationRef.current !== generation) {
      return;
    }

    return onSubmit?.(payload);
  }

  /**
   * 제출 상태를 다시 조회한다. 카드의 상세 이동이 함께 실행되지 않게 막는다.
   *
   * @param event 다시 시도 버튼 클릭 이벤트
   */
  async function handleRetryStatus(event: React.MouseEvent<HTMLButtonElement>) {
    event.stopPropagation();

    if (!onRetrySubmissionStatus || isRetryingStatus) {
      return;
    }

    setIsRetryingStatus(true);

    try {
      await onRetrySubmissionStatus();
    } finally {
      setIsRetryingStatus(false);
    }
  }

  /**
   * 확인을 받은 뒤 제출을 취소한다. 실패하면 안내하되, 이미 다른 화면으로 이동했으면 표시하지 않는다.
   *
   * @param event 제출 취소 버튼 클릭 이벤트
   */
  async function handleCancelSubmission(
    event: React.MouseEvent<HTMLButtonElement>,
  ) {
    event.stopPropagation();

    if (!onCancelSubmission || isCancellingSubmission) {
      return;
    }

    const shouldCancelSubmission = window.confirm(
      "현재 제출한 과제를 취소하시겠습니까?",
    );

    if (!shouldCancelSubmission) {
      return;
    }

    try {
      setIsCancellingSubmission(true);
      await onCancelSubmission();
    } catch {
      if (isMountedRef.current) {
        window.alert("과제 제출 취소에 실패했습니다. 다시 시도해 주세요.");
      }
    } finally {
      setIsCancellingSubmission(false);
    }
  }

  return (
    <li
      className={clsx(
        "group relative overflow-hidden rounded-[14px] bg-foreground",
        cardShadowClassName,
        onClick && "cursor-pointer",
      )}
      onClick={onClick}
      onKeyDown={handleCardKeyDown}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
    >
      <div
        className={`flex flex-col items-start justify-between gap-4 px-5 py-4 sm:px-6 sm:py-5 lg:flex-row lg:items-center lg:px-8 lg:py-6.5 ${
          isUnsubmittedCard
            ? "bg-linear-to-r from-main-3 to-[#FFD16E]"
            : "bg-gray-4"
        }`}
      >
        <p className="min-w-0 text-[18px] font-bold text-background sm:text-[20px] lg:truncate lg:text-[24px]">
          {assignment.title}
        </p>

        <div className="flex w-full flex-wrap items-center justify-between gap-3 sm:gap-4 lg:w-auto lg:flex-nowrap lg:justify-end lg:gap-6">
          <span
            className={`text-[18px] font-bold sm:text-[20px] lg:text-[24px] ${
              isUnsubmittedCard ? "text-red-1" : "text-main-2"
            }`}
          >
            {assignment.deadline}
          </span>
          <span
            className={`rounded-full border-2 px-3 py-1.5 text-[14px] font-normal text-white-1 sm:px-3.5 sm:py-2 sm:text-[16px] lg:text-[20px] ${isUnsubmittedCard ? "bg-red-1 border-[#BA191C]" : isUnknownSubmission ? "bg-gray-5 border-gray-6" : "bg-main-1 border-main-2"}`}
          >
            {isClosedAssignment ? "미제출" : submissionStatusLabel}
          </span>
        </div>
      </div>

      {isUnknownSubmission ? (
        <div className="bg-white-1 px-4 py-8 text-center text-[18px] font-medium text-gray-5 sm:px-6 sm:py-10 sm:text-[20px] lg:py-12 lg:text-[24px]">
          <p role="alert">{ASSIGNMENT_SUBMISSION_UNKNOWN_MESSAGE}</p>

          {onRetrySubmissionStatus ? (
            <button
              type="button"
              onClick={handleRetryStatus}
              disabled={isRetryingStatus}
              className="mt-6 cursor-pointer rounded-[12px] bg-main-1 px-6 py-3 text-[16px] font-bold text-white-1 disabled:cursor-not-allowed disabled:opacity-50"
            >
              다시 시도
            </button>
          ) : null}
        </div>
      ) : !hasSubmission ? (
        <div className="bg-white-1 px-4 py-8 text-center text-[18px] font-medium text-gray-5 sm:px-6 sm:py-10 sm:text-[20px] lg:py-12 lg:text-[24px]">
          {isClosedAssignment
            ? "아직 과제를 제출하지 않았습니다."
            : unsubmittedBodyMessage}

          {isSubmittableAssignment ? (
            <div className="mt-6 flex justify-center md:hidden">
              <button
                type="button"
                onClick={handleOpenSubmitDialog}
                className="rounded-[12px] bg-main-1 px-6 py-3 text-[16px] font-bold text-white-1"
              >
                과제 제출하기
              </button>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="bg-gray-2 px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:gap-6">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <div className="shrink-0">
                <AssignmentReviewBadge
                  reviewState={assignment.reviewState}
                  submissionState={assignment.submissionState}
                />
              </div>

              {submissionFiles.length > 0 ? (
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  {submissionFiles.map((file, index) =>
                    file.url ? (
                      <a
                        key={`${file.id ?? file.url ?? file.name}-${index}`}
                        href={file.url}
                        download
                        target="_blank"
                        rel="noreferrer"
                        onClick={(event) => event.stopPropagation()}
                        className={clsx(
                          "flex min-w-0 items-center gap-2 rounded-[10px] px-3.5 py-3 text-[15px] leading-[1.27] sm:px-4 sm:py-3.25 sm:text-[17px] lg:text-[20px]",
                          isRejectedSubmission
                            ? "bg-gray-3 text-white-1"
                            : "bg-white-1 text-gray-6",
                        )}
                      >
                        <FileIcon
                          className={clsx(
                            "h-[18px] w-[17px] shrink-0",
                            isRejectedSubmission
                              ? "text-white-1"
                              : "text-[#606060]",
                          )}
                        />
                        <span
                          className={clsx(
                            "truncate",
                            isRejectedSubmission && "line-through",
                          )}
                        >
                          {file.name}
                        </span>
                      </a>
                    ) : (
                      <div
                        key={`${file.id ?? file.name}-${index}`}
                        className={clsx(
                          "flex min-w-0 items-center gap-2 rounded-[10px] px-3.5 py-3 text-[15px] leading-[1.27] sm:px-4 sm:py-3.25 sm:text-[17px] lg:text-[20px]",
                          isRejectedSubmission
                            ? "bg-gray-3 text-white-1"
                            : "bg-white-1 text-gray-6",
                        )}
                      >
                        <FileIcon
                          className={clsx(
                            "h-[18px] w-[17px] shrink-0",
                            isRejectedSubmission
                              ? "text-white-1"
                              : "text-[#606060]",
                          )}
                        />
                        <span
                          className={clsx(
                            "truncate",
                            isRejectedSubmission && "line-through",
                          )}
                        >
                          {file.name}
                        </span>
                      </div>
                    ),
                  )}
                </div>
              ) : null}
            </div>

            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                setIsReviewOpen((prev) => !prev);
              }}
              className="flex shrink-0 items-center gap-2 self-start whitespace-nowrap text-[16px] font-medium text-[#355BCB] md:self-auto lg:text-[18px] cursor-pointer"
            >
              과제 평가 {isReviewOpen ? "접기" : "열기"}
              <svg
                className={clsx(
                  "h-4 w-4 transition-transform",
                  isReviewOpen && "rotate-180",
                )}
                viewBox="0 0 16 16"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
              >
                <path
                  d="M3.5 6L8 10.5L12.5 6"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          </div>

          <div
            className={clsx(
              "grid transition-[grid-template-rows,opacity] duration-300 ease-out",
              isReviewOpen
                ? "grid-rows-[1fr] opacity-100"
                : "pointer-events-none grid-rows-[0fr] opacity-0",
            )}
          >
            <div className="min-h-0 overflow-hidden">
              {hasReviewContent ? (
                <div className="pt-6 sm:pt-8 lg:pt-10.5">
                  <div className="rounded-[14px] bg-white-1 p-5 text-[16px] font-medium leading-[1.5] text-background sm:p-6 sm:text-[18px] lg:p-8 lg:text-[20px] lg:leading-[1.27]">
                    <p className="whitespace-pre-line">
                      {assignment.reviewContent}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-center px-4 pb-10 pt-12 text-center text-[16px] font-medium text-background sm:text-[18px] lg:pb-14.5 lg:pt-18.5 lg:text-[20px]">
                  아직 평가가 등록되지 않았습니다.
                </div>
              )}

              {canModifySubmission || canCancelSubmission ? (
                <div className="mt-6 flex justify-end gap-3 sm:mt-8 lg:mt-10.5">
                  {canCancelSubmission ? (
                    <button
                      type="button"
                      onClick={handleCancelSubmission}
                      disabled={isCancellingSubmission}
                      className="rounded-[14px] bg-gray-4 px-6 py-3.5 text-[16px] font-bold text-white-1 sm:px-8 sm:py-4 sm:text-[18px] lg:px-10.75 lg:py-6.75 lg:text-[20px] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isCancellingSubmission ? "취소 중" : "제출 취소하기"}
                    </button>
                  ) : null}

                  {canModifySubmission ? (
                    <button
                      type="button"
                      onClick={handleOpenSubmitDialog}
                      className="rounded-[14px] bg-main-1 px-6 py-3.5 text-[16px] font-bold text-white-1 sm:px-8 sm:py-4 sm:text-[18px] lg:px-10.75 lg:py-6.75 lg:text-[20px] cursor-pointer"
                    >
                      과제 수정하기
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {isClosedAssignment ? (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#303136]/80 px-6 text-center text-[18px] font-bold text-white-1 backdrop-blur-[4px] sm:text-[20px] lg:text-[24px]">
          기한 내에 과제를 제출하지 않았습니다.
        </div>
      ) : null}

      {isSubmittableAssignment ? (
        <div className="pointer-events-none absolute inset-0 z-10 hidden items-center justify-center bg-[#303136]/80 opacity-0 backdrop-blur-[4px] transition-opacity duration-200 md:flex md:group-hover:opacity-100">
          <button
            type="button"
            onClick={handleOpenSubmitDialog}
            className="pointer-events-auto rounded-[14px] bg-main-1 px-12 py-6 text-[20px] font-bold text-white-1 cursor-pointer hover:shadow-[0_0_6px_#829797]"
          >
            과제 제출하기
          </button>
        </div>
      ) : null}

      {dialogGeneration !== null ? (
        <AssignmentSubmitDialog
          key={dialogGeneration}
          isOpen
          onClose={() => handleCloseSubmitDialog(dialogGeneration)}
          onSubmit={(payload) => handleSubmit(dialogGeneration, payload)}
          initialContent={assignment.submissionContent}
          initialFiles={submissionFiles}
          submitButtonLabel={submitDialogButtonLabel}
        />
      ) : null}
    </li>
  );
}
