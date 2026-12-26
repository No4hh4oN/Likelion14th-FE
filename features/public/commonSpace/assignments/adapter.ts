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
} from "./types";
import { getCachedAssignmentSubmissionFiles } from "./submissionFileName";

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
 * 목록 API 응답과 내 제출 응답을 카드용 과제 아이템으로 변환한다.
 */
export function toCommonSpaceAssignmentListItem(
  project: CommonSpaceAssignmentProjectListApiItem,
  submission?: CommonSpaceAssignmentMySubmissionApiResponse | null,
  now: Date = new Date(),
): CommonSpaceAssignmentListItem {
  const submissionStatus = resolveAssignmentSubmissionApiStatus(submission);
  const isDeadlinePassed = isAssignmentDeadlinePassed(project.deadline, now);
  const submissionState = toAssignmentSubmissionState(
    submission,
    project.deadline,
    now,
  );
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
    bodyMessage:
      submissionState === "notSubmitted"
        ? "아직 과제를 제출하지 않았습니다."
        : submissionState === "closed"
          ? "제출 기간이 종료되었습니다."
          : undefined,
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
 * 과제 상세 API 응답과 제출 응답을 화면용 상세 데이터로 변환한다.
 */
export function toCommonSpaceAssignmentDetailItem(
  detail: CommonSpaceAssignmentDetailApiResponse,
  submission?: CommonSpaceAssignmentMySubmissionApiResponse | null,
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
    submission,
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
