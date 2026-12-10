const { withAppBuildGradle } = require('expo/config-plugins');

const applyAndroidBuilds = 'apply from: rootProject.file("../scripts/android-builds.gradle")';

module.exports = function withAndroidBuilds(config) {
  return withAppBuildGradle(config, (configWithGradle) => {
    const gradle = configWithGradle.modResults;
    if (!gradle.contents.includes(applyAndroidBuilds)) {
      gradle.contents = `${gradle.contents.trimEnd()}\n\n${applyAndroidBuilds}\n`;
    }
    return configWithGradle;
  });
};
