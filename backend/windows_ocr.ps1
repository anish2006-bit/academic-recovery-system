param([string]$Pages)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Data.Pdf.PdfDocument,Windows.Data.Pdf,ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder,Windows.Foundation,ContentType=WindowsRuntime]
$null = [Windows.Storage.Streams.InMemoryRandomAccessStream,Windows.Storage.Streams,ContentType=WindowsRuntime]
$taskMethods = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq "AsTask" -and $_.GetParameters().Count -eq 1 }
$operation = $taskMethods | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1
function Wait-OcrOperation($OperationValue, [Type]$ResultType) {
    $task = $operation.MakeGenericMethod($ResultType).Invoke($null, @($OperationValue))
    return $task.GetAwaiter().GetResult()
}
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if (!$engine) { throw "No OCR language installed" }
$stream = [Windows.Storage.Streams.InMemoryRandomAccessStream]::new()
$writer = [Windows.Storage.Streams.DataWriter]::new($stream)
$writer.WriteBytes([Convert]::FromBase64String([Console]::In.ReadToEnd()))
$null = Wait-OcrOperation $writer.StoreAsync() ([uint32])
$null = $writer.DetachStream()
$stream.Seek(0)
$pdf = Wait-OcrOperation ([Windows.Data.Pdf.PdfDocument]::LoadFromStreamAsync($stream)) ([Windows.Data.Pdf.PdfDocument])
$result = @{}
foreach ($number in $Pages.Split(',')) {
    $page = $pdf.GetPage([int]$number - 1)
    $render = [Windows.Storage.Streams.InMemoryRandomAccessStream]::new()
    $options = [Windows.Data.Pdf.PdfPageRenderOptions]::new()
    $scale = 2400 / [Math]::Max($page.Size.Width, $page.Size.Height)
    $options.DestinationWidth = [Math]::Max(1,[int]($page.Size.Width * $scale))
    $options.DestinationHeight = [Math]::Max(1,[int]($page.Size.Height * $scale))
    $action = $taskMethods | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq "IAsyncAction" } | Select-Object -First 1
    $task = $action.Invoke($null,@($page.RenderToStreamAsync($render,$options)))
    $null = $task.GetAwaiter().GetResult()
    $render.Seek(0)
    $decoder = Wait-OcrOperation ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($render)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bitmap = Wait-OcrOperation $decoder.GetSoftwareBitmapAsync() ([Windows.Graphics.Imaging.SoftwareBitmap])
    $recognized = Wait-OcrOperation $engine.RecognizeAsync($bitmap) ([Windows.Media.Ocr.OcrResult])
    $result[$number] = ($recognized.Lines | ForEach-Object { $_.Text }) -join [Environment]::NewLine
    $bitmap.Dispose()
    $page.Dispose()
    $render.Dispose()
}
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::WriteLine(($result | ConvertTo-Json -Compress))

