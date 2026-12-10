const { withGradleProperties, withProjectBuildGradle } = require('expo/config-plugins');

module.exports = function withWindowsNativePaths(config) {
  config = withGradleProperties(config, (config) => {
    const desired = {
      reactNativeArchitectures: 'arm64-v8a',
      'expo.useLegacyPackaging': 'true',
      'android.enableShrinkResourcesInReleaseBuilds': 'true',
      'expo.gif.enabled': 'false',
      'expo.webp.enabled': 'false',
    };
    for (const [key, value] of Object.entries(desired)) {
      const existing = config.modResults.find((item) => item.type === 'property' && item.key === key);
      if (existing) {
        existing.value = value;
      } else {
        config.modResults.push({ type: 'property', key, value });
      }
    }
    return config;
  });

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
            // Shorten staging path so CMake's MD5-hashed object paths stay under CMAKE_OBJECT_PATH_MAX (250).
            def projectHash = String.format('%08x', rootProject.projectDir.absolutePath.hashCode()).substring(0, 6)
            android.externalNativeBuild.cmake.buildStagingDirectory = new File(System.getProperty('user.home'), '.c/' + projectHash)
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
