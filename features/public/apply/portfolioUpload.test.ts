import { describe, expect, it, vi } from "vitest";

import {
  createPortfolioUploadTargets,
  uploadPortfolioTargets,
} from "./portfolioUpload";

/** 같은 이름의 파일도 서로 다른 업로드 대상인지 확인하기 위한 PDF입니다. */
const createPdf = (name: string) => new File(["x"], name);

describe("uploadPortfolioTargets", () => {
  it("한 파일이 실패해도 앞에서 성공한 결과를 유지하고 나머지를 계속 업로드한다", async () => {
    const [first, second, third] = createPortfolioUploadTargets([
      createPdf("a.pdf"),
      createPdf("b.pdf"),
      createPdf("c.pdf"),
    ]);
    const failure = new Error("failed");
    const events: string[] = [];

    const count = await uploadPortfolioTargets([first, second, third], {
      upload: async (file) => {
        events.push(`upload ${file.name}`);
        if (file === second.file) {
          throw failure;
        }
        return file.name;
      },
      isCurrent: () => true,
      onUploaded: ({ id }, name) => {
        events.push(`uploaded ${id === first.id ? "first" : "third"} ${name}`);
      },
      onFailed: (target, error) => {
        expect(target).toBe(second);
        expect(error).toBe(failure);
        events.push("failed b.pdf");
      },
    });

    expect(count).toBe(2);
    // 성공한 파일은 다음 파일의 업로드를 시작하기 전에 이미 반영되어야 합니다.
    expect(events).toEqual([
      "upload a.pdf",
      "uploaded first a.pdf",
      "upload b.pdf",
      "failed b.pdf",
      "upload c.pdf",
      "uploaded third c.pdf",
    ]);
  });

  it.each([
    ["성공", async () => 1],
    ["실패", async () => Promise.reject(new Error("failed"))],
  ])("계정이나 화면이 바뀌면 늦은 %s 결과를 버리고 남은 파일을 보내지 않는다", async (_, respond) => {
    let isCurrent = true;
    const onUploaded = vi.fn();
    const onFailed = vi.fn();
    const upload = vi.fn(() => {
      isCurrent = false;
      return respond();
    });

    const count = await uploadPortfolioTargets(
      createPortfolioUploadTargets([createPdf("a.pdf"), createPdf("b.pdf")]),
      { upload, isCurrent: () => isCurrent, onUploaded, onFailed },
    );

    expect(count).toBeNull();
    expect(upload).toHaveBeenCalledOnce();
    expect(onUploaded).not.toHaveBeenCalled();
    expect(onFailed).not.toHaveBeenCalled();
  });
});

describe("createPortfolioUploadTargets", () => {
  it("같은 파일을 다시 선택해도 다른 ID를 붙인다", () => {
    const file = createPdf("a.pdf");
    const ids = [
      ...createPortfolioUploadTargets([file, file]),
      ...createPortfolioUploadTargets([file]),
    ].map(({ id }) => id);

    expect(new Set(ids).size).toBe(3);
  });
});
