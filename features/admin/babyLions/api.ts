import { apiClient, UPLOAD_TIMEOUT_MS } from "@/lib/axios";
import { normalizeUploadFileForMultipart } from "@/lib/uploadFile";
import type {
  AttendanceItem,
  AttendanceSaveRequest,
  ProjectDetail,
  ProjectListItem,
  ProjectStatusItem,
  ProjectTrack,
  SubmissionDetail,
  Track,
} from "./types";

function toMultipartFormData(request: unknown, files: File[] = []): FormData {
  const formData = new FormData();
  formData.append(
    "request",
    new Blob([JSON.stringify(request)], { type: "application/json" }),
  );

  files.forEach((file) => {
    formData.append("files", normalizeUploadFileForMultipart(file));
  });

  return formData;
}

export async function getProjects(track?: ProjectTrack): Promise<ProjectListItem[]> {
  const response = await apiClient.get<ProjectListItem[]>("/projects", {
    params: track ? { track } : undefined,
  });
  return response.data;
}

export async function getProjectDetail(projectId: number): Promise<ProjectDetail> {
  const response = await apiClient.get<ProjectDetail>(`/projects/${projectId}`);
  return response.data;
}

/**
 * 과제를 생성하고 첨부파일을 함께 업로드합니다.
 *
 * @param request 과제 생성 정보
 * @param files 과제에 첨부할 파일
 * @returns 서버가 보낸 처리 결과 문구
 */
export async function createProject(request: unknown, files: File[] = []): Promise<string> {
  const payload = toMultipartFormData(request, files);
  const response = await apiClient.post<string>("/projects", payload, {
    timeout: UPLOAD_TIMEOUT_MS,
  });
  return response.data;
}

/**
 * 과제를 수정하고 추가 첨부파일을 함께 업로드합니다.
 *
 * @param projectId 수정할 과제 ID
 * @param request 과제 수정 정보
 * @param files 추가할 첨부파일
 * @returns 서버가 보낸 처리 결과 문구
 */
export async function updateProject(
  projectId: number,
  request: unknown,
  files: File[] = [],
): Promise<string> {
  const payload = toMultipartFormData(request, files);
  const response = await apiClient.put<string>(`/projects/${projectId}`, payload, {
    timeout: UPLOAD_TIMEOUT_MS,
  });
  return response.data;
}

export async function deleteProject(projectId: number): Promise<string> {
  const response = await apiClient.delete<string>(`/projects/${projectId}`);
  return response.data;
}

/**
 * 과제 제출물과 첨부파일을 업로드합니다.
 *
 * @param projectId 제출할 과제 ID
 * @param request 제출 정보
 * @param files 제출할 파일
 * @returns 서버가 보낸 처리 결과 문구
 */
export async function submitProject(
  projectId: number,
  request: unknown,
  files: File[] = [],
): Promise<string> {
  const payload = toMultipartFormData(request, files);
  const response = await apiClient.post<string>(`/projects/${projectId}/submit`, payload, {
    timeout: UPLOAD_TIMEOUT_MS,
  });
  return response.data;
}

/**
 * 이미 제출한 과제의 내용과 첨부파일을 교체합니다.
 *
 * @param projectId 제출물을 수정할 과제 ID
 * @param request 수정할 제출 정보
 * @param files 다시 제출할 파일
 * @returns 서버가 보낸 처리 결과 문구
 */
export async function updateProjectSubmission(
  projectId: number,
  request: unknown,
  files: File[] = [],
): Promise<string> {
  const payload = toMultipartFormData(request, files);
  const response = await apiClient.put<string>(`/projects/${projectId}/submit`, payload, {
    timeout: UPLOAD_TIMEOUT_MS,
  });
  return response.data;
}

export async function deleteProjectSubmission(projectId: number): Promise<string> {
  const response = await apiClient.delete<string>(`/projects/${projectId}/submit`);
  return response.data;
}

export async function evaluateSubmission(
  submissionId: number,
  payload: { approved: boolean; rejectReason?: string },
): Promise<string> {
  const response = await apiClient.post<string>(
    `/projects/submissions/${submissionId}/evaluate`,
    payload,
  );
  return response.data;
}

export async function getProjectStatus(projectId: number): Promise<ProjectStatusItem[]> {
  const response = await apiClient.get<ProjectStatusItem[]>(
    `/projects/${projectId}/status`,
  );
  return response.data;
}

export async function getSubmissionDetail(
  submissionId: number,
): Promise<SubmissionDetail> {
  const response = await apiClient.get<SubmissionDetail>(
    `/projects/submissions/${submissionId}`,
  );
  return response.data;
}

/**
 * 선택한 날짜와 트랙의 출석 명단을 조회합니다.
 *
 * @param params 조회할 출석 날짜(YYYY-MM-DD)와 트랙
 * @param signal 날짜·트랙 전환으로 필요 없어진 요청을 취소할 신호
 * @returns 아기사자별 출석 상태. 아직 기록하지 않은 상태는 null
 */
export async function getAttendance(
  params: { date: string; track: Track },
  signal?: AbortSignal,
): Promise<AttendanceItem[]> {
  const response = await apiClient.get<AttendanceItem[]>("/attendance", {
    params,
    signal,
  });
  return response.data;
}

export async function saveAttendance(payload: AttendanceSaveRequest): Promise<string> {
  const response = await apiClient.post<string>("/attendance", payload);
  return response.data;
}

