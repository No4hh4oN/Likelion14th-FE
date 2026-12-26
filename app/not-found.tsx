import type { Metadata } from "next";
import localFont from "next/font/local";
import "@/styles/globals.css";
import ErrorFallbackView from "@/components/common/ErrorFallbackView";
import Header from "@/components/layout/Header";

/** 공개 레이아웃을 거치지 않는 전역 404 문서에 같은 제목과 아이콘을 제공합니다. */
export const metadata: Metadata = {
  title: "LIKELION SYU",
  icons: { icon: "/favicon.svg" },
};

/** 레이아웃의 글꼴 변수를 상속받을 수 없어 전역 404 화면에 직접 적용하는 본문 글꼴입니다. */
const pretendard = localFont({
  src: "../public/fonts/PretendardVariable.woff2",
  variable: "--font-pretendard",
  display: "swap",
});

/**
 * 일치하는 라우트가 없는 모든 주소(`/admin` 하위 포함)에 표시하는 전역 404 화면입니다.
 * 루트 레이아웃이 공개와 관리자로 나뉘어 있어 Next.js 기본 문서로 감싸지므로, 스타일과 글꼴, 헤더, 언어를 직접 지정합니다.
 */
export default function NotFound() {
  return (
    <div lang="ko" className={`${pretendard.variable} ${pretendard.className}`}>
      <Header />
      <main>
        <ErrorFallbackView kind="not-found" area="public" />
      </main>
    </div>
  );
}
