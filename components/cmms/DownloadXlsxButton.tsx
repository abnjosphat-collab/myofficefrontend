// components/cmms/DownloadXlsxButton.tsx -- the one CMMS XLSX download trigger:
// shared ExportButton states (pending spinner, success check, error warning)
// over a blob load from the server-side export endpoints, saved with the
// standard dated filename.
'use client';

import { toast } from 'sonner';
import { EXPORT_CHECK_MS, ExportButton, useActionFeedback } from '@/components/ui-system';
import { exportFilename } from '@/lib/exportUtils';

export function DownloadXlsxButton({ filenameBase, noun, count, disabled, load }: {
  filenameBase: string;
  noun: string;
  count?: number;
  disabled?: boolean;
  load: () => Promise<Blob>;
}) {
  const fb = useActionFeedback(EXPORT_CHECK_MS);
  const run = () => fb.run(async () => {
    try {
      const blob = await load();
      const { saveAs } = await import('file-saver');
      saveAs(blob, `${exportFilename(filenameBase)}.xlsx`);
      toast.success(count === undefined ? 'XLSX downloaded.' : `Downloaded ${count} ${noun} as XLSX.`);
    } catch (e) {
      toast.error(`The XLSX download failed: ${(e as Error).message}`);
      throw e;
    }
  });
  return (
    <ExportButton
      label="Download XLSX" shortLabel="Download"
      pending={fb.pending} success={fb.success} error={fb.error}
      disabled={disabled || fb.pending || fb.success || fb.error}
      onPress={run}
    />
  );
}
