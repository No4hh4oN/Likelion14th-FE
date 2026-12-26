import { Suspense } from "react";
import InterviewCandidatesListPage from "@/features/admin/interviews/InterviewCandidatesListPage";

/** 면접 대상자 목록 라우트입니다. 목록 화면이 준비될 때까지 로딩 안내를 표시합니다. */
export default function AdminInterviewCandidatesPage() {
  return (
    <Suspense
      fallback={
        <section className="bg-background px-4 pb-10 pt-24 text-white lg:px-8 lg:pb-14 lg:pt-28 print:py-0">
          <div className="mx-auto max-w-[1200px] rounded-2xl border border-[#3a3d45] bg-[#2d3037] px-4 py-10 text-center text-gray-3">
            지원자 목록을 불러오는 중입니다.
          </div>
        </section>
      }
    >
      <InterviewCandidatesListPage />
    </Suspense>
  );
}

