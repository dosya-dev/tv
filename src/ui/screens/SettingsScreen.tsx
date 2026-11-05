import React, { useEffect, useState } from "react";
import { Text, TVFocusGuideView, View } from "react-native";
import { DELETE_ACCOUNT_URL } from "@/core";
import { useAccount } from "../account";
import { Focusable } from "../components/Focusable";
import { QrCode } from "../components/QrCode";
import { Avatar, RailLayout } from "../components/Rail";
import { useSlidingHighlight } from "../components/SlidingHighlight";
import { Button } from "../components/Tiles";
import { useBackInterceptor, useNav } from "../nav";
import { loadState, platformName, saveState, signOut } from "../services";
import { colors, px, type } from "../theme";
import { LOCALE_LABELS, t } from "@/i18n";
import { useLocaleState } from "@/i18n/LocaleRoot";

type Item = "tv" | "slideshow" | "language" | "delete" | "signout";
const SECONDS = [3, 5, 10, 20] as const;

/**
 * Settings design. Delete account is a QR code + short URL straight to the
 * deletion page on app.dosya.dev (Apple 5.1.1(v) allows this on tvOS).
 */
export function SettingsScreen() {
  const { me } = useAccount();
  const nav = useNav();
  const { locale } = useLocaleState();
  const [focused, setFocused] = useState<Item>("tv");
  const [seconds, setSeconds] = useState<(typeof SECONDS)[number]>(5);
  const [confirm, setConfirm] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const hl = useSlidingHighlight<Item>();

  useEffect(() => {
    void loadState().then((s) => s.slideshowSeconds && setSeconds(s.slideshowSeconds));
  }, []);

  useBackInterceptor(() => {
    setConfirm(false);
    return true;
  }, confirm);

  const items: Array<{ id: Item; label: string; value: string; onPress?: () => void }> = [
    { id: "tv", label: t("settings.thisTv"), value: platformName },
    {
      id: "slideshow",
      label: t("slideshow.title"),
      value: t("settings.slideshowValue", { count: seconds }),
      onPress: () => {
        const next = SECONDS[(SECONDS.indexOf(seconds) + 1) % SECONDS.length] ?? 5;
        setSeconds(next);
        void saveState({ slideshowSeconds: next });
      },
    },
    { id: "language", label: t("language.title"), value: LOCALE_LABELS[locale], onPress: () => nav.push({ name: "language" }) },
    { id: "delete", label: t("settings.delete"), value: "" },
    { id: "signout", label: t("settings.signOut"), value: "", onPress: () => setConfirm(true) },
  ];

  const urlLabel = DELETE_ACCOUNT_URL.replace(/^https?:\/\//, "");

  return (
    <RailLayout section="settings">
      <View style={{ flex: 1, flexDirection: "row", paddingVertical: px(72), paddingStart: px(72), paddingEnd: px(96), gap: px(96) }}>
        <View style={{ width: px(640), gap: px(40) }}>
          <Text style={type(60, 700, { letterSpacing: px(-1.2) })}>{t("nav.settings")}</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: px(20), padding: px(24), borderRadius: px(16), backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line }}>
            <Avatar name={me?.name} size={72} />
            <View style={{ gap: px(4), flex: 1 }}>
              <Text style={type(28, 600)} numberOfLines={1}>{me?.name ?? ""}</Text>
              <Text style={type(22, 400, { color: colors.muted })} numberOfLines={1}>{me?.email ?? ""}</Text>
            </View>
          </View>
          <View style={{ gap: px(8) }}>
            {hl.highlight(px(14))}
            {items.map((it, i) => (
              <Focusable
                key={it.id}
                radius={14}
                ring="none"
                hasTVPreferredFocus={i === 0}
                onFocusChange={(f) => (f ? hl.focus(it.id) : hl.blur(it.id))}
                onLayout={hl.layout(it.id)}
                onFocus={() => setFocused(it.id)}
                onPress={it.onPress}
                accessibilityRole="button"
                accessibilityLabel={`${it.label} ${it.value}`}
              >
                {(f) => (
                  <View style={{ height: px(76), borderRadius: px(14), paddingHorizontal: px(28), flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                    <Text style={type(26, 600, { color: f ? colors.focusInk : colors.ink })}>{it.label}</Text>
                    <Text style={type(22, 500, { color: f ? colors.focusSub : colors.muted })}>{it.value}</Text>
                  </View>
                )}
              </Focusable>
            ))}
          </View>
        </View>

        <View style={{ flex: 1, borderStartWidth: 1, borderStartColor: colors.line, paddingStart: px(96), justifyContent: "center", gap: px(44) }}>
          {focused === "delete" ? (
            <>
              <View style={{ gap: px(18), maxWidth: px(760) }}>
                <Text style={type(48, 700, { letterSpacing: px(-0.48) })}>{t("settings.delete.title")}</Text>
                <Text style={type(26, 400, { color: colors.muted, lineHeight: px(39) })}>
                  {t("settings.delete.body")}
                </Text>
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: px(48) }}>
                <QrCode value={DELETE_ACCOUNT_URL} size={275} padding={26} radius={22} />
                <View style={{ gap: px(10) }}>
                  <Text style={type(22, 400, { color: colors.muted })}>{t("settings.delete.orGoTo")}</Text>
                  <Text style={type(34, 700)}>{urlLabel}</Text>
                </View>
              </View>
            </>
          ) : (
            <Explainer item={focused} seconds={seconds} />
          )}
        </View>
      </View>

      {confirm ? (
        <View style={{ position: "absolute", top: 0, start: 0, end: 0, bottom: 0, backgroundColor: "rgba(19,19,19,0.85)", alignItems: "center", justifyContent: "center" }}>
          <TVFocusGuideView autoFocus trapFocusUp trapFocusDown trapFocusLeft trapFocusRight style={{ width: px(880), backgroundColor: colors.card, borderRadius: px(24), borderWidth: 1, borderColor: colors.line, padding: px(56), gap: px(32) }}>
            <Text style={type(44, 700)}>{t("settings.signOut.confirmTitle")}</Text>
            <Text style={type(26, 400, { color: colors.muted, lineHeight: px(39) })}>
              {t("settings.signOut.confirmBody")}
            </Text>
            <View style={{ flexDirection: "row", gap: px(20) }}>
              <Button label={t("common.cancel")} surface={colors.card} hasTVPreferredFocus onPress={() => setConfirm(false)} />
              <Button
                label={signingOut ? t("settings.signingOut") : t("settings.signOut")}
                surface={colors.card}
                onPress={() => {
                  if (signingOut) return;
                  setSigningOut(true);
                  void signOut();
                }}
              />
            </View>
          </TVFocusGuideView>
        </View>
      ) : null}
    </RailLayout>
  );
}

function Explainer({ item, seconds }: { item: Item; seconds: number }) {
  const copy: Record<Exclude<Item, "delete">, { title: string; body: string }> = {
    tv: { title: t("settings.thisTv"), body: t("settings.thisTv.body", { device: platformName }) },
    slideshow: { title: t("slideshow.title"), body: t("settings.slideshow.body", { count: seconds }) },
    language: { title: t("language.title"), body: t("settings.language.body") },
    signout: { title: t("settings.signOut"), body: t("settings.signOut.body") },
  };
  const c = copy[item as Exclude<Item, "delete">];
  return (
    <View style={{ gap: px(18), maxWidth: px(760) }}>
      <Text style={type(48, 700, { letterSpacing: px(-0.48) })}>{c.title}</Text>
      <Text style={type(26, 400, { color: colors.muted, lineHeight: px(39) })}>{c.body}</Text>
    </View>
  );
}
