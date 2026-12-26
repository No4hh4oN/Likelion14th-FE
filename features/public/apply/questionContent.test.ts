import { describe, expect, it } from "vitest";

import { splitQuestionContent } from "./questionContent";

describe("splitQuestionContent", () => {
  it.each([
    ["코드가 없는 질문", " 질문\n둘째 줄 ", "질문\n둘째 줄", null],
    ["문자 그대로 온 줄바꿈", "질문\\n\\nlet a;", "질문", "let a;"],
    ["CRLF 줄바꿈", "질문\r\n\r\nlet a;\r\nlet b;", "질문", "let a;\nlet b;"],
    ["언어를 지정한 코드 펜스", "질문\n\n```c++\n  a\n\nb\n```", "질문", "  a\n\nb"],
    ["단일 백틱", "질문\n\n` a `", "질문", "a"],
    ["내용이 없는 백틱", "질문\n\n``", "질문", null],
  ])("%s을 질문과 코드로 나눈다", (_name, content, questionText, codeSnippet) => {
    expect(splitQuestionContent(content)).toEqual({ questionText, codeSnippet });
  });
});
