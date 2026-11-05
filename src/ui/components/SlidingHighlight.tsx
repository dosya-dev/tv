import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, type LayoutChangeEvent, type LayoutRectangle } from "react-native";
import { colors } from "../theme";

const MOVE_MS = 180;
/** tvOS may focus the next item before blurring this one, Android the other way round. */
const HIDE_AFTER_MS = 40;

/**
 * One white focus fill for a list of items that slides (and resizes) to
 * whichever is focused, instead of each item lighting up on its own. Coming
 * from outside the list it appears in place. The items draw no focus fill of
 * their own (Focusable ring="none") and must be siblings of the highlight, so
 * their onLayout boxes share its coordinate space.
 */
export function useSlidingHighlight<K extends string>() {
  const layouts = useRef(new Map<K, LayoutRectangle>());
  const on = useRef<K | null>(null);
  const shown = useRef(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [visible, setVisible] = useState(false);
  // JS driver: the box moves AND changes size (top/left/width/height).
  const box = useRef({ x: new Animated.Value(0), y: new Animated.Value(0), w: new Animated.Value(0), h: new Animated.Value(0) }).current;
  const reduceMotion = useRef(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then((v) => (reduceMotion.current = v));
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, []);

  const place = (r: LayoutRectangle, animate: boolean) => {
    const target = { x: r.x, y: r.y, w: r.width, h: r.height };
    if (!animate || reduceMotion.current) {
      (Object.keys(target) as (keyof typeof target)[]).forEach((k) => box[k].setValue(target[k]));
      return;
    }
    Animated.parallel(
      (Object.keys(target) as (keyof typeof target)[]).map((k) =>
        Animated.timing(box[k], { toValue: target[k], duration: MOVE_MS, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
      ),
    ).start();
  };

  const focus = (key: K) => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    on.current = key;
    const r = layouts.current.get(key);
    if (!r) return;
    place(r, shown.current);
    shown.current = true;
    setVisible(true);
  };

  const blur = (key: K) => {
    if (on.current !== key) return;
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => {
      on.current = null;
      shown.current = false;
      setVisible(false);
    }, HIDE_AFTER_MS);
  };

  const layout = (key: K) => (e: LayoutChangeEvent) => {
    const r = e.nativeEvent.layout;
    layouts.current.set(key, r);
    // The list's layout can change under the focused item (the menu opening).
    if (on.current === key) place(r, false);
  };

  const highlight = (radius: number) =>
    visible ? (
      <Animated.View
        pointerEvents="none"
        style={{ position: "absolute", left: box.x, top: box.y, width: box.w, height: box.h, borderRadius: radius, backgroundColor: colors.focusFill }}
      />
    ) : null;

  return { focus, blur, layout, highlight };
}
