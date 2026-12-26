import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  API_BASE_URL_KEY,
  findBuildEnvProblems,
  isSupportedNodeVersion,
  MINIMUM_NODE_VERSION,
} from "./check-build-env.mjs";

describe("isSupportedNodeVersion", () => {
  it.each([
    ["v20.9.0", true],
    ["v20.10.0", true],
    ["v22.0.0", true],
    ["v26.14.0", true],
    ["v20.8.1", false],
    ["v18.20.4", false],
    ["v9.99.99", false],
  ])("%s → %s", (version, expected) => {
    expect(isSupportedNodeVersion(version)).toBe(expected);
  });
});

describe("findBuildEnvProblems", () => {
  it("버전과 API 기본 경로가 유효하면 문제가 없다", () => {
    expect(findBuildEnvProblems({ nodeVersion: "v22.0.0", env: { [API_BASE_URL_KEY]: "/api" } })).toEqual([]);
  });

  it.each([undefined, "", "   ", "\t\n"])("API 기본 경로 %j를 누락으로 보고 설정 예시를 안내한다", (value) => {
    const problems = findBuildEnvProblems({ nodeVersion: "v22.0.0", env: { [API_BASE_URL_KEY]: value } });

    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(`${API_BASE_URL_KEY}=/api`);
  });

  it("버전과 환경변수 문제를 한 번에 보고한다", () => {
    const problems = findBuildEnvProblems({ nodeVersion: "v18.0.0", env: {} });

    expect(problems).toHaveLength(2);
    expect(problems[0]).toContain("v18.0.0");
  });
});

describe("패키지 메타데이터", () => {
  /**
   * 저장소 루트의 JSON 파일을 읽어 실제 배포 메타데이터를 검사할 수 있게 합니다.
   *
   * @param name 저장소 루트 기준 JSON 파일명
   * @returns 파싱한 JSON 내용
   */
  const readJson = (name: string) => JSON.parse(readFileSync(new URL(`../${name}`, import.meta.url), "utf8"));

  it("engines.node와 사전 검사의 최소 버전이 같고 잠금 파일과 일치한다", () => {
    const manifest = readJson("package.json");
    const lock = readJson("package-lock.json");

    expect(manifest.engines.node).toBe(`>=${MINIMUM_NODE_VERSION}`);
    expect(lock.packages[""].engines).toEqual(manifest.engines);
    expect([lock.name, lock.packages[""].name]).toEqual([manifest.name, manifest.name]);
  });
});
