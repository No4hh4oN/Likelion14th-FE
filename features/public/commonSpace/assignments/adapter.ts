import { safeDecodeURIComponent } from "@/lib/safeDecode";
import type { CommonSpacePartId } from "../types";
import { toCommonSpaceAuthorView } from "../author";
import { normalizeCommonSpaceAssetUrl } from "../url";
import type {
  CommonSpaceAssignmentAttachment,
  CommonSpaceAssignmentDetailApiResponse,
  CommonSpaceAssignmentDetailItem,
  CommonSpaceAssignmentFileApiItem,
  CommonSpaceAssignmentApiTrack,
  CommonSpaceAssignmentListItem,
  CommonSpaceAssignmentMySubmissionApiResponse,
  CommonSpaceAssignmentProjectListApiItem,
  CommonSpaceAssignmentSubmittedFile,
  CommonSpaceAssignmentSubmissionApiStatus,
  CommonSpaceAssignmentSubmissionLookup,
  CommonSpaceAssignmentSubmissionRequest,
} from "./types";
import { getCachedAssignmentSubmissionFiles } from "./submissionFileName";

/**
 * 내 제출 조회에 실패한 과제의 상태 라벨이다.
 */
export const ASSIGNMENT_SUBMISSION_UNKNOWN_LABEL = "상태 확인 실패";

/**
 * 내 제출 조회에 실패했을 때 미제출 안내 대신 표시하는 문구다.
 */
export const ASSIGNMENT_SUBMISSION_UNKNOWN_MESSAGE =
  "제출 상태를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.";

/**
 * 제출 취소는 성공했지만 최신 정보를 다시 불러오지 못했을 때의 안내 문구다.
 */
export const ASSIGNMENT_CANCEL_REFRESH_ERROR_MESSAGE =
  "과제 제출 취소는 완료되었으나 최신 정보를 불러오지 못했습니다. 새로고침하거나 다시 시도해 주세요.";

const commonSpacePartIdToAssignmentTrack: Partial<
  Record<CommonSpacePartId, CommonSpaceAssignmentApiTrack>
> = {
  all: "COMMON",
  "front-end": "FRONTEND",
  "back-end": "BACKEND",
  "ai-ml": "AI_ML",
  "pm-design": "PM_DESIGN",
};

const assignmentTrackToCommonSpacePartId: Record<
  CommonSpaceAssignmentApiTrack,
  CommonSpacePartId
> = {
  COMMON: "all",
  FRONTEND: "front-end",
  BACKEND: "back-end",
  AI_ML: "ai-ml",
  PM_DESIGN: "pm-design",
};

/**
 * 공통공간 파트 식별자를 과제 목록 API의 track 값으로 변환한다.
 * `all`은 공통 과제를 의미하므로 API의 COMMON과 매핑한다.
 */
export function mapCommonSpacePartIdToAssignmentTrack(
  partId: CommonSpacePartId = "all",
) {
  return commonSpacePartIdToAssignmentTrack[partId];
}

/**
 * 과제 API의 track 값을 공통공간 파트 식별자로 정규화한다.
 * 공통 과제는 COMMON 또는 null/undefined로 내려올 수 있으므로 all로 되돌린다.
 */
export function mapAssignmentTrackToCommonSpacePartId(
  track?: CommonSpaceAssignmentApiTrack | null,
): CommonSpacePartId {
  if (!track) {
    return "all";
  }

  return assignmentTrackToCommonSpacePartId[track] ?? "all";
}

/**
 * 과제 마감 시각 문자열을 카드 헤더용 형식으로 변환한다.
 */
export function formatAssignmentDeadline(deadlineAt: string) {
  const date = new Date(deadlineAt);

  if (Number.isNaN(date.getTime())) {
    return `마감 ${deadlineAt}`;
  }

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `마감 ${year}-${month}-${day}`;
}

/**
 * 제출 API 응답이 없을 때 사용할 기본 제출 상태를 만든다.
 */
function resolveAssignmentSubmissionApiStatus(
  submission?: CommonSpaceAssignmentMySubmissionApiResponse | null,
): CommonSpaceAssignmentSubmissionApiStatus {
  if (submission?.status) {
    return submission.status;
  }

  return submission?.submitted ? "PENDING" : "NOT_SUBMITTED";
}

/**
 * 과제가 이미 마감되었는지 판별한다.
 */
function isAssignmentDeadlinePassed(deadlineAt: string, now: Date) {
  const deadlineDate = new Date(deadlineAt);

  if (Number.isNaN(deadlineDate.getTime())) {
    return false;
  }

  return deadlineDate.getTime() < now.getTime();
}

/**
 * 제출 파일 URL에서 화면용 파일명을 추출한다. 퍼센트 인코딩이 잘못된 파일명은 원문 그대로 반환한다.
 */
export function getAssignmentFileNameFromUrl(fileUrl?: string) {
  if (!fileUrl) {
    return undefined;
  }

  const resolvedFileUrl = normalizeCommonSpaceAssetUrl(fileUrl) ?? fileUrl;
  const normalizedUrl = resolvedFileUrl.split("?")[0] ?? resolvedFileUrl;
  const fileName = normalizedUrl.split("/").pop();

  return fileName ? safeDecodeURIComponent(fileName) : "제출 파일";
}

/**
 * 제출 응답을 화면용 제출 파일 목록으로 정규화한다.
 * 서버가 아직 `files[]`를 내려주지 않는 경우를 대비해 단일 `fileUrl`과 브라우저 캐시를 함께 사용한다.
 */
function toCommonSpaceAssignmentSubmittedFiles(
  projectId: number,
  submission?: CommonSpaceAssignmentMySubmissionApiResponse | null,
): CommonSpaceAssignmentSubmittedFile[] {
  const cachedSubmissionFiles = getCachedAssignmentSubmissionFiles(projectId);
  const submissionStatus = resolveAssignmentSubmissionApiStatus(submission);

  if (submission?.files?.length) {
    return submission.files.map((file) => ({
      id: file.fileId,
      name: file.originalFileName,
      url: normalizeCommonSpaceAssetUrl(file.fileUrl) ?? file.fileUrl,
      contentType: undefined,
      fileExtension: undefined,
    }));
  }

  if (
    cachedSubmissionFiles.length > 0 &&
    submissionStatus !== "NOT_SUBMITTED"
  ) {
    if (submission?.fileUrl) {
      return cachedSubmissionFiles.map((file, index) =>
        index === 0
          ? {
              ...file,
              url:
                normalizeCommonSpaceAssetUrl(submission.fileUrl) ??
                submission.fileUrl,
              contentType: submission.contentType ?? file.contentType,
              fileExtension: submission.fileExtension ?? file.fileExtension,
            }
          : file,
      );
    }

    return cachedSubmissionFiles;
  }

  if (submission?.fileUrl) {
    return [
      {
        name:
          submission.originalFileName ??
          getAssignmentFileNameFromUrl(submission.fileUrl) ??
          "제출 파일",
        url:
          normalizeCommonSpaceAssetUrl(submission.fileUrl) ??
          submission.fileUrl,
        contentType: submission.contentType,
        fileExtension: submission.fileExtension,
      },
    ];
  }

  return [];
}

/**
 * 제출 API 상태를 카드의 submissionState로 변환한다.
 */
export function toAssignmentSubmissionState(
  submission?: CommonSpaceAssignmentMySubmissionApiResponse | null,
  deadlineAt?: string,
  now: Date = new Date(),
): CommonSpaceAssignmentListItem["submissionState"] {
  const submissionStatus = resolveAssignmentSubmissionApiStatus(submission);

  if (submissionStatus === "REJECTED") {
    return "rejected";
  }

  if (submissionStatus === "PENDING" || submissionStatus === "APPROVED") {
    return "submitted";
  }

  return deadlineAt && isAssignmentDeadlinePassed(deadlineAt, now)
    ? "closed"
    : "notSubmitted";
}

/**
 * 제출 API 상태를 카드의 reviewState로 변환한다.
 */
export function toAssignmentReviewState(
  submission?: CommonSpaceAssignmentMySubmissionApiResponse | null,
) {
  const submissionStatus = resolveAssignmentSubmissionApiStatus(submission);

  if (submissionStatus === "PENDING") {
    return "pending" as const;
  }

  if (submissionStatus === "APPROVED" || submissionStatus === "REJECTED") {
    return "published" as const;
  }

  return "hidden" as const;
}

/**
 * 제출본이 없는 과제의 카드 본문에 표시할 안내 문구를 정한다.
 *
 * @param submissionState 과제 제출 상태
 * @returns 안내 문구. 제출본이 있으면 undefined
 */
function getAssignmentBodyMessage(
  submissionState: CommonSpaceAssignmentListItem["submissionState"],
) {
  if (submissionState === "notSubmitted") {
    return "아직 과제를 제출하지 않았습니다.";
  }

  if (submissionState === "closed") {
    return "제출 기간이 종료되었습니다.";
  }

  return submissionState === "unknown"
    ? ASSIGNMENT_SUBMISSION_UNKNOWN_MESSAGE
    : undefined;
}

/**
 * 목록 API 응답과 내 제출 조회 결과를 카드용 과제 아이템으로 변환한다.
 * 제출 조회에 실패한 과제는 마감 여부와 관계없이 `unknown`으로 두고 제출·수정·취소를 모두 막는다.
 *
 * @param project 목록 API의 과제 항목
 * @param lookup 해당 과제의 내 제출 조회 결과
 * @param now 마감 여부를 판단할 기준 시각
 * @returns 과제 카드에 표시할 아이템
 */
export function toCommonSpaceAssignmentListItem(
  project: CommonSpaceAssignmentProjectListApiItem,
  lookup: CommonSpaceAssignmentSubmissionLookup,
  now: Date = new Date(),
): CommonSpaceAssignmentListItem {
  const submission = lookup.status === "loaded" ? lookup.submission : null;
  const submissionStatus = resolveAssignmentSubmissionApiStatus(submission);
  const isDeadlinePassed = isAssignmentDeadlinePassed(project.deadline, now);
  const submissionState =
    lookup.status === "failed"
      ? "unknown"
      : toAssignmentSubmissionState(submission, project.deadline, now);
  const reviewState = toAssignmentReviewState(submission);
  const submissionFiles = toCommonSpaceAssignmentSubmittedFiles(
    project.id,
    submission,
  );

  return {
    id: project.id,
    title: project.title,
    description: project.description,
    partId: mapAssignmentTrackToCommonSpacePartId(project.track),
    deadlineAt: project.deadline,
    deadline: formatAssignmentDeadline(project.deadline),
    submissionState,
    reviewState,
    bodyMessage: getAssignmentBodyMessage(submissionState),
    submissionId: submission?.submissionId,
    submissionContent: submission?.content,
    submissionFiles,
    reviewContent: submission?.feedback,
    canResubmit:
      !isDeadlinePassed &&
      (submissionStatus === "PENDING" || submissionStatus === "REJECTED"),
    canCancelSubmission: submissionStatus === "PENDING",
  };
}

/**
 * 제출 요청은 성공했지만 최신 제출 정보를 받지 못한 과제에 임시로 표시할 아이템을 만든다.
 * 이미 제출한 과제에 제출 버튼이 다시 나타나 중복 제출되지 않도록 제출 완료로 표시하고,
 * 서버의 파일 정보가 필요한 수정·취소는 재조회할 때까지 막는다.
 *
 * @param assignment 제출하기 전의 과제 아이템
 * @param payload 서버가 접수한 제출 내용
 * @returns 평가 대기 상태로 바꾼 과제 아이템
 */
export function toSubmittedAssignmentItem(
  assignment: CommonSpaceAssignmentListItem,
  payload: CommonSpaceAssignmentSubmissionRequest,
): CommonSpaceAssignmentListItem {
  return {
    ...assignment,
    submissionState: "submitted",
    reviewState: "pending",
    bodyMessage: undefined,
    submissionContent: payload.request.content,
    submissionFiles: payload.files.map((file) => ({ name: file.name })),
    reviewContent: undefined,
    canResubmit: false,
    canCancelSubmission: false,
  };
}

/**
 * 제출 취소는 성공했지만 최신 제출 정보를 받지 못한 과제에 임시로 표시할 아이템을 만든다.
 * 이미 취소한 제출본이 남아 있는 것처럼 보여 다시 취소하지 않도록 제출본이 없는 상태로 표시한다.
 *
 * @param assignment 취소하기 전의 과제 아이템
 * @param now 마감 여부를 판단할 기준 시각
 * @returns 마감 전이면 미제출, 마감 후이면 제출 종료 상태로 바꾼 과제 아이템
 */
export function toCancelledAssignmentItem(
  assignment: CommonSpaceAssignmentListItem,
  now: Date = new Date(),
): CommonSpaceAssignmentListItem {
  const submissionState = toAssignmentSubmissionState(
    null,
    assignment.deadlineAt,
    now,
  );

  return {
    ...assignment,
    submissionState,
    reviewState: "hidden",
    bodyMessage: getAssignmentBodyMessage(submissionState),
    submissionId: undefined,
    submissionContent: undefined,
    submissionFiles: [],
    reviewContent: undefined,
    canResubmit: false,
    canCancelSubmission: false,
  };
}

/**
 * 재조회한 목록에서 내용이 그대로인 과제는 이전 객체를 유지한다.
 * 다른 과제의 상태를 다시 확인하는 동안 열어 둔 제출 팝업의 작성 내용이 초기화되지 않게 한다.
 *
 * @param previousItems 화면에 표시 중인 과제 목록
 * @param nextItems 새로 조회한 과제 목록
 * @returns 새 목록과 내용·순서가 같고, 바뀌지 않은 항목은 이전 객체를 재사용한 목록
 */
export function reuseUnchangedAssignmentItems(
  previousItems: CommonSpaceAssignmentListItem[],
  nextItems: CommonSpaceAssignmentListItem[],
) {
  return nextItems.map((nextItem) => {
    const previousItem = previousItems.find((item) => item.id === nextItem.id);

    return previousItem &&
      JSON.stringify(previousItem) === JSON.stringify(nextItem)
      ? previousItem
      : nextItem;
  });
}

/**
 * 과제 상세 API의 첨부파일 응답을 화면용 데이터로 변환한다.
 */
export function toCommonSpaceAssignmentAttachment(
  file: CommonSpaceAssignmentFileApiItem,
): CommonSpaceAssignmentAttachment {
  return {
    id: file.fileId,
    name: file.originalFileName,
    url: normalizeCommonSpaceAssetUrl(file.fileUrl) ?? file.fileUrl,
  };
}

/**
 * 과제 상세 API 응답과 내 제출 조회 결과를 화면용 상세 데이터로 변환한다.
 *
 * @param detail 상세 API의 과제 응답
 * @param lookup 해당 과제의 내 제출 조회 결과
 * @param now 마감 여부를 판단할 기준 시각
 * @returns 과제 상세 화면에 표시할 데이터
 */
export function toCommonSpaceAssignmentDetailItem(
  detail: CommonSpaceAssignmentDetailApiResponse,
  lookup: CommonSpaceAssignmentSubmissionLookup,
  now: Date = new Date(),
): CommonSpaceAssignmentDetailItem {
  const authorView = toCommonSpaceAuthorView(detail.author, {
    fallbackName: "운영진",
  });
  const assignment = toCommonSpaceAssignmentListItem(
    {
      id: detail.projectId,
      title: detail.title,
      description: detail.description,
      track: detail.track,
      startDate: detail.startDate,
      deadline: detail.endDate,
      status: detail.status,
    },
    lookup,
    now,
  );

  return {
    id: detail.projectId,
    title: detail.title,
    authorName: authorView.authorName,
    authorDescription: authorView.authorDescription,
    profileImageSrc: authorView.profileImageSrc,
    profileImageAlt: authorView.profileImageAlt,
    content: detail.description,
    partId: mapAssignmentTrackToCommonSpacePartId(detail.track),
    createdAt: detail.startDate,
    deadlineAt: detail.endDate,
    status: detail.status,
    attachments: detail.files.map(toCommonSpaceAssignmentAttachment),
    assignment,
  };
}
