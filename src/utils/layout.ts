import type { EdgeInsets } from "react-native-safe-area-context";

/**
 * Global extra bottom clearance required across Moffin screens, modals, and bottom sheets
 * so scrollable lists and primary action buttons clear floating tab bars and home indicators.
 */
export const EXTRA_BOTTOM_CLEARANCE = 100;

export const getBottomSafePadding = (
  insets?: Partial<Pick<EdgeInsets, "bottom">> | null,
  extra = EXTRA_BOTTOM_CLEARANCE
): number => Math.max(insets?.bottom ?? 0, 0) + extra;
