/** Stable empty refs for Zustand selectors — never return a fresh `[]` from a selector. */
export const EMPTY_ARRAY: readonly never[] = Object.freeze([]);
export const EMPTY_PATHS = EMPTY_ARRAY as readonly { id: string }[];
export const EMPTY_STRINGS = EMPTY_ARRAY as readonly string[];
