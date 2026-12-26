import type { RefObject } from "react";
import { useRouter } from "next/navigation";
import {
  createApplicationDraft,
  submitApplication,
  updateApplicationDraft,
  updateSubmittedApplication,
} from "../api";
import {
  buildDraftPayload,
  getFormPortfolioError,
  hasEmptyAnswer,
  normalizeStatus,
} from "../applicationForm";
import type { ApplicationForm } from "./useApplicationForm";
import type { ApplicationProgress } from "./useApplicationProgress";
import type { ApplicationSession } from "./useApplicationSession";

/**
 * 지원서의 임시저장, 제출한 지원서 수정, 최종 제출을 처리합니다.
 *
 * @param applicationForm 저장할 입력 상태
 * @param progress 작업의 진행 표시와 결과 문구
 * @param session 요청을 묶을 조회와 수정·제출 가능 여부
 * @param portfolioUrlInputRef 포트폴리오 오류로 제출이 막혔을 때 포커스를 옮길 링크 입력란
 * @returns 저장·수정·제출 버튼과 확인 모달의 핸들러
 */
export function useApplicationActions(
  { form, updateForm }: ApplicationForm,
  progress: ApplicationProgress,
  session: ApplicationSession,
  portfolioUrlInputRef: RefObject<HTMLInputElement | null>,
) {
  /** 제출을 마친 뒤 완료 화면으로 이동할 라우터입니다. */
  const router = useRouter();
  const { applicationId } = form;
  const { isBusy, showMessage, showError, clearResult, setIsSubmitConfirmOpen } =
    progress;
  const { activeRecruitment, canEdit, canSubmit, isCurrentScreen, runWrite } =
    session;

  /** DRAFT 상태 지원서를 저장합니다. 아직 생성하지 않았으면 새로 만듭니다. */
  const saveDraft = async () => {
    if (isBusy || !canEdit || !activeRecruitment) {
      return;
    }

    await runWrite(
      "save",
      "임시 저장에 실패했습니다. 잠시 후 다시 시도해주세요.",
      async (isCurrent) => {
        /** 현재 입력값으로 만든 요청 본문입니다. 최초 생성에만 submittedAt을 포함합니다. */
        const payload = buildDraftPayload(form, !applicationId);

        if (applicationId) {
          /** 서버가 반영한 지원서 상태를 담은 응답입니다. */
          const updated = await updateApplicationDraft(applicationId, payload);
          if (!isCurrent()) {
            return;
          }
          updateForm({
            applicationStatus: normalizeStatus(updated.status) ?? "DRAFT",
          });
        } else {
          /** 새로 생성한 지원서입니다. */
          const created = await createApplicationDraft(
            activeRecruitment.recruitmentId,
            payload,
          );
          if (!isCurrent()) {
            return;
          }
          updateForm({
            applicationId: created.applicationId,
            applicationStatus: "DRAFT",
          });
        }

        showMessage("임시 저장이 완료되었습니다.");
      },
    );
  };

  /** 포트폴리오 문제를 포트폴리오 영역에 표시하고, 바로 고칠 수 있도록 링크 입력란으로 이동합니다. */
  const showPortfolioError = () => {
    clearResult();
    updateForm({ isPortfolioErrorShown: true });
    // 고정 헤더에 가리지 않도록 화면 가운데로 옮깁니다.
    portfolioUrlInputRef.current?.focus({ preventScroll: true });
    portfolioUrlInputRef.current?.scrollIntoView({ block: "center" });
  };

  /**
   * SUBMITTED 상태 지원서를 수정합니다.
   * 제출 후 포트폴리오를 지우거나 파트를 바꿔 필수 조건을 우회하지 못하도록 최종 제출과 같은 기준으로 검증합니다.
   */
  const updateSubmitted = async () => {
    if (
      isBusy ||
      !canEdit ||
      !applicationId ||
      !activeRecruitment ||
      form.applicationStatus !== "SUBMITTED"
    ) {
      return;
    }

    if (getFormPortfolioError(form)) {
      showPortfolioError();
      return;
    }

    await runWrite(
      "save",
      "지원서 수정에 실패했습니다. 잠시 후 다시 시도해주세요.",
      async (isCurrent) => {
        /** 서버가 반영한 지원서 상태를 담은 응답입니다. */
        const updated = await updateSubmittedApplication(
          applicationId,
          buildDraftPayload(form),
        );
        if (!isCurrent()) {
          return;
        }
        updateForm({
          applicationStatus: normalizeStatus(updated.status) ?? "SUBMITTED",
        });
        showMessage("지원서 수정이 완료되었습니다.");
      },
    );
  };

  /** 필수 답변과 포트폴리오를 검증하고, 모두 통과하면 최종 제출 확인 모달을 엽니다. */
  const requestSubmit = () => {
    if (isBusy || !canSubmit || !activeRecruitment) {
      return;
    }

    if (hasEmptyAnswer(form)) {
      showError("필수 질문 답변을 모두 작성한 뒤 제출해주세요.");
      updateForm({ isPortfolioErrorShown: true });
      return;
    }

    if (getFormPortfolioError(form)) {
      showPortfolioError();
      return;
    }

    clearResult();
    setIsSubmitConfirmOpen(true);
  };

  /** 제출하지 않고 확인 모달을 닫습니다. */
  const cancelSubmit = () => setIsSubmitConfirmOpen(false);

  /**
   * 확인 모달에서 확정한 지원서를 최종 제출합니다.
   * 성공과 실패 모두 요청이 끝나면 모달을 닫아, 실패 문구를 확인하고 다시 제출할 수 있게 합니다.
   */
  const confirmSubmit = async () => {
    if (isBusy || !canSubmit || !activeRecruitment) {
      return;
    }

    await runWrite(
      "submit",
      "지원서 제출에 실패했습니다. 잠시 후 다시 시도해주세요.",
      async (isCurrent) => {
        /** 제출하기 전에 저장할 현재 입력값입니다. */
        const payload = buildDraftPayload(form);
        /** 제출할 지원서 ID입니다. 아직 생성하지 않았으면 저장하면서 정해집니다. */
        let targetApplicationId = applicationId;

        if (targetApplicationId) {
          await updateApplicationDraft(targetApplicationId, payload);
          if (!isCurrent()) {
            return;
          }
        } else {
          /** 제출하기 위해 새로 생성한 지원서입니다. */
          const created = await createApplicationDraft(
            activeRecruitment.recruitmentId,
            payload,
          );
          if (!isCurrent()) {
            return;
          }
          targetApplicationId = created.applicationId;
          updateForm({
            applicationId: created.applicationId,
            applicationStatus: "DRAFT",
          });
        }

        if (!targetApplicationId) {
          throw new Error("MISSING_APPLICATION_ID");
        }

        /** 서버가 반영한 제출 상태를 담은 응답입니다. */
        const submitted = await submitApplication(targetApplicationId);
        if (!isCurrent()) {
          return;
        }
        updateForm({
          applicationStatus: normalizeStatus(submitted.status) ?? "SUBMITTED",
        });
        router.replace(
          `/14/apply/complete?applicationId=${targetApplicationId}`,
        );
      },
    );

    if (isCurrentScreen()) {
      setIsSubmitConfirmOpen(false);
    }
  };

  return { saveDraft, updateSubmitted, requestSubmit, cancelSubmit, confirmSubmit };
}
