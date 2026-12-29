Pod::Spec.new do |s|
  s.name           = 'PhoneVoice'
  s.version        = '1.0.0'
  s.summary        = "Saves speech made by the phone's own voices as an audio file"
  s.license        = 'MIT'
  s.author         = 'KAMI'
  s.homepage       = 'https://kami.simplystupidapps.com'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.{h,m,swift}'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
