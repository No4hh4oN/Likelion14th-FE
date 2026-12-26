import { apiClient, UPLOAD_TIMEOUT_MS } from "@/lib/axios";
import type {
  AdminApplicationDetailResponse,
  AdminApplicationListQuery,
  AdminApplicationListResponse,
  AdminDocumentPendingPassListQuery,
  AdminDocumentPendingPassListResponse,
  AdminDocumentFinalizeRequest,
  AdminDocumentFinalizeResponse,
  AdminFinalPendingPassListQuery,
  AdminFinalPendingPassListResponse,
  AdminFinalFinalizeRequest,
  AdminFinalFinalizeResponse,
  AdminFinalPendingDecisionRequest,
  AdminFinalPendingDecisionResponse,
  AdminDocumentPendingDecisionRequest,
  AdminDocumentPendingDecisionResponse,
  AdminDocumentScoresDetailResponse,
  AdminInterviewCandidateDetailResponse,
  AdminInterviewCandidateListQuery,
  AdminInterviewCandidateListResponse,
  AdminInterviewScoreDetailResponse,
  AdminRecruitmentListQuery,
  AdminRecruitmentListResponse,
  AdminUserDetailResponse,
  AdminUsersListResponse,
  AdminMyInterviewScoreResponse,
  AdminMyDocumentScoreResponse,
  UpsertAdminMyInterviewScoreRequest,
  UpsertAdminMyInterviewScoreResponse,
  UpsertAdminMyDocumentScoreRequest,
  UpsertAdminMyDocumentScoreResponse,
  AdminNoticeListQuery,
  AdminNoticeListResponse,
  AdminNoticeDetailResponse,
  CreateAdminNoticeRequest,
  UpsertAdminNoticeResponse,
  AdminCalendarEventDetailResponse,
  AdminCalendarListQuery,
  AdminCalendarListResponse,
  AdminCalendarMutationResponse,
  UpsertAdminCalendarEventRequest,
} from "./type";

export async function getAdminApplications(
  query: AdminApplicationListQuery,
): Promise<AdminApplicationListResponse> {
  const response = await apiClient.get<AdminApplicationListResponse>(
    "/admin/applications",
    {
      params: query,
    },
  );

  return response.data;
}

export async function getAdminApplicationDetail(
  applicationId: number,
): Promise<AdminApplicationDetailResponse> {
  const response = await apiClient.get<AdminApplicationDetailResponse>(
    `/admin/applications/${applicationId}`,
  );

  return response.data;
}

export async function getAdminDocumentPendingPasses(
  query: AdminDocumentPendingPassListQuery,
): Promise<AdminDocumentPendingPassListResponse> {
  const response = await apiClient.get<AdminDocumentPendingPassListResponse>(
    "/admin/document/pending-pass",
    {
      params: query,
    },
  );

  return response.data;
}

export async function getAdminFinalPendingPasses(
  query: AdminFinalPendingPassListQuery,
): Promise<AdminFinalPendingPassListResponse> {
  const response = await apiClient.get<AdminFinalPendingPassListResponse>(
    "/admin/final/pending-pass",
    {
      params: query,
    },
  );

  return response.data;
}

export async function getAdminInterviewCandidates(
  query: AdminInterviewCandidateListQuery,
): Promise<AdminInterviewCandidateListResponse> {
  const response = await apiClient.get<AdminInterviewCandidateListResponse>(
    "/admin/interviews/candidates",
    {
      params: query,
    },
  );

  return response.data;
}

export async function getAdminInterviewCandidateDetail(
  applicationId: number,
): Promise<AdminInterviewCandidateDetailResponse> {
  const response = await apiClient.get<AdminInterviewCandidateDetailResponse>(
    `/admin/interviews/candidates/${applicationId}`,
  );

  return response.data;
}

export async function getMyAdminDocumentScores(
  applicationId: number,
): Promise<AdminMyDocumentScoreResponse> {
  const response = await apiClient.get<AdminMyDocumentScoreResponse>(
    `/admin/applications/${applicationId}/document-scores/me`,
  );
  return response.data;
}

export async function upsertMyAdminDocumentScores(
  applicationId: number,
  payload: UpsertAdminMyDocumentScoreRequest,
): Promise<UpsertAdminMyDocumentScoreResponse> {
  const response = await apiClient.put<UpsertAdminMyDocumentScoreResponse>(
    `/admin/applications/${applicationId}/document-scores/me`,
    payload,
  );
  return response.data;
}

export async function getAdminDocumentScoresDetail(
  applicationId: number,
): Promise<AdminDocumentScoresDetailResponse> {
  const response = await apiClient.get<AdminDocumentScoresDetailResponse>(
    `/admin/applications/${applicationId}/document-scores`,
  );
  return response.data;
}

export async function postAdminDocumentPendingDecision(
  payload: AdminDocumentPendingDecisionRequest,
): Promise<AdminDocumentPendingDecisionResponse> {
  const response = await apiClient.post<AdminDocumentPendingDecisionResponse>(
    "/admin/document/pending-decision",
    payload,
  );
  return response.data;
}

export async function postAdminDocumentFinalize(
  payload: AdminDocumentFinalizeRequest,
): Promise<AdminDocumentFinalizeResponse> {
  const response = await apiClient.post<AdminDocumentFinalizeResponse>(
    "/admin/document/finalize",
    payload,
  );
  return response.data;
}

export async function getMyAdminInterviewScore(
  applicationId: number,
): Promise<AdminMyInterviewScoreResponse> {
  const response = await apiClient.get<AdminMyInterviewScoreResponse>(
    `/admin/interviews/${applicationId}/score/me`,
  );
  return response.data;
}

export async function upsertMyAdminInterviewScore(
  applicationId: number,
  payload: UpsertAdminMyInterviewScoreRequest,
): Promise<UpsertAdminMyInterviewScoreResponse> {
  const response = await apiClient.put<UpsertAdminMyInterviewScoreResponse>(
    `/admin/interviews/${applicationId}/score/me`,
    payload,
  );
  return response.data;
}

export async function getAdminInterviewScoreDetail(
  applicationId: number,
): Promise<AdminInterviewScoreDetailResponse> {
  const response = await apiClient.get<AdminInterviewScoreDetailResponse>(
    `/admin/interviews/${applicationId}/score`,
  );
  return response.data;
}

export async function postAdminFinalPendingDecision(
  payload: AdminFinalPendingDecisionRequest,
): Promise<AdminFinalPendingDecisionResponse> {
  const response = await apiClient.post<AdminFinalPendingDecisionResponse>(
    "/admin/final/pending-decision",
    payload,
  );
  return response.data;
}

export async function postAdminFinalFinalize(
  payload: AdminFinalFinalizeRequest,
): Promise<AdminFinalFinalizeResponse> {
  const response = await apiClient.post<AdminFinalFinalizeResponse>(
    "/admin/final/finalize",
    payload,
  );
  return response.data;
}

export async function getAdminUsers(): Promise<AdminUsersListResponse> {
  const response = await apiClient.get<AdminUsersListResponse>("/admin/users");
  return response.data;
}

export async function getRecruitments(
  query: AdminRecruitmentListQuery = {},
): Promise<AdminRecruitmentListResponse> {
  const response = await apiClient.get<AdminRecruitmentListResponse>(
    "/recruitments",
    { params: query },
  );
  return response.data;
}

export async function getAdminUserDetail(
  loginId: string,
): Promise<AdminUserDetailResponse> {
  const response = await apiClient.get<AdminUserDetailResponse>(
    `/admin/users/${encodeURIComponent(loginId)}`,
  );
  return response.data;
}

export async function getAdminNotices(
  query: AdminNoticeListQuery,
): Promise<AdminNoticeListResponse> {
  const response = await apiClient.get<AdminNoticeListResponse>("/notice", {
    params: query,
  });
  return response.data;
}

export async function getAdminNoticeDetail(
  noticeId: number,
): Promise<AdminNoticeDetailResponse> {
  const response = await apiClient.get<AdminNoticeDetailResponse>(
    `/notice/${noticeId}`,
  );
  return response.data;
}

export async function createAdminNotice(
  payload: CreateAdminNoticeRequest,
): Promise<UpsertAdminNoticeResponse> {
  const response = await apiClient.post<UpsertAdminNoticeResponse>(
    "/notice",
    payload,
  );
  return response.data;
}

/**
 * 공지 내용을 수정하고 새 첨부파일을 함께 업로드합니다.
 *
 * @param noticeId 수정할 공지 ID
 * @param query 수정할 공지 내용
 * @param files 추가할 첨부파일
 * @returns 수정한 공지의 처리 결과
 */
export async function updateAdminNotice(
  noticeId: number,
  query: {
    title: string;
    content: string;
    category?: string;
    part?: string;
    pinned?: boolean;
  },
  files: File[] = [],
): Promise<UpsertAdminNoticeResponse> {
  const formData = new FormData();
  files.forEach((file) => {
    formData.append("file", file);
  });

  const response = await apiClient.put<UpsertAdminNoticeResponse>(
    `/notice/${noticeId}`,
    formData,
    { params: query, timeout: UPLOAD_TIMEOUT_MS },
  );
  return response.data;
}

export async function deleteAdminNotice(noticeId: number): Promise<string> {
  const response = await apiClient.delete<string>(`/notice/${noticeId}`);
  return response.data;
}

export async function restoreAdminNotice(noticeId: number): Promise<string> {
  const response = await apiClient.post<string>(`/notice/${noticeId}/restore`);
  return response.data;
}

/**
 * 이미 등록된 공지에 첨부파일을 추가합니다.
 *
 * @param noticeId 첨부할 공지 ID
 * @param files 추가할 첨부파일
 * @returns 서버가 보낸 처리 결과 문구
 */
export async function uploadAdminNoticeFiles(
  noticeId: number,
  files: File[],
): Promise<string> {
  const formData = new FormData();
  files.forEach((file) => {
    formData.append("files", file);
  });

  const response = await apiClient.post<string>(
    `/notice/${noticeId}/files`,
    formData,
    { timeout: UPLOAD_TIMEOUT_MS },
  );
  return response.data;
}

export async function deleteAdminNoticeFile(
  noticeId: number,
  fileId: number,
): Promise<string> {
  const response = await apiClient.delete<string>(
    `/notice/${noticeId}/files/${fileId}`,
  );
  return response.data;
}

/**
 * 운영진 일정 목록을 조회합니다.
 *
 * @param query 조회 기간과 트랙. 트랙을 생략하면 전체 트랙을 조회
 * @param signal 조회 조건이 바뀌거나 화면을 떠날 때 요청을 취소하는 신호
 * @returns 조건에 맞는 일정 목록
 */
export async function getAdminCalendarEvents(
  query: AdminCalendarListQuery,
  signal?: AbortSignal,
): Promise<AdminCalendarListResponse> {
  const response = await apiClient.get<AdminCalendarListResponse>("/calendar", {
    params: query,
    signal,
  });
  return response.data;
}

/**
 * 수정 폼에 채울 일정의 최신 상세를 조회합니다.
 *
 * @param eventId 일정 Id
 * @param signal 수정 대상이 바뀌거나 화면을 떠날 때 요청을 취소하는 신호
 * @returns 일정 상세
 */
export async function getAdminCalendarEventDetail(
  eventId: number,
  signal?: AbortSignal,
): Promise<AdminCalendarEventDetailResponse> {
  const response = await apiClient.get<AdminCalendarEventDetailResponse>(
    `/calendar/${eventId}`,
    { signal },
  );
  return response.data;
}

/**
 * 운영진이 새 일정을 생성합니다.
 *
 * @param payload 생성할 일정의 전체 내용
 * @returns 생성 처리 결과
 */
export async function createAdminCalendarEvent(
  payload: UpsertAdminCalendarEventRequest,
): Promise<AdminCalendarMutationResponse> {
  const response = await apiClient.post<AdminCalendarMutationResponse>(
    "/calendar",
    payload,
  );
  return response.data;
}

/**
 * 운영진이 기존 일정을 수정합니다. 일부 항목만 바꿔도 전체 내용을 보내야 합니다.
 *
 * @param eventId 일정 Id
 * @param payload 수정 후 일정의 전체 내용
 * @returns 수정 처리 결과
 */
export async function updateAdminCalendarEvent(
  eventId: number,
  payload: UpsertAdminCalendarEventRequest,
): Promise<AdminCalendarMutationResponse> {
  const response = await apiClient.put<AdminCalendarMutationResponse>(
    `/calendar/${eventId}`,
    payload,
  );
  return response.data;
}

/**
 * 운영진이 일정을 삭제합니다.
 * @param eventId 일정 Id
 */
export async function deleteAdminCalendarEvent(
  eventId: number,
): Promise<AdminCalendarMutationResponse> {
  const response = await apiClient.delete<AdminCalendarMutationResponse>(
    `/calendar/${eventId}`,
  );
  return response.data;
}
