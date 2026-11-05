import { StatusBar } from "expo-status-bar";
import React, { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { MESSAGES, type StoredSession } from "@/core";
import { AccountProvider } from "./account";
import { ActiveContext, NavProvider, type Route } from "./nav";
import { session, wipeLocalData } from "./services";
import { colors } from "./theme";
import { FolderScreen } from "./screens/FolderScreen";
import { HomeScreen } from "./screens/HomeScreen";
import { FavouritesScreen, LibraryScreen, SharedScreen } from "./screens/LibraryScreen";
import { PhotoScreen } from "./screens/PhotoScreen";
import { PlayerScreen } from "./screens/PlayerScreen";
import { SettingsScreen } from "./screens/SettingsScreen";
import { SignInScreen } from "./screens/SignInScreen";
import { SearchScreen } from "./screens/SearchScreen";
import { SlideshowOptionsScreen } from "./screens/SlideshowOptionsScreen";
import { UnsupportedScreen } from "./screens/UnsupportedScreen";
import { VideoGateScreen } from "./screens/VideoGateScreen";
import { WorkspacesScreen } from "./screens/WorkspacesScreen";
import { Loading } from "./components/Tiles";
import { LanguageScreen } from "./screens/LanguageScreen";
import { LocaleRoot } from "@/i18n/LocaleRoot";
import { t } from "@/i18n";

/** Keep the access token fresh for image headers between API calls. */
const KEEPALIVE_MS = 60_000;
const KEEPALIVE_LEAD_MS = 5 * 60_000;

export default function App() {
  return (
    <LocaleRoot>
      <Root />
    </LocaleRoot>
  );
}

function Root() {
  const [ready, setReady] = useState(false);
  const [current, setCurrent] = useState<StoredSession | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    void session.load().then((s) => {
      setCurrent(s);
      setReady(true);
    });
    return session.subscribe((s, reason) => {
      setCurrent(s);
      if (!s && (reason === "revoked" || reason === "refresh_rejected")) {
        // Revoked from Settings > Sessions, or the refresh token was refused:
        // the same wipe as a manual sign-out.
        void wipeLocalData();
        setNotice(MESSAGES.signedOut);
      }
      if (s) setNotice(null);
    });
  }, []);

  useEffect(() => {
    if (!current) return;
    const timer = setInterval(() => {
      const s = session.current();
      if (s && s.expiresAt - Date.now() < KEEPALIVE_LEAD_MS) void session.refresh().catch(() => undefined);
    }, KEEPALIVE_MS);
    return () => clearInterval(timer);
  }, [current]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.base }}>
      <StatusBar hidden />
      {!ready ? (
        <Loading />
      ) : !current ? (
        <SignInScreen notice={notice} />
      ) : (
        // Keyed by user so nothing from a previous account survives a sign-in.
        <AccountProvider key={current.user?.id ?? "signed-in"}>
          <NavProvider>{(_top, stack) => <Stack stack={stack} />}</NavProvider>
        </AccountProvider>
      )}
    </View>
  );
}

const OVERLAYS = new Set<Route["name"]>(["workspaces", "slideshowOptions", "language"]);

/**
 * Every route stays mounted so Back returns to the same tile and scroll
 * position. Only the top route is shown - plus the one beneath an overlay
 * panel. Hidden routes use display:none, which also takes them out of the
 * TV focus engine.
 */
function Stack({ stack }: { stack: Route[] }) {
  const topIndex = stack.length - 1;
  const top = stack[topIndex] as Route;
  const underOverlay = OVERLAYS.has(top.name) ? topIndex - 1 : -1;
  return (
    <>
      {stack.map((r, i) => {
        const visible = i === topIndex || i === underOverlay;
        return (
          <View
            key={`${i}:${routeKey(r)}`}
            style={[StyleSheet.absoluteFill, { display: visible ? "flex" : "none" }]}
            pointerEvents={i === topIndex ? "auto" : "none"}
            importantForAccessibility={i === topIndex ? "auto" : "no-hide-descendants"}
          >
            <ActiveContext.Provider value={i === topIndex}>
              <Screen route={r} />
            </ActiveContext.Provider>
          </View>
        );
      })}
    </>
  );
}

function routeKey(r: Route): string {
  switch (r.name) {
    case "section":
      return `section:${r.section}:${r.opened ?? 0}`;
    case "folder":
      return `folder:${r.folderId ?? "root"}`;
    case "photo":
      return `photo:${r.items[r.index]?.id ?? ""}:${r.slideshow ? "show" : ""}`;
    case "video":
    case "player":
    case "unsupported":
      return `${r.name}:${r.file.id}`;
    default:
      return r.name;
  }
}

function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case "section":
      switch (route.section) {
        case "home":
          return <HomeScreen />;
        case "photos":
          return <LibraryScreen kind="photos" />;
        case "videos":
          return <LibraryScreen kind="videos" />;
        case "folders":
          return <FolderScreen folderId={null} title={t("nav.folders")} trail={[]} asSection />;
        case "favourites":
          return <FavouritesScreen />;
        case "search":
          return <SearchScreen />;
        case "shared":
          return <SharedScreen />;
        case "settings":
          return <SettingsScreen />;
      }
      return null;
    case "workspaces":
      return <WorkspacesScreen />;
    case "language":
      return <LanguageScreen />;
    case "folder":
      return <FolderScreen folderId={route.folderId} title={route.title} trail={route.trail} />;
    case "photo":
      return <PhotoScreen items={route.items} index={route.index} title={route.title} slideshow={route.slideshow} />;
    case "slideshowOptions":
      return <SlideshowOptionsScreen items={route.items} title={route.title} startIndex={route.startIndex} />;
    case "video":
      return <VideoGateScreen file={route.file} folderPath={route.folderPath} />;
    case "player":
      return <PlayerScreen file={route.file} folderPath={route.folderPath} startAt={route.startAt} />;
    case "unsupported":
      return <UnsupportedScreen file={route.file} folderPath={route.folderPath} reason={route.reason} />;
  }
}
