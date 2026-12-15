import { getAccessToken } from "@/lib/axios";
import type { AssignmentSubmittedFile } from "../types";

const ASSIGNMENT_SUBMISSION_FILE_STORAGE_KEY =
  "common-space-assignment-submission-file-map";

type AssignmentSubmissionFileMap = Record<string, AssignmentSubmittedFile[]>;

/**
 * 현재 로그인 계정을 구분할 수 있는 캐시 스코프 키를 만든다.
 * 로그아웃 뒤에도 남는 캐시에 토큰 원문이 저장되지 않도록 계정 식별자가 없으면 null을 반환한다.
 */
function getAssignmentSubmissionScopeKey() {
  if (typeof window === "undefined") {
    return null;
  }

  const accessToken = getAccessToken();

  if (!accessToken) {
    return null;
  }

  try {
    const [, payloadToken = ""] = accessToken.split(".");
    const normalizedPayloadToken = payloadToken
      .replace(/-/g, "+")
      .replace(/_/g, "/");
    const paddedPayloadToken = normalizedPayloadToken.padEnd(
      Math.ceil(normalizedPayloadToken.length / 4) * 4,
      "=",
    );
    const decodedPayload = window.atob(paddedPayloadToken);
    const parsedPayload = JSON.parse(decodedPayload) as {
      sub?: string;
      loginId?: string;
      userId?: number | string;
    };

    return (
      parsedPayload.loginId ??
      parsedPayload.sub ??
      parsedPayload.userId ??
      null
    );
  } catch {
    return null;
  }
}

/**
 * 계정을 확인할 수 있을 때만 계정별 과제 파일 캐시 키를 생성한다.
 */
function getAssignmentSubmissionFileCacheKey(projectId: number) {
  /** 같은 과제를 제출한 다른 계정과 파일명을 구분하는 식별자다. */
  const scope = getAssignmentSubmissionScopeKey();
  return scope === null || scope === "" ? null : `${scope}:${projectId}`;
}

/**
 * 브라우저에서 제출 파일 캐시 맵을 읽는다.
 */
function readAssignmentSubmissionFileMap() {
  if (typeof window === "undefined") {
    return {} satisfies AssignmentSubmissionFileMap;
  }

  const storedValue = window.localStorage.getItem(
    ASSIGNMENT_SUBMISSION_FILE_STORAGE_KEY,
  );

  if (!storedValue) {
    return {} satisfies AssignmentSubmissionFileMap;
  }

  try {
    const parsedValue = JSON.parse(storedValue) as AssignmentSubmissionFileMap;
    return parsedValue ?? {};
  } catch {
    return {} satisfies AssignmentSubmissionFileMap;
  }
}

/**
 * 브라우저에 제출 파일 캐시 맵을 저장한다.
 */
function writeAssignmentSubmissionFileMap(value: AssignmentSubmissionFileMap) {
  if (typeof window === "undefined") {
    return;
  }

  window.localStorage.setItem(
    ASSIGNMENT_SUBMISSION_FILE_STORAGE_KEY,
    JSON.stringify(value),
  );
}

/**
 * 계정이 확인된 경우에만 최근 제출 파일 목록을 브라우저에 캐시한다.
 */
export function cacheAssignmentSubmissionFiles(
  projectId: number,
  files: AssignmentSubmittedFile[],
) {
  /** 파일명을 저장할 계정별 과제 키다. */
  const key = getAssignmentSubmissionFileCacheKey(projectId);
  if (!key) return;

  const nextMap = readAssignmentSubmissionFileMap();
  nextMap[key] = files;
  writeAssignmentSubmissionFileMap(nextMap);
}

/**
 * 현재 계정의 제출 파일 목록을 읽고, 계정을 확인할 수 없으면 빈 목록을 반환한다.
 */
export function getCachedAssignmentSubmissionFiles(projectId: number) {
  /** 파일명을 조회할 계정별 과제 키다. */
  const key = getAssignmentSubmissionFileCacheKey(projectId);
  return key ? readAssignmentSubmissionFileMap()[key] ?? [] : [];
}

/**
 * 계정이 확인된 경우에만 해당 과제의 제출 파일 캐시를 삭제한다.
 */
export function clearCachedAssignmentSubmissionFiles(projectId: number) {
  /** 제출 취소 시 삭제할 계정별 과제 키다. */
  const key = getAssignmentSubmissionFileCacheKey(projectId);
  if (!key) return;

  const nextMap = readAssignmentSubmissionFileMap();
  delete nextMap[key];
  writeAssignmentSubmissionFileMap(nextMap);
}

/**
 * 레거시 단일 파일 캐시 호출부를 호환하기 위한 래퍼다.
 */
export function cacheAssignmentSubmissionFileName(
  projectId: number,
  fileName: string,
) {
  cacheAssignmentSubmissionFiles(projectId, [{ name: fileName }]);
}

/**
 * 레거시 단일 파일명 조회 호출부를 호환하기 위한 래퍼다.
 */
export function getCachedAssignmentSubmissionFileName(projectId: number) {
  return getCachedAssignmentSubmissionFiles(projectId)[0]?.name;
}
