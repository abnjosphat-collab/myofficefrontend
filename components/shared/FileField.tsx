// components/shared/FileField.tsx — the one way to pick files: a hidden native
// file input plus a trigger, or a visible field-styled file input. The chosen
// files come back through onFiles and the input is always reset afterwards, so
// picking the same file twice still fires. With children as a function, the
// caller renders its own trigger (a dropzone, a label-styled button) and opens
// the picker through the provided open() instead of holding a ref to a raw
// <input type="file">. With variant="field" it renders the visible input used
// inside a Field.
'use client';

import { useRef, type ComponentProps, type ReactElement } from 'react';
import { Button, Input } from '@/components/ui-system';

export interface FileFieldProps {
  accept?: string;
  multiple?: boolean;
  capture?: boolean | 'user' | 'environment';
  disabled?: boolean;
  /** Accessible name for the input (and the default trigger button). */
  ariaLabel?: string;
  onFiles: (files: FileList | null) => void;
  /** field = visible input for use inside a Field; button = hidden input + trigger. */
  variant?: 'field' | 'button';
  /** Default trigger button text (button variant without children). */
  label?: string;
  icon?: ComponentProps<typeof Button>['icon'];
  buttonVariant?: ComponentProps<typeof Button>['variant'];
  size?: ComponentProps<typeof Button>['size'];
  pending?: boolean;
  /** Render-prop trigger: receives open() to launch the picker. */
  children?: ({ open }: { open: () => void }) => ReactElement;
}

export function FileField({
  accept, multiple, capture, disabled, ariaLabel, onFiles,
  variant = 'button', label, icon, buttonVariant, size, pending, children,
}: FileFieldProps) {
  const ref = useRef<HTMLInputElement>(null);
  const open = () => ref.current?.click();
  const handle = (e: React.ChangeEvent<HTMLInputElement>) => {
    onFiles(e.target.files);
    e.target.value = '';
  };

  if (variant === 'field') {
    return (
      <Input
        type="file"
        accept={accept}
        multiple={multiple}
        capture={capture}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={handle}
        className="h-auto py-2 file:mr-3 file:rounded-control file:border-0 file:bg-surface-muted file:px-3 file:py-1.5 file:font-sans file:text-label file:text-ink"
      />
    );
  }

  return (
    <>
      <input
        ref={ref}
        type="file"
        accept={accept}
        multiple={multiple}
        capture={capture}
        disabled={disabled}
        aria-label={ariaLabel}
        className="hidden"
        onChange={handle}
      />
      {typeof children === 'function'
        // open only reads the ref when the caller's trigger is clicked, never during render.
        // eslint-disable-next-line react-hooks/refs
        ? children({ open })
        : (
          <Button
            variant={buttonVariant}
            size={size}
            icon={icon}
            pending={pending}
            disabled={disabled}
            aria-label={label ? undefined : ariaLabel}
            onClick={open}
          >
            {label}
          </Button>
        )}
    </>
  );
}
