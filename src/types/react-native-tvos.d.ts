// react-native-tvos ships its TV additions (TVFocusGuideView, useTVEventHandler,
// TVEventControl, focus props on Pressable) as a module augmentation that
// types/index.d.ts does not pull in. Load it for the whole project.
import "react-native/types/public/ReactNativeTVTypes";
