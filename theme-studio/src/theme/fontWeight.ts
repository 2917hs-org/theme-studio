/** The weight that means "not set": the preview shows regular, and exports and VS Code are left alone. */
export const REGULAR_WEIGHT = 400;
export const MIN_WEIGHT = 100;
export const MAX_WEIGHT = 900;

const WEIGHT_NAMES = ['Thin', 'Extra light', 'Light', 'Regular', 'Medium', 'Semibold', 'Bold', 'Extra bold', 'Black'];

export function clampFontWeight(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return REGULAR_WEIGHT;
  return Math.max(MIN_WEIGHT, Math.min(MAX_WEIGHT, Math.round(value / 100) * 100));
}

export function fontWeightName(weight: number): string {
  return WEIGHT_NAMES[weight / 100 - 1];
}
