import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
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
  tracePath,
  verifyArchive,
  writeZip,
} from "./package-standalone.mjs";

/** 테스트마다 새로 만들고 끝나면 삭제하는 임시 저장소 루트입니다. */
let rootDir: string;

/**
 * 임시 저장소에 상위 폴더까지 만들어 테스트 파일을 기록합니다.
 *
 * @param relativePath 임시 저장소 루트 기준 파일 경로
 * @param content 파일 내용. 생략하면 경로를 그대로 기록해 파일을 구분할 수 있게 합니다.
 * @returns 기록한 파일의 절대 경로
 */
function writeFixture(relativePath: string, content = relativePath) {
  const filePath = path.join(rootDir, relativePath);
  mkdirSync(path.dirname(filePath), { recursive: true });
  writeFileSync(filePath, content);
  return filePath;
}

/**
 * 임시 저장소 안에 폴더 링크를 만듭니다. Windows에서는 관리자 권한이 필요 없는 정션을 사용합니다.
 *
 * @param linkPath 임시 저장소 루트 기준 링크 경로
 * @param targetPath 임시 저장소 루트 기준 대상 폴더 경로
 */
function linkFixture(linkPath: string, targetPath: string) {
  symlinkSync(path.join(rootDir, targetPath), path.join(rootDir, linkPath), "junction");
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

describe("tracePath", () => {
  it("링크를 40번까지 따라가고 그보다 많으면 중단한다", () => {
    writeFixture("data/item.txt");
    linkFixture("link-1", "data");
    for (let hop = 2; hop <= 41; hop += 1) {
      linkFixture(`link-${hop}`, `link-${hop - 1}`);
    }
    // 임시 폴더 자체가 링크인 OS에서도 횟수가 달라지지 않도록 실제 경로에서 시작합니다.
    const realRoot = realpathSync.native(rootDir);

    expect(tracePath(path.join(realRoot, "link-40"))).toContain(path.join(realRoot, "data"));
    expect(() => tracePath(path.join(realRoot, "link-41"))).toThrow("40번 넘게");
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

  it("링크 대상의 상위 폴더가 .env*이면 링크 이름과 관계없이 제외한다", () => {
    writeFixture(".env.folder/sub/item.txt");
    writeFixture("standalone/server.js");
    symlinkSync(path.join(rootDir, ".env.folder", "sub"), path.join(rootDir, "standalone", "linked"), "junction");

    const { files, excluded } = collectArchiveFiles(path.join(rootDir, "standalone"));

    expect(files.map(({ name }) => name)).toEqual(["server.js"]);
    expect(excluded).toEqual(["linked"]);
  });

  it("다른 이름의 폴더로 이어지는 .env* 링크를 거쳐도 제외한다", () => {
    writeFixture("secrets/sub/item.txt");
    writeFixture("standalone/server.js");
    symlinkSync(path.join(rootDir, "secrets"), path.join(rootDir, ".env.alias"), "junction");
    symlinkSync(path.join(rootDir, ".env.alias"), path.join(rootDir, "standalone", "direct"), "junction");
    symlinkSync(path.join(rootDir, ".env.alias", "sub"), path.join(rootDir, "standalone", "nested"), "junction");

    const { files, excluded } = collectArchiveFiles(path.join(rootDir, "standalone"));

    expect(files.map(({ name }) => name)).toEqual(["server.js"]);
    expect(excluded).toEqual(["direct", "nested"]);
  });

  it("링크 대상의 상위 폴더가 .env* 링크를 거치는 다중 홉도 제외하고 정상 다중 홉은 수집한다", () => {
    writeFixture("outside/data/sub/item.txt");
    writeFixture("standalone/server.js");
    linkFixture("outside/.ENV.alias", "outside/data");
    linkFixture("outside/middle", "outside/.ENV.alias");
    linkFixture("standalone/linked", "outside/middle/sub");
    linkFixture("outside/safe", "outside/data");
    linkFixture("outside/safe-middle", "outside/safe");
    linkFixture("standalone/normal", "outside/safe-middle/sub");

    const { files, excluded } = collectArchiveFiles(path.join(rootDir, "standalone"));

    expect(files.map(({ name }) => name)).toEqual(["normal/item.txt", "server.js"]);
    expect(excluded).toEqual(["linked"]);
  });

  it("저장소 자체가 .env* 링크를 거쳐 열려 있어도 정상 파일과 링크는 수집한다", () => {
    writeFixture("real/repo/standalone/server.js");
    writeFixture("real/repo/packages/lib/index.js");
    linkFixture(".env-workspace", "real");
    linkFixture("opened", ".env-workspace/repo");
    linkFixture("real/repo/standalone/lib", "opened/packages/lib");

    const { files, excluded } = collectArchiveFiles(path.join(rootDir, "opened", "standalone"));

    expect(files.map(({ name }) => name)).toEqual(["lib/index.js", "server.js"]);
    expect(excluded).toEqual([]);
  });

  // Windows에서는 상대 심볼릭 링크 생성에 별도 권한이 필요해 권한이 있을 때만 검사합니다.
  it("링크된 폴더 안의 상대 링크를 실제 위치 기준으로 해석한다", ({ skip }) => {
    writeFixture("packages/shared.txt");
    writeFixture("packages/.env.local");
    writeFixture("packages/lib/index.js");
    writeFixture("standalone/server.js");
    try {
      symlinkSync("../shared.txt", path.join(rootDir, "packages", "lib", "shared.txt"), "file");
      symlinkSync("../.env.local", path.join(rootDir, "packages", "lib", "config.txt"), "file");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EPERM") skip("심볼릭 링크 생성 권한이 없습니다.");
      throw error;
    }
    symlinkSync(path.join(rootDir, "packages", "lib"), path.join(rootDir, "standalone", "linked"), "junction");

    const { files, excluded } = collectArchiveFiles(path.join(rootDir, "standalone"));

    expect(files.map(({ name }) => name)).toEqual(["linked/index.js", "linked/shared.txt", "server.js"]);
    expect(excluded).toEqual(["linked/config.txt"]);
  });

  it("저장소의 상위 폴더 이름이 .env로 시작해도 정상 파일과 링크는 수집한다", () => {
    writeFixture(".env-workspace/repo/standalone/server.js");
    writeFixture(".env-workspace/repo/packages/lib/index.js");
    const standaloneDir = path.join(rootDir, ".env-workspace", "repo", "standalone");
    symlinkSync(path.join(rootDir, ".env-workspace", "repo", "packages", "lib"), path.join(standaloneDir, "lib"), "junction");

    const { files, excluded } = collectArchiveFiles(standaloneDir);

    expect(files.map(({ name }) => name)).toEqual(["lib/index.js", "server.js"]);
    expect(excluded).toEqual([]);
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

  it("public과 standalone의 링크가 .env* 하위 폴더를 가리키면 ZIP에 넣지 않는다", () => {
    writeFixture(".next/standalone/server.js");
    writeFixture(".next/static/app.js");
    writeFixture("public/logo.svg");
    const secretPath = writeFixture(".env.folder/sub/item.txt");
    symlinkSync(path.dirname(secretPath), path.join(rootDir, "public", "linked"), "junction");
    symlinkSync(path.dirname(secretPath), path.join(rootDir, ".next", "standalone", "linked"), "junction");

    const { zipPath, excluded } = packageStandalone(rootDir);

    expect(readZipEntryNames(zipPath).sort()).toEqual([".next/static/app.js", "public/logo.svg", "server.js"]);
    expect(excluded).toContain("linked");
    expect(existsSync(secretPath)).toBe(true);
  });

  it("public과 static의 다중 홉 .env* 링크를 복사하지 않는다", () => {
    writeFixture(".next/standalone/server.js");
    writeFixture(".next/static/app.js");
    writeFixture("public/logo.svg");
    writeFixture("outside/data/sub/item.txt");
    linkFixture("outside/.ENV.alias", "outside/data");
    linkFixture("outside/middle", "outside/.ENV.alias");
    linkFixture("public/linked", "outside/middle/sub");
    linkFixture(".next/static/linked", "outside/middle/sub");

    const { zipPath } = packageStandalone(rootDir);

    expect(readZipEntryNames(zipPath).sort()).toEqual([".next/static/app.js", "public/logo.svg", "server.js"]);
    expect(existsSync(path.join(rootDir, ".next/standalone/public/linked"))).toBe(false);
    expect(existsSync(path.join(rootDir, ".next/standalone/.next/static/linked"))).toBe(false);
  });

  it("빌드 결과가 없으면 이전 ZIP을 남기지 않고 실패한다", () => {
    const oldZip = writeFixture("release/frontend-standalone.zip");

    expect(() => packageStandalone(rootDir)).toThrow("npm run build");
    expect(existsSync(oldZip)).toBe(false);
  });
});
