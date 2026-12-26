import type { ApplicationForm } from "../hooks/useApplicationForm";
import { splitQuestionContent } from "../questionContent";
import QuestionCodeBlock from "./QuestionCodeBlock";
import SectionCard from "./SectionCard";

/** 공통 질문 섹션이 받는 props입니다. */
type CommonQuestionSectionProps = {
  /** 공통 질문과 답변을 담은 입력 상태 */
  applicationForm: ApplicationForm;
  /** 답변을 수정할 수 있는지 여부 */
  canEdit: boolean;
};

/**
 * 모든 파트가 답하는 공통 질문과 답변 입력란입니다.
 *
 * @param props 입력 상태와 수정 가능 여부
 * @returns 공통 질문 섹션
 */
export default function CommonQuestionSection({
  applicationForm: { form, changeCommonAnswer },
  canEdit,
}: CommonQuestionSectionProps) {
  return (
    <SectionCard spacingClass="lg:mt-[65px]">
      <h2 className="text-center text-[18px] font-bold lg:text-[32px]">
        공통 질문
      </h2>
      <div className="mt-[37px] space-y-[16px] lg:mt-[65px] lg:space-y-[12px]">
        {form.commonQuestions.map((question, index) => {
          const { questionText, codeSnippet } = splitQuestionContent(
            question.content,
          );
          /** 이 질문에 입력한 답변입니다. */
          const answer = form.commonAnswers[index] ?? "";

          return (
            <div
              key={question.questionId}
              className="space-y-[10px] lg:space-y-[22px]"
            >
              <p className="whitespace-pre-line text-[16px] font-medium lg:text-[22px]">
                Q. {questionText}
              </p>
              {codeSnippet && <QuestionCodeBlock codeSnippet={codeSnippet} />}
              <div>
                <textarea
                  value={answer}
                  onChange={(event) =>
                    changeCommonAnswer(index, event.target.value)
                  }
                  disabled={!canEdit}
                  maxLength={500}
                  rows={5}
                  placeholder="답변을 자유롭게 작성해 주세요. (최대 500자)"
                  className="w-full resize-none rounded-[10px] bg-gray-6 border border-gray-6 font-medium px-2.75 py-2.5 lg:px-6 lg:py-5 text-[14px] lg:text-[18px] placeholder:text-gray-5 focus:border-main-1 focus:outline-none"
                />
                <p className="text-right text-[10px] text-gray-4 lg:text-[12px]">
                  {answer.length}/500
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </SectionCard>
  );
}
