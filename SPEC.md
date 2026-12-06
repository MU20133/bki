# BKI Booklet — Local-First Hybrid Pipeline Specification (SPEC.md)

## 1. Classification Thresholds

- **TEXT_DOMINANT**: Extracted text >= 180 characters OR visible text area >= 45%.
  Routed strictly to the Text Agent; forbidden from the visual gallery.

- **VISUAL_DOMINANT**: Clinical, anatomical, radiological, or educational visual with
  extracted text < 180 characters.
  Routed to the Visual Agent for safe auto-trim, quality validation, and
  bottom-half-page placement.

- **MIXED**: Diagram, photograph, or clinical image containing labels, captions, or
  short embedded text.
  Extract text first for captioning and indexing, then render the visual once without
  duplicating prose.

- **REVIEW_REQUIRED**: Automatically triggered by any of the following:
  - Conflicting pharmacological dosage readings.
  - OCR confidence below 99% for a dosage, concentration, unit, or numeric clinical value.
  - Visual quality confidence below 95%.
  - Cropped anatomy or incomplete visual subject.
  - Missing source provenance.
  - Duplicate image hash.
  - Visual resolution or aspect ratio outside accepted bounds.

## 2. Immutability and Asset Isolation

- Original uploads remain untouched under `raw/`.
- Preprocessed OCR frames are stored under `processed/pre_ocr/`.
- Cleaned visual assets are stored under `processed/visuals/`.
- Deterministic package state files are stored under `processed/packages/`.
- Every asset and element must retain a deterministic `SHA-256` hash.
- Image hashes must be computed from original image bytes, not from a Data URL string.

## 3. Layout and QA Gate Rules

- **Bottom Half-Page Zone**:
  - `min-height: 75mm`
  - `max-height: 118mm`
  - `width: 100%`
  - `object-fit: contain`
  - No cropping, stretching, or aspect-ratio distortion.

- **Zero-Defect Publishing Rule**:
  Export to HTML or PDF is blocked if any element carries:
  - `REVIEW_REQUIRED`
  - Duplicate `image_hash`
  - Unverified dosage figure
  - Text-dominant content leaked into the visual gallery
  - Missing placement metadata for a visual element