import {
  ASSIGNMENT_CANCEL_REFRESH_ERROR_MESSAGE,
  ASSIGNMENT_LIST_REFRESH_ERROR_MESSAGE,
} from "../assignments/adapter";
import type { CommonSpaceUnconfirmedAssignment } from "../assignments/types";

/**
 * AssignmentRefreshNotice 컴포넌트가 받을 props다.
 */
type AssignmentRefreshNoticeProps = {
  /** 완료됐지만 재조회에 실패한 작업 종류. 비어 있으면 안내를 표시하지 않는다. */
  actions: CommonSpaceUnconfirmedAssignment["action"][];
  /** 목록을 다시 조회하는 중인지 여부 */
  isRetrying: boolean;
  /** 다시 시도 버튼을 눌렀을 때 실행할 핸들러 */
  onRetry: () => void;
};

/**
 * 과제 제출이나 취소는 완료됐지만 최신 목록을 받지 못했음을 과제 목록 위에 안내한다.
 */
export default function AssignmentRefreshNotice({
  actions,
  isRetrying,
  onRetry,
}: AssignmentRefreshNoticeProps) {
  if (actions.length === 0) {
    return null;
  }

  return (
    <div
      role="alert"
      className="rounded-[18px] border border-gray-6 bg-[#202329] px-6 py-8 text-center"
    >
      {actions.map((action) => (
        <p
          key={action}
          className="text-[16px] font-medium text-gray-3 sm:text-[18px]"
        >
          {action === "submitted"
            ? ASSIGNMENT_LIST_REFRESH_ERROR_MESSAGE
            : ASSIGNMENT_CANCEL_REFRESH_ERROR_MESSAGE}
        </p>
      ))}
      <button
        type="button"
        onClick={onRetry}
        disabled={isRetrying}
        className="mt-5 cursor-pointer rounded-full bg-main-1 px-8 py-3 text-[14px] font-bold text-white-1 disabled:cursor-not-allowed disabled:opacity-50 lg:text-[16px]"
      >
        다시 시도
      </button>
    </div>
  );
}
