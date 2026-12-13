const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

const projectRoot = __dirname;
const sharedRoot = path.resolve(projectRoot, "../packages/shared");
const sharedDistEntry = path.join(sharedRoot, "dist/index.js");

const config = getDefaultConfig(projectRoot);

// Watch the monorepo @depioro/shared package so edits trigger live reload
config.watchFolders = [...(config.watchFolders || []), sharedRoot];
config.resolver.extraNodeModules = {
  ...(config.resolver.extraNodeModules || {}),
  "@depioro/shared": sharedRoot,
};

// Resolve @depioro/shared to its compiled ESM entry (dist/index.js) so Metro
// never chokes on TypeScript NodeNext ".js" relative specifiers in src/.
const originalResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === "@depioro/shared") {
    return { type: "sourceFile", filePath: sharedDistEntry };
  }
  if (originalResolveRequest) {
    return originalResolveRequest(context, moduleName, platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
