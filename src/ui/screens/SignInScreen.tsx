import React, { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Easing, Text, View } from "react-native";
import { countdown, isApiError, runDeviceFlow, splitUserCode, type DeviceFlowState } from "@/core";
import { Logo } from "../components/Icon";
import { QrCode } from "../components/QrCode";
import { Button } from "../components/Tiles";
import { api, deviceModel, session } from "../services";
import { colors, px, type } from "../theme";
import { t, tAround } from "@/i18n";

const MIN_SPINNER_MS = 700;

/** Main design: sign in with a QR code or a short code (RFC 8628 device flow). */
export function SignInScreen({ notice }: { notice?: string | null }) {
  const [state, setState] = useState<DeviceFlowState>({ status: "starting" });
  const [now, setNow] = useState(Date.now());
  const [attempt, setAttempt] = useState(0);
  const controller = useRef<AbortController | null>(null);

  // A new code can arrive in well under a second, so the spinner is held for
  // a moment to read as feedback, and presses during it are dropped.
  const [holding, setHolding] = useState(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restart = useCallback(() => {
    if (holdTimer.current) return;
    setHolding(true);
    holdTimer.current = setTimeout(() => {
      holdTimer.current = null;
      setHolding(false);
    }, MIN_SPINNER_MS);
    setAttempt((n) => n + 1);
  }, []);
  useEffect(() => () => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
  }, []);

  useEffect(() => {
    const ac = new AbortController();
    controller.current = ac;
    runDeviceFlow({
      start: () => api.startDeviceAuth(deviceModel),
      poll: (dc) => api.pollDeviceToken(dc),
      onState: setState,
      signal: ac.signal,
    })
      .then(async (end) => {
        if (end.status === "approved") await session.setFromTokens(end.tokens);
      })
      .catch(() => undefined); // aborted
    return () => ac.abort();
  }, [attempt]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const waiting = state.status === "waiting" ? state : null;
  const [left, right] = waiting ? splitUserCode(waiting.start.user_code) : ["", ""];
  const verificationHost = waiting ? waiting.start.verification_uri.replace(/^https?:\/\//, "") : "dosya.dev/tv";

  const orGoTo = tAround("signin.step1.orGoTo", "host");
  let footer: string;
  let status: string | null = null;
  if (waiting) {
    footer = t("signin.footer.expiresIn", { time: countdown(waiting.expiresAt - now) });
    status = waiting.networkTrouble ? t("signin.status.reconnecting") : t("signin.status.waiting");
  } else if (state.status === "expired") footer = t("signin.footer.expired");
  else if (state.status === "denied") footer = t("signin.footer.denied");
  else if (state.status === "error") footer = errorText(state.error);
  else if (state.status === "approved") footer = t("signin.footer.signingIn");
  else footer = t("signin.footer.gettingCode");

  return (
    <View style={{ flex: 1, backgroundColor: colors.base, paddingVertical: px(72), paddingHorizontal: px(120) }}>
      <View style={{ flexDirection: "row" }}>
        <Logo height={44} />
      </View>

      <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: px(140) }}>
        <View style={{ flex: 1, gap: px(56) }}>
          <View style={{ gap: px(20) }}>
            <Text style={type(76, 700, { letterSpacing: px(-1.5), lineHeight: px(80) })}>{t("signin.title")}</Text>
            <Text style={type(30, 400, { color: colors.muted, lineHeight: px(42) })}>
              {notice ?? t("signin.subtitle")}
            </Text>
          </View>

          <View style={{ gap: px(36) }}>
            <Step n={1}>
              <Text style={type(32, 500)}>{t("signin.step1.title")}</Text>
              <Text style={type(26, 400, { color: colors.muted })}>
                {orGoTo[0]}
                <Text style={type(26, 600)}>{verificationHost}</Text>
                {orGoTo[1]}
              </Text>
            </Step>
            <Step n={2} gap={18}>
              <Text style={type(32, 500)}>{t("signin.step2.title")}</Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: px(12) }} accessible accessibilityLabel={waiting ? t("signin.code.a11y", { code: waiting.start.user_code.split("").join(" ") }) : t("signin.code.loadingA11y")}>
                {(left || "····").split("").map((ch, i) => <CodeChar key={`l${i}`} ch={left ? ch : ""} />)}
                <View style={{ width: px(28), height: px(4), backgroundColor: "#6b6b6b", borderRadius: px(2), marginHorizontal: px(6) }} />
                {(right || "····").split("").map((ch, i) => <CodeChar key={`r${i}`} ch={right ? ch : ""} />)}
              </View>
            </Step>
            <Step n={3}>
              <Text style={type(32, 500)}>{t("signin.step3.title")}</Text>
              <Text style={type(26, 400, { color: colors.muted })}>{t("signin.step3.detail")}</Text>
            </Step>
          </View>
        </View>

        <View style={{ alignItems: "center", gap: px(36) }}>
          {waiting ? (
            <QrCode value={waiting.start.verification_uri_complete} size={435} />
          ) : (
            <View style={{ width: px(435 + 72), height: px(435 + 72), borderRadius: px(28), backgroundColor: colors.card }} />
          )}
          <View style={{ flexDirection: "row", alignItems: "center", gap: px(14), minHeight: px(34) }}>
            {status ? (
              <>
                <PulseDots />
                <Text style={type(26, 400, { color: colors.muted })}>{status}</Text>
              </>
            ) : null}
          </View>
        </View>
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={type(24, 400, { color: colors.muted, flex: 1 })}>{footer}</Text>
        <Button label={t("signin.newCode")} onPress={restart} loading={holding || state.status === "starting"} primary height={72} hasTVPreferredFocus />
      </View>
    </View>
  );
}

function errorText(e: unknown): string {
  if (isApiError(e)) {
    if (e.kind === "not_found") return t("signin.error.unavailable");
    if (e.kind === "oauth" && e.code === "invalid_client") return t("signin.error.unknownApp");
    if (e.kind === "network") return t("signin.error.network");
  }
  return t("signin.error.generic");
}

function Step({ n, children, gap = 6 }: { n: number; children: React.ReactNode; gap?: number }) {
  return (
    <View style={{ flexDirection: "row", gap: px(28), alignItems: "flex-start" }}>
      <View style={{ width: px(56), height: px(56), borderRadius: px(28), borderWidth: 2, borderColor: colors.lineStrong, alignItems: "center", justifyContent: "center" }}>
        <Text style={type(26, 600)}>{n}</Text>
      </View>
      <View style={{ gap: px(gap), paddingTop: px(8), flex: 1 }}>{children}</View>
    </View>
  );
}

function CodeChar({ ch }: { ch: string }) {
  return (
    <View style={{ width: px(76), height: px(96), borderRadius: px(14), backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, alignItems: "center", justifyContent: "center" }}>
      <Text style={type(56, 700)}>{ch}</Text>
    </View>
  );
}

function PulseDot({ delay }: { delay: number }) {
  const v = useRef(new Animated.Value(0.25)).current;
  useEffect(() => {
    const ease = Easing.inOut(Easing.ease);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 700, easing: ease, useNativeDriver: true }),
        Animated.timing(v, { toValue: 0.25, duration: 700, easing: ease, useNativeDriver: true }),
      ]),
    );
    const t = setTimeout(() => loop.start(), delay);
    return () => {
      clearTimeout(t);
      loop.stop();
    };
  }, [v, delay]);
  return <Animated.View style={{ width: px(10), height: px(10), borderRadius: px(5), backgroundColor: colors.ink, opacity: v }} />;
}

function PulseDots() {
  return (
    <View style={{ flexDirection: "row", gap: px(8) }}>
      <PulseDot delay={0} />
      <PulseDot delay={200} />
      <PulseDot delay={400} />
    </View>
  );
}
