import React, { useEffect, useRef } from "react";
import { Animated, Easing, ScrollView, Text, View } from "react-native";
import { partitionForTv, timeLeft, userMessage, type ContinueWatchingItem, type FileItem, type LibraryItem } from "@/core";
import { useAccount } from "../account";
import { Focusable } from "../components/Focusable";
import { RailLayout } from "../components/Rail";
import { Thumb } from "../components/Thumb";
import { EmptyOrError, FolderCard, Loading, MediaTile, Row } from "../components/Tiles";
import { useAsync, useOpenFile } from "../hooks";
import { useNav } from "../nav";
import { api } from "../services";
import { colors, px, RING_GAP, RING_WIDTH, type } from "../theme";
import { t } from "@/i18n";

interface HomeData {
  continueItems: ContinueWatchingItem[];
  recent: LibraryItem[];
  favourites: { files: FileItem[]; folders: { id: string; name: string; file_count: number }[] };
  folders: { id: string; name: string; file_count: number }[];
}

const flat = (p: { months: { files: LibraryItem[] }[] }) => p.months.flatMap((m) => m.files);

async function loadHome(workspaceId: string): Promise<HomeData> {
  const tz = -new Date().getTimezoneOffset();
  // Each row degrades on its own: a missing route (continue-watching before
  // the API ships it) or a failed row never blanks the whole screen.
  const [cw, photos, videos, favs, root] = await Promise.allSettled([
    api.continueWatching(20),
    api.library({ workspaceId, kind: "photos", limit: 16, tzOffsetMin: tz }),
    api.library({ workspaceId, kind: "videos", limit: 10, tzOffsetMin: tz }),
    api.favourites(workspaceId),
    api.listFolder({ workspaceId, folderId: null, perPage: 50, sort: "name_asc" }),
  ]);
  if (photos.status === "rejected" && root.status === "rejected") throw photos.reason;
  const recent = [...(photos.status === "fulfilled" ? flat(photos.value) : []), ...(videos.status === "fulfilled" ? flat(videos.value) : [])]
    .sort((a, b) => b.taken_at - a.taken_at)
    .slice(0, 16);
  const fav = favs.status === "fulfilled" ? favs.value : { files: [], folders: [] };
  return {
    continueItems: cw.status === "fulfilled" ? cw.value : [],
    recent,
    favourites: { files: partitionForTv(fav.files).media, folders: fav.folders },
    folders: root.status === "fulfilled" ? root.value.folders : [],
  };
}

/** Home design: rail + rows (Continue watching, Recent, Favourites, Folders). */
export function HomeScreen() {
  const { workspace } = useAccount();
  const nav = useNav();
  const open = useOpenFile();
  const { data, error, loading, reload } = useAsync(() => (workspace ? loadHome(workspace.id) : Promise.resolve(undefined)), [workspace?.id]);

  let body: React.ReactNode;
  if (!workspace || (loading && !data)) body = <Loading />;
  else if (error && !data) body = <EmptyOrError title={t("home.error.title")} detail={userMessage(error)} action={{ label: t("common.tryAgain"), onPress: reload }} />;
  else if (data) {
    const rows: React.ReactNode[] = [];
    let first = true;
    const takeFirst = () => {
      const f = first;
      first = false;
      return f;
    };
    if (data.continueItems.length) {
      const pf = takeFirst();
      rows.push(
        <Row
          key="cw"
          title={t("home.row.continue")}
          data={data.continueItems}
          keyOf={(c) => c.file_id}
          gap={28}
          height={320}
          render={(c, i) => <ContinueCard item={c} hasTVPreferredFocus={pf && i === 0} onPress={() => nav.push({ name: "video", file: { id: c.file_id, name: c.name, size_bytes: 0, mime_type: "video/mp4", extension: null, created_at: c.updated_at }, folderPath: prettyPath(c.folder_path) })} />}
        />,
      );
    }
    if (data.recent.length) {
      const pf = takeFirst();
      rows.push(<Row key="recent" title={t("home.row.recent")} data={data.recent} keyOf={(f) => f.id} height={240} render={(f, i) => <MediaTile file={f} size={212} hasTVPreferredFocus={pf && i === 0} onPress={() => open(f, data.recent, t("home.row.recent"))} />} />);
    }
    if (data.favourites.files.length || data.favourites.folders.length) {
      const pf = takeFirst();
      type Fav = { kind: "file"; f: FileItem } | { kind: "folder"; f: { id: string; name: string; file_count: number } };
      const favs: Fav[] = [...data.favourites.folders.map((f) => ({ kind: "folder" as const, f })), ...data.favourites.files.map((f) => ({ kind: "file" as const, f }))];
      rows.push(
        <Row
          key="fav"
          title={t("nav.favourites")}
          data={favs}
          keyOf={(x) => `${x.kind}:${x.f.id}`}
          height={240}
          render={(x, i) =>
            x.kind === "folder" ? (
              <FolderCard folder={x.f} height={212} hasTVPreferredFocus={pf && i === 0} onPress={() => nav.push({ name: "folder", folderId: x.f.id, title: x.f.name, trail: ["Favourites"] })} />
            ) : (
              <MediaTile file={x.f} size={212} hasTVPreferredFocus={pf && i === 0} onPress={() => open(x.f, data.favourites.files, t("nav.favourites"))} />
            )
          }
        />,
      );
    }
    if (data.folders.length) {
      const pf = takeFirst();
      rows.push(<Row key="folders" title={t("nav.folders")} data={data.folders} keyOf={(f) => f.id} height={148} render={(f, i) => <FolderCard folder={f} hasTVPreferredFocus={pf && i === 0} onPress={() => nav.push({ name: "folder", folderId: f.id, title: f.name, trail: [t("nav.folders")] })} />} />);
    }
    body = rows.length ? (
      // The ScrollView clips to its bounds: start it 24 px further left (and pad
      // the content back) so the first tile's focus ring isn't cut off.
      <ScrollView style={{ marginStart: -px(24) }} contentContainerStyle={{ gap: px(44), paddingBottom: px(96), paddingStart: px(24) }} showsVerticalScrollIndicator={false}>
        {rows}
      </ScrollView>
    ) : (
      <EmptyOrError title={t("home.empty.title")} detail={t("home.empty.detail")} />
    );
  }

  return (
    <RailLayout section="home">
      <View style={{ flex: 1, paddingTop: px(56), paddingStart: px(72), gap: px(44) }}>
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: px(20) }}>
          <Text style={type(44, 700, { letterSpacing: px(-0.88) })}>{t("nav.home")}</Text>
          {workspace ? <Text style={type(24, 400, { color: colors.muted })}>{workspace.name}</Text> : null}
        </View>
        {body}
      </View>
    </RailLayout>
  );
}

/** continue-watching `folder_path` is "/A/B" ("/" = root) -> "A / B", or null. */
function prettyPath(p: string | null): string | null {
  const parts = (p ?? "").split("/").filter(Boolean);
  return parts.length ? parts.join(" / ") : null;
}

/** A wide poster can't shrink by scale without uneven gaps, so its edges move in instead. */
function PosterInset({ focused, children }: { focused: boolean; children: React.ReactNode }) {
  const inset = useRef(new Animated.Value(focused ? 1 : 0)).current;
  useEffect(() => {
    const anim = Animated.timing(inset, { toValue: focused ? 1 : 0, duration: 150, easing: Easing.out(Easing.cubic), useNativeDriver: false });
    anim.start();
    return () => anim.stop();
  }, [focused, inset]);
  const edge = inset.interpolate({ inputRange: [0, 1], outputRange: [0, px(RING_GAP + RING_WIDTH)] });
  return (
    <Animated.View
      style={{
        position: "absolute",
        top: edge,
        left: edge,
        right: edge,
        bottom: edge,
        borderRadius: inset.interpolate({ inputRange: [0, 1], outputRange: [px(16), px(16 - RING_GAP - RING_WIDTH / 2)] }),
        overflow: "hidden",
        backgroundColor: colors.card,
      }}
    >
      {children}
    </Animated.View>
  );
}

function ContinueCard({ item, onPress, hasTVPreferredFocus }: { item: ContinueWatchingItem; onPress: () => void; hasTVPreferredFocus?: boolean }) {
  const pct = item.duration_s > 0 ? Math.min(100, (item.position_s / item.duration_s) * 100) : 0;
  return (
    <Focusable ring="none" radius={16} onPress={onPress} hasTVPreferredFocus={hasTVPreferredFocus} accessibilityLabel={`${item.name}, ${timeLeft(item.position_s, item.duration_s)}`}>
      {(focused) => (
        <View style={{ width: px(390), gap: px(14) }}>
          {/* Same focus as the photo tiles: the poster pulls in, one white ring on the card's own edge. */}
          <View style={{ width: px(390), height: px(220) }}>
            <PosterInset focused={focused}>
              <Thumb fileId={item.file_id} width={512} uri={item.poster_url ?? undefined} style={{ width: "100%", height: "100%" }} compact />
              <View style={{ position: "absolute", start: px(16), end: px(16), bottom: px(14), height: px(6), borderRadius: px(3), backgroundColor: "rgba(255,255,255,0.3)" }}>
                <View style={{ width: `${pct}%`, height: px(6), borderRadius: px(3), backgroundColor: colors.white }} />
              </View>
            </PosterInset>
            {focused ? <View pointerEvents="none" style={{ position: "absolute", top: 0, start: 0, end: 0, bottom: 0, borderRadius: px(16), borderWidth: px(RING_WIDTH), borderColor: colors.white }} /> : null}
          </View>
          <View style={{ gap: px(4) }}>
            <Text style={type(24, 600)} numberOfLines={1}>{item.name.replace(/\.[^.]+$/, "")}</Text>
            <Text style={type(20, 400, { color: colors.muted })}>{timeLeft(item.position_s, item.duration_s)}</Text>
          </View>
        </View>
      )}
    </Focusable>
  );
}
