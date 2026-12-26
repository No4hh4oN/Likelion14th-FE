"use client";

import { Suspense, useRef } from "react";
import { partKeyToApplyPart, partLabels } from "./applicationForm";
import ApplyActionSection from "./components/ApplyActionSection";
import ApplyIntro from "./components/ApplyIntro";
import ApplyStatusNotice, {
  ApplyLoadingNotice,
} from "./components/ApplyStatusNotice";
import CommonQuestionSection from "./components/CommonQuestionSection";
import PartQuestionSection from "./components/PartQuestionSection";
import PortfolioSection from "./components/PortfolioSection";
import { useApplicationActions } from "./hooks/useApplicationActions";
import { useApplicationForm } from "./hooks/useApplicationForm";
import { useApplicationProgress } from "./hooks/useApplicationProgress";
import { useApplicationSession } from "./hooks/useApplicationSession";
import { usePortfolioFiles } from "./hooks/usePortfolioFiles";
import { isPortfolioRequiredPart } from "./portfolioValidation";
import SubmitConfirmDialog from "./SubmitConfirmDialog";

/**
 * 지원서 작성 화면의 본문입니다. 입력 상태, 조회, 저장·제출, 파일 훅을 연결하고 섹션을 배치합니다.
 *
 * @returns 조회 상태 안내 또는 지원서 작성 폼
 */
function ApplyPageContent() {
  /** 포트폴리오 오류로 제출이 막혔을 때 포커스를 옮길 링크 입력란입니다. */
  const portfolioUrlInputRef = useRef<HTMLInputElement>(null);
  /** 지원서 입력 상태와 변경 함수입니다. */
  const applicationForm = useApplicationForm();
  /** 저장·제출·업로드의 진행 표시와 결과 문구입니다. */
  const progress = useApplicationProgress();
  /** 모집·지원서 조회 결과와, 그 조회에 묶인 쓰기 실행 함수입니다. */
  const session = useApplicationSession(applicationForm, progress);
  /** 저장·수정·제출 핸들러입니다. */
  const actions = useApplicationActions(
    applicationForm,
    progress,
    session,
    portfolioUrlInputRef,
  );
  /** 포트폴리오 파일의 업로드 가능 상태와 핸들러입니다. */
  const portfolioFiles = usePortfolioFiles(applicationForm, progress, session);

  if (!session.isApplicationLoaded) {
    return <ApplyStatusNotice session={session} />;
  }

  const { form } = applicationForm;
  const { canEdit, canSubmit } = session;
  /** 최종 제출 확인 모달에 표시할 포트폴리오 링크와 파일 이름입니다. 없으면 면제 여부나 `-`를 표시합니다. */
  const portfolioSummary = [
    form.portfolioUrl.trim(),
    ...form.uploadedFiles.map((file) => file.originalName),
  ].filter(Boolean);
  if (portfolioSummary.length === 0) {
    portfolioSummary.push(
      isPortfolioRequiredPart(partKeyToApplyPart[form.selectedPart])
        ? "신입생으로 포트폴리오 제출 면제 대상입니다."
        : "-",
    );
  }

  return (
    <section className="bg-background px-4 py-29 text-white lg:px-6 lg:py-36">
      <div className="mx-auto w-full max-w-290">
        <ApplyIntro />
        <CommonQuestionSection
          applicationForm={applicationForm}
          canEdit={canEdit}
        />
        <PartQuestionSection
          applicationForm={applicationForm}
          canEdit={canEdit}
        />
        <PortfolioSection
          applicationForm={applicationForm}
          portfolioFiles={portfolioFiles}
          canEdit={canEdit}
          isUploading={progress.running.upload}
          urlInputRef={portfolioUrlInputRef}
        />
        <ApplyActionSection
          progress={progress}
          isSubmitted={form.applicationStatus === "SUBMITTED"}
          canEdit={canEdit}
          canSubmit={canSubmit}
          onSaveDraft={actions.saveDraft}
          onUpdateSubmitted={actions.updateSubmitted}
          onSubmit={actions.requestSubmit}
        />
      </div>

      {progress.isSubmitConfirmOpen && (
        <SubmitConfirmDialog
          partLabel={partLabels[form.selectedPart]}
          portfolioSummary={portfolioSummary}
          isSubmitting={progress.running.submit}
          onCancel={actions.cancelSubmit}
          onConfirm={actions.confirmSubmit}
        />
      )}
    </section>
  );
}

/**
 * 지원서 작성 페이지입니다. 쿼리를 읽는 본문을 Suspense로 감싸 prerender 빌드 오류를 방지합니다.
 *
 * @returns 지원서 작성 페이지
 */
export default function ApplyPage() {
  return (
    <Suspense fallback={<ApplyLoadingNotice />}>
      <ApplyPageContent />
    </Suspense>
  );
}
