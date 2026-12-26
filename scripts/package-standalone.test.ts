import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { inflateRawSync } from "node:zlib";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  collectArchiveFiles,
  crc32,
  isEnvFilePath,
  packageStandalone,
  readZipEntryNames,
  verifyArchive,
  writeZip,
} from "./package-standalone.mjs";

let rootDir: string;

/** 임시 저장소에 상위 폴더까지 만들어 테스트 파일을 기록합니다. */
function writeFixture(relativePath: string, content = relativePath) {
  const filePath = path.join(rootDir, relativePath);
  mkdirSync(path.dirname(filePath), { recursive: true });
  writeFileSync(filePath, content);
  return filePath;
}

beforeEach(() => {
  rootDir = mkdtempSync(path.join(tmpdir(), "package-standalone-"));
});

afterEach(() => {
  rmSync(rootDir, { recursive: true, force: true });
});

describe("isEnvFilePath", () => {
  it.each([
    ".env",
    ".env.local",
    ".env.production",
    ".env.example",
    ".ENV.Production",
    "nested/.env.development",
    "nested\\.env",
    ".env.d/secret.txt",
  ])("%s를 차단한다", (name) => {
    expect(isEnvFilePath(name)).toBe(true);
  });

  it.each(["server.js", "env.js", "lib/env/index.js", "node_modules/@next/env/index.js", "a.env", "public/.well-known/x"])(
    "%s는 허용한다",
    (name) => {
      expect(isEnvFilePath(name)).toBe(false);
    },
  );
});

describe("writeZip", () => {
  it("표준 CRC-32 값을 계산한다", () => {
    expect(crc32(Buffer.from("123456789"))).toBe(0xcbf43926);
  });

  it("한글 이름과 내용을 / 경로로 기록한다", () => {
    const content = "안녕하세요 ".repeat(100);
    const sourcePath = writeFixture("source.txt", content);
    const zipPath = path.join(rootDir, "result.zip");
    const name = "public/폴더/파일.txt";
    writeZip(zipPath, [{ name, sourcePath }]);

    const zip = readFileSync(zipPath);
    const bodyStart = 30 + zip.readUInt16LE(26);
    const body = zip.subarray(bodyStart, bodyStart + zip.readUInt32LE(18));

    expect(readZipEntryNames(zipPath)).toEqual([name]);
    expect(inflateRawSync(body).toString("utf8")).toBe(content);
  });
});

describe("collectArchiveFiles", () => {
  it("폴더 링크는 내용으로 수집하고 순환 링크는 거부한다", () => {
    writeFixture("real/index.js");
    symlinkSync(path.join(rootDir, "real"), path.join(rootDir, "linked"), "junction");
    expect(collectArchiveFiles(rootDir).files.map(({ name }) => name)).toEqual(["linked/index.js", "real/index.js"]);

    symlinkSync(rootDir, path.join(rootDir, "real", "loop"), "junction");
    expect(() => collectArchiveFiles(rootDir)).toThrow("순환 링크");
  });
});

describe("verifyArchive", () => {
  it("환경 파일이 섞인 ZIP은 삭제하고 실패한다", () => {
    const sourcePath = writeFixture("secret.txt");
    const zipPath = path.join(rootDir, "bad.zip");
    writeZip(zipPath, [
      { name: "server.js", sourcePath },
      { name: "nested/.env.production", sourcePath },
    ]);

    expect(() => verifyArchive(zipPath)).toThrow("nested/.env.production");
    expect(existsSync(zipPath)).toBe(false);
  });

  it("서버 진입점이 없거나 손상된 ZIP도 삭제하고 실패한다", () => {
    const zipPath = path.join(rootDir, "bad.zip");
    writeZip(zipPath, [{ name: "README.md", sourcePath: writeFixture("README.md") }]);
    expect(() => verifyArchive(zipPath)).toThrow("server.js");
    expect(existsSync(zipPath)).toBe(false);

    writeFileSync(zipPath, "ZIP이 아닌 내용입니다. 끝 레코드가 없습니다.");
    expect(() => verifyArchive(zipPath)).toThrow("ZIP 끝 레코드");
    expect(existsSync(zipPath)).toBe(false);
  });
});

describe("packageStandalone", () => {
  it("모든 위치의 .env*를 빼고 정적 파일과 안내 문서를 함께 압축한다", () => {
    for (const name of [
      ".next/standalone/server.js",
      ".next/standalone/.env",
      ".next/standalone/.env.production",
      ".next/standalone/nested/.env.local",
      ".next/static/chunks/app.js",
      "public/logo.svg",
      "public/.env.development",
      "DEPLOYMENT.md",
    ]) {
      writeFixture(name);
    }

    const { zipPath, excluded } = packageStandalone(rootDir);

    expect(readZipEntryNames(zipPath).sort()).toEqual([
      ".next/static/chunks/app.js",
      "README.md",
      "public/logo.svg",
      "server.js",
    ]);
    expect(excluded).toEqual([".env", ".env.production", "nested/.env.local"]);
    expect(existsSync(path.join(rootDir, ".next/standalone/.env.production"))).toBe(true);
  });

  it("빌드 결과가 없으면 이전 ZIP을 남기지 않고 실패한다", () => {
    const oldZip = writeFixture("release/frontend-standalone.zip");

    expect(() => packageStandalone(rootDir)).toThrow("npm run build");
    expect(existsSync(oldZip)).toBe(false);
  });
});
