import React from "react";
import { ScrollView, Text, TVFocusGuideView, View } from "react-native";
import { LOCALE_LABELS, LOCALES, t, type Locale } from "@/i18n";
import { useLocaleState } from "@/i18n/LocaleRoot";
import { systemLocale } from "@/i18n";
import { Focusable } from "../components/Focusable";
import { Icon } from "../components/Icon";
import { colors, px, type } from "../theme";

/** Language picker: a side panel over Settings, like the workspace switcher. */
export function LanguageScreen() {
  const { locale, chosen, choose } = useLocaleState();
  const system = systemLocale();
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
        <Text style={type(48, 700, { letterSpacing: px(-0.48) })}>{t("language.title")}</Text>
        <ScrollView contentContainerStyle={{ gap: px(8) }} showsVerticalScrollIndicator={false}>
          <Row label={t("language.system")} sub={LOCALE_LABELS[system]} current={!chosen} onPress={() => void choose(null)} />
          {LOCALES.map((l: Locale) => (
            <Row key={l} label={LOCALE_LABELS[l]} current={chosen && l === locale} onPress={() => void choose(l)} lang={l} />
          ))}
        </ScrollView>
        <Text style={type(20, 400, { color: colors.muted })}>{t("workspaces.backToClose")}</Text>
      </TVFocusGuideView>
    </View>
  );
}

function Row({ label, sub, current, onPress, lang }: { label: string; sub?: string; current: boolean; onPress: () => void; lang?: Locale }) {
  return (
    // The list scrolls, so a ring drawn outside the row would be clipped; the white fill is the focus.
    <Focusable radius={16} ring="none" hasTVPreferredFocus={current} onPress={onPress} accessibilityLabel={sub ? `${label}, ${sub}` : label} accessibilityState={{ selected: current }} accessibilityLanguage={lang}>
      {(f) => (
        <View style={{ minHeight: px(84), borderRadius: px(16), paddingHorizontal: px(24), paddingVertical: px(12), flexDirection: "row", alignItems: "center", gap: px(20), backgroundColor: f ? colors.focusFill : "transparent" }}>
          <View style={{ flex: 1, gap: px(4) }}>
            <Text style={type(26, 600, { color: f ? colors.focusInk : colors.ink })} numberOfLines={1}>{label}</Text>
            {sub ? <Text style={type(20, 400, { color: f ? colors.focusSub : colors.muted })}>{sub}</Text> : null}
          </View>
          {current ? <Icon name="check" strokeWidth={2.2} color={f ? colors.focusInk : colors.ink} /> : null}
        </View>
      )}
    </Focusable>
  );
}
