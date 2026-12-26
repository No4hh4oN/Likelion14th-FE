// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import QnaAnswersSection from "../components/QnaAnswersSection";
import {
  extractCommonSpaceQnaTextContent,
  getRenderableCommonSpaceQnaHtml,
  normalizeCommonSpaceQnaHtml,
} from "./html";

/** 정화 결과에 남을 수 있는 태그입니다. 구현의 허용 목록과 별도로 고정해 의도하지 않은 확대를 잡습니다. */
const SAFE_TAG_NAMES = [
  "BR",
  "DIV",
  "LI",
  "OL",
  "P",
  "S",
  "SPAN",
  "STRONG",
  "U",
  "UL",
];

/** 스크립트를 실행할 수 있거나, 정화 후 다시 해석될 때 태그로 되살아날 수 있는 입력입니다. */
const XSS_PAYLOADS = [
  "<p>본문</p><script>alert(1)</script>",
  "<scr<script>ipt>alert(1)</script>",
  "<img src=x onerror=alert(1)>",
  '<p onclick="alert(1)" id="a" class="b">본문</p>',
  '<a href="javascript:alert(1)">링크</a>',
  '<iframe src="javascript:alert(1)"></iframe>',
  "<svg onload=alert(1)><p>본문</p></svg>",
  "<style><img src=x onerror=alert(1)></style>",
  "<textarea><img src=x onerror=alert(1)></textarea>",
  '<noscript><p title="</noscript><img src=x onerror=alert(1)>"></noscript>',
  "<template><img src=x onerror=alert(1)></template>",
  '<math><mtext><table><mglyph><style><!--</style><img title="--&gt;&lt;img src=1 onerror=alert(1)&gt;">',
  "</body><script>alert(1)</script>",
];

/** 정화 결과를 화면처럼 요소의 innerHTML로 해석해 허용하지 않은 태그와 속성을 모두 찾습니다. */
function findUnsafeMarkup(html: string): string[] {
  const container = document.createElement("div");
  container.innerHTML = html;

  return Array.from(container.querySelectorAll("*")).flatMap((element) => [
    ...(SAFE_TAG_NAMES.includes(element.tagName) ? [] : [element.tagName]),
    ...element.getAttributeNames().filter((name) => name !== "style"),
  ]);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("normalizeCommonSpaceQnaHtml", () => {
  it.each(XSS_PAYLOADS)("실행 가능한 태그와 속성을 남기지 않는다: %s", (payload) => {
    expect(findUnsafeMarkup(normalizeCommonSpaceQnaHtml(payload))).toEqual([]);
    expect(findUnsafeMarkup(getRenderableCommonSpaceQnaHtml(payload))).toEqual([]);
  });

  it("허용하지 않은 태그는 제거하고 안의 글자는 유지한다", () => {
    expect(
      normalizeCommonSpaceQnaHtml('<p><a href="javascript:alert(1)">링크</a> <em>강조</em></p>'),
    ).toBe("<p>링크 강조</p>");
  });

  it("편집기가 만드는 문단, 목록, 줄바꿈 구조를 유지한다", () => {
    const html = "<div><p>가<br>나</p><ul><li><u>다</u></li></ul><ol><li>라</li></ol></div>";

    expect(normalizeCommonSpaceQnaHtml(html)).toBe(html);
  });

  it("구형 서식 태그를 표준 태그로 바꾼다", () => {
    expect(
      normalizeCommonSpaceQnaHtml(
        '<b>굵게</b><strike>취소</strike><font color="#FF0000">색상</font>',
      ),
    ).toBe('<strong>굵게</strong><s>취소</s><span style="color:#ff0000">색상</span>');
  });

  it("허용한 서식만 정규화해 유지하고 나머지 스타일은 제거한다", () => {
    expect(
      normalizeCommonSpaceQnaHtml(
        '<p style="text-align:center;color:rgb(255, 0, 16);font-weight:700;text-decoration:underline;position:fixed;background:url(https://example.com/a)">본문</p>',
      ),
    ).toBe(
      '<p style="text-align:center;color:#ff0010;font-weight:bold;text-decoration:underline">본문</p>',
    );
  });

  it("일반 텍스트의 특수문자를 이스케이프하고 문단과 줄바꿈을 만든다", () => {
    expect(normalizeCommonSpaceQnaHtml(" a < b & c\r\n둘째 줄\n\n\n다음 문단 ")).toBe(
      "<p>a &lt; b &amp; c<br>둘째 줄</p><p>다음 문단</p>",
    );
  });

  it("허용 서식이 있는 질문 본문은 화면에서도 서식을 유지한다", () => {
    const html =
      '<p><strong>굵게</strong> <u>밑줄</u> <span style="color:#ff0000">색상</span></p><ul><li>목록</li></ul>';

    expect(getRenderableCommonSpaceQnaHtml(html)).toBe(html);
  });

  it.each([
    "if (a < b)",
    "Map<String, Integer>",
    "a && b",
    "<script>alert(1)</script>",
    "&lt;",
    "a\u00a0 b",
  ])("편집기에 태그 없이 입력한 한 줄 %j를 입력한 글자 그대로 표시한다", (text) => {
    const editor = document.createElement("div");
    editor.textContent = text;
    const savedHtml = normalizeCommonSpaceQnaHtml(editor.innerHTML);
    const container = document.createElement("div");
    container.innerHTML = getRenderableCommonSpaceQnaHtml(savedHtml);

    expect(container.textContent).toBe(text);
    expect(findUnsafeMarkup(savedHtml)).toEqual([]);
  });

  it("공백만 있으면 빈 문자열을 반환한다", () => {
    expect(normalizeCommonSpaceQnaHtml(" \n ")).toBe("");
  });

  it.each(XSS_PAYLOADS)("DOMParser가 없는 서버에서도 안전하다: %s", (payload) => {
    vi.stubGlobal("DOMParser", undefined);
    const html = normalizeCommonSpaceQnaHtml(payload);
    vi.unstubAllGlobals();

    expect(findUnsafeMarkup(html)).toEqual([]);
  });

  it("DOMParser가 없을 때 이스케이프된 태그를 되살리지 않는다", () => {
    vi.stubGlobal("DOMParser", undefined);

    expect(normalizeCommonSpaceQnaHtml("<p>&lt;img src=x onerror=alert(1)&gt;</p>")).toBe(
      "<p>&lt;img src=x onerror=alert(1)&gt;</p>",
    );
  });
});

describe("extractCommonSpaceQnaTextContent", () => {
  it("태그를 제외한 입력 글자만 반환한다", () => {
    expect(extractCommonSpaceQnaTextContent("<p>질문&nbsp;<b>내용</b></p>")).toBe("질문 내용");
  });

  it.each(["", "&nbsp;", "<p><br></p>", "<div>&nbsp;</div>", '<img src="x">'])(
    "글자가 없는 본문 %j를 빈 입력으로 판정한다",
    (value) => {
      expect(extractCommonSpaceQnaTextContent(value)).toBe("");
    },
  );
});

describe("QnaAnswersSection 답변 본문", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  /** 답변 하나를 실제 답변 목록 컴포넌트로 그린 뒤 본문 요소를 반환합니다. */
  function renderAnswerBody(content: string) {
    act(() => {
      root.render(
        createElement(QnaAnswersSection, {
          qnaId: 1,
          answers: [
            {
              id: 1,
              authorName: "운영진",
              content,
              createdAt: "2026-01-01T00:00:00",
              updatedAt: "2026-01-01T00:00:00",
              attachments: [],
              images: [],
            },
          ],
        }),
      );
    });

    return container.querySelector("article .whitespace-pre-wrap");
  }

  it.each([
    "Map<String, Integer> scores = new HashMap<>();\nList<String> names;\n\n  if (a < b && c > d) {}",
    "<script>alert(1)</script>",
    "<div>첫 줄</div>\n<b>둘째 줄</b>",
    "<img src=x onerror=alert(1)>",
    "&lt;div&gt; &amp; &nbsp;",
  ])("답변 %j를 요소로 해석하지 않고 원문 그대로 표시한다", (content) => {
    const body = renderAnswerBody(content);

    expect(body?.textContent).toBe(content);
    expect(body?.childElementCount).toBe(0);
  });
});
