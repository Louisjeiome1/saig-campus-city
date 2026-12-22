# ASCII control protocol: width height base64(Gray8 pixels), one request per line.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$engineClass = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType=WindowsRuntime]
$bitmapClass = [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Foundation, ContentType=WindowsRuntime]
$gray = [Windows.Graphics.Imaging.BitmapPixelFormat, Windows.Foundation, ContentType=WindowsRuntime]::Gray8
$resultClass = [Windows.Media.Ocr.OcrResult, Windows.Foundation, ContentType=WindowsRuntime]
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1
} | Select-Object -First 1
$waitResult = $asTask.MakeGenericMethod($resultClass)
$language = $engineClass::AvailableRecognizerLanguages | Where-Object LanguageTag -like 'zh-Hans*' | Select-Object -First 1
if (!$language) { [Console]::WriteLine('{"error":"language"}'); exit }
$engine = $engineClass::TryCreateFromLanguage($language)
if (!$engine) { [Console]::WriteLine('{"error":"engine"}'); exit }
while ($request = [Console]::ReadLine()) {
    $bitmap = $null
    try {
        $width, $height, $pixels = $request.Split(' ')
        $buffer = [System.Runtime.InteropServices.WindowsRuntime.WindowsRuntimeBufferExtensions]::AsBuffer([Convert]::FromBase64String($pixels))
        $bitmap = $bitmapClass::CreateCopyFromBuffer($buffer, $gray, [int]$width, [int]$height)
        $task = $waitResult.Invoke($null, @($engine.RecognizeAsync($bitmap)))
        $result = $task.GetAwaiter().GetResult()
        $lines = foreach ($line in $result.Lines | Select-Object -First 250) {
            $words = @(foreach ($word in $line.Words) {
                $rect = $word.BoundingRect
                ,@($word.Text, $rect.X, $rect.Y, $rect.Width, $rect.Height)
            })
            @{ text = $line.Text; words = $words }
        }
        $response = @{ lines = @($lines); language = $language.LanguageTag }
        [Console]::WriteLine((ConvertTo-Json -InputObject $response -Depth 6 -Compress))
    } catch {
        [Console]::WriteLine('{"error":"recognition"}')
    } finally {
        if ($bitmap) { $bitmap.Dispose() }
    }
}
