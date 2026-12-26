export type AdminApplyPart = "FRONTEND" | "BACKEND" | "AI_ML" | "PM_DESIGN";

export type AdminApplicationStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "DOC_PASSED"
  | "DOC_FAILED"
  | "FINAL_PASSED"
  | "FINAL_FAILED";

export type AdminEvaluationFilter = "ALL" | "NOT_REVIEWED" | "REVIEWED";

export type AdminApplicationListItem = {
  applicationId: number;
  applyPart: AdminApplyPart | string;
  status: AdminApplicationStatus | string;
  submittedAt: string;
  docAvgScore: number | null;
  department: string;
  studentNoPrefix: string;
  grade: number;
  enrollment: string;
};

export type AdminApplicationListResponse = {
  items: AdminApplicationListItem[];
  page: {
    page: number;
    size: number;
    totalElements: number;
    totalPages: number;
  };
};

export type AdminApplicationListQuery = {
  recruitmentId: number;
  part?: AdminApplyPart;
  status?: AdminApplicationStatus;
  page?: number;
  size?: number;
  sort?: string;
};

export type AdminInterviewCandidateListQuery = {
  recruitmentId: number;
  page?: number;
  size?: number;
  sort?: string;
};

export type AdminDocumentPendingPassListQuery = {
  recruitmentId: number;
  page?: number;
  size?: number;
  sort?: string;
};

export type AdminFinalPendingPassListQuery = {
  recruitmentId: number;
  page?: number;
  size?: number;
  sort?: string;
};

export type AdminApplicationAnswer = {
  questionId: number;
  content: string;
  answer: string;
};

export type AdminApplicationFile = {
  fileId: number;
  originalName: string;
  size: number;
  url: string;
};

export type AdminApplicationDetailResponse = {
  applicationId: number;
  recruitmentId: number;
  applyPart: AdminApplyPart | string;
  status: AdminApplicationStatus | string;
  submittedAt: string;
  portfolioUrl: string | null;
  applicant: {
    department: string;
    studentNoPrefix: string;
    grade: number;
    enrollment: string;
  };
  answers: AdminApplicationAnswer[];
  files: AdminApplicationFile[];
  docAvgScore: number | null;
};

export type AdminInterviewCandidateListItem = {
  applicationId: number;
  name: string;
  department: string;
  studentNoPrefix: string;
  grade: number;
  enrollment: string;
  applyPart: AdminApplyPart | string;
  phone: string;
  slotStartAt: string | null;
  slotEndAt: string | null;
  docAvgScore: number | null;
};

export type AdminInterviewCandidateListResponse = {
  items: AdminInterviewCandidateListItem[];
  page: {
    page: number;
    size: number;
    totalElements: number;
    totalPages: number;
  };
};

export type AdminInterviewCandidateDetailResponse = {
  applicationId: number;
  portfolioUrl?: string | null;
  portfolioLink?: string | null;
  applicant: {
    name: string;
    department: string;
    studentNo: string;
    grade: number;
    enrollment: string;
    birthDate: string;
    phone: string;
    email: string;
  };
  applyPart: AdminApplyPart | string;
  submittedAt: string;
  answers: AdminApplicationAnswer[];
  files: AdminApplicationFile[];
  docAvgScore: number | null;
  reservation: {
    slotId: number;
    startAt: string;
    endAt: string;
  } | null;
};

export type AdminDocumentPendingPassItem = {
  applicationId: number;
  docAvgScore: number | null;
  applyPart: AdminApplyPart | string;
};

export type AdminDocumentPendingPassListResponse = {
  items: AdminDocumentPendingPassItem[];
  page: {
    page: number;
    size: number;
    totalElements: number;
    totalPages: number;
  };
};

export type AdminFinalPendingPassItem = {
  applicationId: number;
  interviewAvgScore: number | null;
  applyPart: AdminApplyPart | string;
};

export type AdminFinalPendingPassListResponse = {
  items: AdminFinalPendingPassItem[];
  page: {
    page: number;
    size: number;
    totalElements: number;
    totalPages: number;
  };
};

export type AdminDocumentScoreItem = {
  questionId: number;
  score: number;
};

export type AdminMyDocumentScoreResponse = {
  exists: boolean;
  scores: AdminDocumentScoreItem[];
  comment: string;
};

export type UpsertAdminMyDocumentScoreRequest = {
  scores: AdminDocumentScoreItem[];
  comment: string | null;
};

export type UpsertAdminMyDocumentScoreResponse = {
  ok: boolean;
};

export type AdminDocumentScoreReview = {
  reviewer: {
    profileImageUrl: string;
    name: string;
    part: string;
  };
  scores: AdminDocumentScoreItem[];
  total: number;
  comment: string;
};

export type AdminDocumentScoresDetailResponse = {
  applicationId: number;
  average: number;
  reviewCount: number;
  canViewOthersScores: boolean;
  reviews: AdminDocumentScoreReview[];
};

export type AdminDocumentPendingDecisionRequest = {
  recruitmentId: number;
  passIds: number[];
  failIds: number[];
};

export type AdminDocumentPendingDecisionResponse = {
  ok: boolean;
};

export type AdminDocumentFinalizeRequest = {
  recruitmentId: number;
};

export type AdminDocumentFinalizeResponse = {
  ok: boolean;
  finalizedCount: number;
};

export type AdminMyInterviewScoreResponse = {
  exists: boolean;
  score: number;
  comment: string;
};

export type UpsertAdminMyInterviewScoreRequest = {
  score: number;
  comment: string;
};

export type UpsertAdminMyInterviewScoreResponse = {
  ok: boolean;
};

export type AdminInterviewScoreReview = {
  reviewerUserUuid: string;
  score: number;
  comment: string;
};

export type AdminInterviewScoreDetailResponse = {
  applicationId: number;
  average: number;
  reviewCount: number;
  canViewOthersScores: boolean;
  reviews: AdminInterviewScoreReview[];
};

export type AdminFinalPendingDecisionRequest = {
  recruitmentId: number;
  passIds: number[];
  failIds: number[];
};

export type AdminFinalPendingDecisionResponse = {
  ok: boolean;
};

export type AdminFinalFinalizeRequest = {
  recruitmentId: number;
};

export type AdminFinalFinalizeResponse = {
  ok: boolean;
  finalizedCount: number;
};

export type AdminUserListItem = {
  profileImageUrl: string;
  loginId: string;
  name: string;
  department: string;
  studentNo: string;
  level: string;
};

export type AdminUsersListResponse = {
  totalCount: number;
  users: AdminUserListItem[];
};

export type AdminUserDetail = {
  loginId: string;
  name: string;
  department: string;
  studentNo: string;
  grade: number;
  enrollmentStatus: string;
  birthDate: string;
  phone: string;
  withdrawalStatus: string;
  email: string;
  generation: number;
  level: string;
  track: string;
  position: string;
};

export type AdminUserDetailResponse = {
  user: AdminUserDetail;
};

export type AdminRecruitmentListItem = {
  recruitmentId: number;
  generation: number;
  title: string;
  phaseType: string;
  docStartAt: string;
  docEndAt: string;
};

export type AdminRecruitmentListResponse = {
  items: AdminRecruitmentListItem[];
  page: {
    page: number;
    size: number;
    totalElements: number;
    totalPages: number;
  };
};

export type AdminRecruitmentListQuery = {
  page?: number;
  size?: number;
  sort?: string;
};

export type AdminNoticeCategory = "NOTICE" | "SESSION_DATA" | string;
export type AdminNoticePart =
  | "FRONTEND"
  | "BACKEND"
  | "AI_ML"
  | "PM_DESIGN"
  | "ETC"
  | string;

export type AdminNoticeListItem = {
  noticeId: number;
  title: string;
  category: AdminNoticeCategory;
  part: AdminNoticePart;
  pinned: boolean;
  createdAt: string;
  fileCount: number;
};

export type AdminNoticeListResponse = {
  noticeList: AdminNoticeListItem[];
  totalPages: number;
  totalElements: number;
};

export type AdminNoticeListQuery = {
  page?: number;
  size?: number;
  category?: "NOTICE" | "SESSION_DATA";
  part?: "FRONTEND" | "BACKEND" | "AI_ML" | "PM_DESIGN" | "ETC";
};

export type AdminNoticeFile = {
  fileId: number;
  originalFileName: string;
  fileUrl: string;
};

export type AdminNotice = {
  noticeId: number;
  userId: number;
  title: string;
  content: string;
  category: AdminNoticeCategory;
  noticePart: AdminNoticePart;
  pinned: boolean;
  status: "ACTIVE" | "INACTIVE" | string;
  createdAt: string;
  updatedAt: string;
};

export type AdminNoticeDetailResponse = {
  notice: AdminNotice;
  files: AdminNoticeFile[];
};

export type CreateAdminNoticeRequest = {
  title: string;
  content: string;
  category: "NOTICE" | "SESSION_DATA";
  part: "FRONTEND" | "BACKEND" | "AI_ML" | "PM_DESIGN" | "ETC";
  pinned: boolean;
};

export type UpsertAdminNoticeResponse = {
  result: string;
  noticeId: number;
  createdAt?: string;
  updatedAt?: string;
};

export type AdminCalendarTrack =
  | "FRONTEND"
  | "BACKEND"
  | "AI_ML"
  | "PM_DESIGN"
  | "COMMON";

export type AdminCalendarTrackFilter = AdminCalendarTrack | "ALL";

export type AdminCalendarEventSummary = {
  id: number;
  title: string;
  content: string;
  track: AdminCalendarTrack | string;
  startAt: string;
  endAt: string;
  createdAt: string;
  updatedAt: string;
};

export type AdminCalendarListResponse = {
  events: AdminCalendarEventSummary[];
  from: string;
  to: string;
  filterTrack?: AdminCalendarTrack | string;
};

export type AdminCalendarListQuery = {
  from: string;
  to: string;
  track?: AdminCalendarTrack;
};

/** 수정 폼에 채우는 일정 상세 응답입니다. */
export type AdminCalendarEventDetailResponse = {
  id: number;
  title: string;
  content: string;
  track: AdminCalendarTrack | string;
  status: string;
  startAt: string;
  endAt: string;
};

/** 일정 생성과 수정에 함께 사용하는 요청 본문입니다. 시각은 한국 시간 `YYYY-MM-DDTHH:mm:ss` 형식입니다. */
export type UpsertAdminCalendarEventRequest = {
  title: string;
  content: string;
  track: AdminCalendarTrack;
  startAt: string;
  endAt: string;
};

export type AdminCalendarMutationResponse = {
  result: string;
  eventId: number;
  timestamp: string;
};
