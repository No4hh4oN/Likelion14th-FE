import type { Metadata } from "next";
import localFont from "next/font/local";
import "@/styles/globals.css";
import Header from "@/components/layout/Header";
import AdminAccessGuard from "@/features/admin/AdminAccessGuard";

export const metadata: Metadata = {
  title: "멋쟁이사자처럼14기 운영페이지",
  description: "멋쟁이사자처럼 14기 관리자 페이지",
  icons: {
    icon: "/favicon.svg",
  },
};

/** 전역 스타일이 참조하는 본문 글꼴 변수입니다. 공개 레이아웃과 같은 글꼴을 관리자 화면에도 제공합니다. */
const pretendard = localFont({
  src: "../../public/fonts/PretendardVariable.woff2",
  variable: "--font-pretendard",
  display: "swap",
});

/**
 * 관리자 화면의 루트 레이아웃입니다. 고정 헤더와 접근 권한 확인을 모든 하위 화면에 적용합니다.
 * 고정 헤더를 피하는 상단 여백은 각 화면이 직접 지정합니다.
 *
 * @param children 권한 확인 후 표시할 관리자 하위 화면
 */
export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ko" className={pretendard.variable}>
      <body>
        <Header />
        <main>
          <AdminAccessGuard>{children}</AdminAccessGuard>
        </main>
      </body>
    </html>
  );
}

