import { useCallback, useState } from "react";

/** 진행 표시와 중복 실행 방지를 따로 관리하는 쓰기 작업입니다. save에는 제출한 지원서 수정도 포함됩니다. */
export type ApplicationWriteKind = "save" | "submit" | "upload";

/** 진행 중인 쓰기 작업이 없는 상태입니다. */
const idle: Record<ApplicationWriteKind, boolean> = {
  save: false,
  submit: false,
  upload: false,
};

/** 쓰기 작업의 진행 상태, 결과 안내와 변경 함수입니다. */
export type ApplicationProgress = ReturnType<typeof useApplicationProgress>;

/**
 * 저장·제출·업로드의 진행 표시, 결과 문구, 최종 제출 확인 모달의 표시 여부를 관리합니다.
 *
 * @returns 현재 진행 상태와 변경 함수. 변경 함수의 참조는 렌더링 사이에 유지됩니다.
 */
export function useApplicationProgress() {
  /** 작업별 진행 여부입니다. */
  const [running, setRunningState] = useState(idle);
  /** 버튼 아래에 표시할 작업 결과입니다. 성공과 실패 중 하나만 표시하며 표시할 내용이 없으면 빈 문자열입니다. */
  const [result, setResult] = useState({ message: "", errorMessage: "" });
  /** 최종 제출 확인 모달의 표시 여부입니다. 제출 요청이 끝날 때까지 열어 두어 제출 중 내용 변경을 막습니다. */
  const [isSubmitConfirmOpen, setIsSubmitConfirmOpen] = useState(false);

  /** 작업 하나의 진행 여부를 바꿉니다. */
  const setRunning = useCallback(
    (kind: ApplicationWriteKind, isRunning: boolean) =>
      setRunningState((prev) => ({ ...prev, [kind]: isRunning })),
    [],
  );

  /** 성공 문구를 표시합니다. */
  const showMessage = useCallback(
    (message: string) => setResult({ message, errorMessage: "" }),
    [],
  );

  /** 실패 문구를 표시합니다. */
  const showError = useCallback(
    (errorMessage: string) => setResult({ message: "", errorMessage }),
    [],
  );

  /** 이전 작업의 성공·실패 문구를 지웁니다. */
  const clearResult = useCallback(
    () => setResult({ message: "", errorMessage: "" }),
    [],
  );

  /** 무효화된 작업의 진행 표시를 모두 끄고 확인 모달을 닫습니다. 결과 문구는 바꾸지 않습니다. */
  const resetProgress = useCallback(() => {
    setRunningState(idle);
    setIsSubmitConfirmOpen(false);
  }, []);

  return {
    running,
    /** 저장/제출/파일 업로드 중 하나라도 진행 중인지 여부입니다. */
    isBusy: running.save || running.submit || running.upload,
    ...result,
    isSubmitConfirmOpen,
    setRunning,
    setIsSubmitConfirmOpen,
    showMessage,
    showError,
    clearResult,
    resetProgress,
  };
}
