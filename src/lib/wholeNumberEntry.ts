export interface WholeNumberRange {
  min: number;
  /** No upper limit when left out. */
  max?: number;
  /** An empty box is allowed (it means "none"). */
  optional?: boolean;
}

/**
 * What is wrong with a whole number typed into a field, or null when it can be used as typed. The
 * field keeps what was typed either way (style guide, Fields), so nothing here rounds or clamps.
 */
export function wholeNumberError(
  typed: string,
  { min, max, optional = false }: WholeNumberRange
): string | null {
  const text = typed.trim();
  if (text === '' && optional) return null;

  const value = Number(text);
  if (/^\d+$/.test(text) && value >= min && (max === undefined || value <= max)) return null;

  return max === undefined
    ? `Enter a whole number of at least ${min}.`
    : `Enter a whole number from ${min} to ${max}.`;
}
