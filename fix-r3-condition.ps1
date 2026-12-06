$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$base = "C:\Users\Dr.Mutaz Elibrahim\Desktop\ai-project\bki-booklet"
$pipelinePath = Join-Path $base "lib\pipeline.ts"

if (-not (Test-Path $pipelinePath)) {
    throw "File not found: $pipelinePath"
}

$lines = Get-Content $pipelinePath -Encoding UTF8

$needle = 'false && rawRef3 && params.ref3File'
$foundIndexes = @()

for ($i = 0; $i -lt $lines.Count; $i++) {
    if ($lines[$i].Contains($needle)) {
        $foundIndexes += $i
    }
}

Write-Host "Found $($foundIndexes.Count) matching line(s)."

if ($foundIndexes.Count -ne 1) {
    foreach ($i in $foundIndexes) {
        Write-Host "Line $($i + 1): $($lines[$i])"
    }

    throw "Expected exactly one R3 condition line."
}

$index = $foundIndexes[0]

Write-Host "Before patch - line $($index + 1):"
Write-Host $lines[$index]

$lines[$index] = $lines[$index].Replace(
    'false && rawRef3 && params.ref3File',
    'rawRef3 && params.ref3File'
)

Set-Content -Path $pipelinePath -Value $lines -Encoding UTF8

Write-Host "After patch - line $($index + 1):" -ForegroundColor Green
Write-Host $lines[$index]