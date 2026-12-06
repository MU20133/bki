import { sha256Hex } from "./sha256";
import { tokenize } from "./text";

export type ElementCategory =
  | "TEXT_DOMINANT"
  | "VISUAL_DOMINANT"
  | "MIXED";

export type RoutingAgent = "text_agent" | "visual_agent";

export interface AuditedElement {
  elementId: string;
  docId: string;
  pageNo: number;
  /** SHA-256 of original image bytes for visuals; content hash for text elements. */
  hashSha256: string;
  category: ElementCategory;
  routingAgent: RoutingAgent;
  extractedText: string;
  imageDataUrl?: string;
  width?: number;
  height?: number;
  confidence: number;
  reviewRequired: boolean;
  reviewReasons: string[];
  placement?: "bottom_half_page";
  /** Section the visual is placed in; visuals without one may not be published. */
  sectionId?: string;
  relevanceScore?: number;
  /** Producer of the visual; generated diagrams must carry a section-specific caption. */
  tier?: "extracted_reference" | "local_asset" | "generated_svg";
  /** Caption as placed, kept apart from extractedText so topic fallbacks never mask a gap. */
  caption?: string;
  /** Heading of the section the visual is placed in; a generated caption must echo it. */
  sectionHeading?: string;
}

/** Figures below this semantic relevance may not be published. */
export const MIN_FIGURE_RELEVANCE = 0.65;

export interface QaGateReport {
  passed: boolean;
  totalElements: number;
  textElements: number;
  visualElements: number;
  reviewRequiredCount: number;
  blockers: string[];
}

/**
 * Deterministic SHA-256 hash.
 * For images, pass the raw image bytes (Uint8Array/Buffer), never a Data URL.
 */
export function computeSha256FromBytes(bytes: Uint8Array | Buffer): string {
  return sha256Hex(bytes);
}

export function computeSha256FromText(text: string): string {
  return sha256Hex(text);
}

type DoseUnit =
  | "kg"
  | "g"
  | "gm"
  | "mg"
  | "mcg"
  | "ug"
  | "µg"
  | "ml"
  | "iu"
  | "units"
  | "%";

interface ParsedDose {
  value: number;
  unit: DoseUnit;
  canonical: string;
  original: string;
}

const DOSE_REGEX =
  /\b(\d+(?:[.,]\d+)?)\s*(kg|g|gm|mg|mcg|ug|µg|ml|iu|units|%)\b/gi;

function normalizeNumber(raw: string): number {
  return Number.parseFloat(raw.replace(",", "."));
}

/**
 * Normalize only mass-based dosage units to milligrams.
 * Volume, biological activity, and percentage units must never be converted to mg.
 */
export function parseDose(raw: string): ParsedDose | null {
  const match = raw.trim().match(DOSE_REGEX);
  if (!match) return null;

  const value = normalizeNumber(match[1]);
  const unit = match[2].toLowerCase() as DoseUnit;

  if (!Number.isFinite(value) || value < 0) return null;

  let canonical: string;

  switch (unit) {
    case "kg":
      canonical = `${value * 1_000_000} mg`;
      break;
    case "g":
    case "gm":
      canonical = `${value * 1000} mg`;
      break;
    case "mg":
      canonical = `${value} mg`;
      break;
    case "mcg":
    case "ug":
    case "µg":
      canonical = `${value * 0.001} mg`;
      break;
    case "ml":
      canonical = `${value} ml`;
      break;
    case "iu":
      canonical = `${value} iu`;
      break;
    case "units":
      canonical = `${value} units`;
      break;
    case "%":
      canonical = `${value}%`;
      break;
    default:
      return null;
  }

  return {
    value,
    unit,
    canonical,
    original: raw.trim(),
  };
}

/**
 * Detect conflicting dosage readings.
 * Comparison is order-independent and duplicate-aware.
 */
export function detectDosageConflict(
  primaryText: string,
  secondaryText: string
): { conflict: boolean; details: string[] } {
  const extract = (text: string): ParsedDose[] => {
    const matches = text.match(DOSE_REGEX) ?? [];
    return matches
      .map((dose) => parseDose(dose))
      .filter((dose): dose is ParsedDose => dose !== null);
  };

  const primary = extract(primaryText);
  const secondary = extract(secondaryText);

  if (primary.length === 0 || secondary.length === 0) {
    return { conflict: false, details: [] };
  }

  const countByCanonical = (doses: ParsedDose[]) => {
    const counts = new Map<string, number>();
    for (const dose of doses) {
      counts.set(dose.canonical, (counts.get(dose.canonical) ?? 0) + 1);
    }
    return counts;
  };

  const primaryCounts = countByCanonical(primary);
  const secondaryCounts = countByCanonical(secondary);

  const details: string[] = [];
  const units = new Set<string>([
    ...primaryCounts.keys(),
    ...secondaryCounts.keys(),
  ]);

  for (const canonical of units) {
    const primaryCount = primaryCounts.get(canonical) ?? 0;
    const secondaryCount = secondaryCounts.get(canonical) ?? 0;

    if (primaryCount !== secondaryCount) {
      details.push(
        `Dosage mismatch: "${canonical}" appears ${primaryCount} time(s) in primary OCR and ${secondaryCount} time(s) in secondary OCR.`
      );
    }
  }

  return {
    conflict: details.length > 0,
    details,
  };
}

const PHARMACOLOGICAL_NUMBER_REGEX =
  /\b\d+(?:[.,]\d+)?\s*(?:kg|g|gm|mg|mcg|ug|µg|ml|iu|units|%)\b/i;

export interface ClassificationResult {
  category: ElementCategory;
  routingAgent: RoutingAgent;
  reviewRequired: boolean;
  reasons: string[];
}

export function classifyElement(params: {
  extractedText: string;
  hasVisual: boolean;
  width?: number;
  height?: number;
  confidence?: number;
}): ClassificationResult {
  const cleanText = params.extractedText.replace(/\s+/g, " ").trim();
  const confidence = params.confidence ?? 1;
  const reasons: string[] = [];

  const isTextDominant =
    cleanText.length >= 180 || cleanText.length === 0 === false && !params.hasVisual;

  if (isTextDominant) {
    if (
      confidence < 0.99 &&
      PHARMACOLOGICAL_NUMBER_REGEX.test(cleanText)
    ) {
      reasons.push(
        "Low OCR confidence on a pharmacological dosage, concentration, or numeric clinical value."
      );
    }

    return {
      category: "TEXT_DOMINANT",
      routingAgent: "text_agent",
      reviewRequired: reasons.length > 0,
      reasons,
    };
  }

  if (params.hasVisual) {
    const width = params.width ?? 0;
    const height = params.height ?? 0;
    const aspectRatio = height > 0 ? width / height : 0;

    if (width < 180 || height < 120) {
      reasons.push(
        `Visual resolution below minimum accepted bounds: ${width}x${height}.`
      );
    }

    if (aspectRatio < 0.3 || aspectRatio > 5.0) {
      reasons.push(
        `Visual aspect ratio outside safe bounds: ${aspectRatio.toFixed(2)}.`
      );
    }

    if (confidence < 0.95) {
      reasons.push(
        `Visual quality confidence below 95%: ${(confidence * 100).toFixed(1)}%.`
      );
    }

    const category: ElementCategory =
      cleanText.length >= 25 ? "MIXED" : "VISUAL_DOMINANT";

    return {
      category,
      routingAgent: "visual_agent",
      reviewRequired: reasons.length > 0,
      reasons,
    };
  }

  return {
    category: "TEXT_DOMINANT",
    routingAgent: "text_agent",
    reviewRequired: false,
    reasons,
  };
}

export function runQaGate(elements: AuditedElement[]): QaGateReport {
  const blockers: string[] = [];
  const seenImageHashes = new Set<string>();
  let textElements = 0;
  let visualElements = 0;
  let reviewRequiredCount = 0;

  for (const element of elements) {
    if (element.reviewRequired) {
      reviewRequiredCount += 1;
      blockers.push(
        `[${element.elementId} | page ${element.pageNo}] REVIEW_REQUIRED: ${element.reviewReasons.join("; ")}`
      );
    }

    if (element.routingAgent === "text_agent") {
      textElements += 1;
      continue;
    }

    visualElements += 1;

    const cleanText = element.extractedText.replace(/\s+/g, " ").trim();

    if (cleanText.length >= 180) {
      blockers.push(
        `[${element.elementId} | page ${element.pageNo}] Text-dominant content leaked into the visual gallery.`
      );
    }

    if (element.placement !== "bottom_half_page") {
      blockers.push(
        `[${element.elementId} | page ${element.pageNo}] Visual element is missing mandatory bottom-half-page placement.`
      );
    }

    if (!element.sectionId) {
      blockers.push(`Figure ${element.elementId} has no sectionId.`);
    }

    if (element.tier === "generated_svg" && !(element.caption ?? "").trim()) {
      blockers.push(
        `Generated SVG figure ${element.elementId} has no section-specific caption.`
      );
    } else if (element.tier === "generated_svg") {
      const caption = (element.caption ?? "").trim();
      const sectionHeading = (element.sectionHeading ?? "").trim();

      if (!sectionHeading) {
        blockers.push(
          `Generated SVG figure ${element.elementId} has no section heading; cannot validate caption relevance.`
        );
      } else {
        const captionTokens = new Set(tokenize(caption));
        const headingTokens = tokenize(sectionHeading);
        const hasSectionTopic = headingTokens.some((token) => captionTokens.has(token));
        const isGenericFallback = /pharmacological\s+mechanism\s+and\s+clinical\s+pathway/i.test(caption);

        if (!hasSectionTopic || isGenericFallback) {
          blockers.push(
            `Generated SVG figure ${element.elementId} has a non-section-specific caption: "${caption}".`
          );
        }
      }
    }

    if (element.relevanceScore !== undefined && element.relevanceScore < MIN_FIGURE_RELEVANCE) {
      blockers.push(
        `Figure ${element.elementId} relevance ${element.relevanceScore.toFixed(2)} is below the ${MIN_FIGURE_RELEVANCE} floor.`
      );
    }

    if (seenImageHashes.has(element.hashSha256)) {
      blockers.push(
        `[${element.elementId} | page ${element.pageNo}] Duplicate image hash detected.`
      );
    }

    seenImageHashes.add(element.hashSha256);
  }

  return {
    passed: blockers.length === 0,
    totalElements: elements.length,
    textElements,
    visualElements,
    reviewRequiredCount,
    blockers,
  };
}