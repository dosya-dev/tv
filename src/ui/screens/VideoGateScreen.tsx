import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { formatClock, formatDate, formatDuration, isApiError, shouldOfferResume, userMessage, videoPlayability, type FileItem, type PositionRecord } from "@/core";
import { Icon, PlayGlyph } from "../components/Icon";
import { Thumb } from "../components/Thumb";
import { Button, EmptyOrError, Loading } from "../components/Tiles";
import { useNav } from "../nav";
import { api, platform } from "../services";
import { colors, px, type } from "../theme";
import { t } from "@/i18n";

/**
 * Before playing: check the container plays on this TV (Unsupported design if
 * not), then read the saved position (contract §3 GET position). With a
 * resumable record show the Resume design; otherwise go straight to the player.
 */
export function VideoGateScreen({ file: initial, folderPath }: { file: FileItem; folderPath: string | null }) {
  const nav = useNav();
  const [file, setFile] = useState<FileItem>(initial);
  const [record, setRecord] = useState<PositionRecord | null | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        // Fresh metadata (continue-watching rows carry only the name) + the saved position.
        const [detail, pos] = await Promise.all([api.file(initial.id).catch((e) => (isApiError(e) && e.kind !== "network" ? Promise.reject(e) : initial)), api.getPosition(initial.id).catch(() => null)]);
        if (!live) return;
        setFile(detail);
        if (videoPlayability(detail, platform) === "unsupported") {
          nav.replace({ name: "unsupported", file: detail, folderPath, reason: "format" });
          return;
        }
        if (shouldOfferResume(pos)) setRecord(pos);
        else nav.replace({ name: "player", file: detail, folderPath, startAt: 0 });
      } catch (e) {
        if (!live) return;
        if (isApiError(e) && (e.kind === "not_found" || e.kind === "forbidden")) nav.replace({ name: "unsupported", file: initial, folderPath, reason: "gone" });
        else setError(e);
      }
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial.id]);

  if (error) return <EmptyOrError title={t("video.error")} detail={userMessage(error, "video")} action={{ label: t("common.back"), onPress: nav.back }} />;
  if (!record) return <View style={{ flex: 1, backgroundColor: colors.black }}><Loading /></View>;

  const pct = record.duration_s > 0 ? Math.min(100, (record.position_s / record.duration_s) * 100) : 0;
  const name = file.name.replace(/\.[^.]+$/, "");
  const stopped = record.device_name ? t("video.stoppedAtOn", { time: formatClock(record.position_s), device: record.device_name }) : t("video.stoppedAt", { time: formatClock(record.position_s) });

  return (
    <View style={{ flex: 1, backgroundColor: colors.black }}>
      <Thumb fileId={file.id} width={1600} style={{ position: "absolute", width: "100%", height: "100%" }} />
      <View style={{ position: "absolute", top: 0, start: 0, end: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.72)" }} />
      <View style={{ position: "absolute", start: px(120), top: 0, bottom: 0, width: px(900), justifyContent: "center", gap: px(40) }}>
        <View style={{ gap: px(14) }}>
          {folderPath ? <Text style={type(24, 400, { color: colors.muted })}>{folderPath}</Text> : null}
          <Text style={type(80, 700, { letterSpacing: px(-1.6), lineHeight: px(84) })} numberOfLines={2}>{name}</Text>
          <Text style={type(26, 400, { color: colors.muted })}>
            {record.duration_s > 0 ? `${formatDuration(record.duration_s)} · ` : ""}
            {formatDate(file.created_at)}
          </Text>
        </View>
        <View style={{ gap: px(12), width: px(640) }}>
          <View style={{ height: px(8), borderRadius: px(4), backgroundColor: "rgba(255,255,255,0.25)" }}>
            <View style={{ width: `${pct}%`, height: px(8), borderRadius: px(4), backgroundColor: colors.white }} />
          </View>
          <Text style={type(22, 400, { color: colors.muted })}>{stopped}</Text>
        </View>
        <View style={{ gap: px(18), width: px(520) }}>
          <Button
            label={t("video.resumeFrom", { time: formatClock(record.position_s) })}
            primary
            surface={colors.black}
            hasTVPreferredFocus
            icon={<PlayGlyph size={24} color={colors.focusInk} />}
            onPress={() => nav.replace({ name: "player", file, folderPath, startAt: record.position_s })}
          />
          <Button
            label={t("video.startOver")}
            surface={colors.black}
            icon={(filled) => <Icon name="restart" size={24} strokeWidth={2} color={filled ? colors.focusInk : colors.ink} />}
            onPress={() => nav.replace({ name: "player", file, folderPath, startAt: 0 })}
          />
        </View>
      </View>
    </View>
  );
}
