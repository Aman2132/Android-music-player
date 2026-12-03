const { withProjectBuildGradle } = require('expo/config-plugins');

module.exports = function withWindowsNativePaths(config) {
  return withProjectBuildGradle(config, (config) => {
    const marker = '// Windows native object path limit';
    const anchor = 'apply plugin: "expo-root-project"';
    if (config.modResults.language !== 'groovy' || !config.modResults.contents.includes(anchor)) {
      throw new Error('withWindowsNativePaths requires the Expo Groovy root build.gradle');
    }

    if (!config.modResults.contents.includes(marker)) {
      // Register before Expo's root plugin evaluates native subprojects.
      config.modResults.contents = config.modResults.contents.replace(anchor, `
${marker}
if (System.getProperty('os.name').toLowerCase().contains('windows')) {
  // Keep only Android's generated CMake files near the drive root.
  // Separate checkouts must not share CMake's absolute-path caches.
  def projectKey = rootProject.projectDir.canonicalPath.toLowerCase(java.util.Locale.ROOT).digest('SHA-256').take(12)
  def defaultBuildRoot = new File(rootProject.projectDir.toPath().root.toFile(), 'rn-build')
  def nativeBuildRoot = new File(rootProject.findProperty('resonance.cmakeBuildRoot') ?: defaultBuildRoot.absolutePath)
  def appStagingDirectory = new File(nativeBuildRoot, projectKey)
  subprojects { subproject ->
    ['com.android.application', 'com.android.library'].each { pluginId ->
      subproject.plugins.withId(pluginId) {
        subproject.extensions.getByName('androidComponents').finalizeDsl { android ->
          // Hash long source paths so older Ninja works without Windows long paths.
          android.defaultConfig.externalNativeBuild.cmake.arguments.add('-DCMAKE_OBJECT_PATH_MAX=250')
          if (pluginId == 'com.android.application') {
            // RelWithDebInfo and every ABI need room for generated C++ filenames.
            android.externalNativeBuild.cmake.buildStagingDirectory = appStagingDirectory
            logger.lifecycle("Windows CMake staging directory: " + appStagingDirectory)
          }
        }
      }
    }
  }
}
${anchor}`);
    }

    return config;
  });
};
