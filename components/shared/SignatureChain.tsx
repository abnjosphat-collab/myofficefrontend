// components/shared/SignatureChain.tsx — the three signature rows on a leave or
// overtime request (Foreman → Section Head → HOD): who signed and when, or
// "Waiting" for the levels still to come. Renders nothing on legacy records
// approved before signature levels existed (their Approved by fact stands).
'use client';

import { Fact, FactList, FactSection, StatusBadge } from '@/components/ui-system';
import { fmtDateTime } from '@/components/shared/utils';
import {
  SIGNATURE_LEVEL_NAMES, hasSignatureChain, levelSigner,
  type SignatureLevel, type SignatureLevelRecord,
} from './signatureLevels';

export function SignatureChain({ record }: { record: SignatureLevelRecord }) {
  if (!hasSignatureChain(record)) return null;
  return (
    <FactSection title="Signatures">
      <FactList layout="rows">
        {([1, 2, 3] as SignatureLevel[]).map(level => {
          const signer = levelSigner(record, level);
          return (
            <Fact key={level} label={`${level}. ${SIGNATURE_LEVEL_NAMES[level]}`}>
              {signer ? (
                <span className="flex flex-wrap items-center gap-2">
                  <StatusBadge tone="success" icon="success">Signed</StatusBadge>
                  <span>{signer.by}{signer.at ? `, ${fmtDateTime(signer.at)}` : ''}</span>
                </span>
              ) : (
                <span className="flex flex-wrap items-center gap-2">
                  <StatusBadge tone="neutral">Waiting</StatusBadge>
                </span>
              )}
            </Fact>
          );
        })}
      </FactList>
    </FactSection>
  );
}
