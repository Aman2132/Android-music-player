Pod::Spec.new do |s|
  s.name = 'AudioMetadata'
  s.version = '1.0.0'
  s.summary = 'Local audio tags and embedded artwork'
  s.description = 'Reads local audio metadata for Resonance.'
  s.author = 'Resonance'
  s.homepage = 'https://expo.dev'
  s.license = 'MIT'
  s.platforms = { :ios => '16.4' }
  s.source = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'AVFoundation'
  s.source_files = '**/*.{h,m,mm,swift}'
end
