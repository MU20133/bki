# QA Integration and Human Review Gate Plan

Generated: 2026-11-30 14:21:25

## Mandatory Preconditions

- 
px tsc --noEmit --pretty false must return 0 errors.
- pipeline.ts must expose a stable processing result.
- workbench.tsx must expose a stable result/export state.
- Every visual element must retain original image bytes.
- Image hashes must be computed from bytes, not Data URLs.

## Required pipeline.ts Changes

1. Import QA integration functions:

`	ypescript
import {
  buildAuditedElements,
  enforceQaGate,
  PipelineTextItem,
  PipelineVisualItem,
} from "./qa-integration";

3. For every text-dominant page or element:

`	ypescript
textItems.push({
  id: elementId,
  pageNo,
  text: extractedText,
  confidence,
  secondaryText: secondaryOcrText
});

5. Build and enforce the QA gate:

`	ypescript
const elements = buildAuditedElements({
  docId,
  textItems,
  visualItems
});

const qa = enforceQaGate(elements);

## Required workbench.tsx Changes

1. Derive review state from the processing result:

`	ypescript
const qaReport = result?.qaReport;
const canPublish = result?.canPublish ?? false;
const reviewRequiredCount = qaReport?.reviewRequiredCount ?? 0;

3. Block export handlers, not only the button:

`	ypescript
const handleBuildPdf = () => {
  if (!canPublish) return;
  buildPdf();
};

## Human Review Gate Rules

- Export is blocked when canPublish === false.
- Export is blocked when eviewRequiredCount > 0.
- No dosage, concentration, unit, or numeric clinical value may be published without dual verification.
- No visual element may be published without bottom-half-page placement metadata.
- No duplicate image hash may be published.
- No text-dominant page may enter the visual gallery.
- Review decisions must be recorded in audit metadata.