import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { BackHandler, Platform, TVEventControl } from "react-native";
import type { FileItem } from "@/core";

/**
 * A small stack navigator. We own Back handling directly because the TV rules
 * are specific (plan §4): Back goes one level up, and from the root section
 * Back exits the app with no confirmation (on tvOS, Menu returns to the system
 * home screen, which needs the menu key released to the system).
 */

export type Section = "search" | "home" | "photos" | "videos" | "folders" | "favourites" | "shared" | "settings";

export type Route =
  /** `opened` stamps each visit, so choosing the page you're on reloads it. */
  | { name: "section"; section: Section; opened?: number }
  | { name: "workspaces" }
  | { name: "language" }
  | { name: "folder"; folderId: string | null; title: string; trail: string[] }
  | { name: "photo"; items: FileItem[]; index: number; title: string; slideshow?: SlideshowOptions }
  | { name: "slideshowOptions"; items: FileItem[]; title: string; startIndex?: number }
  | { name: "video"; file: FileItem; folderPath: string | null }
  | { name: "player"; file: FileItem; folderPath: string | null; startAt: number }
  | { name: "unsupported"; file: FileItem; folderPath: string | null; reason?: "format" | "gone" };

export interface SlideshowOptions {
  seconds: 3 | 5 | 10 | 20;
  shuffle: boolean;
  includeVideos: boolean;
}

interface Nav {
  stack: Route[];
  top: Route;
  push(r: Route): void;
  replace(r: Route): void;
  back(): void;
  /** Jump to a root section (from the menu); the one already open reloads. */
  root(section: Section): void;
}

const NavContext = createContext<Nav | null>(null);

export function useNav(): Nav {
  const n = useContext(NavContext);
  if (!n) throw new Error("useNav outside NavProvider");
  return n;
}

/**
 * True for the top route. Routes below stay mounted (Back keeps its place),
 * so remote-key handlers and Back interceptors must check this.
 */
export const ActiveContext = createContext(true);
export const useIsActive = () => useContext(ActiveContext);

/** Screens that want to handle Back themselves (e.g. close a panel) register here. */
type BackInterceptor = () => boolean;
const interceptors: BackInterceptor[] = [];
export function useBackInterceptor(fn: BackInterceptor, enabled = true) {
  const ref = useRef(fn);
  ref.current = fn;
  const active = useContext(ActiveContext) && enabled;
  useEffect(() => {
    if (!active) return;
    const h: BackInterceptor = () => ref.current();
    interceptors.push(h);
    return () => {
      const i = interceptors.lastIndexOf(h);
      if (i >= 0) interceptors.splice(i, 1);
    };
  }, [active]);
}

export function NavProvider({ children }: { children: (top: Route, stack: Route[]) => React.ReactNode }) {
  const [stack, setStack] = useState<Route[]>([{ name: "section", section: "home" }]);
  const top = stack[stack.length - 1] as Route;

  const push = useCallback((r: Route) => setStack((s) => [...s, r]), []);
  const replace = useCallback((r: Route) => setStack((s) => [...s.slice(0, -1), r]), []);
  const back = useCallback(() => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s)), []);
  const root = useCallback((section: Section) => setStack([{ name: "section", section, opened: Date.now() }]), []);

  const atHome = stack.length === 1 && top.name === "section" && top.section === "home";

  // tvOS: capture Menu only when we have somewhere to go back to; on Home the
  // system takes it and goes to the Apple TV home screen.
  useEffect(() => {
    if (Platform.OS !== "ios" || !Platform.isTV) return;
    if (atHome && interceptors.length === 0) TVEventControl.disableTVMenuKey();
    else TVEventControl.enableTVMenuKey();
  }, [atHome, stack.length]);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      for (let i = interceptors.length - 1; i >= 0; i--) {
        if (interceptors[i]?.()) return true;
      }
      if (stack.length > 1) {
        back();
        return true;
      }
      if (!atHome) {
        // Another root section: Back goes to Home first.
        root("home");
        return true;
      }
      // Home: exit, no confirmation (Google TV guidance).
      return false;
    });
    return () => sub.remove();
  }, [stack.length, atHome, back, root]);

  const value = useMemo<Nav>(() => ({ stack, top, push, replace, back, root }), [stack, top, push, replace, back, root]);
  return <NavContext.Provider value={value}>{children(top, stack)}</NavContext.Provider>;
}
