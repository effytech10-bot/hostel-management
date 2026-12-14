/**
 * Identity colours of stakeholders (share bar, avatars, donuts). Checked with the dataviz palette validator on
 * the card surface (#fdfaf5): CVD separation ≥ 10, normal-vision ≥ 22; the yellow is below 3:1 contrast, so every
 * coloured mark also carries the name as text. Never cycled: stakeholders after the 6th are grey.
 */
export const STAKEHOLDER_COLORS = ["#2370cd", "#e0662a", "#00a383", "#d99400", "#d9568f", "#6a4ce2"] as const;
export const OTHER_COLOR = "#8a8170";

export const stakeholderColor = (index: number) => STAKEHOLDER_COLORS[index] ?? OTHER_COLOR;

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "?";
