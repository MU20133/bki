import { renderChapterFlowchart, renderChapterVisual } from './diverse-visuals';
import { renderCh1AnginaFlowchartSvg, renderCh1SupplyDemandScaleSvg, renderCh1IllustrativeCurveSvg } from './ch1-visuals';

export interface EnglishChapterSpec {
  id: number;
  title: string;
  domain: 'intro' | 'antianginal' | 'antiplatelet' | 'clinical' | 'synthesis';
  pages15: number;
  pages100: number;
  goal: string;
  definition: string;
  tableHeaders: Array<string>;
  tableRows: Array<Array<string>>;
  indications: Array<string>;
  cautions: Array<string>;
  safetyWarning: string;
  recallKeyword: string;
  recallSentence: string;
  recallWarning: string;
  mcqs: Array<{ q: string; ans: string }>;
  deepTopics: Array<{ heading: string; prose: string; bulletA: string; bulletB: string }>;
}

export const EN_CHAPTERS: Array<EnglishChapterSpec> = [
  {
    id: 0, title: 'Cover, Index & Navigation Guide', domain: 'intro', pages15: 1, pages100: 3,
    goal: 'Master the color-coded navigation system and fixed 9-part chapter architecture for rapid clinical recall.',
    definition: 'A structured cardiovascular pharmacology guide linking ischemic pathophysiology and platelet thrombosis to precision therapy.',
    tableHeaders: ['Color Code', 'Therapeutic Axis', 'Physiological Target', 'Core Motto'],
    tableRows: [
      ['Orange', 'Antianginal Drugs (Nitrates, Beta-Blockers, CCBs)', 'Restore Myocardial O2 Supply-Demand Balance', 'Relieve the Heart'],
      ['Blue', 'Antiplatelet Drugs (Aspirin, P2Y12 Inhibitors)', 'Inhibit Platelet Activation & Aggregation', 'Guard the Vessel'],
      ['Red', 'Critical Safety Boxes', 'Prevent Fatal Interactions & Contraindications', 'Safety First']
    ],
    indications: ['Rapid pre-round clinical revision', 'Structured medical & pharmacy board preparation'],
    cautions: ['Always review the red safety box at the bottom of every unit before prescribing'],
    safetyWarning: 'Illustrative curves depict pharmacodynamic principles; always individualize dosing by renal and hepatic function.',
    recallKeyword: 'Therapeutic Compass',
    recallSentence: 'Relieve the Heart with Orange antianginals; Guard the Vessel with Blue antiplatelets.',
    recallWarning: 'Never treat anginal pain without protecting the coronary lumen from thrombosis.',
    mcqs: [
      { q: 'Which color represents antianginal therapy?', ans: 'Orange (O2 Supply-Demand)' },
      { q: 'What is the guiding motto of this booklet?', ans: 'Relieve the Heart, Guard the Vessel' },
      { q: 'What do Red boxes signify across all chapters?', ans: 'Critical safety & contraindications' }
    ],
    deepTopics: [
      { heading: 'Modular Unit Architecture (15 to 100 Pages)', prose: 'Every chapter follows an identical visual sequence so the clinician locates definitions, mechanisms, comparative tables, and safety alerts instinctively.', bulletA: 'Fixed 9-block structure reduces cognitive load during acute care.', bulletB: 'Dynamic expansion scales content from 15-page rapid review to 100-page comprehensive reference.' },
      { heading: 'Master Curriculum Roadmap (Chapters 1–12)', prose: 'Chapters 1–3 establish ischemic and thrombotic foundations; Chapters 4–7 detail Orange antianginals; Chapters 8–10 cover Blue antiplatelets; Chapters 11–12 synthesize clinical cases and memory maps.', bulletA: 'Primary Reference: Rang & Dale’s Pharmacology (10th Edition).', bulletB: 'Clinical Guidelines: ESC & ACC/AHA Coronary Syndrome Standards.' }
    ]
  },
  {
    id: 1, title: 'Definitions & Core Concepts', domain: 'intro', pages15: 1, pages100: 5,
    goal: 'Define stable angina, vasospastic angina, and arterial thrombosis, and map how drugs restore coronary perfusion.',
    definition: 'Angina pectoris is ischemic chest pain caused by myocardial oxygen demand exceeding coronary supply, whereas arterial thrombosis is platelet-rich clot occlusion following plaque rupture.',
    tableHeaders: ['Clinical Syndrome', 'Primary Mechanism', 'Hallmark Presentation', 'First-Line Intervention'],
    tableRows: [
      ['Stable Angina', 'Fixed atherosclerotic stenosis (>70%)', 'Exertional pain relieved by rest or GTN', 'Beta-Blocker / Nitrate / CCB'],
      ['Unstable Angina / NSTEMI', 'Plaque cap rupture & non-occlusive thrombus', 'Rest pain or crescendo pattern', 'Dual Antiplatelet (DAPT) + Antianginals'],
      ['Vasospastic (Prinzmetal)', 'Focal epicardial coronary artery spasm', 'Nocturnal/rest pain with transient ST elevation', 'Calcium Channel Blocker + Nitrate']
    ],
    indications: ['Differentiate chronic stable ischemia from acute coronary syndrome (ACS)', 'Select targeted therapy based on hemodynamic trigger'],
    cautions: ['Avoid non-selective beta-blockers in pure vasospastic angina due to unopposed alpha-mediated vasoconstriction'],
    safetyWarning: 'Chest pain lasting >20 minutes unresponsive to sublingual nitroglycerin must be triaged immediately as Acute Coronary Syndrome (ACS).',
    recallKeyword: 'Ischemic Threshold',
    recallSentence: 'Myocardial ischemia occurs whenever O2 demand exceeds diastolic coronary perfusion capacity.',
    recallWarning: 'Vasospastic angina stems from sudden supply drop, not increased exertion.',
    mcqs: [
      { q: 'Primary trigger of chronic stable angina:', ans: 'Myocardial O2 supply-demand mismatch' },
      { q: 'First-line agent for Prinzmetal vasospastic angina:', ans: 'Calcium Channel Blockers (CCBs)' },
      { q: 'Left ventricular coronary perfusion occurs mainly during:', ans: 'Diastole (~80% of flow)' }
    ],
    deepTopics: [
      { heading: 'Determinants of Myocardial Oxygen Demand (MVO2)', prose: 'Myocardial oxygen consumption is governed by heart rate, ventricular wall tension (preload and afterload), and myocardial contractility. Reducing any of these three pillars elevates the ischemic threshold.', bulletA: 'Heart rate reduction both lowers O2 demand and prolongs diastolic filling time.', bulletB: 'Preload reduction via venodilation decreases end-diastolic ventricular radius and wall stress.' },
      { heading: 'Coronary Perfusion & Subendocardial Vulnerability', prose: 'During systole, intramyocardial pressure compresses subendocardial vessels, restricting left coronary inflow. Consequently, subendocardial tissue relies almost exclusively on diastolic pressure and duration.', bulletA: 'Tachycardia disproportionately shortens diastole, precipitating subendocardial ischemia.', bulletB: 'Severe diastolic hypotension compromises coronary driving pressure across stenotic lesions.' },
      { heading: 'Atherothrombosis vs. Stable Stenosis', prose: 'While lipid-rich plaques with thick fibrous caps cause predictable exertional angina, thin-cap fibroatheromas are prone to rupture, exposing subendothelial collagen and von Willebrand factor to circulating platelets.', bulletA: 'Platelet adhesion triggers TXA2 synthesis and ADP release, amplifying aggregation.', bulletB: 'Dual pathway blockade (Aspirin + P2Y12 inhibitor) prevents occlusive thrombus propagation.' },
      { heading: 'Integrated Clinical Classification Summary', prose: 'Modern cardiovascular pharmacotherapy pairs symptom-relieving antianginals with event-preventing antiplatelets and statins to improve both quality of life and long-term survival.', bulletA: 'Antianginals improve exercise tolerance without altering plaque stability.', bulletB: 'Antiplatelets prevent myocardial infarction and cardiovascular mortality.' }
    ]
  }
];

export const EN_CH_2_TO_4: Array<EnglishChapterSpec> = [
  {
    id: 2, title: 'Pathophysiology & Oxygen Balance', domain: 'intro', pages15: 1, pages100: 8,
    goal: 'Analyze hemodynamic determinants of myocardial O2 consumption and atherosclerotic plaque vulnerability.',
    definition: 'Myocardial ischemia arises when heart rate, wall tension, and contractility drive O2 demand above coronary supply.',
    tableHeaders: ['Hemodynamic Factor', 'Effect on O2 Balance', 'Clinical Consequence', 'Targeted Therapy'],
    tableRows: [['Heart Rate (HR)', 'Increases demand & shortens diastole', 'Subendocardial ischemia', 'Beta-Blockers / Ivabradine'], ['Preload (EDV)', 'Increases ventricular wall tension', 'Elevated MVO2', 'Organic Nitrates'], ['Afterload (SVR)', 'Increases systolic ejection resistance', 'Left ventricular strain', 'Amlodipine']],
    indications: ['Identify demand-driven vs. supply-restricted ischemia', 'Optimize diastolic perfusion interval'],
    cautions: ['Avoid precipitous diastolic BP drops (<60 mmHg) in multivessel disease'],
    safetyWarning: 'Reflex tachycardia induced by rapid vasodilators worsens ischemia unless blunted by a beta-blocker.',
    recallKeyword: 'Diastolic Window', recallSentence: 'Slowing heart rate widens the diastolic perfusion window and slashes O2 consumption.', recallWarning: 'Every extra beat steals time from left coronary perfusion.',
    mcqs: [{ q: 'Strongest driver of myocardial O2 demand:', ans: 'Heart rate' }, { q: 'How nitrates lower wall tension:', ans: 'Preload reduction via venodilation' }, { q: 'Trigger of acute coronary thrombus:', ans: 'Plaque cap rupture exposing collagen & vWF' }],
    deepTopics: [{ heading: 'Laplace Law & Ventricular Wall Stress', prose: 'Wall tension is proportional to intraventricular pressure and chamber radius. Venodilators reduce venous return, shrinking end-diastolic radius and lowering wall stress.', bulletA: 'Preload reduction eases subendocardial compression.', bulletB: 'Afterload reduction lowers peak systolic ejection pressure.' }]
  },
  {
    id: 3, title: 'Pharmacological Classification Tree', domain: 'intro', pages15: 1, pages100: 4,
    goal: 'Organize all antianginal and antiplatelet classes by molecular target, signaling pathway, and color axis.',
    definition: 'Coronary therapy divides into Orange antianginals (cGMP, cAMP, Ca2+) and Blue antiplatelets (COX-1, P2Y12).',
    tableHeaders: ['Drug Class', 'Prototypes', 'Molecular Target', 'Color Axis'],
    tableRows: [['Organic Nitrates', 'GTN, Isosorbide Mononitrate', 'NO -> Guanylyl Cyclase -> cGMP', 'Orange'], ['Beta-Blockers', 'Bisoprolol, Metoprolol, Atenolol', 'Beta-1 Blockade -> Decreased cAMP', 'Orange'], ['Calcium Blockers', 'Amlodipine (DHP), Verapamil (Non-DHP)', 'L-Type Voltage-Gated Ca2+ Channels', 'Orange'], ['Antiplatelets', 'Aspirin, Clopidogrel, Ticagrelor', 'COX-1 Acetylation / P2Y12 Blockade', 'Blue']],
    indications: ['Build synergistic regimens without redundant mechanisms'],
    cautions: ['Never combine non-DHP CCBs (Verapamil/Diltiazem) with beta-blockers due to severe AV block risk'],
    safetyWarning: 'Antianginals relieve symptoms, whereas antiplatelets prevent fatal myocardial infarction; patients require both.',
    recallKeyword: 'Dual Protection', recallSentence: 'Orange relieves the myocardium; Blue guards the coronary lumen.', recallWarning: 'Stopping antiplatelets risks acute thrombosis even if chest pain is absent.',
    mcqs: [{ q: 'Second messenger increased by nitrates:', ans: 'Cyclic GMP (cGMP)' }, { q: 'Channels blocked by Amlodipine:', ans: 'Vascular L-type Ca2+ channels' }, { q: 'Receptor blocked by Clopidogrel:', ans: 'ADP P2Y12 receptor' }],
    deepTopics: [{ heading: 'Synergistic Combination Principles', prose: 'Combining a beta-blocker with a DHP-CCB (Bisoprolol + Amlodipine) yields additive anti-ischemic efficacy while blunting reflex tachycardia.', bulletA: 'Beta-blocker controls HR; DHP-CCB dilates arteries.', bulletB: 'Avoid pairing Verapamil with beta-blockers.' }]
  },
  {
    id: 4, title: 'Organic Nitrates & Tolerance Management', domain: 'antianginal', pages15: 2, pages100: 10,
    goal: 'Master nitrate pharmacokinetics, tolerance prevention, and the lethal PDE5 inhibitor interaction.',
    definition: 'Organic nitrates release nitric oxide (NO) to dilate capacitance veins (reducing preload) and epicardial coronary arteries.',
    tableHeaders: ['Formulation', 'Route', 'Onset & Duration', 'Clinical Role'],
    tableRows: [['Glyceryl Trinitrate (GTN)', 'Sublingual Tablet/Spray', '1–3 min (20–30 min)', 'Abort acute angina attacks'], ['Isosorbide Dinitrate', 'Oral / Sublingual', '15–30 min (4–6 hrs)', 'Intermediate prophylaxis'], ['Isosorbide Mononitrate', 'Oral Extended-Release', '30–60 min (12–14 hrs)', 'Chronic prophylaxis with free interval']],
    indications: ['Immediate termination of acute angina episodes', 'Prophylaxis prior to predictable exertion'],
    cautions: ['Throbbing headache, reflex tachycardia, orthostatic hypotension', 'Store GTN in tightly sealed amber glass'],
    safetyWarning: 'LETHAL INTERACTION: Contraindicated within 24–48 hours of Sildenafil or Tadalafil (PDE5 inhibitors) due to refractory shock.',
    recallKeyword: 'Nitrate-Free Window', recallSentence: 'Maintain an 8–12 hour nitrate-free interval daily to prevent thiol depletion and tolerance.', recallWarning: 'Nitrates + Sildenafil = catastrophic cGMP accumulation and fatal hypotension.',
    mcqs: [{ q: 'Primary cause of nitrate tolerance:', ans: 'Sulfhydryl (-SH) depletion & oxidative stress' }, { q: 'Required daily nitrate-free interval:', ans: '8 to 12 hours' }, { q: 'Lethal interaction drug class:', ans: 'PDE5 inhibitors (Sildenafil/Tadalafil)' }],
    deepTopics: [{ heading: 'Bioactivation & Tolerance Prevention', prose: 'GTN requires mitochondrial ALDH2 to release NO. Continuous exposure oxidizes ALDH2, abolishing vasodilation within 24–48 hours unless an asymmetric dosing schedule is used.', bulletA: 'Dosing at 8 AM and 2 PM preserves nocturnal sensitivity.', bulletB: 'Sublingual GTN bypasses hepatic first-pass metabolism.' }]
  }
];

export const EN_CH_5_TO_8: Array<EnglishChapterSpec> = [
  {
    id: 5, title: 'Beta-Adrenoceptor Antagonists (Beta-Blockers)', domain: 'antianginal', pages15: 2, pages100: 8,
    goal: 'Apply cardioselective beta-blockers as first-line angina prophylaxis and recognize asthma and withdrawal hazards.',
    definition: 'Beta-blockers slow heart rate and reduce contractility by blocking beta-1 receptors, lowering myocardial O2 demand.',
    tableHeaders: ['Agent', 'Selectivity', 'Elimination', 'Clinical Pearl'],
    tableRows: [['Bisoprolol / Metoprolol', 'Beta-1 Cardioselective', 'Hepatic / Dual', 'First-line in stable angina & post-MI'], ['Atenolol', 'Beta-1 Cardioselective', '100% Renal', 'Adjust dose in renal impairment'], ['Propranolol', 'Non-Selective (Beta-1/2)', 'High First-Pass', 'Contraindicated in bronchial asthma']],
    indications: ['First-line chronic prophylaxis for stable angina', 'Post-MI secondary prevention (improves survival)'],
    cautions: ['Masks adrenergic hypoglycemia signs in diabetics', 'Cold extremities, fatigue'],
    safetyWarning: 'CONTRAINDICATIONS: Active asthma, severe bradycardia (<50 bpm), 2nd/3rd-degree AV block. Never stop abruptly (rebound MI).',
    recallKeyword: 'First-Line Shield', recallSentence: 'Target resting HR 55–60 bpm with beta-1 selective blockers; taper slowly over 2 weeks.', recallWarning: 'Abrupt withdrawal triggers rebound ischemia via receptor upregulation.',
    mcqs: [{ q: 'Target resting heart rate in angina:', ans: '55–60 bpm' }, { q: 'Hazard of abrupt beta-blocker stop:', ans: 'Rebound angina or MI' }, { q: 'Why avoid Propranolol in asthma:', ans: 'Beta-2 blockade causes bronchospasm' }],
    deepTopics: [{ heading: 'Cardioselectivity & Post-MI Survival', prose: 'Bisoprolol and Metoprolol selectively block cardiac beta-1 receptors at standard doses, reducing myocardial oxygen demand and preventing ventricular arrhythmias post-MI.', bulletA: 'Beta-1 blockade suppresses renin secretion.', bulletB: 'Cardioselectivity diminishes at high doses.' }]
  },
  {
    id: 6, title: 'Calcium Channel Blockers: Amlodipine vs. Verapamil', domain: 'antianginal', pages15: 2, pages100: 7,
    goal: 'Contrast vascular dihydropyridines (Amlodipine) with rate-limiting non-dihydropyridines (Verapamil).',
    definition: 'CCBs block L-type calcium channels, relaxing coronary arteries (Amlodipine) or slowing SA/AV nodal conduction (Verapamil).',
    tableHeaders: ['Feature', 'Amlodipine (DHP)', 'Verapamil (Non-DHP)', 'Diltiazem'],
    tableRows: [['Selectivity', 'Peripheral & coronary vessels', 'Myocardium & SA/AV nodes', 'Balanced vascular/nodal'], ['Beta-Blocker Pairing', 'Safe & synergistic', 'CONTRAINDICATED (AV block)', 'Generally avoided'], ['Key Side Effect', 'Peripheral ankle edema', 'Constipation & bradycardia', 'Mild edema & bradycardia']],
    indications: ['First-line for Prinzmetal vasospastic angina', 'Add-on or alternative to beta-blockers'],
    cautions: ['Avoid immediate-release Nifedipine in angina (reflex tachycardia)'],
    safetyWarning: 'CONTRAINDICATED: Verapamil and Diltiazem in HFrEF or combined with beta-blockers (complete heart block risk).',
    recallKeyword: 'Vessels vs. Nodes', recallSentence: 'Amlodipine dilates vessels (pairs with beta-blockers); Verapamil slows nodes (never pair with beta-blockers).', recallWarning: 'Verapamil + Beta-Blocker = complete heart block.',
    mcqs: [{ q: 'Cause of Amlodipine ankle edema:', ans: 'Precapillary arteriolar dilation' }, { q: 'Signature GI side effect of Verapamil:', ans: 'Constipation' }, { q: 'Safe combination in stable angina:', ans: 'Bisoprolol + Amlodipine' }],
    deepTopics: [{ heading: 'Vasospastic Angina Management', prose: 'Coronary vasospasm is mediated by L-type Ca2+ influx in vascular smooth muscle. Both DHP and non-DHP CCBs prevent nocturnal spasm episodes.', bulletA: 'Amlodipine half-life (35–50 hrs) gives smooth 24h control.', bulletB: 'Ankle edema responds to dose reduction or ACEi addition, not diuretics.' }]
  },
  {
    id: 7, title: 'Second-Line Antianginal Agents', domain: 'antianginal', pages15: 0, pages100: 4,
    goal: 'Utilize Ivabradine, Ranolazine, and Nicorandil in refractory angina or hypotensive patients.',
    definition: 'Second-line antianginals target specific ion channels (If, Late INa, K-ATP) without lowering blood pressure.',
    tableHeaders: ['Agent', 'Mechanism', 'Hemodynamics', 'Key Precaution'],
    tableRows: [['Ivabradine', 'SA node If funny-current blocker', 'Lowers HR only; zero BP effect', 'Phosphenes & atrial fibrillation'], ['Ranolazine', 'Late INa current inhibitor', 'Zero effect on HR or BP', 'QT prolongation & CYP3A4 interactions'], ['Nicorandil', 'K-ATP opener + NO donor', 'Balanced arterial/venous dilation', 'Oral and GI mucosal ulcerations']],
    indications: ['Refractory stable angina or low baseline blood pressure'],
    cautions: ['Ivabradine is effective ONLY in normal sinus rhythm'],
    safetyWarning: 'Contraindicated: Ranolazine in moderate-to-severe hepatic impairment or with QT-prolonging agents.',
    recallKeyword: 'BP-Neutral Options', recallSentence: 'Ivabradine slows sinus rate without dropping BP; Ranolazine relieves ischemia without changing HR or BP.', recallWarning: 'Stop Nicorandil immediately if oral/GI ulcers appear.',
    mcqs: [{ q: 'Selective SA node If blocker:', ans: 'Ivabradine' }, { q: 'Agent with zero HR or BP effect:', ans: 'Ranolazine' }, { q: 'Reason to stop Nicorandil:', ans: 'Painful mucosal/GI ulcerations' }],
    deepTopics: [{ heading: 'Late Sodium Current & Diastolic Relaxation', prose: 'Ischemia prolongs Late INa, causing intracellular Na+ and Ca2+ overload. Ranolazine blocks Late INa, reducing diastolic wall stiffness.', bulletA: 'Useful in diabetic angina patients.', bulletB: 'Ivabradine requires baseline sinus rate >=70 bpm.' }]
  },
  {
    id: 8, title: 'Aspirin: Irreversible COX-1 Inhibition', domain: 'antiplatelet', pages15: 2, pages100: 7,
    goal: 'Understand irreversible COX-1 acetylation, TXA2 vs. PGI2 balance, and platelet lifespan recovery.',
    definition: 'Low-dose Aspirin (75–100 mg) irreversibly acetylates platelet COX-1, blocking TXA2 synthesis for the 7–10 day platelet lifespan.',
    tableHeaders: ['Parameter', 'Clinical Specification', 'Physiological Basis'],
    tableRows: [['Maintenance Dose', '75–100 mg once daily', 'Selectively inhibits platelet TXA2 while sparing vascular PGI2'], ['Binding Mode', 'Covalent irreversible (Ser530)', 'Anucleate platelets cannot synthesize new COX-1 enzyme'], ['Recovery Time', '7–10 days post-cessation', 'Requires ~10–12% daily bone marrow platelet turnover']],
    indications: ['Lifelong secondary prevention in coronary artery disease', 'Chewed loading dose (150–300 mg) in acute coronary syndrome'],
    cautions: ['GI mucosal irritation; co-prescribe PPI in high bleeding risk'],
    safetyWarning: 'Contraindicated in active peptic ulcer bleeding and severe aspirin-exacerbated respiratory disease.',
    recallKeyword: 'Lifetime Lock', recallSentence: 'Aspirin locks the platelet for its entire 7–10 day lifespan because platelets lack a nucleus.', recallWarning: 'Chew non-enteric aspirin in acute MI for rapid buccal/gastric absorption.',
    mcqs: [{ q: 'Why Aspirin lasts 7–10 days:', ans: 'Platelets lack a nucleus & COX-1 block is irreversible' }, { q: 'Standard cardioprotective dose:', ans: '75–100 mg daily' }, { q: 'Mediator blocked by Aspirin:', ans: 'Thromboxane A2 (TXA2)' }],
    deepTopics: [{ heading: 'Presystemic Portal Selectivity', prose: 'Low-dose aspirin acetylates platelets in the portal circulation before hepatic first-pass deacetylation, sparing systemic endothelial prostacyclin (PGI2) synthesis.', bulletA: 'High-dose aspirin blocks both TXA2 and protective PGI2.', bulletB: 'Platelet function recovers linearly at ~10% per day after stopping.' }]
  }
];

export const EN_CH_9_TO_12: Array<EnglishChapterSpec> = [
  {
    id: 9, title: 'P2Y12 Receptor Antagonists: Clopidogrel vs. Ticagrelor', domain: 'antiplatelet', pages15: 2, pages100: 8,
    goal: 'Compare Clopidogrel, Ticagrelor, and Prasugrel in bioactivation, reversibility, and clinical contraindications.',
    definition: 'P2Y12 antagonists block ADP-mediated platelet activation, preventing GPIIb/IIIa fibrinogen receptor expression.',
    tableHeaders: ['Feature', 'Clopidogrel', 'Ticagrelor', 'Prasugrel'],
    tableRows: [['Activation', 'Prodrug (requires CYP2C19)', 'Direct-acting (no bioactivation)', 'Prodrug (rapid esterase/CYP)'], ['Reversibility', 'Irreversible', 'Reversible (allosteric)', 'Irreversible'], ['Key Precaution', 'Avoid Omeprazole (CYP2C19)', 'Transient dyspnea & bradycardia', 'CONTRAINDICATED in prior Stroke/TIA']],
    indications: ['Dual antiplatelet therapy (DAPT) in ACS and post-PCI stenting', 'Monotherapy alternative in aspirin intolerance'],
    cautions: ['Use Pantoprazole instead of Omeprazole for gastroprotection with Clopidogrel'],
    safetyWarning: 'STRICT CONTRAINDICATION: Prasugrel is contraindicated in any patient with a history of stroke or TIA.',
    recallKeyword: 'Direct & Reversible', recallSentence: 'Ticagrelor is direct-acting and reversible; Clopidogrel is a CYP2C19-dependent prodrug.', recallWarning: 'Never pair Clopidogrel with Omeprazole or Esomeprazole.',
    mcqs: [{ q: 'Reversible direct-acting P2Y12 inhibitor:', ans: 'Ticagrelor' }, { q: 'Why avoid Omeprazole with Clopidogrel:', ans: 'Inhibits CYP2C19 bioactivation' }, { q: 'Safe PPI with Clopidogrel:', ans: 'Pantoprazole' }],
    deepTopics: [{ heading: 'CYP2C19 Pharmacogenomics & PLATO Trial', prose: 'Approximately 25–30% of patients carry loss-of-function CYP2C19 alleles that blunt Clopidogrel response. Ticagrelor bypasses hepatic activation, reducing cardiovascular death in ACS.', bulletA: 'Ticagrelor dyspnea is adenosine-mediated and usually self-limiting.', bulletB: 'Stop Ticagrelor 3–5 days before elective surgery vs. 5 days for Clopidogrel.' }]
  },
  {
    id: 10, title: 'Dual Antiplatelet Therapy (DAPT) Post-Stenting', domain: 'antiplatelet', pages15: 2, pages100: 8,
    goal: 'Determine DAPT duration and balance stent thrombosis risk against major bleeding.',
    definition: 'DAPT combines Aspirin (COX-1) with a P2Y12 inhibitor to prevent catastrophic stent thrombosis during endothelialization.',
    tableHeaders: ['Clinical Setting', 'Standard DAPT Duration', 'High Bleeding Risk (HBR)', 'Long-Term Maintenance'],
    tableRows: [['Acute Coronary Syndrome (ACS)', '12 months', 'Shorten to 3–6 months', 'Lifelong single antiplatelet (SAPT)'], ['Stable CAD + Drug-Eluting Stent', '6 months', 'Shorten to 1–3 months', 'Lifelong single antiplatelet (SAPT)']],
    indications: ['All patients undergoing percutaneous coronary intervention (PCI) with stenting or ACS'],
    cautions: ['Assess bleeding risk (PRECISE-DAPT score) before setting duration'],
    safetyWarning: 'CRITICAL WARNING: Premature DAPT discontinuation post-stenting causes acute stent thrombosis (40% mortality rate).',
    recallKeyword: 'Ischemia-Bleeding Scale', recallSentence: '12 months DAPT for ACS, 6 months for stable PCI; shorten to 1–3 months if bleeding risk is high.', recallWarning: 'Never stop DAPT prior to cardiology consultation.',
    mcqs: [{ q: 'Standard DAPT duration after ACS:', ans: '12 months' }, { q: 'Deadliest consequence of early DAPT stop:', ans: 'Acute stent thrombosis' }, { q: 'Effect of extending DAPT >12 months:', ans: 'Lower ischemic events but higher major bleeding' }],
    deepTopics: [{ heading: 'De-escalation & High Bleeding Risk Strategies', prose: 'Extending DAPT beyond 12 months reduces late MI but increases GI and intracranial hemorrhage. In HBR patients, dropping aspirin after 1–3 months while continuing P2Y12 monotherapy lowers bleeding.', bulletA: 'Always co-prescribe a PPI during DAPT in elderly or ulcer-prone patients.', bulletB: 'Elective non-cardiac surgery should be deferred until minimum DAPT window completes.' }]
  },
  {
    id: 11, title: 'Clinical Scenarios & Drug-Drug Interactions', domain: 'clinical', pages15: 0, pages100: 10,
    goal: 'Resolve complex clinical cases and prevent high-risk cardiovascular drug interactions.',
    definition: 'Optimal cardiac care integrates comorbidity-tailored antianginals with safe antiplatelet gastroprotection.',
    tableHeaders: ['Interaction Pair', 'Mechanism', 'Clinical Hazard', 'Safe Alternative'],
    tableRows: [['Nitrates + Sildenafil', 'Synergistic cGMP surge', 'Refractory fatal hypotension', 'Strict 24–48 hr separation'], ['Verapamil + Atenolol', 'Dual AV nodal depression', 'Complete heart block / asystole', 'Replace Verapamil with Amlodipine'], ['Aspirin + Ibuprofen', 'Competitive COX-1 steric block', 'Loss of Aspirin cardioprotection', 'Take Aspirin >=2 hrs before Ibuprofen']],
    indications: ['Comprehensive medication reconciliation at every clinical encounter'],
    cautions: ['Screen for over-the-counter NSAIDs in patients taking low-dose aspirin'],
    safetyWarning: 'Ibuprofen blocks Aspirin access to Ser530 on COX-1 if taken beforehand; administer immediate-release Aspirin at least 2 hours prior.',
    recallKeyword: 'Interaction Audit', recallSentence: 'Always audit: PDE5 inhibitors, CYP2C19 inhibitors, and OTC NSAIDs.', recallWarning: 'Ibuprofen negates Aspirin antiplatelet protection if dosed first.',
    mcqs: [{ q: 'Best antianginal for a patient with severe asthma:', ans: 'Amlodipine or Diltiazem' }, { q: 'Timing of Aspirin with Ibuprofen:', ans: 'Aspirin at least 2 hours before Ibuprofen' }, { q: 'Safe CCB to combine with Bisoprolol:', ans: 'Amlodipine' }],
    deepTopics: [{ heading: 'Case 1: Angina with Asthma & Hypertension', prose: 'A 58-year-old asthmatic male with stable angina and BP 155/95 mmHg should avoid beta-blockers. Amlodipine 5–10 mg daily controls both hypertension and coronary ischemia without bronchospasm.', bulletA: 'Add sublingual GTN spray for acute exertional breakthroughs.', bulletB: 'Pair with Aspirin 75 mg daily and high-intensity statin.' }, { heading: 'Case 2: Post-DES Patient Needing Gastroprotection', prose: 'A 70-year-old post-ACS patient on Aspirin + Clopidogrel with prior ulcer history requires Pantoprazole 40 mg daily rather than Omeprazole to preserve CYP2C19 activation.', bulletA: 'Monitor hemoglobin and stool occult blood periodically.', bulletB: 'Reinforce adherence to prevent stent thrombosis.' }]
  },
  {
    id: 12, title: 'Master Synthesis, Mind Map & Final Review', domain: 'synthesis', pages15: 1, pages100: 8,
    goal: 'Consolidate the central Heart Mind Map and master high-yield clinical mnemonics.',
    definition: 'Coronary pharmacotherapy unites under one rule: Relieve the Heart (Orange) and Guard the Vessel (Blue).',
    tableHeaders: ['High-Yield Mnemonic', 'Pharmacological Principle'],
    tableRows: [['Aspirin: Locks platelet for life', 'Irreversible COX-1 acetylation lasts 7–10 days'], ['Nitrates: 12 hours off keeps the weapon sharp', 'Nitrate-free interval prevents thiol depletion'], ['Beta-Blockers: Slow the beat to feed the heart', 'Prolonged diastole boosts coronary perfusion'], ['Ticagrelor: Direct & reversible', 'No CYP2C19 activation required; fast onset']],
    indications: ['Comprehensive final mastery check'],
    cautions: ['Primary Sources: Rang & Dale’s Pharmacology (10th Ed.) & ESC/ACC Guidelines'],
    safetyWarning: 'Clinical Mastery Rule: Right drug, right hemodynamic target, and zero missed interactions.',
    recallKeyword: 'Protected Heart', recallSentence: 'Relieve the Heart (Nitrates, Beta-Blockers, CCBs) + Guard the Vessel (Aspirin, P2Y12).', recallWarning: 'Patient safety begins with preventing lethal drug combinations.',
    mcqs: [{ q: 'Orange branch of the Heart Mind Map:', ans: 'O2 Supply & Demand (Antianginals)' }, { q: 'Blue branch of the Heart Mind Map:', ans: 'Thrombosis Prevention (Antiplatelets)' }, { q: 'Core textbook reference:', ans: 'Rang & Dale’s Pharmacology (10th Ed.)' }],
    deepTopics: [{ heading: 'Integrated Clinical Synthesis', prose: 'By mastering the interplay between myocardial oxygen dynamics and platelet aggregation pathways, clinicians can tailor therapy across the entire spectrum from stable angina to post-stent secondary prevention.', bulletA: 'Orange therapies optimize hemodynamics and relieve pain.', bulletB: 'Blue therapies stabilize the vascular lumen and save lives.' }]
  }
];


export const FULL_EN_CURRICULUM: Array<EnglishChapterSpec> = [...EN_CHAPTERS, ...EN_CH_2_TO_4, ...EN_CH_5_TO_8, ...EN_CH_9_TO_12]; export function renderFlexibleEnglishBookletHtml(targetPages: number = 100, referenceLine = "Rang & Dale Pharmacology (10th Ed.) & ESC/ACC Guidelines"): string { const safeTarget = Math.max(13, Math.min(100, Math.round(targetPages || 100))); const isCompact = safeTarget <= 18; const active = isCompact ? FULL_EN_CURRICULUM.filter((c) => c.pages15 > 0) : FULL_EN_CURRICULUM; const weights = active.map((c) => (isCompact ? c.pages15 : c.pages100)); const totalW = weights.reduce((a, b) => a + b, 0); const alloc = weights.map((w) => Math.max(1, Math.round((w / totalW) * safeTarget))); while (alloc.reduce((a, b) => a + b, 0) > safeTarget) { const idx = alloc.indexOf(Math.max(...alloc)); if (alloc.at(idx)! > 1) alloc[idx] = alloc.at(idx)! - 1; else break; } while (alloc.reduce((a, b) => a + b, 0) < safeTarget) { const idx = alloc.indexOf(Math.max(...alloc)); alloc[idx] = alloc.at(idx)! + 1; } const totalPages = alloc.reduce((a, b) => a + b, 0); const colors = { intro: { p: "#1E293B", t: "#F1F5F9", b: "FOUNDATIONS" }, antianginal: { p: "#D97706", t: "#FFFBEB", b: "ANTIANGINAL (ORANGE)" }, antiplatelet: { p: "#1D4ED8", t: "#EFF6FF", b: "ANTIPLATELET (BLUE)" }, clinical: { p: "#0F766E", t: "#F0FDFA", b: "CLINICAL CASES" }, synthesis: { p: "#4338CA", t: "#EEF2FF", b: "MASTER SYNTHESIS" } }; const pagesHtml: Array<string> = new Array(); let pageNum = 0;
 active.forEach((ch, ci) => { const cnt = alloc.at(ci) || 1; const pal = colors[ch.domain]; const flw = renderChapterFlowchart(ch.id); for (let p = 0; p < cnt; p++) { pageNum++; const isLast = pageNum === totalPages; const vis = renderChapterVisual(ch.id, p); const ft = `<footer style="position:absolute;left:0;right:0;bottom:0;">${isLast ? `${isLast ? `<div style="text-align:center;font-size:8pt;font-style:italic;color:#64748B;padding-bottom:1.2mm;">${referenceLine}</div>` : ""}` : ""}<div style="border-top:2.5px solid ${pal.p};"></div><div style="display:flex;justify-content:space-between;align-items:center;padding:2mm 14mm;background:#F4F3EF;"><div><div style="font-size:7pt;font-weight:700;color:#64748B;">TOPIC &bull; ${String(pageNum).padStart(2,"0")} / ${String(totalPages).padStart(2,"0")}</div><div style="font-size:10pt;font-weight:800;color:#1E293B;">${ch.title}</div></div><div style="display:flex;align-items:center;gap:2mm;"><div style="text-align:right;"><div style="font-size:9pt;font-weight:800;color:#C2410C !important;display:block;">@DRUG_EXPLORATION</div><div style="font-size:6.8pt;letter-spacing:0.2em;color:#64748B;">TELEGRAM</div></div><img src="/fixed.png" style="height:44px;"/></div></div></footer>`; const hd = `<div style="background:${pal.p};color:#FFF;padding:2.4mm 4mm;border-radius:2mm;display:flex;justify-content:space-between;align-items:center;"><div><div style="font-size:8pt;font-weight:700;">CHAPTER ${ch.id} &bull; ${pal.b} (${p+1}/${cnt})</div><h1 style="margin:0;font-size:13.8pt;">${ch.title}</h1></div><div style="font-size:8pt;font-weight:700;">Relieve the Heart, Guard the Vessel</div></div>`; const th = ch.tableHeaders.map((h)=>`<th style="padding:1mm 1.5mm;text-align:left;border:1px solid #CBD5E1;">${h}</th>`).join(""); const tr = ch.tableRows.map((row)=>`<tr>${row.map((c)=>`<td style="padding:1mm 1.5mm;border:1px solid #E2E8F0;">${c}</td>`).join("")}</tr>`).join(""); const mcqs = ch.mcqs.map((m,i)=>`<div style="background:#FFF;border:1px solid #E2E8F0;padding:1mm;border-radius:1mm;"><strong>${i+1}. ${m.q}</strong><br/>Ans: ${m.ans}</div>`).join(""); const dt = ch.deepTopics.at(p % ch.deepTopics.length)!; const bd = isLast ? `<div style="background:#EEF2FF;border:2px solid #4338CA;border-radius:2mm;padding:2mm;text-align:center;"><h2 style="margin:0;font-size:11pt;color:#1E1B4B;">MASTER HEART MIND MAP</h2><p style="margin:1mm 0 0;font-size:8.2pt;font-weight:800;color:#DC2626;">THE PROTECTED HEART: Relieve the Heart (Orange) | Guard the Vessel (Blue)</p></div><table style="width:100%;border-collapse:collapse;font-size:7.6pt;background:#FFF;"><thead><tr style="background:${pal.p};color:#FFF;">${th}</tr></thead><tbody>${tr}</tbody></table>${vis}<div style="display:grid;grid-template-columns:1fr 1fr;gap:2mm;font-size:7.8pt;"><div style="background:#FEF2F2;border:1.5px solid #DC2626;padding:1.4mm;color:#7F1D1D;"><strong>Safety Alert:</strong> ${ch.safetyWarning}</div><div style="background:${pal.t};border:1.5px solid ${pal.p};padding:1.4mm;"><strong>Recall (${ch.recallKeyword}):</strong> ${ch.recallSentence}</div></div><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:1.5mm;font-size:7.4pt;">${mcqs}</div>` : p === 0 ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:2mm;font-size:8.4pt;"><div style="background:${pal.t};padding:1.8mm;border-left:4px solid ${pal.p};"><strong>Goal:</strong> ${ch.goal}</div><div style="background:#FFF;padding:1.8mm;border:1px solid #DDD;"><strong>Definition:</strong> ${ch.definition}</div></div>${flw}<table style="width:100%;border-collapse:collapse;font-size:7.8pt;background:#FFF;"><thead><tr style="background:${pal.p};color:#FFF;">${th}</tr></thead><tbody>${tr}</tbody></table>${vis}<div style="display:grid;grid-template-columns:1fr 1fr;gap:2mm;font-size:8pt;"><div style="background:#FEF2F2;border:1.5px solid #DC2626;padding:1.6mm;color:#7F1D1D;"><strong>Safety Alert:</strong> ${ch.safetyWarning}</div><div style="background:${pal.t};border:1.5px solid ${pal.p};padding:1.6mm;"><strong>Recall (${ch.recallKeyword}):</strong> ${ch.recallSentence}</div></div><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:1.5mm;font-size:7.5pt;">${mcqs}</div>` : `<div style="background:#FFF;border:1px solid #DDD;border-left:4px solid ${pal.p};padding:2.5mm;"><h3>${dt.heading}</h3><p style="font-size:9.2pt;line-height:1.45;">${dt.prose}</p><ul style="font-size:8.8pt;"><li>${dt.bulletA}</li><li>${dt.bulletB}</li></ul></div>${vis}<div style="background:#FEF2F2;border:1px solid #DC2626;padding:1.8mm;font-size:8.4pt;color:#7F1D1D;"><strong>Safety:</strong> ${ch.safetyWarning}</div>`; pagesHtml.push(`<section class="page" style="position:relative;width:210mm;height:297mm;padding:10mm 13mm 36mm;box-sizing:border-box;background:#FBFBF9;display:flex;flex-direction:column;gap:2mm;font-family:Arial,sans-serif;overflow:hidden;">${hd}${bd}${ft}</section>`); } }); return `<!doctype html><html lang="en" dir="ltr"><head><meta charset="utf-8"/><style>@page{size:A4;margin:0}body{margin:0;background:#E2E8F0;padding:10px 0}.page{margin:0 auto 14px;box-shadow:0 4px 20px rgba(0,0,0,0.12)}@media print{body{padding:0;background:none}.page{margin:0;box-shadow:none;page-break-after:always}}</style></head><body>${pagesHtml.join("")}</body></html>`; }

