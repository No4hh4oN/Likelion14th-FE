import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { isDocumentOpenPhase } from "@/features/public/recruitmentPhase";
import { parseRecruitmentPeriod } from "@/features/public/useActiveRecruitment";
import { AUTH_CHANGED_EVENT, getAccessToken } from "@/lib/axios";
import { getUploadErrorMessage } from "@/lib/uploadValidation";
import { getAccountKey } from "../accountKey";
import {
  getActiveRecruitment,
  getApplicationDetail,
  getApplications,
  getDocumentQuestions,
} from "../api";
import {
  createApplicationValues,
  normalizeStatus,
  restoreApplicationValues,
} from "../applicationForm";
import type {
  ActiveRecruitmentResponse,
  ApplicationStatus,
  ApplyPageStatus,
} from "../types";
import type { ApplicationForm } from "./useApplicationForm";
import type {
  ApplicationProgress,
  ApplicationWriteKind,
} from "./useApplicationProgress";

/**
 * 지원할 수 없는 모집에서 이동할 결과 화면의 주소를 만듭니다.
 *
 * @param recruitmentId 현재 모집 ID
 * @param requestedApplicationId URL로 요청한 지원서 ID 원문. 없으면 null
 * @returns 요청한 지원서와 모집을 쿼리로 유지한 주소
 */
const buildResultHref = (
  recruitmentId: number,
  requestedApplicationId: string | null,
) => {
  /** 결과 화면에 전달할 쿼리입니다. */
  const searchParams = new URLSearchParams();
  if (requestedApplicationId) {
    searchParams.set("applicationId", requestedApplicationId);
  }
  if (recruitmentId) {
    searchParams.set("recruitmentId", String(recruitmentId));
  }

  /** 앞의 물음표를 뺀 쿼리 문자열입니다. */
  const queryString = searchParams.toString();
  return queryString ? `/14/result?${queryString}` : "/14/result";
};

/**
 * 저장·제출·업로드의 실제 요청입니다.
 * 응답을 받을 때마다 isCurrent를 확인하고 false면 다음 요청, 상태 변경, 화면 이동 없이 끝내야 합니다.
 */
export type ApplicationWrite = (isCurrent: () => boolean) => Promise<void>;

/** 지원서 조회 결과와, 그 조회에 묶어 실행하는 쓰기 작업입니다. */
export type ApplicationSession = ReturnType<typeof useApplicationSession>;

/**
 * 모집 정보, 질문, 기존 지원서를 조회하고 모든 쓰기 작업을 그 조회의 계정과 순번에 묶습니다.
 * 재조회, 언마운트, 로그아웃, 계정 전환 뒤에 도착한 응답은 화면 상태, 후속 요청, 화면 이동에 반영하지 않습니다.
 *
 * @param applicationForm 조회 결과로 채우거나 비울 지원서 입력 상태
 * @param progress 작업의 진행 표시와 결과 문구
 * @returns 화면 상태, 모집 정보, 수정·제출 가능 여부, 재조회와 쓰기 실행 함수
 */
export function useApplicationSession(
  { form, resetForm, restoreForm }: ApplicationForm,
  { setRunning, showError, clearResult, resetProgress }: ApplicationProgress,
) {
  /** 로그인, 결과, 완료 화면으로 이동할 라우터입니다. */
  const router = useRouter();
  /** URL로 수정을 요청한 지원서 ID 원문입니다. 없으면 null입니다. */
  const requestedApplicationIdRaw = useSearchParams().get("applicationId");
  /** 현재 진행 중인 모집입니다. 조회하기 전이거나 없으면 null입니다. */
  const [activeRecruitment, setActiveRecruitment] =
    useState<ActiveRecruitmentResponse | null>(null);
  /** 모집 정보와 기존 지원서 조회 결과에 따른 화면 상태입니다. */
  const [pageStatus, setPageStatus] = useState<ApplyPageStatus>("loading");
  /** 모집 정보나 질문 조회에 실패했을 때 표시할 문구입니다. */
  const [loadErrorMessage, setLoadErrorMessage] = useState("");
  /** 초기 조회를 다시 실행하기 위한 재시도 횟수입니다. */
  const [loadAttempt, setLoadAttempt] = useState(0);
  /**
   * 현재 화면의 답변을 불러온 초기 조회의 순번입니다. 쓰기 작업은 이 순번이 최신일 때만 진행합니다.
   */
  const [loadedSequence, setLoadedSequence] = useState(0);
  /**
   * 가장 최근에 시작한 초기 조회의 순번입니다.
   * 재조회, 언마운트, 로그아웃, 계정 전환 때 증가하며 이전 순번의 조회와 쓰기 작업은 모두 중단됩니다.
   */
  const loadSequenceRef = useRef(0);
  /** 가장 최근 초기 조회를 시작한 계정입니다. 로그아웃과 계정 전환을 감지하는 기준입니다. */
  const accountKeyRef = useRef<string | null>(null);
  /**
   * 마지막 쓰기 작업입니다.
   * 재조회가 저장 전 답변을 읽거나 이전 저장이 새 저장보다 늦게 반영되지 않도록, 재조회는 이 작업이 끝난 뒤 시작합니다.
   */
  const pendingWriteRef = useRef<Promise<void> | null>(null);
  /** 신규 작성임을 확인했거나 기존 답변 복원을 마쳐, 화면의 답변을 저장해도 되는 상태인지 여부입니다. */
  const isApplicationLoaded = pageStatus === "new" || pageStatus === "restored";

  /**
   * 해당 순번의 조회와 그 결과로 시작한 작업을 계속 진행해도 되는지 확인합니다.
   * 다른 탭의 계정 전환은 이벤트보다 저장소에 먼저 반영되므로 현재 계정도 함께 비교합니다.
   *
   * @param sequence 확인할 초기 조회 순번
   * @returns 재조회, 언마운트, 로그아웃, 계정 전환으로 무효화되지 않았으면 true
   */
  const isCurrentLoad = useCallback(
    (sequence: number) =>
      sequence === loadSequenceRef.current &&
      getAccountKey() === accountKeyRef.current,
    [],
  );

  useEffect(() => {
    /**
     * 로그아웃이나 계정 전환을 감지하면 진행 중인 작업을 무효화하고 현재 계정 기준으로 다시 조회합니다.
     * 같은 계정의 토큰 재발급에서는 작성 중인 답변을 유지합니다.
     */
    const handleSessionChange = () => {
      if (getAccountKey() === accountKeyRef.current) {
        return;
      }

      loadSequenceRef.current += 1;
      resetForm();
      clearResult();
      setPageStatus("loading");
      setLoadAttempt((prev) => prev + 1);
    };

    window.addEventListener(AUTH_CHANGED_EVENT, handleSessionChange);
    window.addEventListener("storage", handleSessionChange);
    return () => {
      window.removeEventListener(AUTH_CHANGED_EVENT, handleSessionChange);
      window.removeEventListener("storage", handleSessionChange);
    };
  }, [clearResult, resetForm]);

  useEffect(() => {
    /** 이번 초기 조회의 순번입니다. */
    const loadSequence = ++loadSequenceRef.current;
    accountKeyRef.current = getAccountKey();

    /**
     * 이 조회가 여전히 최신 조회인지 확인합니다.
     *
     * @returns 이 조회의 응답을 화면에 반영해도 되면 true
     */
    const isLatestLoad = () => isCurrentLoad(loadSequence);

    /**
     * 제출을 마친 지원서이면 완료 화면으로 보냅니다. URL로 수정을 요청한 지원서는 보내지 않습니다.
     *
     * @param applicationId 현재 모집의 기존 지원서 ID
     * @param status 정규화한 지원서 상태
     * @returns 완료 화면으로 이동해 조회를 끝내야 하면 true
     */
    const redirectIfSubmitted = (
      applicationId: number,
      status: ApplicationStatus | null,
    ) => {
      if (
        status !== "SUBMITTED" ||
        (requestedApplicationIdRaw &&
          Number(requestedApplicationIdRaw) === applicationId)
      ) {
        return false;
      }
      router.replace(`/14/apply/complete?applicationId=${applicationId}`);
      return true;
    };

    /**
     * 모집 정보, 질문, 기존 지원서 데이터를 한 번에 로드합니다.
     * 기존 지원서 조회에 실패하면 빈 폼을 열지 않고 applicationError 상태로 전환합니다.
     */
    const loadApplication = async () => {
      if (!getAccessToken()) {
        router.replace("/auth");
        return;
      }

      setPageStatus("loading");
      setLoadErrorMessage("");
      resetProgress();

      await pendingWriteRef.current;
      if (!isLatestLoad()) {
        return;
      }

      try {
        /** 현재 진행 중인 모집입니다. */
        const recruitment = await getActiveRecruitment();
        if (!isLatestLoad()) {
          return;
        }

        setActiveRecruitment(recruitment);
        if (!recruitment) {
          setPageStatus("empty");
          return;
        }

        /** 서류 접수 단계가 아니거나 지원 기간이 끝난 모집에서 이동할 주소입니다. */
        const resultHref = buildResultHref(
          recruitment.recruitmentId,
          requestedApplicationIdRaw,
        );
        if (!isDocumentOpenPhase(recruitment.phaseType)) {
          router.replace(resultHref);
          return;
        }

        /** 유효한 지원 기간입니다. 시작·종료 중 하나라도 잘못됐거나 순서가 맞지 않으면 null입니다. */
        const period = parseRecruitmentPeriod(
          recruitment.startAt,
          recruitment.endAt,
        );
        /** 지원 기간과 비교할 현재 시각(ms)입니다. */
        const now = Date.now();

        // 기간을 확인할 수 없으면 모집 중으로 단정하지 않고 시작 전과 같이 작성을 막습니다.
        if (!period || now < period.start) {
          setPageStatus("closed");
          return;
        }

        if (now >= period.end) {
          router.replace(resultHref);
          return;
        }

        /** 현재 모집의 서류 질문입니다. */
        const { questions } = await getDocumentQuestions(
          recruitment.recruitmentId,
        );
        if (!isLatestLoad()) {
          return;
        }

        /** 화면에 채울 지원서 내용입니다. 기존 지원서를 찾으면 복원한 내용으로 바꿉니다. */
        let values = createApplicationValues(questions);

        try {
          /** 로그인 계정의 모든 지원서입니다. */
          const applicationList = await getApplications();
          if (!isLatestLoad()) {
            return;
          }

          /** 현재 모집에 작성한 기존 지원서입니다. */
          const application = applicationList.items.find(
            (item) => item.recruitmentId === recruitment.recruitmentId,
          );

          if (application) {
            // 완료 화면 이동에는 답변이 필요 없으므로 상세 조회 성공 여부와 무관하게 이동합니다.
            if (
              redirectIfSubmitted(
                application.applicationId,
                normalizeStatus(application.status),
              )
            ) {
              return;
            }

            /** 답변과 첨부를 복원할 기존 지원서의 상세입니다. */
            const detail = await getApplicationDetail(application.applicationId);
            if (!isLatestLoad()) {
              return;
            }
            values = restoreApplicationValues(values, application, detail);
          }
        } catch {
          if (!isLatestLoad()) {
            return;
          }
          // 기존 지원서 유무나 답변을 확인하지 못했으므로, 빈 답변이 저장되지 않도록 폼을 열지 않습니다.
          resetForm();
          clearResult();
          setPageStatus("applicationError");
          return;
        }

        restoreForm(values);
        clearResult();

        if (
          values.applicationId &&
          redirectIfSubmitted(values.applicationId, values.applicationStatus)
        ) {
          return;
        }

        setLoadedSequence(loadSequence);
        setPageStatus(values.applicationId === null ? "new" : "restored");
      } catch {
        if (!isLatestLoad()) {
          return;
        }
        setPageStatus("error");
        setLoadErrorMessage(
          "모집 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.",
        );
      }
    };

    void loadApplication();

    return () => {
      loadSequenceRef.current += 1;
    };
  }, [
    clearResult,
    isCurrentLoad,
    loadAttempt,
    requestedApplicationIdRaw,
    resetForm,
    resetProgress,
    restoreForm,
    router,
  ]);

  /**
   * 현재 렌더링의 답변을 불러온 조회가 여전히 유효한지 확인합니다.
   * 요청 중에 보관한 함수는 요청을 시작한 화면을 기준으로 판정합니다.
   *
   * @returns 화면의 답변으로 요청을 보내거나 응답을 반영해도 되면 true
   */
  const isCurrentScreen = () => isCurrentLoad(loadedSequence);

  /**
   * 저장·제출·업로드 작업을 현재 화면의 조회 순번에 묶어 실행합니다.
   * 작업이 무효화되면 진행 표시와 오류 문구를 바꾸지 않습니다. 진행 표시는 재조회가 초기화합니다.
   *
   * @param kind 진행 표시를 바꿀 작업 종류
   * @param failureMessage 작업 실패 시 표시할 문구. 파일 업로드 시간 초과이면 전용 안내로 대신합니다.
   * @param write 실제 작업
   */
  const runWrite = async (
    kind: ApplicationWriteKind,
    failureMessage: string,
    write: ApplicationWrite,
  ) => {
    if (!isCurrentScreen()) {
      return;
    }

    setRunning(kind, true);
    clearResult();

    /** 실패를 내부에서 처리해, 완료를 기다리는 재조회에 오류를 전파하지 않습니다. */
    const execute = async () => {
      try {
        await write(isCurrentScreen);
      } catch (error) {
        if (isCurrentScreen()) {
          showError(getUploadErrorMessage(error, failureMessage));
        }
      } finally {
        if (isCurrentScreen()) {
          setRunning(kind, false);
        }
      }
    };

    pendingWriteRef.current = execute();
    await pendingWriteRef.current;
  };

  /** 기존 지원서 조회에 실패한 화면에서 초기 조회를 처음부터 다시 실행합니다. */
  const retryLoad = () => setLoadAttempt((prev) => prev + 1);

  return {
    pageStatus,
    loadErrorMessage,
    activeRecruitment,
    isApplicationLoaded,
    /** 현재 사용자의 지원서 수정 가능 여부입니다. */
    canEdit: isApplicationLoaded && form.isEditAllowed,
    /** 현재 사용자의 지원서 제출 가능 여부입니다. */
    canSubmit: isApplicationLoaded && form.isSubmitAllowed,
    isCurrentScreen,
    runWrite,
    retryLoad,
  };
}
