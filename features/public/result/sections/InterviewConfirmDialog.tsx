"use client";

import { useId, useLayoutEffect, useRef } from "react";

/**
 * 면접 예약 확정 전 확인 모달이 받는 props입니다.
 */
type InterviewConfirmDialogProps = {
  /** KST 기준으로 포맷한 면접 날짜와 시간 */
  dateTimeText: string;
  /** 면접 장소 */
  locationText: string;
  /** 취소 버튼이나 Esc로 닫을 때 실행할 핸들러 */
  onCancel: () => void;
  /** 확정하기를 눌렀을 때 실행할 핸들러 */
  onConfirm: () => void;
};

/**
 * 되돌릴 수 없는 면접 예약을 요청하기 전에 선택한 일정과 장소를 재확인하는 모달입니다.
 * 마운트되면 바로 열리므로, 호출자는 필요한 동안에만 렌더링해야 합니다.
 *
 * @param props 확인할 일정 정보와 취소·확정 핸들러
 * @returns 네이티브 dialog 기반의 확인 모달
 */
export default function InterviewConfirmDialog({
  dateTimeText,
  locationText,
  onCancel,
  onConfirm,
}: InterviewConfirmDialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  /**
   * showModal로 포커스를 가두고 배경 스크롤을 막습니다.
   * DOM에서 제거되기 전에 close해야 포커스가 열기 버튼으로 돌아가므로 layout effect를 사용합니다.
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
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-[540px] rounded-[14px] bg-white-1 px-6 py-8 text-background backdrop:bg-black/70 lg:px-8"
    >
      <h2
        id={titleId}
        className="text-center text-[20px] font-bold break-keep lg:text-[24px]"
      >
        면접 일정을 확정하시겠습니까?
      </h2>
      <p
        id={descriptionId}
        className="mt-3 text-center text-[14px] leading-[1.6] break-keep text-gray-6 lg:text-[16px]"
      >
        확정 후에는 직접 변경할 수 없습니다. 선택한 날짜와 시간, 장소를 다시
        확인해 주세요.
      </p>

      <dl className="mt-6 space-y-4 rounded-[10px] bg-gray-1 px-5 py-5">
        <div>
          <dt className="text-[14px] font-semibold text-gray-6">면접 일시</dt>
          <dd className="mt-1 text-[18px] font-bold lg:text-[20px]">
            {dateTimeText}
          </dd>
        </div>
        <div>
          <dt className="text-[14px] font-semibold text-gray-6">면접 장소</dt>
          <dd className="mt-1 text-[18px] font-bold break-keep lg:text-[20px]">
            {locationText}
          </dd>
        </div>
      </dl>

      <div className="mt-7 flex justify-center gap-4">
        <button
          type="button"
          onClick={onCancel}
          className="min-w-[110px] cursor-pointer rounded-full bg-gray-2 px-8 py-4 text-[16px] font-bold text-gray-6 transition hover:bg-gray-3"
        >
          취소
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="min-w-[110px] cursor-pointer rounded-full bg-main-1 px-8 py-4 text-[16px] font-bold text-white-1 transition hover:bg-[#3A79D7]"
        >
          확정하기
        </button>
      </div>
    </dialog>
  );
}
