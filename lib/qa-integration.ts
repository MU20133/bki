import {
  AuditedElement,
  ClassificationResult,
  QaGateReport,
  classifyElement,
  computeSha256FromBytes,
  computeSha256FromText,
  detectDosageConflict,
  runQaGate,
} from "./hybrid-orchestrator";

export interface PipelineVisualItem {
  id: string;
  pageNo: number;
  imageDataUrl?: string;
  imageBytes?: Uint8Array | Buffer;
  width?: number;
  height?: number;
  extractedText?: string;
  confidence?: number;
  /** Byte-derived SHA-256 already computed by the producer. When absent, bytes are required. */
  sha256?: string;
  /** Section the figure is placed in; required for publishing. */
  sectionId?: string;
  /** Semantic relevance; figures below the rendering floor are rejected. */
  relevanceScore?: number;
  /** Producer of the visual; the gate requires a caption on generated diagrams. */
  tier?: "extracted_reference" | "local_asset" | "generated_svg";
  /** Caption as placed; distinct from extractedText, which may fall back to the topic. */
  caption?: string;
  /** Heading of the section the visual is placed in. */
  sectionHeading?: string;
}

export interface PipelineTextItem {
  id: string;
  pageNo: number;
  text: string;
  confidence?: number;
  secondaryText?: string;
}

export interface QaIntegrationResult {
  elements: AuditedElement[];
  qaReport: QaGateReport;
  canPublish: boolean;
}

function requireImageBytes(item: PipelineVisualItem): Uint8Array | Buffer {
  if (!item.imageBytes) {
    throw new Error(
      `Visual element ${item.id} has no original image bytes. SHA-256 must be computed from raw bytes, not a Data URL.`
    );
  }

  return item.imageBytes;
}

export function buildAuditedElements(params: {
  docId: string;
  textItems: PipelineTextItem[];
  visualItems: PipelineVisualItem[];
}): AuditedElement[] {
  const elements: AuditedElement[] = [];

  for (const textItem of params.textItems) {
    const classification: ClassificationResult = classifyElement({
      extractedText: textItem.text,
      hasVisual: false,
      confidence: textItem.confidence,
    });

    let reviewRequired = classification.reviewRequired;
    const reviewReasons = [...classification.reasons];

    if (textItem.secondaryText) {
      const conflict = detectDosageConflict(
        textItem.text,
        textItem.secondaryText
      );

      if (conflict.conflict) {
        reviewRequired = true;
        reviewReasons.push(...conflict.details);
      }
    }

    elements.push({
      elementId: textItem.id,
      docId: params.docId,
      pageNo: textItem.pageNo,
      hashSha256: computeSha256FromText(textItem.text),
      category: classification.category,
      routingAgent: classification.routingAgent,
      extractedText: textItem.text,
      confidence: textItem.confidence ?? 1,
      reviewRequired,
      reviewReasons,
    });
  }

  for (const visualItem of params.visualItems) {
    const extractedText = visualItem.extractedText ?? "";
    const hashSha256 = visualItem.sha256 ?? computeSha256FromBytes(requireImageBytes(visualItem));

    const classification = classifyElement({
      extractedText,
      hasVisual: true,
      width: visualItem.width,
      height: visualItem.height,
      confidence: visualItem.confidence,
    });

    elements.push({
      elementId: visualItem.id,
      docId: params.docId,
      pageNo: visualItem.pageNo,
      hashSha256,
      sectionId: visualItem.sectionId,
      relevanceScore: visualItem.relevanceScore,
      tier: visualItem.tier,
      caption: visualItem.caption,
      sectionHeading: visualItem.sectionHeading,
      category: classification.category,
      routingAgent: classification.routingAgent,
      extractedText,
      imageDataUrl: visualItem.imageDataUrl,
      width: visualItem.width,
      height: visualItem.height,
      confidence: visualItem.confidence ?? 1,
      reviewRequired: classification.reviewRequired,
      reviewReasons: [...classification.reasons],
      placement: "bottom_half_page",
    });
  }

  return elements;
}

export function enforceQaGate(elements: AuditedElement[]): QaIntegrationResult {
  const qaReport = runQaGate(elements);

  return {
    elements,
    qaReport,
    canPublish: qaReport.passed,
  };
}