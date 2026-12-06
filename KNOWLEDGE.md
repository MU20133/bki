# BKI Booklet — Project Architecture & Engineering Rules (for Freebuff Agent)

## Project Overview
- **Framework**: Next.js 16 (App Router, TypeScript) in `C:\Users\Dr.Mutaz Elibrahim\Desktop\ai-project\bki-booklet`.
- **Domain**: Medical & Clinical Pharmacology Booklet Generator with a Local-First Hybrid Visual & OCR QA Pipeline.

## Core Modules
- `SPEC.md`: Master specification defining `TEXT_DOMINANT`, `VISUAL_DOMINANT`, `MIXED`, `REVIEW_REQUIRED`, `raw/`, and `processed/`.
- `lib/pdf-client.ts`: Browser-side PDF parsing and Native XObject + Vector Diagram figure extraction (`extractFigures`).
- `lib/pipeline.ts`: Two-step expansion pipeline (`stepOneScan`, `stepTwoExpand`) and figure attachment.
- `lib/hybrid-orchestrator.ts` & `lib/qa-integration.ts`: SHA-256 provenance hashing, dosage normalization (`normalizeDoseToMg`), conflict detection (`detectDosageConflict`), and mandatory `runQaGate` / `enforceQaGate`.
- `lib/render-document.ts` & `lib/pagination.ts`: Classic A4 document layout with bottom half-page visual zone (`min-height: 75mm`, `max-height: 118mm`, `object-fit: contain`).
- `lib/visual-bento-renderer.ts`: Visual Bento + Infographic layout renderer.
- `components/mabda/workbench.tsx`: Main UI controller; enforces `canPublish` before allowing `buildPdf`, `buildPptx`, or `buildDiscPackage`.

## Non-Negotiable Engineering Rules
1. **Zero Blind Replacements**: Always read the target lines of any file before editing.
2. **Zero-Defect Publishing**: Never allow export (`buildPdf`, `buildPptx`, `buildDiscPackage`) when `canPublish === false` or `reviewRequiredCount > 0`.
3. **Medical Image Integrity**: Always use `object-fit: contain`. Never stretch, distort, or crop clinical/anatomical figures.
4. **Mandatory Verification**: Always run `npx tsc --noEmit --pretty false` and `npm run build` after any code change.