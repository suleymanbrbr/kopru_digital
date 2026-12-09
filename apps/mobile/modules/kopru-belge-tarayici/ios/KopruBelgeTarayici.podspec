Pod::Spec.new do |s|
  s.name           = 'KopruBelgeTarayici'
  s.version        = '1.0.0'
  s.summary        = 'Soru fotografi icin belge kenari algilama ve perspektif duzeltme'
  s.description    = 'Apple Vision ile sayfa dortgeni bulur, Core Image ile perspektifi duzeltir; VisionKit belge kamerasi.'
  s.author         = 'kopru_digital'
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
