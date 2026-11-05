import type { ExpoConfig } from "expo/config";

/**
 * dosya for TV (tvOS + Android TV / Google TV). Build with EXPO_TV=1 so the
 * @react-native-tvos/config-tv plugin retargets the native projects to TV.
 *
 * tvOS ships under the iPhone app's bundle id (dev.dosya.app): Apple TV is a
 * platform inside the existing App Store listing (universal purchase), so its
 * version and build numbers are their own train, independent of iOS.
 * Android TV ships under the phone app's package (dev.dosya) on the Play
 * listing's Android TV release track, signed with the phone app's key; its
 * versionCodes live in their own range so they never collide with the phone's.
 *
 * DOSYA_API_BASE_URL overrides the API origin for local development.
 */
const config: ExpoConfig = {
  name: "dosya",
  // The phone app's EAS project (slug + projectId): EAS keys Android signing and
  // the remote versionCode by project and package, so the Android TV build is
  // signed with the key Play expects for dev.dosya and its versionCodes come
  // from the same counter as the phone's, so the two never collide. Apple TV is
  // built and uploaded with local Xcode, not EAS.
  slug: "dosya-mobile",
  scheme: "dosya-tv",
  version: "1.0.0",
  orientation: "landscape",
  userInterfaceStyle: "dark",
  backgroundColor: "#131313",
  icon: "./assets/icon.png",
  ios: {
    bundleIdentifier: "dev.dosya.app",
    buildNumber: "2",
    config: { usesNonExemptEncryption: false },
  },
  android: {
    package: "dev.dosya",
    // Leanback launcher banner (320x180). The config-tv plugin adds the
    // LEANBACK_LAUNCHER intent and android.software.leanback.
  },
  plugins: [
    [
      "@react-native-tvos/config-tv",
      {
        isTV: true,
        // Every Expo module we use declares tvOS 16.4+; the plugin's default is 15.1.
        tvosDeploymentTarget: "17.0",
        // TV-only build: android.software.leanback required.
        androidTVRequired: true,
        androidTVBanner: "./assets/tv-banner.png",
        appleTVImages: {
          // Layered (parallax) icons: opaque back, transparent front logo.
          iconLayers: { back: "./assets/appletv/icon-1280x768-back.png", front: "./assets/appletv/icon-1280x768-front.png" },
          iconSmallLayers: { back: "./assets/appletv/icon-400x240-back.png", front: "./assets/appletv/icon-400x240-front.png" },
          iconSmall2xLayers: { back: "./assets/appletv/icon-800x480-back.png", front: "./assets/appletv/icon-800x480-front.png" },
          topShelf: "./assets/appletv/topshelf-1920x720.png",
          topShelf2x: "./assets/appletv/topshelf-3840x1440.png",
          topShelfWide: "./assets/appletv/topshelfwide-2320x720.png",
          topShelfWide2x: "./assets/appletv/topshelfwide-4640x1440.png",
        },
      },
    ],
    "expo-video",
    "expo-image",
    "expo-secure-store",
    "expo-status-bar",
    [
      "expo-font",
      {
        fonts: [
          "./assets/fonts/SpaceGrotesk-Regular.ttf",
          "./assets/fonts/SpaceGrotesk-Medium.ttf",
          "./assets/fonts/SpaceGrotesk-SemiBold.ttf",
          "./assets/fonts/SpaceGrotesk-Bold.ttf",
        ],
      },
    ],
  ],
  extra: {
    apiBaseUrl: process.env.DOSYA_API_BASE_URL || "https://api.dosya.dev",
    eas: { projectId: "7052941c-3eb9-4cda-905a-7a1ba1118c7a" },
  },
};

export default config;
