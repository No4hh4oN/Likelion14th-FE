import {
  closeSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
  statSync,
  writeSync,
} from "node:fs";
import path from "node:path";
import { deflateRawSync } from "node:zlib";

import { assertBuildEnv, isDirectRun, REPO_ROOT } from "./check-build-env.mjs";

/**
 * ZIP에 넣을 파일 한 개입니다.
 * @typedef {{ name: string, sourcePath: string }} ArchiveFile `name`은 `/`로 구분한 ZIP 내부 경로, `sourcePath`는 실제 파일 경로
 */

/** 압축을 푼 서버가 기동하려면 ZIP 루트에 반드시 있어야 하는 진입점입니다. */
const SERVER_ENTRY = "server.js";

/** ZIP64 확장 없이 표현할 수 있는 최대 엔트리 수입니다. */
const MAX_ZIP_ENTRIES = 0xffff;

/** ZIP64 확장 없이 표현할 수 있는 최대 바이트 크기와 위치입니다. */
const MAX_ZIP_BYTES = 0xffffffff;

/** ZIP의 UTF-8 파일명 플래그입니다. 한글 파일명이 OS와 관계없이 보존되게 합니다. */
const UTF8_NAME_FLAG = 0x0800;

/** CRC-32 계산표입니다. `zlib.crc32`가 최소 지원 버전인 Node 20.9에 없어 직접 계산합니다. */
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) {
    value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  }
  return value;
});

/**
 * ZIP 엔트리 무결성 검사에 쓰는 CRC-32 값을 계산합니다.
 *
 * @param {Uint8Array} data 압축 전 파일 내용
 * @returns {number} 부호 없는 32비트 CRC 값
 */
export function crc32(data) {
  let crc = 0xffffffff;
  for (let index = 0; index < data.length; index += 1) {
    crc = CRC_TABLE[(crc ^ data[index]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * 경로의 파일명 또는 상위 폴더명이 `.env`로 시작하는지 확인합니다.
 * 시크릿 유출 방지가 목적이라 `.env.example`과 대소문자 변형까지 예외 없이 차단합니다.
 *
 * @param {string} filePath `/` 또는 `\`로 구분한 경로
 * @returns {boolean} 배포 ZIP에 들어가면 안 되는 환경 파일 경로이면 true
 */
export function isEnvFilePath(filePath) {
  return filePath.split(/[\\/]/).some((segment) => /^\.env/i.test(segment));
}

/**
 * 파일의 논리 경로, 실제 경로, 그 사이에 거치는 링크 경로 중 하나라도 `.env*`를 지나는지 확인합니다.
 * ZIP에는 링크 이름만 남아 완성된 뒤에는 원본을 알 수 없으므로, 복사와 수집 단계에서 이 검사로 막아야 합니다.
 * 모든 경로는 기준 폴더에 대한 상대 경로로 판정해, 저장소의 상위 폴더 이름 때문에 정상 파일이 제외되지 않게 합니다.
 *
 * @param {string} rootDir 판정 기준이 되는 폴더
 * @param {string} sourcePath 검사할 파일, 폴더 또는 링크의 경로
 * @returns {boolean} 환경 파일이거나 환경 파일·폴더로 이어지면 true
 * @throws {Error} 대상이 없는 링크이거나 링크가 순환하면 던집니다.
 */
export function leadsToEnvFile(rootDir, sourcePath) {
  const realRoot = realpathSync.native(rootDir);
  const realPath = realpathSync.native(sourcePath);

  if (isEnvFilePath(path.relative(realRoot, realPath))) {
    return true;
  }

  // 링크에 적힌 경로는 논리 경로와 실제 경로 중 어느 쪽 표기인지 알 수 없어 두 기준으로 모두 판정합니다.
  let currentPath = path.resolve(sourcePath);

  while (true) {
    const visitedPath = currentPath;

    if ([rootDir, realRoot].every((base) => isEnvFilePath(path.relative(base, visitedPath)))) {
      return true;
    }
    if (!lstatSync(currentPath).isSymbolicLink()) {
      return false;
    }

    // 상대 링크는 링크가 실제로 놓인 폴더를 기준으로 해석해야 링크된 폴더 안에서도 올바른 대상을 찾습니다.
    currentPath = path.resolve(realpathSync.native(path.dirname(currentPath)), readlinkSync(currentPath));
  }
}

/**
 * 폴더의 모든 파일을 ZIP 엔트리로 수집하면서 `.env*`를 제외합니다.
 * 심볼릭 링크와 정션은 압축 해제 환경에서 깨지지 않도록 실제 파일 내용으로 수집하되, `.env*`로 이어지면 제외합니다.
 *
 * @param {string} rootDir ZIP 루트가 될 폴더
 * @returns {{ files: ArchiveFile[], excluded: string[] }} 압축할 파일과 제외한 환경 파일의 ZIP 내부 경로
 */
export function collectArchiveFiles(rootDir) {
  /** @type {ArchiveFile[]} */
  const files = [];
  /** @type {string[]} */
  const excluded = [];

  /**
   * 폴더를 재귀적으로 탐색해 `files`와 `excluded`에 결과를 추가합니다.
   *
   * @param {string} directory 현재 탐색할 폴더
   * @param {string} prefix ZIP 내부의 상위 경로
   * @param {string[]} ancestors 순환 링크를 감지하기 위한 상위 폴더의 실제 경로
   */
  function visit(directory, prefix, ancestors) {
    const realDirectory = realpathSync.native(directory);

    if (ancestors.includes(realDirectory)) {
      throw new Error(`순환 링크가 있어 패키징할 수 없습니다: ${directory}`);
    }

    for (const entryName of readdirSync(directory).sort()) {
      const sourcePath = path.join(directory, entryName);
      const name = `${prefix}${entryName}`;

      if (leadsToEnvFile(rootDir, sourcePath)) {
        excluded.push(name);
      } else if (statSync(sourcePath).isDirectory()) {
        visit(sourcePath, `${name}/`, [...ancestors, realDirectory]);
      } else {
        files.push({ name, sourcePath });
      }
    }
  }

  visit(rootDir, "", []);
  return { files, excluded };
}

/**
 * 수정 시각을 ZIP 헤더가 사용하는 DOS 날짜·시간 값으로 변환합니다.
 *
 * @param {Date} date 파일 수정 시각
 * @returns {{ time: number, day: number }} DOS 형식의 시간과 날짜
 */
function toDosDateTime(date) {
  const year = Math.min(Math.max(date.getFullYear(), 1980), 2107);
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1),
    day: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}

/**
 * 외부 압축 도구 없이 ZIP 파일을 생성합니다.
 * Windows PowerShell 5.1의 `Compress-Archive`는 경로를 `\`로 기록해 Linux에서 깨질 수 있어 사용하지 않습니다.
 *
 * @param {string} zipPath 생성하거나 덮어쓸 ZIP 경로
 * @param {ArchiveFile[]} files 압축할 파일 목록
 * @throws {Error} 엔트리 수나 크기가 일반 ZIP 형식의 한도를 넘으면 던집니다.
 */
export function writeZip(zipPath, files) {
  if (files.length > MAX_ZIP_ENTRIES) {
    throw new Error(`파일이 ${files.length}개라 ZIP 형식의 한도(${MAX_ZIP_ENTRIES}개)를 넘습니다.`);
  }

  const descriptor = openSync(zipPath, "w");
  const centralRecords = [];
  let offset = 0;

  /**
   * 내용을 ZIP 끝에 이어서 기록하고 다음 엔트리의 시작 위치를 갱신합니다.
   *
   * @param {Buffer} chunk 기록할 내용
   */
  const append = (chunk) => {
    let written = 0;
    while (written < chunk.length) {
      written += writeSync(descriptor, chunk, written);
    }
    offset += chunk.length;
    if (offset > MAX_ZIP_BYTES) {
      throw new Error("ZIP 크기가 4GB 한도를 넘습니다.");
    }
  };

  try {
    for (const { name, sourcePath } of files) {
      const content = readFileSync(sourcePath);
      const deflated = deflateRawSync(content);
      const isDeflated = deflated.length < content.length;
      const body = isDeflated ? deflated : content;
      const nameBytes = Buffer.from(name, "utf8");
      const stats = statSync(sourcePath);
      const { time, day } = toDosDateTime(stats.mtime);
      const unixMode = stats.mode & 0o111 ? 0o100755 : 0o100644;

      // 로컬 헤더와 중앙 디렉터리가 공유하는 26바이트 필드입니다.
      const shared = Buffer.alloc(26);
      shared.writeUInt16LE(20, 0);
      shared.writeUInt16LE(UTF8_NAME_FLAG, 2);
      shared.writeUInt16LE(isDeflated ? 8 : 0, 4);
      shared.writeUInt16LE(time, 6);
      shared.writeUInt16LE(day, 8);
      shared.writeUInt32LE(crc32(content), 10);
      shared.writeUInt32LE(body.length, 14);
      shared.writeUInt32LE(content.length, 18);
      shared.writeUInt16LE(nameBytes.length, 22);

      const central = Buffer.alloc(46);
      central.writeUInt32LE(0x02014b50, 0);
      central.writeUInt16LE((3 << 8) | 20, 4);
      shared.copy(central, 6);
      central.writeUInt32LE((unixMode << 16) >>> 0, 38);
      central.writeUInt32LE(offset, 42);
      centralRecords.push(central, nameBytes);

      append(Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), shared, nameBytes, body]));
    }

    const centralOffset = offset;
    const centralDirectory = Buffer.concat(centralRecords);
    append(centralDirectory);

    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(files.length, 8);
    end.writeUInt16LE(files.length, 10);
    end.writeUInt32LE(centralDirectory.length, 12);
    end.writeUInt32LE(centralOffset, 16);
    append(end);
  } finally {
    closeSync(descriptor);
  }
}

/**
 * 완성된 ZIP의 중앙 디렉터리를 직접 읽어 엔트리 이름을 반환합니다.
 * 압축 전 목록이 아니라 실제 산출물을 검사하기 위해 필요합니다.
 *
 * @param {string} zipPath 읽을 ZIP 경로
 * @returns {string[]} ZIP에 기록된 엔트리 이름
 * @throws {Error} 손상됐거나 주석·ZIP64처럼 이 스크립트가 만들지 않는 형식이면 던집니다.
 */
export function readZipEntryNames(zipPath) {
  const zip = readFileSync(zipPath);
  const endOffset = zip.length - 22;

  if (endOffset < 0 || zip.readUInt32LE(endOffset) !== 0x06054b50) {
    throw new Error(`ZIP 끝 레코드를 찾을 수 없습니다: ${zipPath}`);
  }

  const entryCount = zip.readUInt16LE(endOffset + 10);
  const names = [];
  let cursor = zip.readUInt32LE(endOffset + 16);

  for (let index = 0; index < entryCount; index += 1) {
    if (cursor + 46 > endOffset || zip.readUInt32LE(cursor) !== 0x02014b50) {
      throw new Error(`ZIP 엔트리 목록이 손상되었습니다: ${zipPath}`);
    }

    const nameLength = zip.readUInt16LE(cursor + 28);
    names.push(zip.toString("utf8", cursor + 46, cursor + 46 + nameLength));
    cursor += 46 + nameLength + zip.readUInt16LE(cursor + 30) + zip.readUInt16LE(cursor + 32);
  }

  if (cursor !== endOffset) {
    throw new Error(`ZIP 엔트리 수가 실제 목록과 다릅니다: ${zipPath}`);
  }

  return names;
}

/**
 * 최종 ZIP에 환경 파일이 없고 서버 진입점이 있는지 검증합니다.
 * 실패한 ZIP이 실수로 전달되지 않도록 파일을 삭제한 뒤 오류를 던집니다.
 *
 * @param {string} zipPath 검증할 ZIP 경로
 * @returns {number} 검증한 엔트리 수
 */
export function verifyArchive(zipPath) {
  try {
    const names = readZipEntryNames(zipPath);
    const envNames = names.filter(isEnvFilePath);

    if (envNames.length > 0) {
      throw new Error(`배포 ZIP에서 환경 파일이 발견되었습니다: ${envNames.join(", ")}`);
    }
    if (!names.includes(SERVER_ENTRY)) {
      throw new Error(`배포 ZIP 루트에 ${SERVER_ENTRY}가 없습니다.`);
    }

    return names.length;
  } catch (error) {
    rmSync(zipPath, { force: true });
    throw error;
  }
}

/**
 * 빌드 결과에 정적 파일과 배포 안내를 합쳐 `release/frontend-standalone.zip`을 생성합니다.
 * `.next/standalone`의 정적 파일과 기존 ZIP은 새 결과로 교체되며, 그 안의 `.env*` 원본은 삭제하지 않습니다.
 *
 * @param {string} rootDir 저장소 루트
 * @returns {{ zipPath: string, entryCount: number, excluded: string[] }} 검증을 통과한 ZIP 정보와 제외한 환경 파일
 */
export function packageStandalone(rootDir = REPO_ROOT) {
  const standaloneDir = path.join(rootDir, ".next", "standalone");
  const staticDir = path.join(rootDir, ".next", "static");
  const publicDir = path.join(rootDir, "public");
  const guidePath = path.join(rootDir, "DEPLOYMENT.md");
  const zipPath = path.join(rootDir, "release", "frontend-standalone.zip");

  // 이전 ZIP이 남아 있으면 실패한 실행의 결과로 오해할 수 있어 가장 먼저 지웁니다.
  rmSync(zipPath, { force: true });

  for (const requiredPath of [path.join(standaloneDir, SERVER_ENTRY), staticDir]) {
    if (!existsSync(requiredPath)) {
      throw new Error(
        `빌드 결과가 없습니다: ${path.relative(rootDir, requiredPath)}\n먼저 npm run build를 실행하세요.`,
      );
    }
  }

  for (const [source, target] of [
    [staticDir, path.join(standaloneDir, ".next", "static")],
    [publicDir, path.join(standaloneDir, "public")],
  ]) {
    if (existsSync(source)) {
      rmSync(target, { recursive: true, force: true });
      cpSync(source, target, {
        recursive: true,
        filter: (sourcePath) => !leadsToEnvFile(rootDir, sourcePath),
      });
    }
  }

  if (existsSync(guidePath)) {
    cpSync(guidePath, path.join(standaloneDir, "README.md"));
  }

  const { files, excluded } = collectArchiveFiles(standaloneDir);
  mkdirSync(path.dirname(zipPath), { recursive: true });

  try {
    writeZip(zipPath, files);
  } catch (error) {
    rmSync(zipPath, { force: true });
    throw error;
  }

  return { zipPath, entryCount: verifyArchive(zipPath), excluded };
}

if (isDirectRun(import.meta.url)) {
  try {
    assertBuildEnv();
    const { zipPath, entryCount, excluded } = packageStandalone();

    if (excluded.length > 0) {
      console.log(`제외한 환경 파일: ${excluded.join(", ")}`);
    }
    console.log(`ZIP 검증 통과: 전체 ${entryCount}개 항목, .env* 0건`);
    console.log(`생성 완료: ${zipPath}`);
  } catch (error) {
    console.error(`[standalone 패키징 실패]\n${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  }
}
