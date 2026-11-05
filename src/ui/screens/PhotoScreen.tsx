import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, ActivityIndicator, Animated, Easing, PixelRatio, Pressable, Text, useTVEventHandler, useWindowDimensions, View } from "react-native";
import { formatBytes, formatDateTime, FULLSCREEN_PHOTO_WIDTH, mediaKind, tileThumbWidth, type FileItem } from "@/core";
import Svg, { Path } from "react-native-svg";
import { PlayGlyph } from "../components/Icon";
import { prefetchThumb, Thumb } from "../components/Thumb";
import { useBackInterceptor, useIsActive, useNav, type SlideshowOptions } from "../nav";
import { isRemotePress } from "../remote";
import { colors, px, type } from "../theme";
import { isRtl, t } from "@/i18n";

const KEEP_AWAKE_TAG = "dosya-slideshow";

/** Filmstrip tile sizes (design px) and how long it stays after a move. */
const STRIP_SIDE = 150;
const STRIP_CURRENT = 184;
const STRIP_VISIBLE_MS = 4000;
const SPINNER_DELAY_MS = 250;
/** Slide between photos: unhurried in a slideshow, quick when moving by hand. */
const SLIDE_SHOW_MS = 700;
const SLIDE_MANUAL_MS = 320;
/** The thumbnail size the grids request (~240 px tiles), so it is usually on disk already. */
const GRID_THUMB_WIDTH = tileThumbWidth(PixelRatio.getPixelSizeForLayoutSize(px(240)));
const STRIP_THUMB_WIDTH = tileThumbWidth(PixelRatio.getPixelSizeForLayoutSize(px(STRIP_CURRENT)));

function shuffled<T>(xs: T[]): T[] {
  const a = xs.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j] as T, a[i] as T];
  }
  return a;
}


/**
 * Photo design: full screen, fitted on black; Left/Right move through the
 * list; Down shows the info panel, Up hides it; Play/Pause starts a slideshow.
 * Moving slides the photo out and the next one in from the side it comes from.
 * Slideshow: timed advance, skips photos that can't be
 * previewed, keeps the screensaver away, reads one photo ahead.
 */
export function PhotoScreen({ items: input, index: startIndex, title, slideshow }: { items: FileItem[]; index: number; title: string; slideshow?: SlideshowOptions }) {
  const nav = useNav();
  const items = useMemo(() => {
    const base = slideshow && !slideshow.includeVideos ? input.filter((f) => mediaKind(f) === "photo") : input;
    return slideshow?.shuffle ? shuffled(base) : base;
  }, [input, slideshow]);
  const [index, setIndex] = useState(() => Math.min(Math.max(0, slideshow?.shuffle ? 0 : startIndex), Math.max(0, items.length - 1)));
  const active = useIsActive();
  // Plan §5: the photo starts clean; Down (or Select) shows the info panel.
  const [info, setInfo] = useState(false);
  const [playing, setPlaying] = useState(!!slideshow);
  const failed = useRef(new Set<string>());
  const file = items[index];

  // The photo moving out while the new one slides in; `dir` 1 = moving right.
  const [leaving, setLeaving] = useState<{ file: FileItem; dir: number } | null>(null);
  const slide = useRef(new Animated.Value(1)).current;
  const slideAnim = useRef<Animated.CompositeAnimation | null>(null);
  const reduceMotion = useRef(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then((v) => (reduceMotion.current = v));
  }, []);
  useEffect(() => () => slideAnim.current?.stop(), []);
  const screenWidth = useWindowDimensions().width;
  // Right-to-left languages read the list from the right: Left is next, and
  // the next photo comes in from the left.
  const flip = isRtl() ? -1 : 1;

  const indexRef = useRef(index);
  indexRef.current = index;
  const go = useCallback(
    (delta: number) => {
      if (items.length === 0) return;
      const i = indexRef.current;
      // Skip photos already known to be unpreviewable while a slideshow runs.
      let next = i;
      for (let step = 0; step < items.length; step++) {
        next = (next + delta + items.length) % items.length;
        const f = items[next];
        if (!playing || !f || !failed.current.has(f.id)) break;
      }
      const from = items[i];
      if (next === i || !from) return;
      indexRef.current = next;
      setIndex(next);
      slideAnim.current?.stop();
      if (reduceMotion.current) {
        setLeaving(null);
        return;
      }
      setLeaving({ file: from, dir: delta > 0 ? 1 : -1 });
      slide.setValue(0);
      const anim = Animated.timing(slide, {
        toValue: 1,
        duration: playing ? SLIDE_SHOW_MS : SLIDE_MANUAL_MS,
        easing: playing ? Easing.inOut(Easing.cubic) : Easing.out(Easing.cubic),
        useNativeDriver: true,
      });
      slideAnim.current = anim;
      anim.start(({ finished }) => {
        if (finished) setLeaving(null);
      });
    },
    [items, playing, slide],
  );

  // Slideshow timer.
  useEffect(() => {
    if (!playing || !slideshow) return;
    const t = setTimeout(() => go(1), slideshow.seconds * 1000);
    return () => clearTimeout(t);
  }, [playing, slideshow, index, go]);

  // Keep the screensaver away while the slideshow plays.
  useEffect(() => {
    if (!playing) return;
    void activateKeepAwakeAsync(KEEP_AWAKE_TAG);
    return () => {
      void deactivateKeepAwake(KEEP_AWAKE_TAG);
    };
  }, [playing]);

  // Read ahead to disk (not memory - TV sticks have little RAM): the next two
  // full-size photos first, in the order Right will reach them, then the
  // previous one; plus the filmstrip's small thumbnails three out each side so
  // the strip never shows empty tiles while moving.
  useEffect(() => {
    for (const d of [1, 2, -1]) {
      const f = neighbour(items, index, d);
      if (f && mediaKind(f) === "photo") prefetchThumb(f.id, FULLSCREEN_PHOTO_WIDTH, f.current_version);
    }
    for (const d of [-3, -2, -1, 1, 2, 3]) {
      const f = neighbour(items, index, d);
      if (f) prefetchThumb(f.id, STRIP_THUMB_WIDTH, f.current_version);
    }
  }, [index, items]);

  // Loading state: the spinner waits a moment so cached photos never flash it.
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    const t = setTimeout(() => setSlow(true), SPINNER_DELAY_MS);
    return () => clearTimeout(t);
  }, [file?.id]);
  const loading = !!file && loadedId !== file.id;

  // Filmstrip: shown on open and after every move, then fades out of the way.
  const [stripShown, setStripShown] = useState(true);
  useEffect(() => {
    setStripShown(true);
    const t = setTimeout(() => setStripShown(false), STRIP_VISIBLE_MS);
    return () => clearTimeout(t);
  }, [index]);
  const showStrip = stripShown && !info && !playing && items.length > 1;

  useTVEventHandler((e) => {
    if (!active || !isRemotePress(e)) return;
    switch (e.eventType) {
      case "right":
      case "swipeRight":
        go(flip);
        break;
      case "left":
      case "swipeLeft":
        go(-flip);
        break;
      case "down":
        setInfo(true);
        break;
      case "up":
        setInfo(false);
        break;
      case "playPause":
        if (slideshow) setPlaying((p) => !p);
        else nav.push({ name: "slideshowOptions", items: input, title, startIndex: index });
        break;
    }
  });

  // Back closes the info panel first, then leaves.
  useBackInterceptor(() => {
    if (info && slideshow) {
      setInfo(false);
      return true;
    }
    return false;
  });

  if (!file) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.black, alignItems: "center", justifyContent: "center" }}>
        <Text style={type(32, 600)}>{t("photo.none")}</Text>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.black }}>
      {/* One focus holder so the remote's select reaches us on both platforms. */}
      <Pressable
        hasTVPreferredFocus
        onPress={() => (slideshow ? setPlaying((p) => !p) : setInfo((v) => !v))}
        accessibilityLabel={t("photo.a11y", { name: file.name, position: index + 1, total: items.length })}
        style={{ flex: 1, overflow: "hidden" }}
      >
        {leaving ? (
          <Animated.View
            key={leaving.file.id}
            style={[fill, { transform: [{ translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [0, -leaving.dir * flip * screenWidth] }) }] }]}
          >
            <Thumb fileId={leaving.file.id} version={leaving.file.current_version} width={FULLSCREEN_PHOTO_WIDTH} contentFit="contain" style={fill} label={leaving.file.name} />
          </Animated.View>
        ) : null}
        <Animated.View
          key={file.id}
          style={[fill, leaving ? { transform: [{ translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [leaving.dir * flip * screenWidth, 0] }) }] } : null]}
        >
          <Thumb
            fileId={file.id}
            version={file.current_version}
            width={FULLSCREEN_PHOTO_WIDTH}
            contentFit="contain"
            placeholderWidth={GRID_THUMB_WIDTH}
            transition={200}
            style={fill}
            label={file.name}
            onLoad={() => setLoadedId(file.id)}
            onError={() => {
              setLoadedId(file.id);
              failed.current.add(file.id);
              if (playing) go(1);
            }}
          />
        </Animated.View>
      </Pressable>

      {loading && slow ? (
        <View pointerEvents="none" style={{ position: "absolute", top: 0, start: 0, end: 0, bottom: 0, alignItems: "center", justifyContent: "center" }}>
          <View accessibilityLabel={t("photo.loadingA11y")} style={{ width: px(96), height: px(96), borderRadius: px(48), backgroundColor: "rgba(19,19,19,0.7)", alignItems: "center", justifyContent: "center" }}>
            <ActivityIndicator size="large" color={colors.ink} />
          </View>
        </View>
      ) : null}

      {showStrip ? <Filmstrip items={items} index={index} /> : null}

      <View style={{ position: "absolute", top: px(56), end: px(96), backgroundColor: "rgba(19,19,19,0.8)", borderRadius: px(9999), paddingVertical: px(10), paddingHorizontal: px(22) }}>
        <Text style={type(22, 600)}>
          {slideshow && !playing ? t("photo.pausedPosition", { position: index + 1, total: items.length }) : t("photo.position", { position: index + 1, total: items.length })}
        </Text>
      </View>

      {info ? (
        <View style={{ position: "absolute", start: 0, end: 0, bottom: 0, backgroundColor: colors.scrim, paddingTop: px(40), paddingBottom: px(48), paddingHorizontal: px(96), gap: px(28) }}>
          <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: px(64) }}>
            <View style={{ gap: px(8), flex: 1 }}>
              <Text style={type(40, 700, { letterSpacing: px(-0.4) })} numberOfLines={1}>{file.name}</Text>
              <Text style={type(24, 400, { color: colors.muted })}>{formatDateTime((file as { taken_at?: number }).taken_at ?? file.created_at)}</Text>
            </View>
            <View style={{ flexDirection: "row", gap: px(72) }}>
              {file.size_bytes ? <Fact label={t("photo.info.size")} value={formatBytes(file.size_bytes)} /> : null}
              <Fact label={t("photo.info.folder")} value={title} />
            </View>
          </View>
          <View style={{ flexDirection: "row", gap: px(40) }}>
            <Hint keys={["left", "right"]} label={t("photo.hint.move")} />
            <Hint keys={["up"]} label={t("photo.hint.hideInfo")} />
            <Hint keys={["playPause"]} label={slideshow ? (playing ? t("photo.hint.pause") : t("photo.hint.resume")) : t("slideshow.start")} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

const fill = { position: "absolute", top: 0, start: 0, end: 0, bottom: 0 } as const;

/**
 * The item `delta` steps away, as Left/Right would reach it. Lists of five or
 * more wrap (as `go` does); shorter ones don't, so a photo never shows up
 * twice in the strip.
 */
function neighbour(items: FileItem[], index: number, delta: number): FileItem | undefined {
  const n = items.length;
  if (n >= 5) return items[(((index + delta) % n) + n) % n];
  return items[index + delta];
}

/**
 * Two before, the current photo, two after - centred along the bottom. Read
 * only: Left/Right still move the photo, the strip just shows where they go.
 */
function Filmstrip({ items, index }: { items: FileItem[]; index: number }) {
  const slots = [-2, -1, 0, 1, 2].map((d) => ({ d, file: neighbour(items, index, d) }));
  return (
    <View pointerEvents="none" style={{ position: "absolute", start: 0, end: 0, bottom: px(48), alignItems: "center" }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: px(20), padding: px(16), borderRadius: px(22), backgroundColor: "rgba(19,19,19,0.72)" }}>
        {slots.map(({ d, file }) => {
          const size = d === 0 ? STRIP_CURRENT : STRIP_SIDE;
          if (!file) return <View key={d} style={{ width: px(size), height: px(size) }} />;
          return (
            <View
              key={d}
              style={{
                width: px(size),
                height: px(size),
                borderRadius: px(12),
                overflow: "hidden",
                opacity: d === 0 ? 1 : 0.7,
                borderWidth: d === 0 ? px(4) : 0,
                borderColor: colors.ink,
              }}
            >
              <Thumb fileId={file.id} version={file.current_version} width={STRIP_THUMB_WIDTH} style={{ width: "100%", height: "100%" }} label={file.name} compact />
              {mediaKind(file) === "video" ? (
                <View style={{ position: "absolute", end: px(8), bottom: px(8), width: px(28), height: px(28), borderRadius: px(14), backgroundColor: "rgba(19,19,19,0.8)", alignItems: "center", justifyContent: "center" }}>
                  <PlayGlyph size={12} color={colors.ink} />
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
    </View>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ gap: px(4) }}>
      <Text style={type(22, 400, { color: colors.muted })}>{label}</Text>
      <Text style={type(22, 500)} numberOfLines={1}>{value}</Text>
    </View>
  );
}

type HintKey = "left" | "right" | "up" | "playPause";

/** Remote keys drawn as shapes: tvOS renders ◀ ▶ as blue emoji. */
const HINT_KEY_PATHS: Record<HintKey, string[]> = {
  left: ["M17 5v14L6 12z"],
  right: ["M7 5v14l11-7z"],
  up: ["M12 6l7 12H5z"],
  playPause: ["M2 5v14l9-7z", "M14 5h3v14h-3z", "M19 5h3v14h-3z"],
};

function Hint({ keys, label }: { keys: HintKey[]; label: string }) {
  const size = px(20);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: px(10) }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: px(6), height: px(30), borderWidth: 1.5, borderColor: "#6b6b6b", borderRadius: px(8), paddingHorizontal: px(10) }}>
        {keys.map((k) => (
          <Svg key={k} width={size} height={size} viewBox="0 0 24 24">
            {HINT_KEY_PATHS[k].map((d) => <Path key={d} d={d} fill={colors.ink} />)}
          </Svg>
        ))}
      </View>
      <Text style={type(20, 400, { color: colors.muted })}>{label}</Text>
    </View>
  );
}
