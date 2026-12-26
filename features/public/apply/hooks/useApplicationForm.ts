import { useCallback, useState } from "react";
import {
  emptyApplicationForm,
  type ApplicationFormState,
  type ApplicationFormValues,
  type PartKey,
} from "../applicationForm";

/** 바꿀 항목만 담은 값, 또는 최신 입력 상태로 그 값을 계산하는 함수입니다. */
type ApplicationFormPatch =
  | Partial<ApplicationFormState>
  | ((prev: ApplicationFormState) => Partial<ApplicationFormState>);

/** 지원서 입력 상태와 변경 함수입니다. */
export type ApplicationForm = ReturnType<typeof useApplicationForm>;

/**
 * 지원서의 질문, 답변, 첨부와 입력 상태를 한곳에서 관리합니다.
 * 요청 중에 보관한 `form`은 오래된 값일 수 있으므로, 응답을 반영할 때 이전 값이 필요하면 updateForm에 함수를 전달합니다.
 *
 * @returns 현재 입력 상태와 변경 함수. 변경 함수의 참조는 렌더링 사이에 유지됩니다.
 */
export function useApplicationForm() {
  /** 현재 화면의 지원서 입력 상태입니다. */
  const [form, setForm] = useState(emptyApplicationForm);

  /** 지정한 항목만 바꾸고 나머지 입력은 유지합니다. */
  const updateForm = useCallback((patch: ApplicationFormPatch) => {
    setForm((prev) => ({
      ...prev,
      ...(typeof patch === "function" ? patch(prev) : patch),
    }));
  }, []);

  /**
   * 이전 지원서나 이전 계정의 값이 다음 저장에 섞이지 않도록 편집 대상, 답변, 첨부를 모두 비웁니다.
   * 선택한 파트와 안내 펼침 여부는 다음 조회가 끝날 때 함께 정하므로 남겨 둡니다.
   */
  const resetForm = useCallback(() => {
    setForm(({ selectedPart, isPartGuideOpen }) => ({
      ...emptyApplicationForm,
      selectedPart,
      isPartGuideOpen,
    }));
  }, []);

  /** 조회를 마친 지원서 내용으로 바꾸고 화면에서만 쓰는 입력 상태를 초기화합니다. */
  const restoreForm = useCallback((values: ApplicationFormValues) => {
    setForm((prev) => ({
      ...emptyApplicationForm,
      ...values,
      replaceTargetFileId: prev.replaceTargetFileId,
      isPartGuideOpen:
        prev.isPartGuideOpen && prev.selectedPart === values.selectedPart,
    }));
  }, []);

  /** 지원 파트를 바꾸고 이전 파트의 안내를 닫습니다. 이미 선택한 파트이면 그대로 둡니다. */
  const selectPart = useCallback((part: PartKey) => {
    setForm((prev) =>
      prev.selectedPart === part
        ? prev
        : { ...prev, selectedPart: part, isPartGuideOpen: false },
    );
  }, []);

  /** 지정한 순서의 공통 질문 답변을 바꿉니다. */
  const changeCommonAnswer = useCallback((index: number, value: string) => {
    setForm((prev) => ({
      ...prev,
      commonAnswers: prev.commonAnswers.map((answer, answerIndex) =>
        answerIndex === index ? value : answer,
      ),
    }));
  }, []);

  /** 선택한 파트에서 지정한 순서의 답변을 바꿉니다. */
  const changePartAnswer = useCallback((index: number, value: string) => {
    setForm((prev) => ({
      ...prev,
      partAnswers: {
        ...prev.partAnswers,
        [prev.selectedPart]: prev.partAnswers[prev.selectedPart].map(
          (answer, answerIndex) => (answerIndex === index ? value : answer),
        ),
      },
    }));
  }, []);

  return {
    form,
    updateForm,
    resetForm,
    restoreForm,
    selectPart,
    changeCommonAnswer,
    changePartAnswer,
  };
}
