import React, { useEffect, useState } from "react";
import { Text, TVFocusGuideView, View } from "react-native";
import { mediaKind, type FileItem } from "@/core";
import { Focusable } from "../components/Focusable";
import { PlayGlyph } from "../components/Icon";
import { Button } from "../components/Tiles";
import { useNav, type SlideshowOptions } from "../nav";
import { loadState, saveState } from "../services";
import { colors, px, type } from "../theme";
import { t } from "@/i18n";

const TIMES: SlideshowOptions["seconds"][] = [3, 5, 10, 20];

/** Slideshow design: options panel on the right over the dimmed photo. */
export function SlideshowOptionsScreen({ items, title, startIndex = 0 }: { items: FileItem[]; title: string; startIndex?: number }) {
  const nav = useNav();
  const [opts, setOpts] = useState<SlideshowOptions>({ seconds: 5, shuffle: false, includeVideos: false });

  useEffect(() => {
    void loadState().then((s) =>
      setOpts((o) => ({ seconds: s.slideshowSeconds ?? o.seconds, shuffle: s.slideshowShuffle ?? o.shuffle, includeVideos: s.slideshowVideos ?? o.includeVideos })),
    );
  }, []);

  const update = (patch: Partial<SlideshowOptions>) => {
    setOpts((o) => {
      const next = { ...o, ...patch };
      void saveState({ slideshowSeconds: next.seconds, slideshowShuffle: next.shuffle, slideshowVideos: next.includeVideos });
      return next;
    });
  };

  const photoCount = items.filter((f) => mediaKind(f) === "photo").length;
  const videoCount = items.length - photoCount;
  const photos = items.filter((f) => mediaKind(f) === "photo");
  const startFile = items[startIndex];
  const index = opts.includeVideos ? startIndex : Math.max(0, photos.findIndex((f) => f.id === startFile?.id));

  return (
    <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)" }}>
      <TVFocusGuideView
        autoFocus
        trapFocusUp
        trapFocusDown
        trapFocusLeft
        trapFocusRight
        style={{ position: "absolute", top: 0, end: 0, bottom: 0, width: px(680), backgroundColor: colors.card, borderStartWidth: 1, borderStartColor: colors.line, paddingVertical: px(72), paddingHorizontal: px(64), gap: px(48) }}
      >
        <View style={{ gap: px(10) }}>
          <Text style={type(48, 700, { letterSpacing: px(-0.48) })}>{t("slideshow.title")}</Text>
          <Text style={type(22, 400, { color: colors.muted })}>
            {title} · {t("count.photos", { count: photoCount })}
          </Text>
        </View>

        <View style={{ gap: px(18) }}>
          <Text style={type(24, 600)}>{t("slideshow.timePerPhoto")}</Text>
          <View style={{ flexDirection: "row", gap: px(14) }}>
            {TIMES.map((secs) => {
              const on = opts.seconds === secs;
              return (
                <Focusable key={secs} radius={14} surface={colors.card} style={{ flex: 1 }} onPress={() => update({ seconds: secs })} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={t("slideshow.secondsA11y", { count: secs })}>
                  {(f) => (
                    <View style={{ height: px(72), borderRadius: px(14), alignItems: "center", justifyContent: "center", backgroundColor: on || f ? colors.ink : "transparent", borderWidth: 2, borderColor: on || f ? colors.ink : colors.lineStrong }}>
                      <Text style={type(26, 600, { color: on || f ? colors.focusInk : colors.ink })}>{t("slideshow.seconds", { count: secs })}</Text>
                    </View>
                  )}
                </Focusable>
              );
            })}
          </View>
        </View>

        <View style={{ borderTopWidth: 1, borderTopColor: colors.line }}>
          <Toggle label={t("slideshow.shuffle")} value={opts.shuffle} onChange={(v) => update({ shuffle: v })} />
          {videoCount > 0 ? <Toggle label={t("slideshow.includeVideos")} value={opts.includeVideos} onChange={(v) => update({ includeVideos: v })} /> : null}
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: px(26), borderBottomWidth: 1, borderBottomColor: colors.line }}>
            <Text style={type(26, 500)}>{t("slideshow.transition")}</Text>
            <Text style={type(24, 400, { color: colors.muted })}>{t("slideshow.transitionSlide")}</Text>
          </View>
        </View>

        <View style={{ flex: 1 }} />

        <Button
          label={t("slideshow.start")}
          primary
          surface={colors.card}
          hasTVPreferredFocus
          icon={<PlayGlyph size={24} color={colors.focusInk} />}
          style={{ alignSelf: "stretch" }}
          onPress={() => nav.replace({ name: "photo", items, index: opts.includeVideos ? index : Math.max(0, items.findIndex((f) => f.id === photos[index]?.id)), title, slideshow: opts })}
        />
      </TVFocusGuideView>
    </View>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <Focusable radius={10} surface={colors.card} onPress={() => onChange(!value)} accessibilityRole="switch" accessibilityState={{ checked: value }} accessibilityLabel={label}>
      {(f) => (
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: px(26), paddingHorizontal: f ? px(12) : 0, borderBottomWidth: 1, borderBottomColor: colors.line, backgroundColor: f ? colors.raised : "transparent" }}>
          <Text style={type(26, 500)}>{label}</Text>
          <View style={{ width: px(76), height: px(42), borderRadius: px(21), backgroundColor: value ? colors.ink : colors.lineStrong, justifyContent: "center" }}>
            <View style={{ position: "absolute", start: value ? px(39) : px(5), width: px(32), height: px(32), borderRadius: px(16), backgroundColor: value ? colors.base : colors.ink }} />
          </View>
        </View>
      )}
    </Focusable>
  );
}
