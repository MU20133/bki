import { ChapterUnit, SAFETY_RED } from './modular-booklet-schema';

export function renderChapterFlowchartSvg(type: ChapterUnit['flowchartType'], primaryColor: string): string {
  const flows: Record<ChapterUnit['flowchartType'], Array<string>> = {
    'angina-path': ['1. تضيق / تشنج الشريان التاجي', '2. اختلال عرض وطلب الأكسجين', '3. نقص التروية والألم الصدري', '4. خفض الجهد أو توسيع الشريان'],
    'platelet-path': ['1. تمزق اللويحة العصيدية', '2. الأسبرين يوقف COX-1 (خفض TXA2)', '3. مثبط P2Y12 يغلق مستقبل ADP', '4. منع تكدس الصفيحات والجلطة'],
    'decision-tree': ['1. ذبحة صدرية مستقرة', '2. الخط الأول: حاصر بيتا (أو CCB)', '3. استمرار الأعراض: دمج بيتا + DHP-CCB', '4. إضافة نترات ممتدة المفعول'],
    'dapt-path': ['1. زراعة دعامة تاجية (PCI/Stent)', '2. بدء DAPT: أسبرين + مثبط P2Y12', '3. تقييم خطر النزف مقابل التخثر', '4. تحديد المدة (3-12 شهراً) ثم أحادي'],
    'classification-tree': ['شجرة الأدوية القلبية', 'مضادات الذبحة (برتقالي): نترات / بيتا / CCB', 'مضادات الصفائح (أزرق): أسبرين / P2Y12', 'التكامل: حماية مزدوجة للقلب والوعاء'],
  };
  const steps = flows[type];
  const W = 900, H = 135, boxW = 200, gap = 22;
  const nodes = steps.map((label, i) => {
    const x = 18 + i * (boxW + gap);
    const arrow = i < steps.length - 1 ? `<polygon points="${x + boxW + 4},58 ${x + boxW + gap - 4},67 ${x + boxW + 4},76" fill="${primaryColor}"/>` : '';
    return `<rect x="${x}" y="22" width="${boxW}" height="90" rx="10" fill="#FFFFFF" stroke="${primaryColor}" stroke-width="2.2"/><rect x="${x}" y="22" width="${boxW}" height="24" rx="10" fill="${primaryColor}"/><text x="${x + boxW / 2}" y="38" text-anchor="middle" font-family="Cairo, Tajawal, sans-serif" font-size="11" font-weight="bold" fill="#FFFFFF">المرحلة 0${i + 1}</text><foreignObject x="${x + 8}" y="50" width="${boxW - 16}" height="56"><div xmlns="http://www.w3.org/1999/xhtml" dir="rtl" style="font-family:Cairo,Tajawal,sans-serif;font-size:11.5px;font-weight:700;color:#1E293B;text-align:center;line-height:1.35;">${label}</div></foreignObject>${arrow}`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;background:#F8FAFC;border-radius:8px;border:1px solid #E2E8F0;">${nodes}</svg>`;
}

export function renderIllustrativeCurveSvg(type: ChapterUnit['curveType'], primaryColor: string, customTitle?: string): string {
  const configs: Record<ChapterUnit['curveType'], { title: string; xLabel: string; yLabel: string; curve1: string; curve2?: string; legend1: string; legend2?: string }> = {
    'nitrate-tolerance': {
      title: 'منحنى توضيحي: فعالية النترات مع التحمّل ووجود فترة خالية من النترات (8-12 ساعة)',
      xLabel: 'الزمن (ساعات)', yLabel: 'الفعالية الموسعة للأوعية',
      curve1: 'M 90 60 Q 250 65, 420 185 T 820 205',
      curve2: 'M 90 60 Q 240 65, 360 135 L 540 210 L 600 62 Q 720 65, 820 85',
      legend1: 'إعطاء مستمر دون انقطاع (حدوث تحمّل وتراجع الفعالية)',
      legend2: 'إعطاء متقطع مع فترة خالية من النترات (استعادة الفعالية)',
    },
    'beta-blocker-hr-bp': {
      title: 'منحنى توضيحي: انخفاض معدل ضربات القلب والطلب على الأكسجين مع حاصرات بيتا',
      xLabel: 'مستوى الجهد البدني', yLabel: 'استهلاك الأكسجين القلبي (MVO2)',
      curve1: 'M 90 205 Q 420 130, 820 48',
      curve2: 'M 90 212 Q 440 175, 820 128',
      legend1: 'دون حاصر بيتا (تسارع نبض مرتفع وتجاوز عتبة الذبحة)',
      legend2: 'مع حاصر بيتا (تباطؤ النبض والبقاء تحت عتبة الإقفار)',
    },
    'platelet-recovery': {
      title: 'منحنى توضيحي: استعادة وظيفة الصفيحات الدموية بعد إيقاف الأسبرين (تثبيط غير انعكاسي)',
      xLabel: 'الأيام بعد إيقاف الجرعة (0 إلى 10 أيام)', yLabel: 'نسبة الصفيحات الفعالة (%)',
      curve1: 'M 90 210 L 820 52',
      legend1: 'تجدد تدريجي بمعدل ~10-12% يومياً من نقي العظم (عمر الصفيحة 7-10 أيام)',
    },
    'dapt-bleeding-thrombosis': {
      title: 'منحنى توضيحي: الموازنة السريرية بين خطر التخثر وخطر النزف مع مدة العلاج المزدوج (DAPT)',
      xLabel: 'مدة العلاج المزدوج (3 ← 6 ← 12 شهراً)', yLabel: 'معدل الخطورة النسبية',
      curve1: 'M 90 55 Q 350 155, 820 198',
      curve2: 'M 90 198 Q 450 150, 820 60',
      legend1: 'خطر تخثر الدعامة والاحتشاء (ينخفض مع الاستمرار)',
      legend2: 'خطر النزف الهضمي والجهازي (يرتفع بزيادة المدة)',
    },
    'supply-demand-balance': {
      title: 'منحنى توضيحي: استعادة التوازن بين إمداد الأكسجين التاجي وطلب عضلة القلب',
      xLabel: 'الاستجابة العلاجية المتكاملة', yLabel: 'كفاءة التروية القلبية',
      curve1: 'M 90 195 C 320 185, 520 75, 820 55',
      legend1: 'تحسن التروية الانبساطية وانخفاض توتر الجدار البطيني',
    },
  };
  const cfg = { ...configs[type], ...(customTitle ? { title: customTitle } : {}) };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 265" style="width:100%;height:auto;background:#FFFFFF;border-radius:8px;border:1.5px solid #CBD5E1;"><rect width="900" height="34" fill="${primaryColor}"/><text x="882" y="22" text-anchor="end" font-family="Cairo, Tajawal, sans-serif" font-size="12" font-weight="bold" fill="#FFFFFF">${cfg.title}</text><line x1="80" y1="48" x2="80" y2="218" stroke="#64748B" stroke-width="1.8"/><line x1="80" y1="218" x2="850" y2="218" stroke="#64748B" stroke-width="1.8"/><line x1="80" y1="133" x2="850" y2="133" stroke="#E2E8F0" stroke-dasharray="5,5"/><path d="${cfg.curve1}" fill="none" stroke="${primaryColor}" stroke-width="3.8" stroke-linecap="round"/>${cfg.curve2 ? `<path d="${cfg.curve2}" fill="none" stroke="${SAFETY_RED}" stroke-width="3.2" stroke-dasharray="7,4" stroke-linecap="round"/>` : ''}<text x="465" y="242" text-anchor="middle" font-family="Cairo, Tajawal, sans-serif" font-size="11" font-weight="bold" fill="#475569">${cfg.xLabel}</text><text x="24" y="135" text-anchor="middle" transform="rotate(-90 24,135)" font-family="Cairo, Tajawal, sans-serif" font-size="10.5" font-weight="bold" fill="#475569">${cfg.yLabel}</text><rect x="95" y="44" width="440" height="${cfg.legend2 ? 42 : 24}" rx="5" fill="#F8FAFC" stroke="#E2E8F0"/><circle cx="520" cy="56" r="5" fill="${primaryColor}"/><text x="508" y="60" text-anchor="end" font-family="Cairo, Tajawal, sans-serif" font-size="10.5" font-weight="bold" fill="#1E293B">${cfg.legend1}</text>${cfg.legend2 ? `<circle cx="520" cy="75" r="5" fill="${SAFETY_RED}"/><text x="508" y="79" text-anchor="end" font-family="Cairo, Tajawal, sans-serif" font-size="10.5" font-weight="bold" fill="${SAFETY_RED}">${cfg.legend2}</text>` : ''}</svg>`;
}
