'use client';

import { useEffect, useMemo, useState } from 'react';
import type { ShiftTimePreset } from './shiftTimePresets';
import { FREQUENT_SHIFT_TIME_PRESETS } from './shiftTimePresets';
import {
  addCustomShiftPreset,
  loadPersonalShiftStore,
  mergeEffectiveShiftPresets,
  recordShiftTimeUsage,
  subscribePersonalShiftPresets,
} from './shiftTimePresetsPersonal';

export function useEffectiveShiftPresets(builtin: ShiftTimePreset[] = FREQUENT_SHIFT_TIME_PRESETS) {
  const [version, setVersion] = useState(0);

  useEffect(() => subscribePersonalShiftPresets(() => setVersion(v => v + 1)), []);

  // `version` is the invalidation counter: the store lives outside React, so this dep is how
  // a learned/saved preset re-runs the merge. It is read through the store load below.
  /* eslint-disable react-hooks/exhaustive-deps -- `version` is the store invalidation counter above */
  const presets = useMemo(
    () => mergeEffectiveShiftPresets(builtin, loadPersonalShiftStore().entries),
    [builtin, version],
  );
  /* eslint-enable react-hooks/exhaustive-deps */

  return {
    presets,
    recordUsage: recordShiftTimeUsage,
    addCustom: addCustomShiftPreset,
  };
}
