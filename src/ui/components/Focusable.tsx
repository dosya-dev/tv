import React, { forwardRef, useState } from "react";
import { Pressable, StyleSheet, View, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import { colors, FOCUS_SCALE, px, RING_GAP, RING_WIDTH } from "../theme";

export interface FocusableProps extends Omit<PressableProps, "style" | "children"> {
  style?: StyleProp<ViewStyle>;
  /** Corner radius of the content; the ring follows it. */
  radius?: number;
  /** Scale up slightly when focused (tiles). */
  grow?: boolean;
  /**
   * "inside": one white ring on the content's own edge, nothing drawn outside
   * it (the content makes room by shrinking itself; see MediaTile).
   * "none": the caller draws focus itself (the menu's sliding highlight).
   */
  ring?: "outside" | "inside" | "none";
  /** Colour of the gap between content and ring (the surface behind). */
  surface?: string;
  hasTVPreferredFocus?: boolean;
  children: React.ReactNode | ((focused: boolean) => React.ReactNode);
  onFocusChange?: (focused: boolean) => void;
}

/**
 * Every interactive element goes through this: D-pad / Siri Remote focusable,
 * with the brand focus treatment - a white double ring (gap in the surface
 * colour, then white) and, for tiles, a slight scale.
 *
 * The ring sits outside the content box (absolute, negative inset), so focus
 * never shifts layout.
 */
export const Focusable = forwardRef<View, FocusableProps>(function Focusable(
  { style, radius = 16, grow = false, ring = "outside", surface = colors.base, children, onFocus, onBlur, onFocusChange, ...rest },
  ref,
) {
  const [focused, setFocused] = useState(false);
  const inset = -px(RING_GAP + RING_WIDTH);
  return (
    <Pressable
      ref={ref}
      {...rest}
      onFocus={(e) => {
        setFocused(true);
        onFocusChange?.(true);
        onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocused(false);
        onFocusChange?.(false);
        onBlur?.(e);
      }}
      style={[style, grow && focused ? { transform: [{ scale: FOCUS_SCALE }], zIndex: 2 } : null]}
    >
      {typeof children === "function" ? children(focused) : children}
      {focused && ring === "inside" ? (
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { borderRadius: px(radius), borderWidth: px(RING_WIDTH), borderColor: colors.white }]}
        />
      ) : focused && ring === "outside" ? (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              top: inset,
              left: inset,
              right: inset,
              bottom: inset,
              borderRadius: px(radius) + px(RING_GAP + RING_WIDTH),
              borderWidth: px(RING_WIDTH),
              borderColor: colors.white,
            },
          ]}
        >
          <View
            style={{
              flex: 1,
              borderRadius: px(radius) + px(RING_GAP),
              borderWidth: px(RING_GAP),
              borderColor: surface,
            }}
          />
        </View>
      ) : null}
    </Pressable>
  );
});
