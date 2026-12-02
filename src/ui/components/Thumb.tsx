import { Image } from "expo-image";
import React, { useEffect, useState } from "react";
import { Text, View, type ImageStyle, type StyleProp, type ViewStyle } from "react-native";
import { MESSAGES, type ThumbWidth } from "@/core";
import { api, authHeaders } from "../services";
import { colors, px, type } from "../theme";
import { Icon } from "./Icon";

/**
 * A file thumbnail through GET /api/files/:id/thumb with the bearer header.
 * Cached on disk by URL. The URL already pins (file, width, version) and the
 * token rides in a header, which the image cache does not key on - so the
 * cache key is the URL itself, the same key `prefetchThumb` warms. (A custom
 * cacheKey here once meant every read-ahead missed.)
 * Any failure (415 for unsupported/oversized originals, 404) shows the
 * "Can't preview this photo on TV" tile instead of a blank or a spinner.
 *
 * `placeholderWidth` shows a smaller size of the same file (normally already
 * on disk from the grid) until the requested size arrives.
 */
export function Thumb({
  fileId,
  width,
  version,
  style,
  contentFit = "cover",
  label,
  compact = false,
  onError,
  onLoad,
  transition,
  uri,
  placeholderWidth,
}: {
  fileId: string;
  /** Use this URL instead of building one (continue-watching poster_url). */
  uri?: string;
  width: ThumbWidth;
  version?: number;
  style?: StyleProp<ViewStyle>;
  contentFit?: "cover" | "contain";
  label?: string;
  compact?: boolean;
  onError?: () => void;
  onLoad?: () => void;
  transition?: number;
  placeholderWidth?: ThumbWidth;
}) {
  const [failed, setFailed] = useState(false);
  // The same Image is reused across files (so a slideshow can cross-fade);
  // a failure belongs to one file only.
  useEffect(() => setFailed(false), [fileId, width]);
  if (failed) return <PreviewUnavailable style={style} name={label} compact={compact} />;
  return (
    <Image
      style={style as StyleProp<ImageStyle>}
      source={{
        // A poster URL off dosya's API is ignored (apiUrl -> null): the bearer
        // header below must only ever go to the API.
        uri: (uri ? api.apiUrl(uri) : null) ?? api.thumbUrl(fileId, width, version),
        headers: authHeaders(),
      }}
      placeholder={
        placeholderWidth && !uri && placeholderWidth !== width
          ? { uri: api.thumbUrl(fileId, placeholderWidth, version), headers: authHeaders() }
          : undefined
      }
      placeholderContentFit={contentFit}
      onLoad={onLoad}
      contentFit={contentFit}
      cachePolicy="disk"
      recyclingKey={`${fileId}:${width}`}
      transition={transition ? { duration: transition, effect: "cross-dissolve" } : undefined}
      onError={() => {
        setFailed(true);
        onError?.();
      }}
      accessibilityLabel={label}
    />
  );
}

export function PreviewUnavailable({ style, name, compact }: { style?: StyleProp<ViewStyle>; name?: string; compact?: boolean }) {
  return (
    <View style={[{ backgroundColor: colors.card, alignItems: "center", justifyContent: "center", padding: px(12), gap: px(8) }, style]}>
      <Icon name="photoOff" size={compact ? 28 : 56} color={colors.muted} />
      <Text style={type(compact ? 16 : 28, 500, { color: colors.muted, textAlign: "center" })} numberOfLines={2}>
        {MESSAGES.photoUnavailable}
      </Text>
      {name && !compact ? <Text style={type(22, 400, { color: colors.muted })} numberOfLines={1}>{name}</Text> : null}
    </View>
  );
}

/** Warm the cache for the next photo (slideshow / viewer read-ahead). */
export function prefetchThumb(fileId: string, width: ThumbWidth, version?: number) {
  void Image.prefetch(api.thumbUrl(fileId, width, version), { headers: authHeaders(), cachePolicy: "disk" }).catch(() => undefined);
}
