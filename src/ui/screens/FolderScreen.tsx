import React, { useCallback, useEffect, useMemo, useState } from "react";
import { FlatList, Text, View } from "react-native";
import { mediaKind, partitionForTv, userMessage, type FileItem, type FolderItem } from "@/core";
import { useAccount } from "../account";
import { Focusable } from "../components/Focusable";
import { Icon, PlayGlyph } from "../components/Icon";
import { RailLayout, RAIL_COLLAPSED } from "../components/Rail";
import { EmptyOrError, FolderCard, Loading, MediaTile } from "../components/Tiles";
import { useOpenFile } from "../hooks";
import { useNav } from "../nav";
import { api } from "../services";
import { colors, px, type } from "../theme";
import { t } from "@/i18n";

const PER_PAGE = 200;

interface Listing {
  folders: FolderItem[];
  media: FileItem[];
  hidden: number;
  breadcrumbs: { id: string; name: string }[];
  page: number;
  totalPages: number;
}

/**
 * Folder design: subfolders, then a grid of photos and videos. Other file
 * types are hidden with "N other files not shown on TV" so nobody thinks files
 * are missing. folderId null = the workspace root (the Folders section).
 */
export function FolderScreen({ folderId, title, trail, asSection = false }: { folderId: string | null; title: string; trail: string[]; asSection?: boolean }) {
  const { workspace } = useAccount();
  const nav = useNav();
  const open = useOpenFile();
  const [sort, setSort] = useState<"newest" | "oldest">("newest");
  const [listing, setListing] = useState<Listing | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const load = useCallback(
    async (page: number) => {
      if (!workspace) return;
      try {
        const r = await api.listFolder({ workspaceId: workspace.id, folderId, page, perPage: PER_PAGE, sort });
        const { media, hidden } = partitionForTv(r.files);
        setListing((prev) =>
          page === 1 || !prev
            ? { folders: r.folders, media, hidden, breadcrumbs: r.breadcrumbs, page, totalPages: r.pagination?.total_pages ?? 1 }
            : { ...prev, media: [...prev.media, ...media], hidden: prev.hidden + hidden, page, totalPages: r.pagination?.total_pages ?? prev.totalPages },
        );
        setError(null);
      } catch (e) {
        setError(e);
      }
    },
    [workspace, folderId, sort],
  );

  useEffect(() => {
    setListing(null);
    void load(1);
  }, [load]);

  const loadMore = useCallback(async () => {
    if (!listing || loadingMore || listing.page >= listing.totalPages) return;
    setLoadingMore(true);
    await load(listing.page + 1);
    setLoadingMore(false);
  }, [listing, loadingMore, load]);

  // Every folder keeps the rail (not just the Folders root), so the grid is
  // always laid out beside it.
  const cols = 6;
  const contentWidth = 1920 - 96 * 2 - (RAIL_COLLAPSED - 24);
  const tile = Math.floor((contentWidth - (cols - 1) * 20) / cols);

  const counts = useMemo(() => {
    if (!listing) return "";
    const photos = listing.media.filter((f) => mediaKind(f) === "photo").length;
    const videos = listing.media.length - photos;
    const parts: string[] = [];
    if (listing.folders.length) parts.push(t("count.folders", { count: listing.folders.length }));
    if (photos) parts.push(t("count.photos", { count: photos }));
    if (videos) parts.push(t("count.videos", { count: videos }));
    return parts.join(" · ");
  }, [listing]);

  const crumbs = asSection ? [] : [...trail, ...(listing?.breadcrumbs.slice(0, -1).map((b) => b.name) ?? [])].slice(-3);
  const path = [...crumbs, title].join(" / ");
  const photos = listing?.media.filter((f) => mediaKind(f) === "photo") ?? [];

  const header = (
    <View style={{ gap: px(36), paddingBottom: px(36) }}>
      <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: px(32) }}>
        <View style={{ gap: px(12), flex: 1 }}>
          {crumbs.length ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: px(12) }}>
              {crumbs.map((c, i) => (
                <React.Fragment key={`${c}${i}`}>
                  {i > 0 ? <Icon name="chevronRight" size={14} strokeWidth={2} color={colors.muted} /> : null}
                  <Text style={type(22, 400, { color: colors.muted, flexShrink: 1 })} numberOfLines={1}>{c}</Text>
                </React.Fragment>
              ))}
            </View>
          ) : null}
          <Text style={type(60, 700, { letterSpacing: px(-1.2) })} numberOfLines={1}>{title}</Text>
          {counts ? <Text style={type(22, 400, { color: colors.muted })}>{counts}</Text> : null}
        </View>
        <View style={{ flexDirection: "row", gap: px(16) }}>
          {photos.length > 1 ? (
            <OutlineButton
              label={t("common.playSlideshow")}
              icon={(f) => <PlayGlyph size={22} color={f ? colors.focusInk : colors.ink} />}
              onPress={() => nav.push({ name: "slideshowOptions", items: listing?.media ?? [], title })}
            />
          ) : null}
          <OutlineButton
            label={sort === "newest" ? t("folder.sort.newest") : t("folder.sort.oldest")}
            trailing={(f) => <Icon name="chevronDown" size={18} strokeWidth={2} color={f ? colors.focusInk : colors.ink} />}
            onPress={() => setSort((s) => (s === "newest" ? "oldest" : "newest"))}
          />
        </View>
      </View>
      {listing && listing.folders.length ? (
        <FlatList
          horizontal
          data={listing.folders}
          keyExtractor={(f) => f.id}
          renderItem={({ item, index }) => (
            <FolderCard folder={item} height={100} hasTVPreferredFocus={index === 0} onPress={() => nav.push({ name: "folder", folderId: item.id, title: item.name, trail: [...crumbs, title] })} />
          )}
          ItemSeparatorComponent={() => <View style={{ width: px(20) }} />}
          // Room for the first card's focus ring (see Row in Tiles.tsx).
          style={{ overflow: "visible", marginStart: -px(24) }}
          contentContainerStyle={{ paddingVertical: px(10), paddingHorizontal: px(24) }}
          showsHorizontalScrollIndicator={false}
          removeClippedSubviews={false}
        />
      ) : null}
    </View>
  );

  let body: React.ReactNode;
  if (!listing && !error) body = <Loading />;
  else if (!listing) body = <EmptyOrError title={t("folder.error")} detail={userMessage(error)} action={{ label: t("common.tryAgain"), onPress: () => void load(1) }} />;
  else
    body = (
      <FlatList
        key={cols}
        data={listing.media}
        numColumns={cols}
        keyExtractor={(f) => f.id}
        ListHeaderComponent={header}
        columnWrapperStyle={{ gap: px(20) }}
        // Starts 24 px left of the page edge so the first column's focus ring
        // isn't clipped by the list; the padding puts everything back in place.
        style={{ marginStart: -px(24) }}
        contentContainerStyle={{ gap: px(20), paddingBottom: px(72), paddingStart: px(34), paddingEnd: px(10) }}
        renderItem={({ item, index }) => (
          <MediaTile file={item} size={tile} hasTVPreferredFocus={listing.folders.length === 0 && index === 0} onPress={() => open(item, listing.media, title, path)} />
        )}
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        removeClippedSubviews={false}
        ListEmptyComponent={
          listing.folders.length === 0 ? <Text style={type(26, 400, { color: colors.muted })}>{t("folder.empty")}</Text> : null
        }
        ListFooterComponent={
          listing.hidden > 0 ? (
            <Text style={type(20, 400, { color: colors.muted, marginTop: px(16) })}>
              {t("folder.hidden", { count: listing.hidden })}
            </Text>
          ) : null
        }
      />
    );

  const content = <View style={{ flex: 1, paddingTop: px(56), paddingHorizontal: px(72) }}>{body}</View>;
  return <RailLayout section="folders" atRoot={asSection}>{content}</RailLayout>;
}

function OutlineButton({
  label,
  onPress,
  icon,
  trailing,
}: {
  label: string;
  onPress: () => void;
  icon?: (focused: boolean) => React.ReactNode;
  trailing?: (focused: boolean) => React.ReactNode;
}) {
  return (
    <Focusable radius={14} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
      {(f) => (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: px(12),
            borderWidth: 2,
            borderColor: f ? colors.focusFill : colors.lineStrong,
            backgroundColor: f ? colors.focusFill : "transparent",
            borderRadius: px(14),
            paddingVertical: px(16),
            paddingHorizontal: px(28),
          }}
        >
          {icon?.(f)}
          <Text style={type(24, 600, { color: f ? colors.focusInk : colors.ink })}>{label}</Text>
          {trailing?.(f)}
        </View>
      )}
    </Focusable>
  );
}
