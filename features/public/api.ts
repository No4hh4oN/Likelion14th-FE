import type {
    CheckAvailabilityResponse,
    EmailActionResponse,
    FindIdVerifyRequest,
    FindIdVerifyResponse,
    LoginRequest,
    LoginResponse,
    LogoutResponse,
    MeResponse,
    RegisterPayload,
    RegisterRequest,
    RegisterResponse,
    ResetPasswordVerifyRequest,
    RefreshTokenResponse,
    SendEmailCodeRequest,
    UploadProfileImageResponse,
    VerifyEmailCodeRequest,
} from "@/features/public/type"
import { apiClient, clearAccessToken, setAccessToken, UPLOAD_TIMEOUT_MS } from "@/lib/axios"

export async function getMyInfo(): Promise<MeResponse> {
    const response = await apiClient.get<MeResponse>("/users/me")
    return response.data
}

export async function login(payload: LoginRequest): Promise<LoginResponse> {
    const response = await apiClient.post<LoginResponse>("/auth/login", payload)
    const { accessToken } = response.data
    setAccessToken(accessToken)
    return response.data
}

/**
 * 서버 로그아웃이 실패해도 브라우저의 액세스 토큰을 삭제합니다.
 * @returns 서버의 로그아웃 결과. 요청 오류는 호출부로 전달합니다.
 */
export async function logout(): Promise<LogoutResponse> {
    try {
        const response = await apiClient.post<LogoutResponse>("/auth/logout")
        return response.data
    } finally {
        clearAccessToken()
    }
}

export async function refreshToken(): Promise<RefreshTokenResponse> {
    const response = await apiClient.post<RefreshTokenResponse>("/auth/token/refresh")
    const { accessToken } = response.data
    setAccessToken(accessToken)
    return response.data
}

export async function checkLoginIdAvailability(value: string): Promise<CheckAvailabilityResponse> {
    const response = await apiClient.get<CheckAvailabilityResponse>("/auth/check/login-id", {
        params: { value },
    })
    return response.data
}

export async function checkEmailAvailability(value: string): Promise<CheckAvailabilityResponse> {
    const response = await apiClient.get<CheckAvailabilityResponse>("/auth/check/email", {
        params: { value },
    })
    return response.data
}

export async function checkStudentNoAvailability(value: string): Promise<CheckAvailabilityResponse> {
    const response = await apiClient.get<CheckAvailabilityResponse>("/auth/check/student-no", {
        params: { value },
    })
    return response.data
}

export async function checkPhoneAvailability(value: string): Promise<CheckAvailabilityResponse> {
    const response = await apiClient.get<CheckAvailabilityResponse>("/auth/check/phone", {
        params: { value },
    })
    return response.data
}

export async function sendEmailCode(payload: SendEmailCodeRequest): Promise<EmailActionResponse> {
    const response = await apiClient.post<EmailActionResponse>("/auth/email/send", payload)
    return response.data
}

export async function verifyEmailCode(payload: VerifyEmailCodeRequest): Promise<EmailActionResponse> {
    const response = await apiClient.post<EmailActionResponse>("/auth/email/verify", payload)
    return response.data
}

export async function findIdByEmailVerify(payload: FindIdVerifyRequest): Promise<FindIdVerifyResponse> {
    const response = await apiClient.post<FindIdVerifyResponse>("/auth/email/find-id/verify", payload)
    return response.data
}

export async function resetPasswordByEmailVerify(payload: ResetPasswordVerifyRequest): Promise<EmailActionResponse> {
    const response = await apiClient.post<EmailActionResponse>("/auth/email/reset-password/verify", payload)
    return response.data
}

/**
 * 회원가입 정보를 제출하고 실패 시 화면에서 오류를 처리하도록 전달합니다.
 * @param payload 가입 양식에서 검증한 회원 정보
 * @returns 생성된 회원의 식별자
 */
export async function register(payload: RegisterPayload): Promise<RegisterResponse> {
    const requestBody: RegisterRequest = {
        loginId: payload.loginId,
        email: payload.email,
        password: payload.password,
        name: payload.name,
        department: payload.department,
        studentNo: payload.studentNo,
        grade: payload.grade,
        enrollment: payload.enrollment,
        birthDate: payload.birthDate,
        phone: payload.phone,
        profileImageId: payload.profileImageId,
    }
    const response = await apiClient.post<RegisterResponse>("/auth/register", requestBody)
    return response.data
}

/**
 * 회원가입 요청에 첨부할 프로필 이미지를 먼저 업로드합니다.
 * @param profileImage 가입자가 선택한 이미지 파일
 * @returns 업로드 성공 여부와 가입 요청에 사용할 이미지 식별자
 */
export async function uploadProfileImage(profileImage: File): Promise<UploadProfileImageResponse> {
    const response = await apiClient.postForm<UploadProfileImageResponse>(
        "/auth/profile-image",
        { profileImage },
        { timeout: UPLOAD_TIMEOUT_MS },
    )
    return response.data
}
