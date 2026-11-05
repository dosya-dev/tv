import { useEventListener } from "expo";
import { useKeepAwake } from "expo-keep-awake";
import { useVideoPlayer, VideoView } from "expo-video";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, Text, useTVEventHandler, View } from "react-native";
import {
  classifyProbe,
  decideTokenAction,
  formatBytes,
  formatClock,
  isApiError,
  MESSAGES,
  REFRESH_LEAD_MS,
  refreshRetryMs,
  ResumeTracker,
  SAVE_EVERY_MS,
  SESSION_CHECK_MS,
  type FileItem,
} from "@/core";
import { Focusable } from "../components/Focusable";
import { Icon, PauseGlyph, PlayGlyph, SkipGlyph } from "../components/Icon";
import { Button } from "../components/Tiles";
import { useIsActive, useNav } from "../nav";
import { isRemotePress } from "../remote";
import { api, session } from "../services";
import { colors, px, type } from "../theme";
import { t } from "@/i18n";

const SKIP_S = 10;
const HIDE_CONTROLS_MS = 4000;
const TOKEN_TICK_MS = 5000;
const MAX_NETWORK_RETRIES = 5;
/** Buffered this far ahead counts as "full" for a graceful token swap. */
const FULL_BUFFER_S = 25;

type Phase = "starting" | "ready" | "reconnecting" | "offline" | "rate_limited";


/** Range probe of `raw` with the current token: the status tells us why the player failed. */
async function probeRaw(fileId: string): Promise<number | null> {
  const s = session.current();
  if (!s) return 401;
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 8000);
  try {
    const res = await fetch(api.rawUrl(fileId), { headers: { Authorization: `Bearer ${s.accessToken}`, Range: "bytes=0-0" }, signal: ac.signal });
    void res.body?.cancel?.().catch(() => undefined);
    return res.status;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

/**
 * Player design. Plays `GET /api/files/:id/raw` with the bearer token in the
 * source headers (plan §6). Token handling:
 * - ~10 min before the source token expires, refresh; swap the source at the
 *   same position when paused or the buffer is full, no later than 2 min
 *   before expiry (decideTokenAction).
 * - Player error -> probe raw: 401 = refresh + recreate at the current
 *   position; network = retry with back-off, never sign out.
 * - Session check every 60 s while playing (GET /api/me); a revoked session
 *   clears the session, and App returns to sign-in.
 * Resume: POST position/start once, then PUT every 15 s and on pause/exit.
 */
export function PlayerScreen({ file, folderPath, startAt }: { file: FileItem; folderPath: string | null; startAt: number }) {
  useKeepAwake();
  const nav = useNav();
  const active = useIsActive();
  const player = useVideoPlayer(null, (p) => {
    p.timeUpdateEventInterval = 1;
    p.bufferOptions = { preferredForwardBufferDuration: 30 };
  });

  const [phase, setPhase] = useState<Phase>("starting");
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(startAt);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [controls, setControls] = useState(true);
  const [scrubFocused, setScrubFocused] = useState(false);
  const [scrubTarget, setScrubTarget] = useState<number | null>(null);
  const [showInfo, setShowInfo] = useState(false);

  const sourceExpiresAt = useRef(0);
  const pendingSeek = useRef<number | null>(startAt);
  const wantPlay = useRef(true);
  const hadPlayed = useRef(false);
  const lastTime = useRef(startAt);
  // Last known duration, for the exit save: useVideoPlayer releases the
  // native player before this screen's own cleanups run, and reading a
  // released player throws.
  const lastDuration = useRef(0);
  const networkRetries = useRef(0);
  const refreshAttempts = useRef(0);
  const nextRefreshAt = useRef(0);
  const busy = useRef(false);
  const unmounted = useRef(false);
  const tracker = useRef(new ResumeTracker({ start: (id) => api.startPlayback(id), save: (id, b) => api.savePosition(id, b) }, file.id));
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Source management ────────────────────────────────────────────────
  const createSource = useCallback(
    async (at: number, autoplay: boolean) => {
      // A token good past the refresh lead, so a fresh source never needs an immediate swap.
      const token = await session.accessToken(REFRESH_LEAD_MS + 60_000);
      if (unmounted.current) return;
      sourceExpiresAt.current = session.current()?.expiresAt ?? 0;
      pendingSeek.current = at;
      wantPlay.current = autoplay;
      hadPlayed.current = false;
      await player.replaceAsync({ uri: api.rawUrl(file.id), headers: { Authorization: `Bearer ${token}` } });
    },
    [player, file.id],
  );

  const failSignedOut = useCallback(() => {
    // SessionManager already cleared the session; App shows sign-in with the notice.
    if (!unmounted.current) player.pause();
  }, [player]);

  const handleFailure = useCallback(async () => {
    if (busy.current || unmounted.current) return;
    busy.current = true;
    const at = lastTime.current;
    let retryScheduled = false;
    try {
      const kind = classifyProbe(await probeRaw(file.id), hadPlayed.current);
      if (kind === "format") return nav.replace({ name: "unsupported", file, folderPath, reason: "format" });
      if (kind === "gone") return nav.replace({ name: "unsupported", file, folderPath, reason: "gone" });
      if (kind === "rate_limited") {
        setPhase("rate_limited");
        setTimeout(() => void createSource(at, true).catch(() => setPhase("offline")), 10_000);
        return;
      }
      if (kind === "token") {
        try {
          await session.refresh();
          await createSource(at, true);
          return;
        } catch (e) {
          if (isApiError(e) && e.kind === "signed_out") return failSignedOut();
          // Network during refresh: fall through to the retry path.
        }
      }
      // Network (or a refresh that hit the network): retry with back-off. Never sign out.
      networkRetries.current++;
      if (networkRetries.current > MAX_NETWORK_RETRIES) {
        setPhase("offline");
        return;
      }
      setPhase("reconnecting");
      retryScheduled = true;
      setTimeout(() => {
        busy.current = false;
        void createSource(at, true).catch((e) => {
          if (isApiError(e) && e.kind === "signed_out") failSignedOut();
          else void handleFailure();
        });
      }, refreshRetryMs(networkRetries.current));
      return;
    } finally {
      // The reconnect timer above releases `busy` itself.
      if (!retryScheduled) busy.current = false;
    }
  }, [file, folderPath, nav, createSource, failSignedOut]);

  // Start: claim the resume record (new playback session), then load.
  useEffect(() => {
    unmounted.current = false;
    void (async () => {
      await tracker.current.begin();
      try {
        await createSource(startAt, true);
      } catch (e) {
        if (isApiError(e) && e.kind === "signed_out") failSignedOut();
        else void handleFailure();
      }
    })();
    return () => {
      unmounted.current = true;
      void tracker.current.save(lastTime.current, lastDuration.current, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Player events ────────────────────────────────────────────────────
  useEventListener(player, "statusChange", ({ status }) => {
    if (status === "readyToPlay") {
      if (pendingSeek.current !== null) {
        if (pendingSeek.current > 0) player.currentTime = pendingSeek.current;
        pendingSeek.current = null;
        if (wantPlay.current) player.play();
      }
      hadPlayed.current = true;
      networkRetries.current = 0;
      setPhase("ready");
      lastDuration.current = player.duration || 0;
      setDuration(lastDuration.current);
    } else if (status === "error") {
      void handleFailure();
    }
  });

  useEventListener(player, "playingChange", ({ isPlaying }) => {
    setPlaying(isPlaying);
    if (!isPlaying) void tracker.current.save(lastTime.current, lastDuration.current, true);
  });

  useEventListener(player, "timeUpdate", ({ currentTime, bufferedPosition }) => {
    if (pendingSeek.current !== null) return; // still loading a swapped source
    lastTime.current = currentTime;
    setTime(currentTime);
    setBuffered(bufferedPosition);
    if (player.duration && player.duration !== duration) {
      lastDuration.current = player.duration;
      setDuration(player.duration);
    }
  });

  useEventListener(player, "playToEnd", () => {
    void tracker.current.save(player.duration || lastTime.current, player.duration || 0, true);
    nav.back();
  });

  // ── Timers: resume saves, token swap, session check ──────────────────
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => void tracker.current.save(lastTime.current, lastDuration.current), SAVE_EVERY_MS);
    return () => clearInterval(t);
  }, [playing, player]);

  useEffect(() => {
    const t = setInterval(() => {
      const s = session.current();
      if (!s || busy.current || phase !== "ready") return;
      const now = Date.now();
      const full = player.bufferedPosition - player.currentTime >= FULL_BUFFER_S || (player.duration > 0 && player.bufferedPosition >= player.duration - 1);
      const action = decideTokenAction({ now, sourceExpiresAt: sourceExpiresAt.current, latestExpiresAt: s.expiresAt, graceful: !player.playing || full });
      if (action === "refresh" && now >= nextRefreshAt.current) {
        session
          .refresh()
          .then(() => {
            refreshAttempts.current = 0;
          })
          .catch((e) => {
            if (isApiError(e) && e.kind === "signed_out") return failSignedOut();
            // Keep playing from the buffer; try again with back-off.
            refreshAttempts.current++;
            nextRefreshAt.current = Date.now() + refreshRetryMs(refreshAttempts.current);
          });
      } else if (action === "swap") {
        busy.current = true;
        const at = player.currentTime;
        createSource(at, player.playing)
          .catch((e) => (isApiError(e) && e.kind === "signed_out" ? failSignedOut() : undefined))
          .finally(() => {
            busy.current = false;
          });
      }
    }, TOKEN_TICK_MS);
    return () => clearInterval(t);
  }, [player, phase, createSource, failSignedOut]);

  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => {
      // Cheap call; also refreshes the token if due. A revoked session makes
      // HttpClient clear it, and App returns to sign-in ("signed out on this TV").
      api.me().catch((e) => {
        if (isApiError(e) && e.kind === "signed_out") failSignedOut();
      });
    }, SESSION_CHECK_MS);
    return () => clearInterval(t);
  }, [playing, failSignedOut]);

  // ── Controls ─────────────────────────────────────────────────────────
  const poke = useCallback(() => {
    setControls(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setControls(false), HIDE_CONTROLS_MS);
  }, []);

  useEffect(() => {
    if (!playing) {
      setControls(true);
      if (hideTimer.current) clearTimeout(hideTimer.current);
    } else poke();
  }, [playing, poke]);

  const toggle = useCallback(() => {
    if (player.playing) player.pause();
    else player.play();
  }, [player]);

  const seekTo = useCallback(
    (t: number) => {
      const d = player.duration || duration;
      player.currentTime = Math.max(0, d > 0 ? Math.min(t, d - 1) : t);
    },
    [player, duration],
  );

  useTVEventHandler((e) => {
    if (!active || !isRemotePress(e)) return;
    poke();
    if (e.eventType === "playPause") toggle();
    if (scrubFocused) {
      const step = e.eventType.startsWith("long") ? SKIP_S * 3 : SKIP_S;
      if (e.eventType === "left" || e.eventType === "longLeft" || e.eventType === "swipeLeft") setScrubTarget((s) => Math.max(0, (s ?? lastTime.current) - step));
      if (e.eventType === "right" || e.eventType === "longRight" || e.eventType === "swipeRight") setScrubTarget((s) => Math.min(duration || Infinity, (s ?? lastTime.current) + step));
    }
  });

  const shownTime = scrubTarget ?? time;
  const pct = duration > 0 ? (shownTime / duration) * 100 : 0;
  const bufPct = duration > 0 ? Math.min(100, (buffered / duration) * 100) : 0;
  const name = file.name.replace(/\.[^.]+$/, "");

  return (
    <View style={{ flex: 1, backgroundColor: colors.black }}>
      <VideoView player={player} nativeControls={false} contentFit="contain" style={{ position: "absolute", top: 0, start: 0, end: 0, bottom: 0 }} />

      {phase === "starting" || phase === "reconnecting" || phase === "rate_limited" ? (
        <View style={{ position: "absolute", top: 0, start: 0, end: 0, bottom: 0, alignItems: "center", justifyContent: "center" }}>
          <Text style={type(28, 500, { color: colors.muted })}>
            {phase === "reconnecting" ? MESSAGES.reconnecting : phase === "rate_limited" ? MESSAGES.rateLimited : t("player.loading")}
          </Text>
        </View>
      ) : null}

      {phase === "offline" ? (
        <View style={{ position: "absolute", top: 0, start: 0, end: 0, bottom: 0, alignItems: "center", justifyContent: "center", gap: px(32), backgroundColor: "rgba(19,19,19,0.85)" }}>
          <Text style={type(48, 700)}>{MESSAGES.checkConnection}</Text>
          <Button
            label={t("player.retry")}
            primary
            hasTVPreferredFocus
            onPress={() => {
              networkRetries.current = 0;
              busy.current = false;
              setPhase("starting");
              void createSource(lastTime.current, true).catch(() => void handleFailure());
            }}
          />
        </View>
      ) : null}

      {controls && phase !== "offline" ? (
        <>
          <View style={{ position: "absolute", start: 0, end: 0, top: 0, backgroundColor: "rgba(0,0,0,0.6)", paddingTop: px(48), paddingBottom: px(40), paddingHorizontal: px(96), gap: px(6) }}>
            <Text style={type(40, 700, { letterSpacing: px(-0.4) })} numberOfLines={1}>{name}</Text>
            {folderPath ? <Text style={type(22, 400, { color: "#c4c4c4" })}>{folderPath}</Text> : null}
            {showInfo ? (
              <Text style={type(22, 400, { color: "#c4c4c4" })}>
                {file.name}
                {file.size_bytes ? ` · ${formatBytes(file.size_bytes)}` : ""}
              </Text>
            ) : null}
          </View>

          <View style={{ position: "absolute", start: 0, end: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.7)", paddingHorizontal: px(96), paddingBottom: px(56), gap: px(28) }}>
            {/* Scrub bar: focus it, Left/Right to move, Select to jump. */}
            <Pressable
              onFocus={() => {
                setScrubFocused(true);
                setScrubTarget(null);
              }}
              onBlur={() => {
                setScrubFocused(false);
                setScrubTarget(null);
              }}
              onPress={() => {
                if (scrubTarget !== null) seekTo(scrubTarget);
                setScrubTarget(null);
              }}
              accessibilityLabel={t("player.positionA11y", { time: formatClock(shownTime), duration: formatClock(duration) })}
              style={{ height: px(120), justifyContent: "flex-end" }}
            >
              {scrubFocused ? (
                <View style={{ position: "absolute", bottom: px(30), start: `${pct}%`, marginStart: -px(70), width: px(140), alignItems: "center" }}>
                  <View style={{ backgroundColor: colors.white, borderRadius: px(10), paddingVertical: px(6), paddingHorizontal: px(14) }}>
                    <Text style={type(24, 600, { color: colors.focusInk })}>{formatClock(shownTime)}</Text>
                  </View>
                </View>
              ) : null}
              <View style={{ height: px(10), borderRadius: px(5), backgroundColor: "rgba(255,255,255,0.25)" }}>
                <View style={{ position: "absolute", start: 0, top: 0, width: `${bufPct}%`, height: px(10), borderRadius: px(5), backgroundColor: "rgba(255,255,255,0.4)" }} />
                <View style={{ position: "absolute", start: 0, top: 0, width: `${pct}%`, height: px(10), borderRadius: px(5), backgroundColor: colors.white }} />
                <View
                  style={{
                    position: "absolute",
                    left: `${pct}%`,
                    marginStart: -px(scrubFocused ? 18 : 14),
                    top: -px(scrubFocused ? 13 : 9),
                    width: px(scrubFocused ? 36 : 28),
                    height: px(scrubFocused ? 36 : 28),
                    borderRadius: px(18),
                    backgroundColor: colors.white,
                  }}
                />
              </View>
            </Pressable>

            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text style={type(24, 400, { color: "#c4c4c4", width: px(260) })}>
                {formatClock(shownTime)} / {formatClock(duration)}
              </Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: px(32) }}>
                <RoundButton label={t("player.back10")} onPress={() => seekTo(lastTime.current - SKIP_S)}>
                  {(f) => <Skip forward={false} focused={f} />}
                </RoundButton>
                <RoundButton label={playing ? t("player.pause") : t("player.play")} big hasTVPreferredFocus onPress={toggle}>
                  {() => (playing ? <PauseGlyph size={40} /> : <PlayGlyph size={40} color={colors.focusInk} />)}
                </RoundButton>
                <RoundButton label={t("player.forward10")} onPress={() => seekTo(lastTime.current + SKIP_S)}>
                  {(f) => <Skip forward focused={f} />}
                </RoundButton>
              </View>
              <View style={{ width: px(260), alignItems: "flex-end" }}>
                <Focusable radius={12} surface={colors.black} onPress={() => setShowInfo((v) => !v)} accessibilityRole="button" accessibilityLabel={t("player.info")}>
                  {(f) => (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: px(10), borderWidth: 2, borderColor: f ? colors.focusFill : "#4a4a4a", backgroundColor: f ? colors.focusFill : "transparent", borderRadius: px(12), paddingVertical: px(12), paddingHorizontal: px(22) }}>
                      <Icon name="info" size={22} color={f ? colors.focusInk : colors.ink} />
                      <Text style={type(22, 600, { color: f ? colors.focusInk : colors.ink })}>{t("player.info")}</Text>
                    </View>
                  )}
                </Focusable>
              </View>
            </View>
          </View>
        </>
      ) : (
        // Controls hidden: keep one focusable so the remote still reaches us; select shows controls.
        phase !== "offline" ? <Pressable hasTVPreferredFocus onPress={poke} style={{ position: "absolute", width: 1, height: 1 }} /> : null
      )}
    </View>
  );
}

function RoundButton({ label, onPress, big = false, hasTVPreferredFocus, children }: { label: string; onPress: () => void; big?: boolean; hasTVPreferredFocus?: boolean; children: (focused: boolean) => React.ReactNode }) {
  const size = big ? 104 : 80;
  return (
    <Focusable radius={size / 2} surface={colors.black} onPress={onPress} hasTVPreferredFocus={hasTVPreferredFocus} accessibilityRole="button" accessibilityLabel={label}>
      {(f) => (
        <View style={{ width: px(size), height: px(size), borderRadius: px(size / 2), alignItems: "center", justifyContent: "center", backgroundColor: big || f ? colors.focusFill : "transparent" }}>
          {children(f)}
        </View>
      )}
    </Focusable>
  );
}

function Skip({ forward, focused }: { forward: boolean; focused: boolean }) {
  const c = focused ? colors.focusInk : colors.ink;
  return (
    <View style={{ alignItems: "center", justifyContent: "center" }}>
      <SkipGlyph forward={forward} color={c} />
      <Text style={type(15, 700, { color: c, position: "absolute", top: px(14) })}>10</Text>
    </View>
  );
}
