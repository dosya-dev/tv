import qrcode from "qrcode-generator";
import React, { useMemo } from "react";
import { View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { colors, px } from "../theme";
import { t } from "@/i18n";

/** A real QR code (error correction M), drawn as one SVG path on white. */
export function QrCode({ value, size, padding = 36, radius = 28 }: { value: string; size: number; padding?: number; radius?: number }) {
  const { d, n } = useMemo(() => {
    const qr = qrcode(0, "M");
    qr.addData(value);
    qr.make();
    const count = qr.getModuleCount();
    let path = "";
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (qr.isDark(r, c)) path += `M${c} ${r}h1v1h-1z`;
      }
    }
    return { d: path, n: count };
  }, [value]);

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={t("qr.a11y", { url: value })}
      style={{ backgroundColor: colors.white, borderRadius: px(radius), padding: px(padding) }}
    >
      <Svg width={px(size)} height={px(size)} viewBox={`0 0 ${n} ${n}`}>
        <Path d={d} fill={colors.base} />
      </Svg>
    </View>
  );
}
