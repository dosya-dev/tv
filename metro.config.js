// Learn more: https://docs.expo.dev/guides/customizing-metro/
const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

// apps/tv is NOT an npm workspace: it has its own node_modules with
// react-native aliased to react-native-tvos. Resolve from there first, and
// never from a node_modules folder above apps/tv (the repo root's), so the
// TV fork can't meet a stock react-native or a second React. Hierarchical
// lookup stays on: npm nests some packages (expo/node_modules/expo-asset).
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const parents = [];
for (let dir = path.dirname(__dirname); dir !== path.dirname(dir); dir = path.dirname(dir)) {
  parents.push(new RegExp(`^${escape(path.join(dir, "node_modules"))}[\\\\/].*`));
}
const existing = config.resolver.blockList;
config.resolver.blockList = [...(Array.isArray(existing) ? existing : existing ? [existing] : []), ...parents];
config.resolver.nodeModulesPaths = [path.resolve(__dirname, "node_modules")];
config.watchFolders = [__dirname];

module.exports = config;
