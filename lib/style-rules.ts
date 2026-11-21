export const MACHINE_PHRASES = [
  'delve',
  'tapestry',
  'in conclusion',
  'it is important to note',
  "it's important to note",
  'as an ai',
  'in today\u2019s fast-paced world',
  "in today's fast-paced world",
  'ever-evolving',
  'game-changer',
  'unlock the potential',
  'harness the power',
  'navigate the complexities',
  'a testament to',
  'plays a crucial role',
  'in the realm of',
  'embark on a journey',
  'seamlessly',
  'cutting-edge',
  'paradigm shift',
  'furthermore, it',
  'moreover, it',
  'needless to say',
  'at the end of the day',
  'it goes without saying',
] as const

export const PRODUCT_GUIDANCE: Record<string, string> = {
  brochure:
    'A printed scientific brochure for an informed public audience: 4-6 short sections, each opening with a concrete fact, plain language, no jargon without explanation.',
  abstract:
    'A structured scientific abstract: sections Background, Objective, Methods, Results, Conclusion. Dense, precise, quantitative where the sources allow.',
  manual:
    'A practical manual: 5-8 sections, each a task or procedure, written as direct instructions with the reasoning behind each step.',
  factsheet:
    'A one-page fact sheet: 4-5 tight sections of verified facts, figures and their sources.',
  poster:
    'A scientific poster: Introduction, Approach, Key findings, Implications. Short, scannable paragraphs.',
}

export const HUMAN_STYLE_RULES = `Write like an experienced science writer, not a tool:
- Vary sentence length (roughly 8 to 28 words, averaging 14-22).
- Use active voice and concrete nouns. Lead with the finding, then the context.
- Never use these phrases: ${MACHINE_PHRASES.join('; ')}.
- Do not start more than two sentences in a section with the same word.
- No bullet lists inside section bodies; write connected paragraphs.
- No meta commentary about the document or about being an assistant.
- Never write reference codes such as R1/R2, source labels or bracketed page badges in the prose; attribution belongs only in the sources field.`
