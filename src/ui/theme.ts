import { Dimensions, Platform, type TextStyle } from "react-native";
import { isRtl } from "@/i18n/t";

/** DESIGN.md dark tokens + the TV mockups (1920x1080). */
export const colors = {
  base: "#131313",
  card: "#1d1d1d",
  raised: "#212121",
  ink: "#ededed",
  muted: "#a3a3a3",
  line: "#2e2e2e",
  lineStrong: "#3a3a3a",
  rail: "#222222",
  focusFill: "#fafafa",
  focusInk: "#131313",
  focusSub: "#4a4a4a",
  white: "#ffffff",
  black: "#000000",
  scrim: "rgba(19,19,19,0.92)",
} as const;

/**
 * Designs are drawn at 1920x1080. tvOS lays out in 1920x1080 points; Android
 * TV usually reports 960x540 dp. px() maps a design pixel to layout units.
 */
const { width } = Dimensions.get("window");
export const SCALE = Math.max(0.4, Math.min(2, width / 1920));
export const px = (n: number) => Math.round(n * SCALE * 100) / 100;

/** Embedded by the expo-font config plugin; family = file name (works on both platforms). */
export const fonts = {
  regular: "SpaceGrotesk-Regular",
  medium: "SpaceGrotesk-Medium",
  semibold: "SpaceGrotesk-SemiBold",
  bold: "SpaceGrotesk-Bold",
} as const;

type Weight = 400 | 500 | 600 | 700;
const family = (w: Weight) => (w === 700 ? fonts.bold : w === 600 ? fonts.semibold : w === 500 ? fonts.medium : fonts.regular);

/** Text style from design px size + weight (fontWeight is carried by the family). */
/**
 * iOS aligns unaligned text by the app bundle's language (English), not the
 * layout direction, so right-to-left text would sit on the left. With the
 * writing direction set to rtl, iOS reads "left" as the leading edge (the
 * right). Android already starts text at the layout's start edge. Centred
 * text overrides it.
 */
const START_ALIGN_RTL: TextStyle = Platform.OS === "ios" ? { textAlign: "left", writingDirection: "rtl" } : {};

export function type(size: number, weight: Weight = 400, extra: TextStyle = {}): TextStyle {
  return { fontFamily: family(weight), fontSize: px(size), color: colors.ink, ...(isRtl() ? START_ALIGN_RTL : null), ...extra };
}

/** Focus: white double ring (4 px gap in the background colour, then 4 px white) + slight scale. */
export const RING_GAP = 4;
export const RING_WIDTH = 4;
export const FOCUS_SCALE = 1.06;
