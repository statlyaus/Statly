const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// `@/` is the repository's own `src`, so the app shares Statly's pure modules (categories, clubs,
// lineup rules) instead of copying them. Only dependency-free files may be imported from there:
// nothing outside this folder is installed in a store build.
config.watchFolders = [...(config.watchFolders ?? []), path.resolve(__dirname, '../src')];
config.resolver.nodeModulesPaths = [path.resolve(__dirname, 'node_modules')];
config.resolver.disableHierarchicalLookup = true;

module.exports = config;
