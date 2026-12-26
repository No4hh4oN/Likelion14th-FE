"use client";

import { useId, useLayoutEffect, useRef } from "react";

/**
 * 지원서 최종 제출 확인 모달이 받는 props입니다.
 */
type SubmitConfirmDialogProps = {
  /** 선택한 지원 파트의 화면 표시 이름 */
  partLabel: string;
  /** 제출할 포트폴리오 링크, 파일 이름 등을 한 줄에 하나씩 표시할 요약 */
  portfolioSummary: string[];
  /** 최종 제출 요청 진행 여부. 진행 중에는 취소와 재제출을 모두 막습니다. */
  isSubmitting: boolean;
  /** 취소 버튼이나 Esc로 닫을 때 실행할 핸들러 */
  onCancel: () => void;
  /** 최종 제출을 눌렀을 때 실행할 핸들러 */
  onConfirm: () => void;
};

/**
 * 최종 제출을 요청하기 전에 지원 파트와 포트폴리오를 재확인하는 모달입니다.
 * 마운트되면 바로 열리므로, 호출자는 필요한 동안에만 렌더링해야 합니다.
 *
 * @param props 제출 내용 요약, 진행 여부, 취소·확정 핸들러
 * @returns 네이티브 dialog 기반의 확인 모달
 */
export default function SubmitConfirmDialog({
  partLabel,
  portfolioSummary,
  isSubmitting,
  onCancel,
  onConfirm,
}: SubmitConfirmDialogProps) {
  /** 모달 제목을 스크린 리더용 이름으로 연결하는 ID입니다. */
  const titleId = useId();
  /** 수정 불가 안내를 스크린 리더용 설명으로 연결하는 ID입니다. */
  const descriptionId = useId();
  /** showModal과 close를 직접 호출하기 위한 네이티브 dialog 참조입니다. 언마운트되면 null입니다. */
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  /**
   * showModal로 포커스를 가두고 배경 스크롤을 막습니다.
   * DOM에서 제거되기 전에 close해야 포커스가 제출 버튼으로 돌아가므로 layout effect를 사용합니다.
   */
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    const previousOverflow = document.body.style.overflow;

    dialog?.showModal();
    document.body.style.overflow = "hidden";

    return () => {
      dialog?.close();
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      aria-busy={isSubmitting}
      onCancel={(event) => {
        event.preventDefault();
        if (!isSubmitting) {
          onCancel();
        }
      }}
      onClose={() => {
        // 브라우저는 Esc를 반복하면 onCancel의 취소를 무시하고 닫으므로, 제출 중이면 다시 엽니다.
        if (isSubmitting) {
          dialogRef.current?.showModal();
        }
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-[540px] rounded-[14px] bg-white-1 px-6 py-8 text-background backdrop:bg-black/70 lg:px-8"
    >
      <h2
        id={titleId}
        className="text-center text-[20px] font-bold break-keep lg:text-[24px]"
      >
        지원서를 최종 제출하시겠습니까?
      </h2>
      <p
        id={descriptionId}
        className="mt-3 text-center text-[14px] leading-[1.6] break-keep text-gray-6 lg:text-[16px]"
      >
        제출 후에도 수정 가능 기간이 끝나면 내용을 변경할 수 없습니다. 입력한
        답변과 포트폴리오를 다시 확인해 주세요.
      </p>

      <dl className="mt-6 space-y-4 rounded-[10px] bg-gray-1 px-5 py-5">
        <div>
          <dt className="text-[14px] font-semibold text-gray-6">지원 파트</dt>
          <dd className="mt-1 text-[18px] font-bold lg:text-[20px]">
            {partLabel}
          </dd>
        </div>
        <div>
          <dt className="text-[14px] font-semibold text-gray-6">포트폴리오</dt>
          {portfolioSummary.map((item, index) => (
            <dd
              key={`${index}-${item}`}
              className="mt-1 text-[14px] leading-[1.5] font-medium break-keep wrap-anywhere lg:text-[16px]"
            >
              {item}
            </dd>
          ))}
        </div>
      </dl>

      <div className="mt-7 flex justify-center gap-4">
        <button
          type="button"
          onClick={onCancel}
          disabled={isSubmitting}
          className="min-w-[110px] cursor-pointer rounded-full bg-gray-2 px-8 py-4 text-[16px] font-bold text-gray-6 transition hover:bg-gray-3 disabled:cursor-not-allowed disabled:opacity-60"
        >
          취소
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={isSubmitting}
          className="min-w-[110px] cursor-pointer rounded-full bg-main-1 px-8 py-4 text-[16px] font-bold text-white-1 transition hover:bg-[#3A79D7] disabled:cursor-not-allowed disabled:opacity-60"
        >
          최종 제출
        </button>
      </div>
    </dialog>
  );
}
