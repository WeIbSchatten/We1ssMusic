Pod::Spec.new do |s|
  s.name = 'Nearby'
  s.version = '1.0.0'
  s.summary = 'Finds a Circle by Bluetooth'
  s.license = 'MIT'
  s.author = 'WeIbSchatten'
  s.homepage = 'https://github.com/WeIbSchatten/We1ssMusic'
  s.platforms = { :ios => '16.4' }
  s.swift_version = '5.9'
  s.source = { git: 'https://github.com/WeIbSchatten/We1ssMusic.git' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '*.swift'
end
