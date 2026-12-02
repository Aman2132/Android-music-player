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
  subprojects { subproject ->
    ['com.android.application', 'com.android.library'].each { pluginId ->
      subproject.plugins.withId(pluginId) {
        subproject.extensions.getByName('androidComponents').finalizeDsl { android ->
          // Hash long source paths so older Ninja works without Windows long paths.
          android.defaultConfig.externalNativeBuild.cmake.arguments.add('-DCMAKE_OBJECT_PATH_MAX=250')
          if (pluginId == 'com.android.application') {
            // Leave enough room for generated Gesture Handler object filenames.
            android.externalNativeBuild.cmake.buildStagingDirectory = new File(rootProject.projectDir.parentFile, '.cxx')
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
