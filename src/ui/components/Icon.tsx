import React from "react";
import Svg, { Circle, Path, Rect, SvgXml } from "react-native-svg";
import { DOSYA_LOCKUP_SVG } from "../brandSvg";
import { colors, px } from "../theme";

/** Width / height of the lockup, read from its viewBox. */
const LOCKUP_ASPECT = (() => {
  const m = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(DOSYA_LOCKUP_SVG);
  return m ? Number(m[1]) / Number(m[2]) : 4;
})();

/** Stroke icons from the TV mockups (24x24 viewBox). */
export const ICON_PATHS = {
  search: "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 1 0 0-13M15.3 15.3L20 20",
  home: "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  photos: "M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15.5 9.5h.01",
  videos: "M3 6h13v12H3zM16 10l5-3v10l-5-3",
  folders: "M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h8.5A1.5 1.5 0 0 1 21 9v8.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z",
  favourites: "M12 3.5l2.6 5.3 5.9.9-4.2 4.1 1 5.8L12 16.9l-5.3 2.7 1-5.8-4.2-4.1 5.9-.9z",
  shared: "M16 8a3 3 0 1 0 0-.01M8 15a3 3 0 1 0 0-.01M16 22a3 3 0 1 0 0-.01M10.6 13.5l2.8-3M10.6 16.5l2.8 3",
  settings: "M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1",
  chevronDown: "M6 9l6 6 6-6",
  chevronRight: "M9 6l6 6-6 6",
  check: "M5 12l5 5 9-10",
  restart: "M3 12a9 9 0 1 0 3-6.7M3 4v5h5",
  forward: "M21 12a9 9 0 1 1-3-6.7M21 4v5h-5",
  info: "M12 11v6M12 7.5v.5",
  videoOff: "M17 10l5-3v10l-5-3M3 3l18 18",
  photoOff: "M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M3 3l18 18",
} as const;

export type IconName = keyof typeof ICON_PATHS;

export function Icon({ name, size = 30, color = colors.ink, strokeWidth = 1.8 }: { name: IconName; size?: number; color?: string; strokeWidth?: number }) {
  const s = px(size);
  return (
    <Svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      {name === "settings" ? <Circle cx={12} cy={12} r={3} /> : null}
      {name === "info" ? <Circle cx={12} cy={12} r={9} /> : null}
      {name === "videoOff" ? <Rect x={2} y={5} width={15} height={14} rx={2} /> : null}
      <Path d={ICON_PATHS[name]} />
    </Svg>
  );
}

export function PlayGlyph({ size = 24, color = colors.ink }: { size?: number; color?: string }) {
  const s = px(size);
  return (
    <Svg width={s} height={s} viewBox="0 0 24 24">
      <Path d="M6 4l14 8-14 8z" fill={color} />
    </Svg>
  );
}

export function PauseGlyph({ size = 40, color = colors.focusInk }: { size?: number; color?: string }) {
  const s = px(size);
  return (
    <Svg width={s} height={s} viewBox="0 0 24 24">
      <Rect x={6} y={4} width={4} height={16} rx={1} fill={color} />
      <Rect x={14} y={4} width={4} height={16} rx={1} fill={color} />
    </Svg>
  );
}

/** The circular arrow of the skip buttons; the caller lays "10" over it. */
export function SkipGlyph({ forward, size = 44, color = colors.ink }: { forward: boolean; size?: number; color?: string }) {
  const s = px(size);
  return (
    <Svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Path d={forward ? ICON_PATHS.forward : ICON_PATHS.restart} />
    </Svg>
  );
}

/** The dosya mark. */
/** The dosya lockup (mark + wordmark), from scripts/gen-tv-brand-assets.mjs. */
export function Logo({ height = 40 }: { height?: number }) {
  const h = px(height);
  return <SvgXml xml={DOSYA_LOCKUP_SVG} width={h * LOCKUP_ASPECT} height={h} accessibilityLabel="dosya.dev" />;
}
