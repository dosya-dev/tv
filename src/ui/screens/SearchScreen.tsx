import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Platform, Text, TextInput, View } from "react-native";
import { isApiError, partitionForTv, userMessage, type FileItem } from "@/core";
import { useAccount } from "../account";
import { Icon } from "../components/Icon";
import { RailLayout, RAIL_COLLAPSED } from "../components/Rail";
import { EmptyOrError, MediaTile } from "../components/Tiles";
import { useOpenFile } from "../hooks";
import { api } from "../services";
import { colors, px, type } from "../theme";
import { isRtl, t } from "@/i18n";

const COLS = 6;
const TILE = Math.floor((1920 - RAIL_COLLAPSED - 72 - 96 - (COLS - 1) * 20) / COLS);
/** Typing on a TV is slow; wait for a pause before asking. */
const DEBOUNCE_MS = 600;

type State =
  | { status: "idle" }
  | { status: "searching" }
  | { status: "done"; files: FileItem[] }
  | { status: "error"; error: unknown };

/** Smart Search: find photos and videos by what's in them (GET /api/search/content). */
export function SearchScreen() {
  const { workspace } = useAccount();
  const open = useOpenFile();
  const [query, setQuery] = useState("");
  const [state, setState] = useState<State>({ status: "idle" });
  const [fieldFocused, setFieldFocused] = useState(false);
  const latest = useRef(0);

  const search = (q: string) => {
    const ask = ++latest.current;
    if (!workspace || !q.trim()) {
      setState({ status: "idle" });
      return;
    }
    setState({ status: "searching" });
    api.contentSearch(workspace.id, q.trim()).then(
      (files) => ask === latest.current && setState({ status: "done", files: partitionForTv(files).media }),
      (error: unknown) => ask === latest.current && setState({ status: "error", error }),
    );
  };

  useEffect(() => {
    const t = setTimeout(() => search(query), DEBOUNCE_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, workspace?.id]);

  let body: React.ReactNode;
  if (state.status === "idle") body = <EmptyOrError title={t("search.idle.title")} detail={t("search.idle.examples")} />;
  else if (state.status === "searching")
    body = (
      <View style={{ paddingTop: px(80), alignItems: "center" }}>
        <ActivityIndicator size="large" color={colors.ink} />
      </View>
    );
  else if (state.status === "error") body = <EmptyOrError {...errorCopy(state.error)} />;
  else if (state.files.length === 0) body = <EmptyOrError title={t("search.none.title", { query: query.trim() })} detail={t("search.none.detail")} />;
  else
    body = (
      <FlatList
        data={state.files}
        numColumns={COLS}
        keyExtractor={(f) => f.id}
        columnWrapperStyle={{ gap: px(20) }}
        contentContainerStyle={{ gap: px(20), paddingBottom: px(72), paddingTop: px(10) }}
        renderItem={({ item }) => <MediaTile file={item} size={TILE} onPress={() => open(item, state.files, t("nav.search"))} />}
        removeClippedSubviews={false}
      />
    );

  return (
    <RailLayout section="search">
      <View style={{ flex: 1, paddingTop: px(56), paddingStart: px(72), paddingEnd: px(96), gap: px(36) }}>
        {/* tvOS draws the field itself (and opens its keyboard on Select); Android TV draws
            nothing, so there the box and its focus border are ours. */}
        <View
          style={[
            { flexDirection: "row", alignItems: "center", gap: px(24), height: px(88) },
            Platform.OS === "android"
              ? { paddingHorizontal: px(28), borderRadius: px(16), backgroundColor: colors.card, borderWidth: px(4), borderColor: fieldFocused ? colors.white : colors.line }
              : null,
          ]}
        >
          <Icon name="search" size={40} color={fieldFocused ? colors.ink : colors.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => search(query)}
            onFocus={() => setFieldFocused(true)}
            onBlur={() => setFieldFocused(false)}
            placeholder={t("search.placeholder")}
            placeholderTextColor={colors.muted}
            returnKeyType="search"
            autoCorrect={false}
            hasTVPreferredFocus
            accessibilityLabel={t("search.fieldA11y")}
            // iOS doesn't start a field at the right on its own in a right-to-left layout.
            style={[type(32, 500), { flex: 1, height: "100%" }, Platform.OS === "ios" && isRtl() ? { textAlign: "right" } : null]}
          />
        </View>
        {body}
      </View>
    </RailLayout>
  );
}

function errorCopy(e: unknown): { title: string; detail?: string } {
  if (isApiError(e)) {
    if (e.status === 402) return { title: t("search.notAvailable") };
    if (e.status === 409) return { title: t("search.off.title"), detail: t("search.off.detail") };
  }
  return { title: t("search.error"), detail: userMessage(e) };
}
