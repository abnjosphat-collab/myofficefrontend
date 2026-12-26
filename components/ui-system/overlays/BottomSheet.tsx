'use client';

import { Dialog, type DialogProps } from './Dialog';

/**
 * Phone detail surface: the same Dialog foundations anchored to the bottom
 * edge, sliding up on the gentle spring and dragging down from its grab
 * handle to dismiss (coarse pointers, full motion). Desktop keeps the side
 * Drawer; pick between them with useMediaQuery(DESKTOP_QUERY) at the call
 * site, as the overtime detail pilot does.
 */
export function BottomSheet(props: Omit<DialogProps, 'placement' | 'size' | 'dragDismiss'>) {
  return <Dialog {...props} placement="bottom" dragDismiss="y" />;
}
