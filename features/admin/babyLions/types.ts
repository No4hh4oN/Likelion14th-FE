export type Track = "FRONTEND" | "BACKEND" | "AI_ML" | "PM_DESIGN";

/**
 * 과제 API가 사용하는 트랙 값입니다.
 * COMMON은 공통공간 전체 과제 생성/수정에 사용합니다.
 */
export type ProjectTrack = Track | "COMMON";

export type ProjectStatus = "ACTIVE" | "INACTIVE" | string;

/**
 * 과제 제출물의 검토 상태입니다. API 명세의 enum과 같은 값만 둡니다.
 * PENDING은 제출 후 운영진 평가를 기다리는 상태입니다.
 */
export type SubmissionStatus =
  | "NOT_SUBMITTED"
  | "PENDING"
  | "APPROVED"
  | "REJECTED";

export type AttendanceStatus =
  | "PRESENT"
  | "LATE"
  | "ABSENT"
  | "EXCUSED"
  | string;

export type ProjectListItem = {
  id: number;
  title: string;
  description: string;
  track: ProjectTrack | null;
  startDate: string;
  deadline: string;
  status: ProjectStatus;
};

export type ProjectFile = {
  fileId: number;
  originalFileName: string;
  fileUrl: string;
};

export type ProjectDetail = {
  projectId: number;
  title: string;
  description: string;
  track: ProjectTrack | null;
  startDate: string;
  endDate: string;
  status: ProjectStatus;
  files: ProjectFile[];
};

export type ProjectStatusItem = {
  userId: number;
  name: string | null;
  studentName?: string | null;
  loginId?: string | null;
  status: SubmissionStatus;
  submissionId: number | null;
  profileImageUrl: string | null;
};

/**
 * 제출물 상세에 포함되는 단일 첨부파일 정보다.
 */
export type SubmissionFile = {
  fileId?: number;
  originalFileName?: string | null;
  fileUrl: string;
};

export type SubmissionDetail = {
  submissionId: number;
  studentId: number;
  studentName: string;
  studentNo: string;
  content: string;
  fileUrl: string | null;
  originalFileName?: string | null;
  files?: SubmissionFile[];
  status: SubmissionStatus;
  feedback: string | null;
  submittedAt: string;
};

export type AttendanceItem = {
  userId: number;
  loginId: string;
  name: string;
  studentNo: string;
  status: AttendanceStatus | null;
  profileImageUrl: string | null;
};

export type AttendanceSaveRequest = {
  checkedAt: string;
  attendanceDate: string;
  users: Array<{
    loginId: string;
    status: AttendanceStatus;
  }>;
};

export type ProjectUpsertRequest = {
  title: string;
  description: string;
  track: ProjectTrack;
  startDate: string;
  endDate: string;
  deleteFileIds?: number[];
};

export type SubmissionUpsertRequest = {
  content: string;
};

