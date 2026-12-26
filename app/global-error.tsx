"use client";

import localFont from "next/font/local";
import "@/styles/globals.css";
import ErrorFallbackView from "@/components/common/ErrorFallbackView";

/** 레이아웃을 대체하는 문서이므로 전역 스타일이 참조하는 글꼴 변수를 직접 제공합니다. */
const pretendard = localFont({
  src: "../public/fonts/PretendardVariable.woff2",
  variable: "--font-pretendard",
  display: "swap",
});

/**
 * 루트 레이아웃까지 렌더링하지 못했을 때 문서 전체를 대체하는 복구 화면입니다.
 * 헤더 자체가 오류 원인일 수 있으므로 공통 헤더는 표시하지 않습니다.
 *
 * @param reset 오류 상태를 지우고 레이아웃부터 다시 렌더링하는 함수
 */
export default function GlobalError({ reset }: { reset: () => void }) {
  return (
    <html lang="ko" className={pretendard.variable}>
      <body>
        <title>LIKELION SYU</title>
        <main>
          <ErrorFallbackView kind="error" area="public" onRetry={reset} />
        </main>
      </body>
    </html>
  );
}
