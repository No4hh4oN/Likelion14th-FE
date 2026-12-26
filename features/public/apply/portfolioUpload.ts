import type { UploadRule } from "@/lib/uploadValidation";

/** 지원서 포트폴리오 파일의 허용 기준입니다. 화면 안내(PDF, 1개당 최대 50MB)와 같아야 합니다. */
export const PORTFOLIO_UPLOAD_RULE: UploadRule = {
  maxSizeMb: 50,
  accept: ".pdf,application/pdf",
};

/** 업로드할 포트폴리오 파일입니다. 이름이 같은 파일도 구분하도록 화면에서만 쓰는 ID를 붙입니다. */
export type PortfolioUploadTarget = {
  id: string;
  file: File;
};

/** 업로드에 실패해 지원자가 다시 시도하거나 제거할 때까지 보관하는 파일입니다. */
export type FailedPortfolioUpload = PortfolioUploadTarget & {
  /** 이 파일에만 표시할 실패 이유입니다. 알려 줄 이유가 없으면 빈 문자열입니다. */
  message: string;
};

/** 다음 업로드 대상에 붙일 번호입니다. */
let nextTargetNumber = 0;

/**
 * 새로 선택한 파일을 업로드 대상으로 바꿉니다.
 *
 * @param files 검증을 통과한 파일
 * @returns 고유 ID를 붙인 업로드 대상
 */
export function createPortfolioUploadTargets(
  files: File[],
): PortfolioUploadTarget[] {
  return files.map((file) => ({
    id: `portfolio-upload-${(nextTargetNumber += 1)}`,
    file,
  }));
}

/** 파일별 업로드 결과를 화면에 반영하는 방법입니다. */
type PortfolioUploadHandlers<Uploaded> = {
  /** 파일 하나를 서버에 업로드합니다. */
  upload: (file: File) => Promise<Uploaded>;
  /** 업로드를 시작한 화면과 계정이 유지되는지 확인합니다. */
  isCurrent: () => boolean;
  /** 파일 하나가 성공할 때마다 다음 파일을 기다리지 않고 호출합니다. */
  onUploaded: (target: PortfolioUploadTarget, uploaded: Uploaded) => void;
  /** 파일 하나가 실패할 때마다 호출합니다. */
  onFailed: (target: PortfolioUploadTarget, error: unknown) => void;
};

/**
 * 포트폴리오 파일을 순서대로 업로드합니다.
 * 한 파일이 실패해도 앞에서 성공한 결과를 유지하고 나머지 파일을 계속 업로드합니다.
 * 화면이나 계정이 바뀌면 늦게 도착한 결과를 버리고 남은 파일을 보내지 않습니다.
 *
 * @param targets 업로드할 파일
 * @param handlers 업로드 요청과 결과 반영 방법
 * @returns 성공한 파일 수. 화면이나 계정이 바뀌어 중단했으면 null
 */
export async function uploadPortfolioTargets<Uploaded>(
  targets: PortfolioUploadTarget[],
  { upload, isCurrent, onUploaded, onFailed }: PortfolioUploadHandlers<Uploaded>,
): Promise<number | null> {
  let uploadedCount = 0;

  for (const target of targets) {
    try {
      const uploaded = await upload(target.file);
      if (!isCurrent()) {
        return null;
      }
      onUploaded(target, uploaded);
      uploadedCount += 1;
    } catch (error) {
      if (!isCurrent()) {
        return null;
      }
      onFailed(target, error);
    }
  }

  return uploadedCount;
}
