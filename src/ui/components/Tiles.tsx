import React, { useEffect, useRef } from "react";
import { ActivityIndicator, Animated, Easing, FlatList, PixelRatio, Text, View, type ViewStyle } from "react-native";
import { mediaKind, tileThumbWidth, type FileItem, type FolderItem } from "@/core";
import { colors, px, RING_GAP, RING_WIDTH, SCALE, type } from "../theme";
import { t } from "@/i18n";
import { Focusable } from "./Focusable";
import { Icon, PlayGlyph } from "./Icon";
import { Thumb } from "./Thumb";

/** Device pixels for a design size, to pick the 256 or 512 thumbnail. */
const devicePx = (designPx: number) => designPx * SCALE * PixelRatio.get();

export function MediaTile({ file, size, onPress, hasTVPreferredFocus, onFocus }: { file: FileItem; size: number; onPress: () => void; hasTVPreferredFocus?: boolean; onFocus?: () => void }) {
  const isVideo = mediaKind(file) === "video";
  return (
    <Focusable ring="inside" radius={14} onPress={onPress} hasTVPreferredFocus={hasTVPreferredFocus} onFocus={onFocus} accessibilityLabel={isVideo ? t("tile.videoA11y", { name: file.name }) : t("tile.photoA11y", { name: file.name })}>
      {(focused) => (
        <ShrinkOnFocus focused={focused} size={size}>
          <View style={{ width: px(size), height: px(size), borderRadius: px(14), overflow: "hidden", backgroundColor: colors.card }}>
            <Thumb fileId={file.id} version={file.current_version} width={tileThumbWidth(devicePx(size))} style={{ width: "100%", height: "100%" }} label={file.name} compact />
            {isVideo ? (
              <View style={{ position: "absolute", end: px(10), bottom: px(10), flexDirection: "row", alignItems: "center", gap: px(6), backgroundColor: "rgba(19,19,19,0.8)", borderRadius: px(8), paddingHorizontal: px(10), paddingVertical: px(4) }}>
                <PlayGlyph size={12} />
                <Text style={type(18, 600)}>{t("tile.video")}</Text>
              </View>
            ) : null}
          </View>
        </ShrinkOnFocus>
      )}
    </Focusable>
  );
}

/** Focused, the picture pulls in to leave a gap and the ring inside the tile's own box. */
function ShrinkOnFocus({ focused, size, children }: { focused: boolean; size: number; children: React.ReactNode }) {
  const inner = 1 - (2 * (RING_GAP + RING_WIDTH)) / size;
  const scale = useRef(new Animated.Value(focused ? inner : 1)).current;
  useEffect(() => {
    const anim = Animated.timing(scale, { toValue: focused ? inner : 1, duration: 150, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    anim.start();
    return () => anim.stop();
  }, [focused, inner, scale]);
  return <Animated.View style={{ transform: [{ scale }] }}>{children}</Animated.View>;
}

export function FolderCard({ folder, width = 330, height = 120, onPress, hasTVPreferredFocus }: { folder: Pick<FolderItem, "id" | "name" | "file_count">; width?: number; height?: number; onPress: () => void; hasTVPreferredFocus?: boolean }) {
  return (
    <Focusable grow radius={16} onPress={onPress} hasTVPreferredFocus={hasTVPreferredFocus} accessibilityLabel={`Folder: ${folder.name}`}>
      <View style={{ width: px(width), height: px(height), borderRadius: px(16), backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, paddingHorizontal: px(24), flexDirection: "row", alignItems: "center", gap: px(18) }}>
        <Icon name="folders" size={36} strokeWidth={1.6} />
        <View style={{ flex: 1, gap: px(4) }}>
          <Text style={type(24, 600)} numberOfLines={1}>{folder.name}</Text>
          {folder.file_count > 0 ? <Text style={type(18, 400, { color: colors.muted })}>{t("count.items", { count: folder.file_count })}</Text> : null}
        </View>
      </View>
    </Focusable>
  );
}

export function Button({
  label,
  onPress,
  primary = false,
  icon,
  surface = colors.base,
  hasTVPreferredFocus,
  style,
  height = 84,
  loading = false,
}: {
  label: string;
  onPress: () => void;
  primary?: boolean;
  icon?: React.ReactNode | ((focused: boolean) => React.ReactNode);
  surface?: string;
  hasTVPreferredFocus?: boolean;
  style?: ViewStyle;
  height?: number;
  /** Shows a spinner and ignores presses; the button keeps focus. */
  loading?: boolean;
}) {
  return (
    <Focusable
      radius={16}
      surface={surface}
      onPress={loading ? undefined : onPress}
      hasTVPreferredFocus={hasTVPreferredFocus}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy: loading }}
      style={style}
    >
      {(focused) => {
        const filled = primary || focused;
        return (
          <View
            style={{
              height: px(height),
              borderRadius: px(16),
              paddingHorizontal: px(32),
              flexDirection: "row",
              alignItems: "center",
              gap: px(14),
              backgroundColor: filled ? colors.focusFill : "rgba(19,19,19,0.6)",
              borderWidth: filled ? 0 : 2,
              borderColor: colors.lineStrong,
            }}
          >
            {loading ? <ActivityIndicator color={filled ? colors.focusInk : colors.ink} /> : typeof icon === "function" ? icon(filled) : icon}
            <Text style={type(28, filled ? 700 : 600, { color: filled ? colors.focusInk : colors.ink })}>{label}</Text>
          </View>
        );
      }}
    </Focusable>
  );
}

/** A titled horizontal row (Home). */
export function Row<T>({ title, data, keyOf, render, gap = 20, height }: { title: string; data: T[]; keyOf: (t: T) => string; render: (t: T, i: number) => React.ReactElement; gap?: number; height: number }) {
  return (
    <View style={{ gap: px(20) }}>
      <Text style={type(30, 600)}>{title}</Text>
      <FlatList
        horizontal
        data={data}
        keyExtractor={keyOf}
        renderItem={({ item, index }) => render(item, index)}
        ItemSeparatorComponent={() => <View style={{ width: px(gap) }} />}
        showsHorizontalScrollIndicator={false}
        // Android clips a horizontal list to its bounds whatever `overflow`
        // says, so the first tile's ring and scale need room inside the list;
        // the negative margin keeps that tile lined up with the row title.
        style={{ height: px(height), overflow: "visible", marginStart: -px(14) }}
        contentContainerStyle={{ paddingVertical: px(14), paddingEnd: px(96), paddingStart: px(24) }}
        removeClippedSubviews={false}
      />
    </View>
  );
}

export function Loading({ label }: { label?: string }) {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: px(20) }}>
      <ActivityIndicator size="large" color={colors.ink} />
      {label ? <Text style={type(24, 400, { color: colors.muted })}>{label}</Text> : null}
    </View>
  );
}

export function EmptyOrError({ title, detail, action }: { title: string; detail?: string; action?: { label: string; onPress: () => void } }) {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: px(24), padding: px(96) }}>
      <Text style={type(40, 700, { textAlign: "center" })}>{title}</Text>
      {detail ? <Text style={type(26, 400, { color: colors.muted, textAlign: "center", maxWidth: px(960) })}>{detail}</Text> : null}
      {action ? <Button label={action.label} onPress={action.onPress} primary hasTVPreferredFocus /> : null}
    </View>
  );
}
