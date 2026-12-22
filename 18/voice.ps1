$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Speech
$culture = [System.Globalization.CultureInfo]::GetCultureInfo('zh-CN')
$engine = [System.Speech.Recognition.SpeechRecognitionEngine]::new($culture)
$rules = [IO.MemoryStream]::new([Convert]::FromBase64String([Console]::ReadLine()))
$audio = [IO.MemoryStream]::new([Convert]::FromBase64String([Console]::In.ReadToEnd()))
try {
    $engine.LoadGrammar([System.Speech.Recognition.Grammar]::new($rules))
    $format = [System.Speech.AudioFormat.SpeechAudioFormatInfo]::new(16000,
        [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,
        [System.Speech.AudioFormat.AudioChannel]::Mono)
    $engine.SetInputToAudioStream($audio, $format)
    $engine.EndSilenceTimeout = [TimeSpan]::FromMilliseconds(900)
    $engine.EndSilenceTimeoutAmbiguous = [TimeSpan]::FromMilliseconds(1300)
    $result = $engine.Recognize()
    while ($null -ne $result) {
        [Console]::Write($result.Text)
        $result = $engine.Recognize()
    }
} finally {
    $engine.Dispose()
    $rules.Dispose()
    $audio.Dispose()
}
