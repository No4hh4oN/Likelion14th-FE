import type { ReactNode } from "react";

/** 질문 코드 블록이 받는 props입니다. */
type QuestionCodeBlockProps = {
  /** 질문 본문에서 분리한 코드 */
  codeSnippet: string;
};

/** 파이썬 키워드 토큰 집합입니다. */
const pythonKeywords = new Set([
  "class",
  "def",
  "return",
  "for",
  "in",
  "while",
  "if",
  "else",
  "break",
]);

/** 파이썬 내장 함수 토큰 집합입니다. */
const pythonBuiltins = new Set(["len", "print"]);

/** 파이썬 코드 하이라이트 대상 토큰 정규식입니다. */
const pythonHighlightPattern =
  /(\bclass\b|\bdef\b|\breturn\b|\bfor\b|\bin\b|\bwhile\b|\bif\b|\belse\b|\bbreak\b|\bTrue\b|\blen\b|\bprint\b|'[^']*'|"[^"]*"|\d+)/g;

/**
 * 코드 스니펫이 파이썬 코드인지 단순 판별합니다.
 *
 * @param codeSnippet 코드 문자열
 * @returns 파이썬 코드 여부
 */
const isLikelyPythonCode = (codeSnippet: string) =>
  /\b(class|def|return|for|while|if|else|break|print|len|True)\b/.test(
    codeSnippet,
  );

/**
 * 토큰 종류에 따라 코드 색상 클래스를 반환합니다.
 *
 * @param token 하이라이트할 코드 토큰
 * @returns 토큰에 대응하는 Tailwind 색상 클래스. 강조하지 않는 일반 코드이면 null
 */
const getPythonTokenClass = (token: string) => {
  if (pythonKeywords.has(token)) return "text-[#C792EA]";
  if (pythonBuiltins.has(token)) return "text-[#82AAFF]";
  if (token === "True") return "text-[#FFCB6B]";
  if (/^['"]/.test(token)) return "text-[#C3E88D]";
  if (/^\d+$/.test(token)) return "text-[#F78C6C]";
  return null;
};

/**
 * 파이썬 코드 한 줄을 토큰 단위로 분해해 하이라이트 노드로 변환합니다.
 *
 * @param line 렌더링할 코드 한 줄
 * @returns 하이라이트가 적용된 React 노드 배열
 */
const renderPythonLine = (line: string): ReactNode =>
  line.split(pythonHighlightPattern).map((part, index) =>
    part ? (
      <span
        key={`${part}-${index}`}
        className={getPythonTokenClass(part) ?? undefined}
      >
        {part}
      </span>
    ) : null,
  );

/**
 * 질문에 포함된 코드를 줄 번호와 함께 표시합니다. 파이썬으로 보이는 코드만 강조합니다.
 *
 * @param props 표시할 코드
 * @returns 코드 블록
 */
export default function QuestionCodeBlock({ codeSnippet }: QuestionCodeBlockProps) {
  /** 파이썬 강조와 언어 표시를 적용할지 여부입니다. */
  const isPython = isLikelyPythonCode(codeSnippet);

  return (
    <div className="overflow-hidden rounded-[12px] border border-[#2E3E66] bg-[#0E1424] shadow-[0_10px_30px_rgba(8,12,24,0.4)]">
      <div className="flex items-center justify-between border-b border-[#2E3E66] bg-[#151E32] px-3 py-2 lg:px-4">
        <div className="flex items-center gap-2">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#FF5F56]" />
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#FFBD2E]" />
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#27C93F]" />
          <span className="ml-1 text-[11px] font-medium text-[#AEB9D6] lg:text-[12px]">
            QuestionCode
          </span>
        </div>
        <span className="rounded-full border border-[#325CA8] bg-[#11274A] px-2.5 py-0.5 text-[10px] font-semibold tracking-[0.08em] text-[#8BC1FF] lg:text-[11px]">
          {isPython ? "PYTHON" : "CODE"}
        </span>
      </div>
      <div className="overflow-x-auto p-3 lg:p-4">
        <pre className="min-w-[640px] text-[11px] leading-[1.65] text-[#DCE6FF] lg:text-[13px] lg:leading-[1.75]">
          {codeSnippet.split("\n").map((line, lineIndex) => (
            <div key={lineIndex} className="grid grid-cols-[26px_1fr] gap-3">
              <span className="select-none text-right text-[#62709A]">
                {lineIndex + 1}
              </span>
              <code>
                {line.length > 0
                  ? isPython
                    ? renderPythonLine(line)
                    : line
                  : " "}
              </code>
            </div>
          ))}
        </pre>
      </div>
    </div>
  );
}
