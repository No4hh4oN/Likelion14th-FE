/**
 * 질문에 포함된 코드에서 코드 펜스나 백틱 래핑을 제거합니다.
 *
 * @param snippet 질문 본문에서 분리한 코드 원문
 * @returns 화면에 표시할 코드
 */
const stripCodeFence = (snippet: string) => {
  /** 앞뒤 공백을 제거한 코드 원문입니다. */
  const trimmed = snippet.trim();
  /** 여러 줄 코드 펜스로 감싼 경우의 정규식 결과입니다. */
  const fenced = trimmed.match(/^```(?:[\w+-]+)?\n([\s\S]*?)\n?```$/);

  if (fenced) {
    return fenced[1].trimEnd();
  }

  // 백엔드가 "질문\n\n`코드`" 형태로 보내는 단일 백틱 래핑 처리
  if (trimmed.startsWith("`") && trimmed.endsWith("`") && trimmed.length >= 2) {
    return trimmed.slice(1, -1).trim();
  }

  return trimmed;
};

/**
 * 질문 본문에서 질문 텍스트와 코드 블록을 분리합니다.
 * 백엔드는 "질문 텍스트\n\n코드" 형태로 내려주며, 줄바꿈이 `\n` 문자 그대로 올 수도 있습니다.
 *
 * @param content 질문 원문
 * @returns 질문 텍스트와 코드 스니펫. 코드가 없으면 codeSnippet은 null
 */
export const splitQuestionContent = (content: string) => {
  /** 줄바꿈 표기를 통일한 질문 원문입니다. */
  const normalized = content
    .replace(/\\n/g, "\n")
    .replace(/\r\n/g, "\n")
    .trim();
  /** 질문과 코드를 나누는 첫 빈 줄의 위치입니다. */
  const separatorIndex = normalized.indexOf("\n\n");

  if (separatorIndex === -1) {
    return {
      questionText: normalized,
      codeSnippet: null,
    };
  }

  /** 첫 빈 줄 앞의 질문 텍스트입니다. */
  const questionText = normalized.slice(0, separatorIndex).trim();
  /** 첫 빈 줄 뒤에서 래핑을 제거한 코드입니다. */
  const codeSnippet = stripCodeFence(normalized.slice(separatorIndex + 2));

  return {
    questionText: questionText || normalized,
    codeSnippet: codeSnippet || null,
  };
};
