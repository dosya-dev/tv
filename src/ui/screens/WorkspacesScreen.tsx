import React from "react";
import { ScrollView, Text, TVFocusGuideView, View } from "react-native";
import type { Workspace } from "@/core";
import { useAccount } from "../account";
import { Focusable } from "../components/Focusable";
import { Icon } from "../components/Icon";
import { WorkspaceIcon } from "../components/WorkspaceIcon";
import { useNav } from "../nav";
import { colors, px, type } from "../theme";
import { t } from "@/i18n";

/** Workspaces design: a side panel over the page, My workspaces / Shared with you. */
export function WorkspacesScreen() {
  const { mine, sharedWithMe, workspace, setWorkspace } = useAccount();
  const nav = useNav();
  const choose = (w: Workspace) => {
    setWorkspace(w.id);
    nav.root("home");
  };

  return (
    <View style={{ flex: 1, backgroundColor: "rgba(19,19,19,0.75)" }}>
      <TVFocusGuideView
        autoFocus
        trapFocusUp
        trapFocusDown
        trapFocusLeft
        trapFocusRight
        style={{ position: "absolute", top: 0, start: 0, bottom: 0, width: px(760), backgroundColor: colors.card, borderEndWidth: 1, borderEndColor: colors.line, paddingVertical: px(72), paddingHorizontal: px(64), gap: px(40) }}
      >
        <Text style={type(48, 700, { letterSpacing: px(-0.48) })}>{t("workspaces.title")}</Text>
        <ScrollView contentContainerStyle={{ gap: px(40) }} showsVerticalScrollIndicator={false}>
          <Group title={t("workspaces.mine")} items={mine} current={workspace?.id} onChoose={choose} />
          {sharedWithMe.length ? <Group title={t("workspaces.shared")} items={sharedWithMe} current={workspace?.id} onChoose={choose} shared /> : null}
        </ScrollView>
        <Text style={type(20, 400, { color: colors.muted })}>{t("workspaces.backToClose")}</Text>
      </TVFocusGuideView>
    </View>
  );
}

function Group({ title, items, current, onChoose, shared = false }: { title: string; items: Workspace[]; current?: string; onChoose: (w: Workspace) => void; shared?: boolean }) {
  return (
    <View style={{ gap: px(16) }}>
      <Text style={type(22, 500, { color: colors.muted, letterSpacing: px(0.88) })}>{title}</Text>
      {items.map((w) => {
        const isCurrent = w.id === current;
        return (
          // The list scrolls, so a ring drawn outside the row would be clipped; the white fill is the focus.
          <Focusable key={w.id} radius={16} ring="none" hasTVPreferredFocus={isCurrent} onPress={() => onChoose(w)} accessibilityLabel={w.name} accessibilityState={{ selected: isCurrent }}>
            {(f) => (
              <View style={{ height: px(104), borderRadius: px(16), paddingHorizontal: px(24), flexDirection: "row", alignItems: "center", gap: px(20), backgroundColor: f ? colors.focusFill : "transparent" }}>
                <WorkspaceIcon workspace={w} size={60} />
                <View style={{ flex: 1, gap: px(4) }}>
                  <Text style={type(26, 600, { color: f ? colors.focusInk : colors.ink })} numberOfLines={1}>{w.name}</Text>
                  {shared && w.owner_name ? <Text style={type(20, 400, { color: f ? colors.focusSub : colors.muted })}>{t("workspaces.sharedBy", { name: w.owner_name })}</Text> : null}
                </View>
                {isCurrent ? <Icon name="check" strokeWidth={2.2} color={f ? colors.focusInk : colors.ink} /> : null}
              </View>
            )}
          </Focusable>
        );
      })}
    </View>
  );
}
