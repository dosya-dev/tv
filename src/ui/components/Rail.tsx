import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Text, TVFocusGuideView, useTVEventHandler, View, type HWEvent } from "react-native";
import { initials } from "@/core";
import { useAccount } from "../account";
import { useNav, type Section } from "../nav";
import { platformName } from "../services";
import { colors, px, type } from "../theme";
import { t, type MessageKey } from "@/i18n";
import { Focusable } from "./Focusable";
import { Icon, type IconName } from "./Icon";
import { useSlidingHighlight } from "./SlidingHighlight";
import { WorkspaceIcon } from "./WorkspaceIcon";

const MAIN: Array<{ section: Section; icon: IconName; label: MessageKey }> = [
  { section: "search", icon: "search", label: "nav.search" },
  { section: "home", icon: "home", label: "nav.home" },
  { section: "photos", icon: "photos", label: "nav.photos" },
  { section: "videos", icon: "videos", label: "nav.videos" },
  { section: "folders", icon: "folders", label: "nav.folders" },
];
const PLACES: Array<{ section: Section; icon: IconName; label: MessageKey }> = [
  { section: "favourites", icon: "favourites", label: "nav.favourites" },
  { section: "shared", icon: "shared", label: "nav.shared" },
];

const MOVE_KEYS = new Set(["left", "right", "up", "down", "swipeLeft", "swipeRight", "swipeUp", "swipeDown"]);

export const RAIL_COLLAPSED = 120;
const RAIL_EXPANDED = 520;
const OPEN_MS = 240;
const CLOSE_MS = 180;

/**
 * Left icon rail (Home design) that expands into the full menu (Menu design)
 * whenever focus enters it - i.e. pressing Left from the content opens it.
 */
export function Rail({ current, atRoot = true }: { current: Section; atRoot?: boolean }) {
  const nav = useNav();
  const { workspace, me, mine } = useAccount();
  const [expanded, setExpanded] = useState(false);
  const focusCount = useRef(0);
  const collapseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const lastMoveAt = useRef(0);

  // `expanded` is where the menu is going; `open` is the layout it is drawn
  // with. Opening switches the layout first and widens the clip over it, so
  // the labels slide into view; closing narrows the clip and switches back
  // once it is done.
  const [open, setOpen] = useState(false);
  const progress = useRef(new Animated.Value(0)).current;
  const reduceMotion = useRef(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then((v) => (reduceMotion.current = v));
  }, []);
  useEffect(() => {
    if (expanded) setOpen(true);
    const anim = Animated.timing(progress, {
      toValue: expanded ? 1 : 0,
      duration: reduceMotion.current ? 0 : expanded ? OPEN_MS : CLOSE_MS,
      easing: expanded ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: false, // width
    });
    anim.start(({ finished }) => {
      if (finished && !expanded) setOpen(false);
    });
    return () => anim.stop();
  }, [expanded, progress]);

  // Expand only when the person moves into the menu. A screen that is still
  // loading has nothing else to focus, so the focus engine parks focus here
  // until the content arrives; expanding on that would flash the menu open.
  // Android delivers the key after the focus change, tvOS may deliver it
  // before, so both orders are handled.
  useTVEventHandler((e: HWEvent) => {
    if (!MOVE_KEYS.has(e.eventType)) return;
    lastMoveAt.current = Date.now();
    if (focusCount.current > 0) setExpanded(true);
  });

  const onItemFocus = (focused: boolean) => {
    focusCount.current += focused ? 1 : -1;
    if (collapseTimer.current) clearTimeout(collapseTimer.current);
    if (focused) {
      if (Date.now() - lastMoveAt.current < 400) setExpanded(true);
    } else
      collapseTimer.current = setTimeout(() => {
        if (focusCount.current <= 0) {
          focusCount.current = 0;
          setExpanded(false);
        }
      }, 60);
  };

  // One highlight for the whole menu (workspace included) that slides and
  // resizes to whichever item is focused.
  const hl = useSlidingHighlight<Section | "workspace">();

  const isOwner = !!workspace && mine.some((w) => w.id === workspace.id);

  const item = (it: { section: Section; icon: IconName; label: MessageKey }) => {
    const isCurrent = it.section === current;
    return (
      <Focusable
        key={it.section}
        radius={14}
        ring="none"
        onFocusChange={(f) => {
          onItemFocus(f);
          if (f) hl.focus(it.section);
          else hl.blur(it.section);
        }}
        onLayout={hl.layout(it.section)}
        // The page you're on reloads (and inside a subfolder goes back to its root).
        onPress={() => nav.root(it.section)}
        accessibilityLabel={t(it.label)}
        accessibilityState={{ selected: isCurrent }}
        style={{ alignSelf: open ? "stretch" : "center" }}
      >
        {(focused) => (
          <View
            style={{
              height: px(72),
              width: open ? undefined : px(72),
              borderRadius: px(open ? 14 : 16),
              paddingHorizontal: open ? px(20) : 0,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: open ? "flex-start" : "center",
              gap: px(20),
              backgroundColor: !focused && isCurrent && !open ? colors.line : "transparent",
            }}
          >
            <Icon name={it.icon} color={focused ? colors.focusInk : isCurrent || open ? colors.ink : colors.muted} />
            {open ? (
              <>
                <Text style={type(26, 600, { color: focused ? colors.focusInk : colors.ink, flex: 1 })}>{t(it.label)}</Text>
                {isCurrent ? <View style={{ width: px(10), height: px(10), borderRadius: px(5), backgroundColor: focused ? colors.focusInk : colors.ink }} /> : null}
              </>
            ) : null}
          </View>
        )}
      </Focusable>
    );
  };

  return (
    <View style={{ width: px(RAIL_COLLAPSED), height: "100%", zIndex: 10 }}>
      {open ? (
        // The Menu design shows the page behind at 30 %.
        <Animated.View pointerEvents="none" style={{ position: "absolute", start: px(RAIL_COLLAPSED), top: 0, bottom: 0, width: px(1920), backgroundColor: "rgba(19,19,19,0.7)", opacity: progress }} />
      ) : null}
      <Animated.View
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          bottom: 0,
          overflow: "hidden",
          width: progress.interpolate({ inputRange: [0, 1], outputRange: [px(RAIL_COLLAPSED), px(RAIL_EXPANDED)] }),
          backgroundColor: progress.interpolate({ inputRange: [0, 1], outputRange: [colors.base, colors.card] }),
          borderEndWidth: 1,
          borderEndColor: progress.interpolate({ inputRange: [0, 1], outputRange: [colors.rail, colors.line] }),
        }}
      >
        <TVFocusGuideView
          autoFocus
          trapFocusUp
          trapFocusDown
          trapFocusLeft
          style={{
            height: "100%",
            width: px(open ? RAIL_EXPANDED : RAIL_COLLAPSED) - 1,
            paddingTop: px(48),
            paddingBottom: px(40),
            paddingHorizontal: open ? px(32) : 0,
            gap: px(8),
          }}
        >
          {hl.highlight(px(open ? 14 : 16))}
          {/* Workspace */}
          <Focusable
            radius={16}
            ring="none"
            onFocusChange={(f) => {
              onItemFocus(f);
              if (f) hl.focus("workspace");
              else hl.blur("workspace");
            }}
            onLayout={hl.layout("workspace")}
            onPress={() => nav.push({ name: "workspaces" })}
            accessibilityLabel={t("menu.workspaceA11y", { name: workspace?.name ?? "" })}
            style={{ alignSelf: open ? "stretch" : "center", marginBottom: px(24) }}
          >
            {(focused) => (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: px(18),
                  padding: open ? px(14) : 0,
                  paddingHorizontal: open ? px(16) : 0,
                  borderRadius: px(16),
                  borderWidth: open ? 1 : 0,
                  borderColor: focused ? "transparent" : colors.line,
                }}
              >
                <WorkspaceIcon workspace={workspace} size={60} />
                {open ? (
                  <>
                    <View style={{ flex: 1, gap: px(2) }}>
                      <Text style={type(26, 600, { color: focused ? colors.focusInk : colors.ink })} numberOfLines={1}>
                        {workspace?.name ?? t("menu.workspaceFallback")}
                      </Text>
                      <Text style={type(20, 400, { color: focused ? colors.focusSub : colors.muted })}>{isOwner ? t("menu.ownerSwitch") : t("menu.switchWorkspace")}</Text>
                    </View>
                    <Icon name="chevronDown" size={22} strokeWidth={2} color={focused ? colors.focusInk : colors.ink} />
                  </>
                ) : null}
              </View>
            )}
          </Focusable>

          {MAIN.map(item)}
          {open ? <Text style={type(20, 500, { color: colors.muted, letterSpacing: px(0.8), marginTop: px(24), marginBottom: px(8), marginStart: px(20) })}>PLACES</Text> : null}
          {PLACES.map(item)}

          <View style={{ flex: 1 }} />
          {item({ section: "settings", icon: "settings", label: "nav.settings" })}

          {open ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: px(16), paddingTop: px(12), paddingHorizontal: px(20), borderTopWidth: 1, borderTopColor: colors.line, marginTop: px(8) }}>
              <Avatar name={me?.name} size={48} />
              <View style={{ gap: px(2) }}>
                <Text style={type(22, 600)}>{me?.name ?? ""}</Text>
                <Text style={type(18, 400, { color: colors.muted })}>{platformName}</Text>
              </View>
            </View>
          ) : (
            <View style={{ alignSelf: "center", marginTop: px(8) }}>
              <Avatar name={me?.name} size={52} />
            </View>
          )}
        </TVFocusGuideView>
      </Animated.View>
    </View>
  );
}

export function Avatar({ name, size }: { name?: string | null; size: number }) {
  return (
    <View
      accessibilityLabel={name ?? undefined}
      style={{ width: px(size), height: px(size), borderRadius: px(size / 2), backgroundColor: colors.line, alignItems: "center", justifyContent: "center" }}
    >
      <Text style={type(size * 0.38, 600)}>{initials(name)}</Text>
    </View>
  );
}

/** Rail on the left, content on the right, content dimmed while the menu is open. */
export function RailLayout({ section, atRoot = true, children }: { section: Section; atRoot?: boolean; children: React.ReactNode }) {
  return (
    <View style={{ flex: 1, flexDirection: "row", backgroundColor: colors.base }}>
      <Rail current={section} atRoot={atRoot} />
      <View style={{ flex: 1, minWidth: 0 }}>{children}</View>
    </View>
  );
}
