import { Image } from "expo-image";
import React, { useState } from "react";
import { Text, View } from "react-native";
import type { Workspace } from "@/core";
import { api, authHeaders } from "../services";
import { px, type } from "../theme";

/** The API's own default for icon_color. */
const FALLBACK_COLOR = "#22c55e";

/**
 * The workspace's own icon, as on web and mobile: its uploaded logo, else its
 * initials on its colour. A logo that fails to load falls back to initials.
 */
export function WorkspaceIcon({ workspace, size }: { workspace: Workspace | null; size: number }) {
  const [failed, setFailed] = useState<string | null>(null);
  const showImage = !!workspace?.icon_image_url && failed !== workspace.id;
  const initials = (workspace?.icon_initials || workspace?.name.trim()[0] || "?").slice(0, 2).toUpperCase();
  return (
    <View
      style={{
        width: px(size),
        height: px(size),
        borderRadius: px(size * 0.23),
        overflow: "hidden",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: showImage ? "#2a2a2a" : workspace?.icon_color || FALLBACK_COLOR,
      }}
    >
      {showImage && workspace ? (
        <Image
          source={{ uri: api.absoluteUrl(`/api/workspaces/${workspace.id}/icon`), headers: authHeaders() }}
          style={{ width: "100%", height: "100%" }}
          contentFit="cover"
          cachePolicy="disk"
          recyclingKey={workspace.id}
          onError={() => setFailed(workspace.id)}
          accessible={false}
        />
      ) : (
        <Text style={type(size * (initials.length > 1 ? 0.36 : 0.43), 700, { color: "#ffffff" })}>{initials}</Text>
      )}
    </View>
  );
}
