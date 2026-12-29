param([string]$Pages, [string]$PdfPath, [ValidateRange(1200, 3200)][int]$LongEdge=2400, [switch]$ReadingOrder)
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
$null = [Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]
$file = Wait-OcrOperation ([Windows.Storage.StorageFile]::GetFileFromPathAsync($PdfPath)) ([Windows.Storage.StorageFile])
$pdf = Wait-OcrOperation ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($file)) ([Windows.Data.Pdf.PdfDocument])
$result = @{}
foreach ($number in $Pages.Split(',')) {
    $page = $render = $bitmap = $null
    try {
        $page = $pdf.GetPage([int]$number - 1)
        $render = [Windows.Storage.Streams.InMemoryRandomAccessStream]::new()
        $options = [Windows.Data.Pdf.PdfPageRenderOptions]::new()
        $scale = $LongEdge / [Math]::Max($page.Size.Width, $page.Size.Height)
        $options.DestinationWidth = [Math]::Max(1,[int]($page.Size.Width * $scale))
        $options.DestinationHeight = [Math]::Max(1,[int]($page.Size.Height * $scale))
        $action = $taskMethods | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq "IAsyncAction" } | Select-Object -First 1
        $task = $action.Invoke($null,@($page.RenderToStreamAsync($render,$options)))
        $null = $task.GetAwaiter().GetResult()
        $render.Seek(0)
        $decoder = Wait-OcrOperation ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($render)) ([Windows.Graphics.Imaging.BitmapDecoder])
        $bitmap = Wait-OcrOperation $decoder.GetSoftwareBitmapAsync() ([Windows.Graphics.Imaging.SoftwareBitmap])
        # Grayscale reduces memory and colour noise on the selective retry.
        if ($LongEdge -eq 3200 -and !$ReadingOrder) {
            $gray = [Windows.Graphics.Imaging.SoftwareBitmap]::Convert($bitmap, [Windows.Graphics.Imaging.BitmapPixelFormat]::Gray8)
            $bitmap.Dispose()
            $bitmap = $gray
        }
        $recognized = Wait-OcrOperation $engine.RecognizeAsync($bitmap) ([Windows.Media.Ocr.OcrResult])
        if ($ReadingOrder) {
            # Column grouping can separate exam labels from the text on their right.
            $lines = foreach ($line in $recognized.Lines) {
                $rect = @($line.Words)[0].BoundingRect
                [pscustomobject]@{ X=[double]$rect.X; Y=([double]$rect.Y + [double]$rect.Height/2); H=[double]$rect.Height; Text=$line.Text }
            }
            $rows = [Collections.Generic.List[string]]::new()
            $current = @()
            foreach ($item in ($lines | Sort-Object Y)) {
                if ($current.Count -and ($item.Y - $current[0].Y) -gt 0.65 * [Math]::Max($item.H,$current[0].H)) {
                    $rows.Add((($current | Sort-Object X).Text -join ' '))
                    $current = @()
                }
                $current += $item
            }
            if ($current.Count) { $rows.Add((($current | Sort-Object X).Text -join ' ')) }
            $result[$number] = $rows -join [Environment]::NewLine
        } else {
            $result[$number] = ($recognized.Lines | ForEach-Object { $_.Text }) -join [Environment]::NewLine
        }
    } catch {
        $result[$number] = $null
    } finally {
        if ($bitmap) { $bitmap.Dispose() }
        if ($page) { $page.Dispose() }
        if ($render) { $render.Dispose() }
    }
}
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::WriteLine(($result | ConvertTo-Json -Compress))

