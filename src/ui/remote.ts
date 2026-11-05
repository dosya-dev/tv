import type { HWEvent } from "react-native";

/**
 * Whether a remote event is one press, to act on exactly once.
 *
 * tvOS sends one event per press, with `eventKeyAction` absent or -1.
 * Android TV can send key-down (0) and key-up (1), but the focus engine
 * consumes the key-down of the arrow and select keys before it reaches JS -
 * measured on the Google TV emulator (API 34): only `1` arrives for
 * right/down. Acting on key-up is the only rule that fires on every Android
 * press, and ignoring key-down keeps keys that do send both from firing twice.
 */
export function isRemotePress(e: HWEvent): boolean {
  return e.eventKeyAction === undefined || e.eventKeyAction === -1 || e.eventKeyAction === 1;
}
