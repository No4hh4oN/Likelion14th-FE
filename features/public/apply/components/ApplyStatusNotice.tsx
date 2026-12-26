import type { ReactNode } from "react";
import type { ApplicationSession } from "../hooks/useApplicationSession";
import { formatKstDateTime } from "../kstDateTime";

/** 안내 카드가 받는 props입니다. */
type NoticeCardProps = {
  /** 카드 안에 표시할 안내 */
  children: ReactNode;
};

/**
 * 지원서 대신 한 문장을 보여주는 안내 카드입니다.
 *
 * @param props 표시할 안내
 * @returns 가운데 정렬한 안내 카드
 */
function NoticeCard({ children }: NoticeCardProps) {
  return (
    <section className="bg-background px-4 py-20 text-white lg:px-6">
      <div className="mx-auto max-w-290 rounded-[10px] bg-gray-7 px-6 py-12 text-center">
        {children}
      </div>
    </section>
  );
}

/**
 * 모집 정보와 기존 지원서를 조회하는 동안 표시하는 안내입니다.
 *
 * @returns 조회 중 안내 카드
 */
export function ApplyLoadingNotice() {
  return <NoticeCard>모집 정보를 불러오는 중입니다.</NoticeCard>;
}

/** 조회 상태 안내가 받는 props입니다. */
type ApplyStatusNoticeProps = {
  /** 화면 상태, 모집 기간, 재조회 핸들러를 담은 조회 결과 */
  session: ApplicationSession;
};

/**
 * 지원서를 작성할 수 없는 조회 상태를 안내합니다. 작성할 수 있는 상태에서는 렌더링하지 않아야 합니다.
 *
 * @param props 조회 결과
 * @returns 조회 중, 모집 없음, 지원 기간 아님, 조회 실패 안내
 */
export default function ApplyStatusNotice({ session }: ApplyStatusNoticeProps) {
  const { pageStatus, loadErrorMessage, activeRecruitment, retryLoad } = session;

  if (pageStatus === "empty") {
    return <NoticeCard>현재 진행중인 모집이 없습니다.</NoticeCard>;
  }

  if (pageStatus === "error") {
    return <NoticeCard>{loadErrorMessage}</NoticeCard>;
  }

  if (pageStatus === "applicationError") {
    return (
      <section className="bg-background px-4 py-20 text-white lg:px-6">
        <div
          role="alert"
          className="mx-auto max-w-290 break-keep rounded-[10px] bg-gray-7 px-6 py-12 text-center"
        >
          <h2 className="text-[18px] font-bold lg:text-[24px]">
            기존 지원서를 불러오지 못했습니다.
          </h2>
          <p className="mt-3 text-[14px] leading-[1.6] text-gray-4 lg:text-[16px]">
            일시적인 오류가 발생해 작성 중인 지원서 정보를 확인하지 못했습니다.
            기존 답변이 덮어씌워지지 않도록 저장과 제출이 일시 중단되었습니다.
          </p>
          <button
            type="button"
            onClick={retryLoad}
            className="mt-6 cursor-pointer rounded-full bg-main-1 px-8 py-3 text-[14px] font-bold text-white-1 lg:text-[16px]"
          >
            다시 시도
          </button>
        </div>
      </section>
    );
  }

  if (pageStatus === "closed") {
    return (
      <section className="bg-background px-4 py-20 text-white mt-8 lg:px-6">
        <div className="mx-auto max-w-290 rounded-[10px] bg-gray-7 px-6 py-12 text-center">
          <p>현재는 지원 기간이 아닙니다.</p>
          {activeRecruitment && (
            <p className="mt-3 text-sm text-gray-4">
              모집 기간: {formatKstDateTime(activeRecruitment.startAt)} ~{" "}
              {formatKstDateTime(activeRecruitment.endAt)}
            </p>
          )}
        </div>
      </section>
    );
  }

  return <ApplyLoadingNotice />;
}
