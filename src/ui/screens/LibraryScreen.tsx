import React, { useCallback, useEffect, useState } from "react";
import { FlatList, Text, View } from "react-native";
import { partitionForTv, userMessage, type FileItem, type FolderItem, type LibraryItem, type LibraryKind } from "@/core";
import { useAccount } from "../account";
import { Focusable } from "../components/Focusable";
import { RailLayout, RAIL_COLLAPSED } from "../components/Rail";
import { EmptyOrError, FolderCard, Loading, MediaTile } from "../components/Tiles";
import { useAsync, useOpenFile } from "../hooks";
import { useNav, type Section } from "../nav";
import { api } from "../services";
import { colors, px, type } from "../theme";
import { t } from "@/i18n";

const COLS = 6;
const TILE = Math.floor((1920 - RAIL_COLLAPSED - 72 - 96 - (COLS - 1) * 20) / COLS);

function SectionHeader({ title, sub }: { title: string; sub?: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "baseline", gap: px(20), paddingBottom: px(36) }}>
      <Text style={type(44, 700, { letterSpacing: px(-0.88) })}>{title}</Text>
      {sub ? <Text style={type(24, 400, { color: colors.muted })}>{sub}</Text> : null}
    </View>
  );
}

function Shell({ section, children }: { section: Section; children: React.ReactNode }) {
  return (
    <RailLayout section={section}>
      <View style={{ flex: 1, paddingTop: px(56), paddingStart: px(72), paddingEnd: px(96) }}>{children}</View>
    </RailLayout>
  );
}

/** Photos / Videos: the whole workspace's timeline (GET /api/library), keyset-paged. */
export function LibraryScreen({ kind }: { kind: LibraryKind }) {
  const { workspace } = useAccount();
  const open = useOpenFile();
  const nav = useNav();
  const [items, setItems] = useState<LibraryItem[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [total, setTotal] = useState<number | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const title = kind === "photos" ? t("nav.photos") : t("nav.videos");

  const load = useCallback(
    async (after: string | null) => {
      if (!workspace) return;
      setBusy(true);
      try {
        const r = await api.library({ workspaceId: workspace.id, kind, limit: 60, cursor: after, tzOffsetMin: -new Date().getTimezoneOffset() });
        const files = r.months.flatMap((m) => m.files);
        setItems((prev) => (after && prev ? [...prev, ...files] : files));
        setCursor(r.next_cursor);
        if (r.total !== undefined) setTotal(r.total);
        setError(null);
      } catch (e) {
        setError(e);
      } finally {
        setBusy(false);
      }
    },
    [workspace, kind],
  );

  useEffect(() => {
    setItems(null);
    void load(null);
  }, [load]);

  let body: React.ReactNode;
  if (!items && !error) body = <Loading />;
  else if (!items) body = <EmptyOrError title={kind === "photos" ? t("library.photos.error") : t("library.videos.error")} detail={userMessage(error)} action={{ label: t("common.tryAgain"), onPress: () => void load(null) }} />;
  else if (items.length === 0) body = <EmptyOrError title={kind === "photos" ? t("library.photos.empty") : t("library.videos.empty")} detail={kind === "photos" ? t("library.photos.emptyDetail") : t("library.videos.emptyDetail")} />;
  else
    body = (
      <FlatList
        data={items}
        numColumns={COLS}
        keyExtractor={(f) => f.id}
        columnWrapperStyle={{ gap: px(20) }}
        // Starts 24 px left of the page edge so the first column's focus ring
        // isn't clipped by the list; the padding puts the tiles back in place.
        style={{ marginStart: -px(24) }}
        contentContainerStyle={{ gap: px(20), paddingBottom: px(72), paddingStart: px(34), paddingEnd: px(10), paddingTop: px(10) }}
        renderItem={({ item, index }) => <MediaTile file={item} size={TILE} hasTVPreferredFocus={index === 0} onPress={() => open(item, items, title)} />}
        onEndReached={() => {
          if (cursor && !busy) void load(cursor);
        }}
        onEndReachedThreshold={0.5}
        removeClippedSubviews={false}
        ListHeaderComponent={
          kind === "photos" && items.length > 1 ? (
            <View style={{ flexDirection: "row", paddingBottom: px(24) }}>
              <Focusable radius={14} onPress={() => nav.push({ name: "slideshowOptions", items, title })} accessibilityRole="button">
                {(f) => (
                  <View style={{ borderWidth: 2, borderColor: f ? colors.focusFill : colors.lineStrong, backgroundColor: f ? colors.focusFill : "transparent", borderRadius: px(14), paddingVertical: px(16), paddingHorizontal: px(28) }}>
                    <Text style={type(24, 600, { color: f ? colors.focusInk : colors.ink })}>{t("common.playSlideshow")}</Text>
                  </View>
                )}
              </Focusable>
            </View>
          ) : null
        }
      />
    );

  return (
    <Shell section={kind}>
      <SectionHeader title={title} sub={total !== undefined ? t(kind === "photos" ? "count.photos" : "count.videos", { count: total }) : workspace?.name} />
      {body}
    </Shell>
  );
}

/** Favourites (Places): favourite folders and photos/videos (GET /api/favourites). */
export function FavouritesScreen() {
  const { workspace } = useAccount();
  const nav = useNav();
  const open = useOpenFile();
  const { data, error, loading, reload } = useAsync(
    async () => {
      if (!workspace) return undefined;
      const r = await api.favourites(workspace.id);
      return { folders: r.folders, files: partitionForTv(r.files).media };
    },
    [workspace?.id],
  );
  type Item = { kind: "folder"; f: FolderItem } | { kind: "file"; f: FileItem };
  const items: Item[] = data ? [...data.folders.map((f) => ({ kind: "folder" as const, f })), ...data.files.map((f) => ({ kind: "file" as const, f }))] : [];

  let body: React.ReactNode;
  if (loading && !data) body = <Loading />;
  else if (error && !data) body = <EmptyOrError title={t("favourites.error")} detail={userMessage(error)} action={{ label: t("common.tryAgain"), onPress: reload }} />;
  else if (!items.length) body = <EmptyOrError title={t("favourites.empty")} detail={t("favourites.emptyDetail")} />;
  else
    body = (
      <FlatList
        data={items}
        numColumns={COLS}
        keyExtractor={(x) => `${x.kind}:${x.f.id}`}
        columnWrapperStyle={{ gap: px(20) }}
        // Starts 24 px left of the page edge so the first column's focus ring
        // isn't clipped by the list; the padding puts the tiles back in place.
        style={{ marginStart: -px(24) }}
        contentContainerStyle={{ gap: px(20), paddingBottom: px(72), paddingStart: px(34), paddingEnd: px(10), paddingTop: px(10) }}
        removeClippedSubviews={false}
        renderItem={({ item, index }) =>
          item.kind === "folder" ? (
            <FolderCard folder={item.f} width={TILE} height={TILE} hasTVPreferredFocus={index === 0} onPress={() => nav.push({ name: "folder", folderId: item.f.id, title: item.f.name, trail: ["Favourites"] })} />
          ) : (
            <MediaTile file={item.f} size={TILE} hasTVPreferredFocus={index === 0} onPress={() => open(item.f, data?.files ?? [], t("nav.favourites"))} />
          )
        }
      />
    );
  return (
    <Shell section="favourites">
      <SectionHeader title={t("nav.favourites")} sub={workspace?.name} />
      {body}
    </Shell>
  );
}

/**
 * Shared with me (Places): no route is on the tv allowlist for it yet
 * (contract §2), so it stays in the menu with a "Coming soon" state and calls
 * nothing. Spaces shared with you are still reachable from the workspace
 * switcher (GET /api/workspaces).
 */
export function SharedScreen() {
  return (
    <Shell section="shared">
      <SectionHeader title={t("nav.shared")} />
      <EmptyOrError title={t("shared.comingSoon")} detail={t("shared.comingSoonDetail")} />
    </Shell>
  );
}
