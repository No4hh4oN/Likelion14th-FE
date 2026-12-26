import { isAxiosError } from "axios";
import { UPLOAD_TIMEOUT_MS } from "./axios";

/** 화면과 백엔드가 안내하는 1MB의 바이트 수입니다. */
export const BYTES_PER_MB = 1024 * 1024;

/** 업로드 요청이 전용 제한 시간을 넘겼을 때 표시하는 확정 안내입니다. */
export const UPLOAD_TIMEOUT_MESSAGE =
  "파일 업로드 시간이 초과되었습니다. 네트워크 상태를 확인한 뒤 다시 시도해 주세요.";

/** 파일 선택 입력 하나에 적용하는 허용 기준입니다. */
export type UploadRule = {
  /** 파일 1개의 최대 용량(MB)입니다. 이 값과 같은 크기까지 허용합니다. */
  maxSizeMb: number;
  /** 파일 입력의 `accept`와 같은 형식의 허용 목록입니다. 없거나 비어 있으면 형식을 검사하지 않습니다. */
  accept?: string;
};

/**
 * 화면에 용량과 형식 안내가 없는 일반 첨부의 기준입니다.
 * 서비스에서 안내하는 가장 큰 용량(과제 제출 100MB)을 상한으로 사용해 정상 파일을 막지 않습니다.
 */
export const DEFAULT_UPLOAD_RULE: UploadRule = { maxSizeMb: 100 };

/** 이미지만 받는 입력(프로필, 댓글, 답변)의 기준입니다. 용량 안내가 없어 일반 첨부와 같은 상한을 사용합니다. */
export const IMAGE_UPLOAD_RULE: UploadRule = {
  ...DEFAULT_UPLOAD_RULE,
  accept: "image/*",
};

/** 파일을 업로드 대상에서 제외한 이유입니다. */
type UploadRejectionReason = "empty" | "type" | "size";

/** 업로드 대상에서 제외한 파일과 그 이유입니다. */
type UploadRejection = { fileName: string; reason: UploadRejectionReason };

/** 선택한 파일을 검증한 결과입니다. */
export type UploadValidationResult = {
  /** 업로드해도 되는 파일입니다. 선택한 순서를 유지합니다. */
  acceptedFiles: File[];
  /** 제외한 파일을 알리는 안내입니다. 모든 파일을 허용했으면 빈 문자열입니다. */
  errorMessage: string;
};

/** 브라우저가 MIME 타입을 알아내지 못한 파일을 `image/*`로 인정할 확장자입니다. HEIC 사진이 대표적입니다. */
const IMAGE_EXTENSION_PATTERN =
  /\.(?:jpe?g|jfif|png|gif|webp|bmp|svg|ico|tiff?|heic|heif|avif)$/i;

/**
 * 파일이 `accept` 목록 중 하나 이상에 해당하는지 확인합니다.
 *
 * @param file 확인할 파일
 * @param accept 쉼표로 구분한 확장자(`.pdf`), MIME 타입(`application/pdf`), 와일드카드(`image/*`) 목록
 * @returns 허용 형식이거나 목록이 비어 있으면 true
 */
function isAcceptedFile(file: File, accept = ""): boolean {
  const patterns = accept
    .split(",")
    .map((pattern) => pattern.trim().toLowerCase())
    .filter(Boolean);
  if (patterns.length === 0) {
    return true;
  }

  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();

  return patterns.some((pattern) => {
    if (pattern.startsWith(".")) {
      return name.endsWith(pattern);
    }
    if (pattern === "image/*" && !type) {
      return IMAGE_EXTENSION_PATTERN.test(name);
    }
    return pattern.endsWith("/*")
      ? type.startsWith(pattern.slice(0, -1))
      : type === pattern;
  });
}

/**
 * 파일 하나를 업로드할 수 없는 이유를 찾습니다. 여러 이유에 해당하면 빈 파일, 형식, 용량 순으로 하나만 반환합니다.
 *
 * @param file 확인할 파일
 * @param rule 파일 입력의 허용 기준
 * @returns 제외 이유. 업로드할 수 있으면 null
 */
function getRejectionReason(
  file: File,
  rule: UploadRule,
): UploadRejectionReason | null {
  if (file.size === 0) {
    return "empty";
  }
  if (!isAcceptedFile(file, rule.accept)) {
    return "type";
  }
  return file.size > rule.maxSizeMb * BYTES_PER_MB ? "size" : null;
}

/**
 * 제외한 파일의 이름과 이유를 알리는 확정 문구를 만듭니다.
 *
 * @param rejections 제외한 파일 목록
 * @param limit 안내할 최대 용량(MB)
 * @returns 화면에 표시할 문구. 제외한 파일이 없으면 빈 문자열
 */
function getRejectionMessage(
  rejections: UploadRejection[],
  limit: number,
): string {
  if (rejections.length === 0) {
    return "";
  }

  const [{ reason }] = rejections;
  if (rejections.some((rejection) => rejection.reason !== reason)) {
    /** 복합 제외 문구에서 파일 이름 뒤에 붙이는 이유입니다. */
    const reasonLabels: Record<UploadRejectionReason, string> = {
      empty: "빈 파일",
      type: "지원하지 않는 형식",
      size: `용량 초과(최대 ${limit}MB)`,
    };
    const details = rejections
      .map((rejection) => `${rejection.fileName} - ${reasonLabels[rejection.reason]}`)
      .join(", ");
    return `허용되지 않는 파일은 제외되었습니다. (${details})`;
  }

  const fileNames = rejections.map(({ fileName }) => fileName).join(", ");
  const isSingle = rejections.length === 1;

  if (reason === "empty") {
    return `내용이 비어 있는 파일은 업로드할 수 없습니다: ${fileNames}`;
  }
  if (reason === "type") {
    return isSingle
      ? `지원하지 않는 파일 형식입니다: ${fileNames}`
      : `지원하지 않는 형식의 파일은 제외되었습니다: ${fileNames}`;
  }
  return isSingle
    ? `파일 용량이 최대 허용 크기(${limit}MB)를 초과합니다: ${fileNames}`
    : `허용 용량(${limit}MB)을 초과한 파일은 제외되었습니다: ${fileNames}`;
}

/**
 * 서버에 보내기 전에 선택한 파일의 빈 파일 여부, 형식, 용량을 검사합니다.
 * 일부만 문제가 있으면 정상 파일은 그대로 사용할 수 있도록 나누어 반환합니다.
 *
 * @param files 사용자가 선택한 파일
 * @param rule 파일 입력의 허용 기준
 * @returns 업로드할 수 있는 파일과 제외한 파일의 안내 문구
 */
export function validateUploadFiles(
  files: File[],
  rule: UploadRule,
): UploadValidationResult {
  const acceptedFiles: File[] = [];
  const rejections: UploadRejection[] = [];

  files.forEach((file) => {
    const reason = getRejectionReason(file, rule);
    if (reason) {
      rejections.push({ fileName: file.name, reason });
    } else {
      acceptedFiles.push(file);
    }
  });

  return {
    acceptedFiles,
    errorMessage: getRejectionMessage(rejections, rule.maxSizeMb),
  };
}

/**
 * 브라우저 기본 파일 입력에 표시되는 파일 목록을 실제 업로드할 파일과 맞춥니다.
 * 제외한 파일의 이름이나 개수가 입력창에 남아 함께 업로드되는 것처럼 보이지 않게 합니다.
 * 브라우저가 목록 변경을 지원하지 않으면 입력만 비웁니다. 호출한 화면의 상태 갱신이 중단되지 않도록 예외를 던지지 않습니다.
 *
 * @param input 화면에 그대로 노출된 파일 입력
 * @param files 검증을 통과한 파일. 비어 있으면 입력을 비움
 */
export function syncFileInput(input: HTMLInputElement, files: File[]): void {
  if (files.length === 0) {
    input.value = "";
    return;
  }

  try {
    const transfer = new DataTransfer();
    files.forEach((file) => transfer.items.add(file));
    input.files = transfer.files;
  } catch {
    // DataTransfer가 없거나 생성할 수 없는 환경입니다.
    input.value = "";
  }
}

/**
 * 업로드 요청 자체가 전용 제한 시간을 넘겨 실패했는지 확인합니다.
 * 같은 작업에 포함된 일반 API의 시간 초과를 업로드 문제로 안내하지 않도록 요청에 적용된 제한 시간도 비교합니다.
 *
 * @param error 업로드가 포함된 작업에서 발생한 예외
 * @returns 서버 응답 없이 업로드 제한 시간을 넘긴 오류이면 true
 */
function isUploadTimeoutError(error: unknown): boolean {
  return (
    isAxiosError(error) &&
    !error.response &&
    error.config?.timeout === UPLOAD_TIMEOUT_MS &&
    (error.code === "ETIMEDOUT" ||
      // 브라우저가 요청을 중단한 경우에도 같은 코드를 사용하므로 메시지로 구분합니다.
      (error.code === "ECONNABORTED" && error.message !== "Request aborted"))
  );
}

/**
 * 업로드 실패 시 표시할 문구를 결정합니다.
 *
 * @param error 업로드가 포함된 작업에서 발생한 예외
 * @param fallback 시간 초과가 아닐 때 표시할 화면별 문구. 서버 메시지를 사용하는 화면은 이미 반영한 값을 전달합니다.
 * @returns 업로드 시간 초과이면 확정 안내, 아니면 fallback
 */
export function getUploadErrorMessage(error: unknown, fallback: string): string {
  return isUploadTimeoutError(error) ? UPLOAD_TIMEOUT_MESSAGE : fallback;
}
