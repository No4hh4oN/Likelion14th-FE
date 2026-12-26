import { partLabels, type PartKey } from "../applicationForm";
import type { ApplicationForm } from "../hooks/useApplicationForm";
import { splitQuestionContent } from "../questionContent";
import QuestionCodeBlock from "./QuestionCodeBlock";
import SectionCard from "./SectionCard";

/** 지원 파트와 파트별 질문 섹션이 받는 props입니다. */
type PartQuestionSectionProps = {
  /** 선택한 파트, 파트별 질문과 답변을 담은 입력 상태 */
  applicationForm: ApplicationForm;
  /** 파트와 답변을 수정할 수 있는지 여부 */
  canEdit: boolean;
};

/** 파트별 마지막 질문에서 펼쳐 볼 수 있는 안내입니다. 안내가 없는 파트는 포함하지 않습니다. */
const partQuestionGuideTextMap: Partial<Record<PartKey, string>> = {
  "front-end": `이 문제는 정답을 맞히는 것이 목적이 아닙니다.
실제로 왜 이런 일이 발생할지 자유롭게 추측하고, 본인이 프론트엔드라면 어떤 방식으로 문제를 줄일지 논리를 설명해 주세요.
정확한 기술 용어를 몰라도 괜찮습니다.`,
  "back-end": `이 문제는 정답을 맞히는 것이 목적이 아닙니다.
실제로 왜 이런 일이 발생할지 자유롭게 추측하고, 본인이 백엔드라면 어떤 방식으로 문제를 줄일지 논리를 설명해 주세요.
정확한 기술 용어를 몰라도 괜찮습니다.`,
  "ai-ml": `이 문제는 정답을 맞히는 것이 목적이 아닙니다.
코드를 읽고 어떤 점이 아쉽거나 개선될 수 있을지 자유롭게 설명해 주세요.
반드시 하나의 정답이 있는 문제는 아니며, 왜 그렇게 생각했는지 본인의 논리를 함께 적어주시면 됩니다.
정확한 기술 용어를 몰라도 괜찮습니다.`,
};

/** 마지막 질문 안내가 받는 props입니다. */
type PartQuestionGuideProps = {
  /** 펼쳤을 때 표시할 안내 */
  text: string;
  /** 안내를 펼쳤는지 여부 */
  isOpen: boolean;
  /** 안내 버튼을 눌렀을 때 실행할 핸들러 */
  onToggle: () => void;
};

/**
 * 파트별 마지막 질문 옆의 안내 버튼과 말풍선입니다.
 *
 * @param props 안내 문구, 펼침 여부, 전환 핸들러
 * @returns 질문 문장 안에 표시하는 안내
 */
function PartQuestionGuide({ text, isOpen, onToggle }: PartQuestionGuideProps) {
  return (
    <span className="relative ml-1 inline-flex align-middle">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        aria-label="마지막 문항 안내 보기"
        className="flex ml-2 h-3 w-3 items-center justify-center rounded-full border border-main-1/60 bg-main-1 text-[14px] font-bold text-main-2 transition hover:bg-main-1/12 focus:outline-none focus:ring-2 focus:ring-main-1/60 lg:h-6 lg:w-6 lg:text-[18px]"
      >
        <span aria-hidden="true">i</span>
      </button>
      {isOpen && (
        <span
          role="note"
          className="absolute left-1/2 top-full z-10 mt-2 block w-[260px] -translate-x-1/2 rounded-[14px] border border-main-1/30 bg-[#101726] px-4 py-3 text-left text-[12px] font-medium leading-[1.6] text-gray-2 shadow-[0_12px_30px_rgba(0,0,0,0.3)] lg:w-[360px] lg:px-5 lg:py-4 lg:text-[15px]"
        >
          <span className="absolute -top-2 left-1/2 h-4 w-4 -translate-x-1/2 rotate-45 border-l border-t border-main-1/30 bg-[#101726]" />
          <span className="whitespace-pre-line">{text}</span>
        </span>
      )}
    </span>
  );
}

/**
 * 지원 파트를 고르는 버튼과 선택한 파트의 질문·답변 입력란입니다.
 *
 * @param props 입력 상태와 수정 가능 여부
 * @returns 지원 파트와 파트별 질문 섹션
 */
export default function PartQuestionSection({
  applicationForm: { form, updateForm, selectPart, changePartAnswer },
  canEdit,
}: PartQuestionSectionProps) {
  const { selectedPart, isPartGuideOpen } = form;
  /** 선택한 파트의 질문입니다. */
  const questions = form.partQuestions[selectedPart];
  /** 선택한 파트의 마지막 질문 안내입니다. 없으면 undefined입니다. */
  const guideText = partQuestionGuideTextMap[selectedPart];

  return (
    <div className="mt-[74px] lg:mt-[120px] space-y-[43px] lg:space-y-[83px]">
      <div className="space-y-[23px] text-center lg:space-y-[61px]">
        <h2 className="text-[22px] lg:text-[36px] font-bold">지원 파트</h2>
        <div className="mx-auto flex max-w-[260px] lg:max-w-290 flex-wrap items-center justify-center gap-[20px] lg:gap-[40px]">
          {(Object.keys(partLabels) as PartKey[]).map((part) => (
            <button
              key={part}
              type="button"
              onClick={() => selectPart(part)}
              disabled={!canEdit}
              className={`rounded-full px-[17px] py-[8px] lg:px-[57px] lg:py-[14px] text-[14px] font-bold lg:min-w-[130px] lg:text-[28px] ${
                part === selectedPart
                  ? "bg-main-1 text-white-1"
                  : "bg-white-1 text-gray-4 hover:bg-gray-2"
              } cursor-pointer disabled:cursor-not-allowed disabled:opacity-60`}
            >
              {partLabels[part]}
            </button>
          ))}
        </div>
      </div>

      <SectionCard>
        <h3 className="text-center text-[18px] font-bold lg:text-[32px]">
          파트별 질문
        </h3>
        <div className="mt-[37px] space-y-3 lg:mt-[65px] lg:space-y-5">
          {questions.map((question, index) => {
            const { questionText, codeSnippet } = splitQuestionContent(
              question.content,
            );
            /** 이 질문에 입력한 답변입니다. */
            const answer = form.partAnswers[selectedPart][index] ?? "";

            return (
              <div
                key={`${selectedPart}-${question.questionId}`}
                className="space-y-[10px] lg:space-y-[22px]"
              >
                <div className="relative">
                  <p className="whitespace-pre-line text-[16px] font-medium lg:text-[22px]">
                    Q. {questionText}
                    {guideText && index === questions.length - 1 && (
                      <PartQuestionGuide
                        text={guideText}
                        isOpen={isPartGuideOpen}
                        onToggle={() =>
                          updateForm((prev) => ({
                            isPartGuideOpen: !prev.isPartGuideOpen,
                          }))
                        }
                      />
                    )}
                  </p>
                </div>
                {codeSnippet && <QuestionCodeBlock codeSnippet={codeSnippet} />}
                <div>
                  <textarea
                    value={answer}
                    onChange={(event) =>
                      changePartAnswer(index, event.target.value)
                    }
                    disabled={!canEdit}
                    maxLength={500}
                    rows={5}
                    placeholder="답변을 자유롭게 작성해 주세요. (최대 500자)"
                    className="w-full resize-none rounded-[10px] border border-gray-6 bg-gray-6 px-3 py-2.5 lg:px-[25px] lg:py-[21px] text-[14px] lg:text-[18px] text-white placeholder:text-gray-5 focus:border-main-1 focus:outline-none"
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
    </div>
  );
}
