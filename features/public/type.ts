export type SsoUser = {
  userUuid: string;
  loginId: string;
  email: string;
  ssoRole: string;
  status: string;
  createdAt: string;
};

export type HomepageProfile = {
  userUuid: string;
  name: string;
  department: string;
  studentNo: string;
  grade: number;
  enrollment: "ENROLLED" | string;
  birthDate: string;
  phone: string;
  profileImage?: {
    url: string;
    originalFilename: string;
    contentType: string;
    fileSize: number;
    uploadedAt: string;
  } | null;
  profileImageUrl?: string | null;
  status: "ACTIVE" | string;
  createdAt: string;
  updatedAt: string;
};

export type UserRole = {
  id: number;
  generation: number;
  level: "OUTSIDER" | string;
  track: "FRONTEND" | string;
  position: "PRESIDENT" | string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};

export type MeResponse = {
  sso: SsoUser;
  homepage: HomepageProfile;
  roles: UserRole[];
};

export type LoginRequest = {
  loginId: string;
  password: string;
};

export type LoginResponse = {
  accessToken: string;
};

export type LogoutResponse = {
  success: boolean;
};

export type RefreshTokenResponse = {
  accessToken: string;
};

export type CheckAvailabilityResponse = {
  available: boolean;
};

export type EmailPurpose = "NEW_EMAIL" | "FIND_ID" | "RESET_PASSWORD";

export type SendEmailCodeRequest = {
  email: string;
  purpose: EmailPurpose;
  loginId?: string;
};

export type VerifyEmailCodeRequest = {
  email: string;
  code: string;
};

export type EmailActionResponse = {
  ok: boolean;
  message: string;
};

export type FindIdVerifyRequest = {
  email: string;
  code: string;
};

export type FindIdVerifyResponse = {
  loginId: string;
};

export type ResetPasswordVerifyRequest = {
  loginId: string;
  email: string;
  code: string;
  newPassword: string;
};

/** 회원가입 API가 허용하는 재적 상태입니다. `ENROLLED`는 재학, `LEAVE`는 휴학을 뜻합니다. */
export type RegisterEnrollment = "ENROLLED" | "LEAVE";

/** 회원가입 API(`/auth/register`)에 전송하는 요청 본문입니다. */
export type RegisterRequest = {
  loginId: string;
  email: string;
  password: string;
  name: string;
  department: string;
  studentNo: string;
  grade: number;
  enrollment: RegisterEnrollment;
  birthDate: string;
  phone: string;
  profileImageId?: number;
};

export type RegisterPayload = RegisterRequest;

export type RegisterResponse = {
  userUuid: string;
};

export type UploadProfileImageResponse = {
  ok: boolean;
  profileImageId: number;
};
