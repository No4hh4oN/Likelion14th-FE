"use client";

import ErrorFallbackView from "@/components/common/ErrorFallbackView";

/**
 * 공개 하위 화면의 렌더링 오류를 공개 레이아웃 안에서 복구하는 화면입니다.
 *
 * @param reset 오류 상태를 지우고 해당 세그먼트를 다시 렌더링하는 함수
 */
export default function PublicError({ reset }: { reset: () => void }) {
  return <ErrorFallbackView kind="error" area="public" onRetry={reset} />;
}
