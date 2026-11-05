import React from "react";
import { Text, View } from "react-native";
import { formatBytes, MESSAGES, type FileItem } from "@/core";
import { Icon } from "../components/Icon";
import { Button } from "../components/Tiles";
import { useNav } from "../nav";
import { colors, px, type } from "../theme";
import { t } from "@/i18n";

/** Unsupported design: the format can't play here (or the video is gone). */
export function UnsupportedScreen({ file, folderPath, reason = "format" }: { file: FileItem; folderPath: string | null; reason?: "format" | "gone" }) {
  const nav = useNav();
  const chips = [file.name, file.size_bytes ? formatBytes(file.size_bytes) : null, folderPath].filter(Boolean) as string[];
  return (
    <View style={{ flex: 1, backgroundColor: colors.base, alignItems: "center", justifyContent: "center" }}>
      <View style={{ width: px(960), alignItems: "center", gap: px(40) }}>
        <View style={{ width: px(120), height: px(120), borderRadius: px(28), backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, alignItems: "center", justifyContent: "center" }}>
          <Icon name="videoOff" size={56} strokeWidth={1.6} />
        </View>
        <View style={{ gap: px(18), alignItems: "center" }}>
          <Text style={type(56, 700, { textAlign: "center", lineHeight: px(64), letterSpacing: px(-0.56) })}>
            {reason === "gone" ? t("video.goneTitle") : MESSAGES.formatUnsupported}
          </Text>
          <Text style={type(28, 400, { color: colors.muted, textAlign: "center", lineHeight: px(42) })}>
            {reason === "gone" ? t("video.goneDetail") : MESSAGES.formatUnsupportedHint}
          </Text>
        </View>
        <View style={{ flexDirection: "row", gap: px(16), flexWrap: "wrap", justifyContent: "center" }}>
          {chips.map((c) => (
            <View key={c} style={{ borderWidth: 1, borderColor: colors.line, borderRadius: px(9999), paddingVertical: px(8), paddingHorizontal: px(20) }}>
              <Text style={type(22, 400, { color: colors.muted })} numberOfLines={1}>{c}</Text>
            </View>
          ))}
        </View>
        <Button label={t("video.backToFolder")} primary hasTVPreferredFocus height={80} onPress={nav.back} />
      </View>
    </View>
  );
}
