import type { ApplicationProgress } from "../hooks/useApplicationProgress";

/** 저장·제출 버튼 영역이 받는 props입니다. */
type ApplyActionSectionProps = {
  /** 작업의 진행 표시와 결과 문구 */
  progress: ApplicationProgress;
  /** 이미 제출한 지원서인지 여부. 제출한 지원서는 수정 버튼만 표시합니다. */
  isSubmitted: boolean;
  /** 임시저장이나 수정을 할 수 있는지 여부 */
  canEdit: boolean;
  /** 최종 제출을 할 수 있는지 여부 */
  canSubmit: boolean;
  /** 임시저장 버튼을 눌렀을 때 실행할 핸들러 */
  onSaveDraft: () => void;
  /** 제출한 지원서의 수정 버튼을 눌렀을 때 실행할 핸들러 */
  onUpdateSubmitted: () => void;
  /** 제출 버튼을 눌렀을 때 실행할 핸들러. 확인 모달을 여는 데 사용합니다. */
  onSubmit: () => void;
};

/**
 * 지원서의 임시저장·제출·수정 버튼과 작업 결과, 제출 전 유의사항입니다.
 *
 * @param props 진행 상태, 가능한 작업, 버튼 핸들러
 * @returns 저장·제출 버튼 영역
 */
export default function ApplyActionSection({
  progress: { running, isBusy, message, errorMessage },
  isSubmitted,
  canEdit,
  canSubmit,
  onSaveDraft,
  onUpdateSubmitted,
  onSubmit,
}: ApplyActionSectionProps) {
  return (
    <div className="mt-[72px] lg:mt-[156px] flex flex-col items-center justify-center gap-[26px] lg:gap-[32px]">
      {isSubmitted ? (
        <button
          type="button"
          onClick={onUpdateSubmitted}
          disabled={isBusy || !canEdit}
          className="px-[78px] py-[15px] lg:px-[112px] lg:py-[15px] text-[20px] lg:text-[36px] font-bold cursor-pointer rounded-full bg-main-3 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {running.save ? "수정 중..." : "수정하기"}
        </button>
      ) : (
        <div className="flex flex-col items-center justify-center gap-[26px] lg:gap-[32px]">
          <button
            type="button"
            onClick={onSaveDraft}
            disabled={isBusy || !canEdit}
            className="px-[36px] py-[14px] lg:px-[73px] lg:py-[19px] text-[16px] lg:text-[24px] font-semibold cursor-pointer rounded-full bg-gray-5 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {running.save ? "저장 중..." : "지원서 임시 저장하기"}
          </button>
          <button
            type="button"
            onClick={onSubmit}
            disabled={isBusy || !canSubmit}
            className="px-[78px] py-[15px] lg:px-[112px] lg:py-[15px] text-[20px] lg:text-[36px] font-bold cursor-pointer rounded-full bg-main-1 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {running.submit ? "제출 중..." : "제출하기"}
          </button>
        </div>
      )}
      {message && (
        <p className="text-[12px] text-main-3 lg:text-[16px]">{message}</p>
      )}
      {errorMessage && (
        <p role="alert" className="text-[12px] text-[#ff9ea8] lg:text-[16px]">
          {errorMessage}
        </p>
      )}
      <p className="mt-[10px] leading-[1.27] text-center text-[12px] lg:text-[20px] font-regular text-gray-5">
        *제출 전, 수정 사항이 없는지 다시 한 번 확인해 주시기 바랍니다.
        <br />
        *지원 기간 내에는 지원 페이지를 통해 내용 수정이 가능합니다.
        <br />
        *지원서 제출 완료 후, 확인 메일이 전송될 예정입니다
      </p>
    </div>
  );
}
