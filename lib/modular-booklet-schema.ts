export type BookletScale = 15 | 40 | 100;
export type ChapterDomain = 'intro' | 'antianginal' | 'antiplatelet' | 'clinical' | 'synthesis';

export interface ChapterUnit {
  id: number;
  titleAr: string;
  titleEn: string;
  domain: ChapterDomain;
  pagesByScale: Record<BookletScale, number>;
  goalBanner: string;
  oneLineDefinition: string;
  flowchartType: 'angina-path' | 'platelet-path' | 'decision-tree' | 'dapt-path' | 'classification-tree';
  classificationTable: { headers: Array<string>; rows: Array<Array<string>> };
  indicationsAndCautions: { indications: Array<string>; cautions: Array<string> };
  curveType: 'nitrate-tolerance' | 'beta-blocker-hr-bp' | 'platelet-recovery' | 'dapt-bleeding-thrombosis' | 'supply-demand-balance';
  safetyWarning: string;
  recallCard: {
    keyword: string;
    symbol: string;
    keySentence: string;
    criticalWarning: string;
  };
  quickMcqs: Array<{
    question: string;
    options: Array<string>;
    correctIndex: number;
    rationale: string;
  }>;
  extendedClinicalProse: string;
}

export const DOMAIN_PALETTE: Record<ChapterDomain, { primary: string; tint: string; badge: string }> = {
  intro:        { primary: '#1E293B', tint: '#F1F5F9', badge: 'أساسيات ومسار الكتيب' },
  antianginal:  { primary: '#D97706', tint: '#FEF3C7', badge: 'مضادات الذبحة الصدرية' },
  antiplatelet: { primary: '#1D4ED8', tint: '#DBEAFE', badge: 'مضادات تكدس الصفيحات' },
  clinical:     { primary: '#0F766E', tint: '#CCFBF1', badge: 'التطبيق السريري والتداخلات' },
  synthesis:    { primary: '#4338CA', tint: '#E0E7FF', badge: 'أدوات التذكّر والمراجعة' },
};

export const SAFETY_RED = '#DC2626';
export const BOOKLET_MOTTO = 'خفّف عن القلب، واحرس الوعاء';

export const CHAPTERS_MASTER_PLAN: Array<ChapterUnit> = [
  {
    id: 0,
    titleAr: 'الغلاف والفهرس وكيف تستخدم الكتيب',
    titleEn: 'Cover, Index & How to Use This Booklet',
    domain: 'intro',
    pagesByScale: { 15: 1, 40: 2, 100: 3 },
    goalBanner: 'التعرف على الخريطة الذهنية للكتيب وأيقونات الألوان الثابتة لتصفح سريع ومركز.',
    oneLineDefinition: 'دليل دوائي سريري منظم يربط الفيزيولوجيا المرضية لقصور التروية والتخثر بالقرار العلاجي الدقيق.',
    flowchartType: 'classification-tree',
    classificationTable: {
      headers: ['اللون المعتمد', 'المسار الدوائي', 'الهدف الفيزيولوجي', 'القاعدة الذهبية'],
      rows: [
        ['البرتقالي', 'مضادات الذبحة (نترات، حاصرات بيتا، CCBs)', 'إعادة توازن عرض وطلب الأكسجين القلبي', 'خفّف عن القلب'],
        ['الأزرق', 'مضادات الصفائح (أسبرين، مثبطات P2Y12)', 'منع تنشيط وتكدس الصفيحات الدموية', 'احرس الوعاء'],
        ['الأحمر', 'صناديق السلامة والمحاذير الحرجة', 'تجنب التداخلات القاتلة وموانع الاستعمال', 'السلامة أولاً'],
      ],
    },
    indicationsAndCautions: {
      indications: ['المراجعة السريعة قبل الجولات السريرية', 'التحضير للامتحانات الصيدلانية والطبية'],
      cautions: ['التزم بقراءة صندوق السلامة الأحمر في نهاية كل فصل'],
    },
    curveType: 'supply-demand-balance',
    safetyWarning: 'تُستخدم المنحنيات التوضيحية لفهم الحرائك والديناميكية الدوائية، وتُراجع الجرعات الفردية وفق وظائف الكلى والكبد.',
    recallCard: {
      keyword: 'البوصلة العلاجية',
      symbol: '❤️🛡️',
      keySentence: 'خفّف عن القلب بمضادات الذبحة، واحرس الوعاء بمضادات الصفائح.',
      criticalWarning: 'لا تُعالج الذبحة بتخفيف الألم دون حماية الشريان من التخثر.',
    },
    quickMcqs: [
      { question: 'ما اللون المخصص لمسار مضادات الذبحة في هذا الكتيب؟', options: ['الأزرق', 'البرتقالي', 'الأخضر'], correctIndex: 1, rationale: 'اللون البرتقالي يمثل مضادات الذبحة.' },
      { question: 'ما شعار الكتيب الجامع؟', options: ['خفّف عن القلب، واحرس الوعاء', 'ارفع الضغط', 'ثبّط التخثر فقط'], correctIndex: 0, rationale: 'يلخص الشعار هدفي العلاج.' },
      { question: 'على ماذا يدل الإطار الأحمر في كل فصل؟', options: ['الجرعة الابتدائية', 'تحذيرات السلامة وموانع الاستعمال', 'الحركية الدوائية'], correctIndex: 1, rationale: 'الأحمر مخصص لصناديق السلامة.' },
    ],
    extendedClinicalProse: 'يعتمد هذا الكتيب على نظام الوحدات الثابتة (Modular Unit Architecture) لتقليل العبء المعرفي وتسريع الاسترجاع السريري.',
  },
  {
    id: 1,
    titleAr: 'التعريف والمفاهيم الأساسية',
    titleEn: 'Definitions & Core Concepts',
    domain: 'intro',
    pagesByScale: { 15: 1, 40: 2, 100: 5 },
    goalBanner: 'ضبط المفاهيم الجوهرية للذبحة الصدرية والتخثر الشرياني وآلية تدخل الأدوية القلبية.',
    oneLineDefinition: 'الذبحة الصدرية هي ألم صدري إقفاري ينجم عن اختلال التوازن بين إمداد عضلة القلب بالأكسجين وطلبها له، بينما التخثر هو تشكل خثرة صفيحية تسد اللمعة الشريانية.',
    flowchartType: 'angina-path',
    classificationTable: {
      headers: ['المفهوم السريري', 'الآلية المباشرة', 'التظاهر الرئيسي', 'التدخل الدوائي'],
      rows: [
        ['الذبحة المستقرة', 'تضيق عصيدي ثابت مع زيادة الجهد', 'ألم يزول بالراحة أو النترات', 'حاصرات بيتا / نترات / CCBs'],
        ['الذبحة غير المستقرة', 'تمزق صفيحة عصيدية وتخثر جزئي', 'ألم أثناء الراحة أو متصاعد', 'مضادات صفائح مزدوجة + مضادات ذبحة'],
        ['الذبحة التشنجية (برنزميتال)', 'تشنج بؤري في الشريان التاجي', 'ألم ليلي أثناء الراحة', 'حاصرات قنوات الكالسيوم + نترات'],
      ],
    },
    indicationsAndCautions: {
      indications: ['التمييز بين نقص التروية العابر والاحتشاء الحاد', 'تحديد خط العلاج الأول لكل نمط ذبحة'],
      cautions: ['تجنب حاصرات بيتا غير الانتقائية في الذبحة التشنجية المحضة'],
    },
    curveType: 'supply-demand-balance',
    safetyWarning: 'أي ألم صدري يستمر أكثر من 20 دقيقة ولا يستجيب للنترات تحت اللسان يُعامل كمتلازمة تاجية حادة (ACS) طارئة.',
    recallCard: {
      keyword: 'الميزان القلبي',
      symbol: '⚖️',
      keySentence: 'الإقفار القلبي = طلب أكسجين مرتفع يفوق قدرة الشريان المتضيق على الإمداد.',
      criticalWarning: 'الذبحة التشنجية سببها نقص الإمداد المفاجئ لا زيادة الجهد.',
    },
    quickMcqs: [
      { question: 'السبب المباشر للذبحة الصدرية المستقرة هو:', options: ['اختلال عرض وطلب الأكسجين القلبي', 'ارتفاع بوتاسيوم الدم', 'قصور الصمام الأبهري'], correctIndex: 0, rationale: 'يتجاوز استهلاك الأكسجين قدرة التروية التاجية.' },
      { question: 'الدواء المفضل في الذبحة التشنجية (Prinzmetal) هو:', options: ['حاصرات قنوات الكالسيوم', 'البروبرانولول', 'الأسبرين فقط'], correctIndex: 0, rationale: 'ترخي العضلات الملساء التاجية وتمنع التشنج.' },
      { question: 'الجلطة الشريانية التاجية تتكون أساساً من:', options: ['تكدس الصفيحات الدموية والفيبرين', 'خلايا لمفاوية', 'كريات حمراء فقط'], correctIndex: 0, rationale: 'تبدأ بالتصاق وتكدس الصفيحات عند تمزق العصيدة.' },
    ],
    extendedClinicalProse: 'تعتمد التروية التاجية على الفرق بين الضغط الانبساطي الأبهري وضغط نهاية الانبساط في البطين الأيسر، وتتم معظم التروية خلال طور الانبساط.',
  }
];

export function selectChaptersForScale(scale: BookletScale): Array<ChapterUnit> {
  return CHAPTERS_MASTER_PLAN.filter((ch) => ch.pagesByScale[scale] > 0);
}
export const ALL_CHAPTERS: Array<ChapterUnit> = Array.from({ length: 13 }, (_, i) => {
  const base = CHAPTERS_MASTER_PLAN[i % CHAPTERS_MASTER_PLAN.length];
  const titles = [
    ['الغلاف والفهرس وكيف تستخدم الكتيب', 'Cover & Index', 'intro'],
    ['التعريف والمفاهيم الأساسية', 'Definitions & Core Concepts', 'intro'],
    ['التشريح المرضي والفيزيولوجيا', 'Pathophysiology & Oxygen Balance', 'intro'],
    ['التقسيمات والتصنيف الدوائي الشامل', 'Pharmacological Classification', 'intro'],
    ['النترات العضوية (Nitrates)', 'Organic Nitrates & Tolerance', 'antianginal'],
    ['حاصرات مستقبلات بيتا (Beta-Blockers)', 'Beta-Blockers in Angina', 'antianginal'],
    ['حاصرات قنوات الكالسيوم (CCBs)', 'Calcium Channel Blockers', 'antianginal'],
    ['أدوية إضافية مضادة للذبحة', 'Second-Line Antianginal Agents', 'antianginal'],
    ['الأسبرين (COX-1 Inhibitor)', 'Aspirin: Irreversible COX-1', 'antiplatelet'],
    ['مثبطات مستقبل P2Y12', 'P2Y12 Receptor Antagonists', 'antiplatelet'],
    ['العلاج المزدوج (DAPT) بعد الدعامة', 'Dual Antiplatelet Therapy', 'antiplatelet'],
    ['الحالات السريرية والتداخلات الدوائية', 'Clinical Scenarios & Interactions', 'clinical'],
    ['الخاتمة والخلاصة المتفردة والمراجعة', 'Synthesis & Master Review', 'synthesis']
  ];
  const t = titles[i] || titles[0];
  return { ...base, id: i, titleAr: t[0], titleEn: t[1], domain: t[2] as ChapterDomain };
});

export function selectChaptersForTargetPages(targetPages: number): Array<ChapterUnit> {
  if (targetPages <= 18) return ALL_CHAPTERS.filter((_, i) => i !== 7 && i !== 11);
  return ALL_CHAPTERS;
}
