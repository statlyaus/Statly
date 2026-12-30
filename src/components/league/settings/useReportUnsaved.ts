import { useEffect } from 'react';

export type UnsavedChange = (unsaved: boolean) => void;

/** Tells the page above whether this form has unsaved changes, and that it has none once it goes. */
export function useReportUnsaved(unsaved: boolean, onUnsavedChange?: UnsavedChange): void {
  useEffect(() => onUnsavedChange?.(unsaved), [onUnsavedChange, unsaved]);
  useEffect(() => () => onUnsavedChange?.(false), [onUnsavedChange]);
}
