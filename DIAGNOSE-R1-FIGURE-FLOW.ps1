# ============================================================
# DIAGNOSE-R1-FIGURE-FLOW.ps1
# Purpose: Find why R1 medical figures do not appear even
# though R1 extraction is enabled in lib/pipeline.ts.
#
# This script does NOT modify any file.
# It only scans and reports.
#
# Run from project root:
#   powershell -ExecutionPolicy Bypass -File .\DIAGNOSE-R1-FIGURE-FLOW.ps1
# ============================================================

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

Write-Host ""
Write-Host "=== R1 FIGURE FLOW DIAGNOSTIC ===" -ForegroundColor Cyan
Write-Host ""

$projectRoot = (Get-Location).Path

$candidateFiles = @(
    "lib\pipeline.ts",
    "app\api\compose\route.ts",
    "lib\pdf-client.ts",
    "lib\text.ts",
    "lib\render-document.ts",
    "lib\trusted-medical-search.ts",
    "pipeline.txt",
    "code-bundle.txt"
)

$existingFiles = @()

foreach ($relativePath in $candidateFiles) {
    $fullPath = Join-Path $projectRoot $relativePath

    if (Test-Path $fullPath) {
        $existingFiles += [PSCustomObject]@{
            RelativePath = $relativePath
            FullPath     = $fullPath
        }
    }
}

if ($existingFiles.Count -eq 0) {
    throw "No relevant files were found in the project."
}

Write-Host "Files scanned:"
foreach ($file in $existingFiles) {
    Write-Host "  $($file.RelativePath)"
}
Write-Host ""

# ------------------------------------------------------------
# Patterns to inspect
# ------------------------------------------------------------

$patterns = @(
    "skipR1",
    "false\s*&&",
    "extractFigures",
    "fetchEducationalMedicalImages",
    "rankRelevantFigures",
    "finalFigures",
    "placedFigures",
    "figureIds",
    "R1-FIG",
    "sourceReference",
    "MIN_FIGURE_RELEVANCE",
    "acceptFigure"
)

# ------------------------------------------------------------
# Scan every file
# ------------------------------------------------------------

foreach ($file in $existingFiles) {

    Write-Host ""
    Write-Host "============================================================" -ForegroundColor Cyan
    Write-Host "FILE: $($file.RelativePath)" -ForegroundColor Cyan
    Write-Host "============================================================" -ForegroundColor Cyan

    $lines = Get-Content -Path $file.FullPath -Encoding UTF8

    $foundAny = $false

    for ($i = 0; $i -lt $lines.Count; $i++) {

        $line = $lines[$i]
        $lineNumber = $i + 1

        foreach ($pattern in $patterns) {

            if ($line -match $pattern) {

                $foundAny = $true

                $start = [Math]::Max(0, $i - 2)
                $end = [Math]::Min($lines.Count - 1, $i + 4)

                Write-Host ""
                Write-Host "MATCH: $pattern" -ForegroundColor Yellow
                Write-Host "LINE: $lineNumber"

                for ($j = $start; $j -le $end; $j++) {
                    $reportedLineNumber = $j + 1
                    Write-Host ("{0,5}: {1}" -f $reportedLineNumber, $lines[$j])
                }

                break
            }
        }
    }

    if (-not $foundAny) {
        Write-Host "No relevant patterns found."
    }
}

# ------------------------------------------------------------
# Focused report: skipR1 gates
# ------------------------------------------------------------

Write-Host ""
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "FOCUSED REPORT: skipR1 CONDITIONS" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan

foreach ($file in $existingFiles) {

    $lines = Get-Content -Path $file.FullPath -Encoding UTF8

    for ($i = 0; $i -lt $lines.Count; $i++) {

        if ($lines[$i] -match "skipR1") {

            $lineNumber = $i + 1
            $start = [Math]::Max(0, $i - 3)
            $end = [Math]::Min($lines.Count - 1, $i + 6)

            Write-Host ""
            Write-Host "$($file.RelativePath):$lineNumber" -ForegroundColor Yellow

            for ($j = $start; $j -le $end; $j++) {
                $reportedLineNumber = $j + 1
                Write-Host ("{0,5}: {1}" -f $reportedLineNumber, $lines[$j])
            }
        }
    }
}

# ------------------------------------------------------------
# Focused report: R1 extraction path
# ------------------------------------------------------------

Write-Host ""
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "FOCUSED REPORT: R1 EXTRACTION PATH" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan

foreach ($file in $existingFiles) {

    $lines = Get-Content -Path $file.FullPath -Encoding UTF8

    for ($i = 0; $i -lt $lines.Count; $i++) {

        if (
            $lines[$i] -match "extractFigures" -or
            $lines[$i] -match "R1-FIG" -or
            $lines[$i] -match "ref1File"
        ) {

            $lineNumber = $i + 1
            $start = [Math]::Max(0, $i - 3)
            $end = [Math]::Min($lines.Count - 1, $i + 8)

            Write-Host ""
            Write-Host "$($file.RelativePath):$lineNumber" -ForegroundColor Yellow

            for ($j = $start; $j -le $end; $j++) {
                $reportedLineNumber = $j + 1
                Write-Host ("{0,5}: {1}" -f $reportedLineNumber, $lines[$j])
            }
        }
    }
}

# ------------------------------------------------------------
# Focused report: final placement path
# ------------------------------------------------------------

Write-Host ""
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "FOCUSED REPORT: FINAL FIGURE PLACEMENT" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan

foreach ($file in $existingFiles) {

    $lines = Get-Content -Path $file.FullPath -Encoding UTF8

    for ($i = 0; $i -lt $lines.Count; $i++) {

        if (
            $lines[$i] -match "finalFigures" -or
            $lines[$i] -match "placedFigures" -or
            $lines[$i] -match "figureIds" -or
            $lines[$i] -match "fetchEducationalMedicalImages"
        ) {

            $lineNumber = $i + 1
            $start = [Math]::Max(0, $i - 3)
            $end = [Math]::Min($lines.Count - 1, $i + 8)

            Write-Host ""
            Write-Host "$($file.RelativePath):$lineNumber" -ForegroundColor Yellow

            for ($j = $start; $j -le $end; $j++) {
                $reportedLineNumber = $j + 1
                Write-Host ("{0,5}: {1}" -f $reportedLineNumber, $lines[$j])
            }
        }
    }
}

# ------------------------------------------------------------
# Final instructions
# ------------------------------------------------------------

Write-Host ""
Write-Host "=== DIAGNOSTIC COMPLETE ===" -ForegroundColor Green
Write-Host ""
Write-Host "Send back the output sections titled:"
Write-Host "  FOCUSED REPORT: skipR1 CONDITIONS"
Write-Host "  FOCUSED REPORT: R1 EXTRACTION PATH"
Write-Host "  FOCUSED REPORT: FINAL FIGURE PLACEMENT"
Write-Host ""
Write-Host "Those three sections will identify exactly where R1 figures stop."
Write-Host ""