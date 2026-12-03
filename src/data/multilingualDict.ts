import { AccidentCase, ForeignLanguageCode, SeasonRiskId } from '../types/safety';
import { getEquipGroupCoreRules, STANDARD_TBM_I18N } from './equipCoreI18n';

export type ActiveForeignLang = Exclude<ForeignLanguageCode, 'none'>;

export interface ForeignLanguageOption {
  code: ForeignLanguageCode;
  label: string;
  nativeLabel: string;
}

export const FOREIGN_LANGUAGE_OPTIONS: ForeignLanguageOption[] = [
  { code: 'none', label: '병기 안 함 (한국어 단독)', nativeLabel: '한국어' },
  { code: 'en', label: '영어 병기 (English)', nativeLabel: 'English' },
  { code: 'vi', label: '베트남어 병기 (Tiếng Việt)', nativeLabel: 'Tiếng Việt' },
  { code: 'zh', label: '중국어 병기 (中文)', nativeLabel: '中文' },
  { code: 'th', label: '태국어 병기 (ภาษาไทย)', nativeLabel: 'ภาษาไทย' },
  { code: 'km', label: '캄보디아어 병기 (ភាសាខ្មែរ)', nativeLabel: 'ភាសាខ្មែរ' },
  { code: 'uz', label: '우즈베크어 병기 (Oʻzbekcha)', nativeLabel: 'Oʻzbekcha' },
];

export interface CaseTranslationPack {
  /** 1:1 matched translation for `worker_slogan`, or `null` if unmatched (never shows wrong equipment text). */
  slogan: string | null;
  /** 1:1 matched translation per `preventive_measures[i]`, or `null` if edited/added/unique API verbatim text. */
  measures: Array<string | null>;
  matchedMeasureCount: number;
  totalMeasureCount: number;
  /** True when at least one measure has no verified 1:1 translation (inline-edited, added, or unique KOSHA text). */
  hasPartialOrSkippedMeasures: boolean;
  /** Pre-verified 2-rule equipment core safety supplement when `matchedMeasureCount === 0` (unique KOSHA sentences). */
  fallbackCoreRules: Array<{ ko: string; translated: string }>;
  /** True when either 1:1 measure translations OR equipment core safety fallback rules are actually rendered. */
  hasRenderedMeasureTranslations: boolean;
  /** 1:1 matched translation per `tbm_checklist[i]`, or `null` if unmatched. */
  tbm: Array<string | null>;
  matchedTbmCount: number;
}

type Lang6Tuple = readonly [
  en: string,
  vi: string,
  zh: string,
  th: string,
  km: string,
  uz: string,
];

const LANG_INDEX: Record<ActiveForeignLang, number> = {
  en: 0,
  vi: 1,
  zh: 2,
  th: 3,
  km: 4,
  uz: 5,
};

/**
 * Normalizes Korean measure/slogan text for tolerant 1:1 key lookup:
 * ignores whitespace, middle-dots, slashes, commas, dashes, quotes, and terminal periods,
 * while preserving all Korean/alphanumeric/numeric tokens verbatim so any substantive
 * supervisor edit cleanly returns `null` instead of displaying a stale/wrong translation.
 */
export function normalizeKoKey(text: string): string {
  return (text || '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[\s·ㆍ/,\-—–+'"‘’“”`.,!?]+/g, '')
    .trim();
}

function buildLookupMap(entries: ReadonlyArray<readonly [string, Lang6Tuple]>): Map<string, Lang6Tuple> {
  const map = new Map<string, Lang6Tuple>();
  for (let i = 0; i < entries.length; i++) {
    const [ko, tuple] = entries[i];
    const key = normalizeKoKey(ko);
    if (key && !map.has(key)) {
      map.set(key, tuple);
    }
  }
  return map;
}

/**
 * 100% offline 1:1 Korean-sentence -> 6-language safety measure dictionary (Zero Translation API).
 * Covers all 17 EQUIPMENT_PRIORITY_GUIDES (68 measures) + 10 built-in seedCases (40 measures).
 */
const MEASURE_ENTRIES: ReadonlyArray<readonly [string, Lang6Tuple]> = [
  // =========================================================================
  // 1. mobile_scaffold (이동식 비계)
  // =========================================================================
  [
    '이동식 비계 바퀴 브레이크·쐐기 완전 잠금 및 아웃트리거(전도방지 지지대) 설치·구조물 고정',
    [
      'Fully lock all wheel brakes/chocks on mobile scaffolds, deploy outriggers, and tie to structure.',
      'Khóa chặt phanh/chèn bánh giàn giáo di động, mở chân chống lật (outrigger) và cố định vào kết cấu.',
      '完全锁死移动脚手架轮刹/止轮楔，展开防倾倒支撑架(Outrigger)并与结构固定。',
      'ล็อกเบรก/ลิ่มล้อนั่งร้านเลื่อนให้แน่น กางขาค้ำยันกันล้ม (Outrigger) และยึดกับโครงสร้าง',
      'ចាក់សោហ្វ្រាំង/កំណល់កង់រន្ទាចល័តឲ្យជាប់ ពង្រីកជើងទ្រការពារដួល និងភ្ជាប់នឹងសំណង់។',
      'Ko‘chma havoza g‘ildirak tormozini to‘liq qulflang, tayanchlarni (outrigger) oching va tuzilmaga mahkamlang.',
    ],
  ],
  [
    '비계 최상부 작업발판 수평 고정 및 상부·중간 안전난간·발끝막이판 빠짐없이 설치',
    [
      'Secure the top work platform level and install top/mid guardrails and toe-boards on all sides.',
      'Cố định phẳng sàn thao tác trên cùng và lắp đủ lan can trên/giữa cùng tấm chắn chân.',
      '水平固定脚手架顶层作业平台，满设上中层安全护栏及踢脚板。',
      'ยึดแผ่นพื้นทำงานชั้นบนให้ได้ระดับ ติดตั้งราวกันตกบน-กลาง และแผ่นกันของตกให้ครบถ้วน',
      'ភ្ជាប់ក្តារជាន់ការងារជាន់លើឲ្យស្មើ និងដំឡើងបង្កាន់ដៃលើ-កណ្តាល និងក្តារទប់ជើងឲ្យគ្រប់។',
      'Yuqori ish platformasini tekis mahkamlang, yuqori/o‘rta to‘siqlar va oyoq taxtalarini to‘liq o‘rnating.',
    ],
  ],
  [
    '작업발판 위 받침대·사다리 추가 사용 및 안전난간 딛고 작업 절대 금지',
    [
      'Never place stools or ladders on scaffold platforms and never stand on guardrails.',
      'Tuyệt đối không đặt thêm thang/bục lên sàn giàn giáo và cấm đứng lên lan can để làm việc.',
      '严禁在脚手架作业平台上架设垫块、梯子或踩踏安全护栏作业。',
      'ห้ามวางบันไดหรือแท่นเสริมบนพื้นนั่งร้าน และห้ามเหยียบราวกันตกทำงานเด็ดขาด',
      'ហាមដាក់ជណ្តើរ ឬជើងទ្របន្ថែមលើក្តាររន្ទា និងហាមជាន់លើបង្កាន់ដៃធ្វើការជាដាច់ខាត។',
      'Ish platformasi ustiga narvon/taglik qo‘ymang va xavfsizlik to‘sig‘iga aslo chiqib ishlamang.',
    ],
  ],
  [
    '승강용 전용 사다리 이용, 작업자 탑승 상태 이동 금지 및 최대적재하중(250kg) 준수',
    [
      'Use dedicated access ladders, never move scaffold with workers aboard, and keep load within 250kg.',
      'Dùng thang leo chuyên dụng, cấm di chuyển khi có người trên giàn và tuân thủ tải trọng tối đa 250kg.',
      '使用专用上下爬梯，严禁带人移动脚手架，严格遵守最大荷载(250kg)。',
      'ใช้บันไดขึ้นลงเฉพาะ ห้ามเคลื่อนย้ายขณะมีคนอยู่ด้านบน และจำกัดน้ำหนักบรรทุกไม่เกิน 250kg',
      'ប្រើជណ្តើរឡើងចុះជំនាញ ហាមរំកិលពេលមានមនុស្សនៅលើ និងគោរពទម្ងន់អតិបរមា 250kg។',
      'Maxsus narvondan foydalaning, ustida odam borida siljitmang va 250kg yuk me’yoriga rioya qiling.',
    ],
  ],

  // =========================================================================
  // 2. hanging_scaffold (달비계)
  // =========================================================================
  [
    '작업용 로프와 별도로 독립 고정점에 결속된 수직 구명줄(안전대 부착설비) 필수 설치',
    [
      'Install a separate vertical lifeline anchored independently from the working rope.',
      'Lắp dây cứu sinh dọc buộc vào điểm neo độc lập, tách riêng khỏi dây làm việc chính.',
      '必须独立于作业绳另设固定点，单独架设垂直生命绳(安全带挂设装置)。',
      'ติดตั้งเชือกนิรภัยแนวดิ่งผูกกับจุดยึดอิสระ แยกต่างหากจากเชือกทำงานหลักเสมอ',
      'ត្រូវដំឡើងខ្សែជួយជីវិតបញ្ឈរដោយចងនឹងចំណុចភ្ជាប់ដាច់ដោយឡែកពីខ្សែការងារ។',
      'Ish arqonidan alohida mustaqil tayanchga bog‘langan vertikal qutqaruv arqonini majburiy o‘rnating.',
    ],
  ],
  [
    '로프 마모·절단 상태 점검 및 건물 모서리·돌출부 접촉 구간 마모방지 보호대 설치',
    [
      'Inspect ropes for wear/cuts and install edge protectors where ropes contact corners or ledges.',
      'Kiểm tra độ mòn/đứt của dây và lắp đệm chống mài mòn tại các góc cạnh, gờ tường.',
      '检查绳索磨损断股情况，并在建筑棱角、突出部接触处安装防磨护套。',
      'ตรวจสภาพเชือกสึกหรอ/ฉีกขาด และติดตั้งแผ่นกันบาดตามขอบมุมหรือส่วนยื่นของอาคาร',
      'ពិនិត្យការសឹក ឬដាច់ខ្សែ និងដាក់ទ្រនាប់ការពារនៅគែមជ្រុងអគារដែលខ្សែប៉ះ។',
      'Arqon yeyilishini tekshiring va bino qirralari tegadigan joylarga himoya qoplamasi o‘rnating.',
    ],
  ],
  [
    '작업자 안전대 추락방지대(로프그랩) 수직 구명줄 체결 및 안전모 턱끈 고정 철저',
    [
      'Clip the safety harness rope-grab onto the vertical lifeline and fasten the helmet chinstrap.',
      'Móc khóa chống rơi (rope grab) của dây an toàn vào dây cứu sinh dọc và cài chặt quai mũ.',
      '将安全带防坠器(抓绳器)可靠连接于垂直生命绳，并系紧安全帽下颌带。',
      'เกี่ยวตัวล็อกกันตก (Rope Grab) เข้ากับเชือกนิรภัยแนวดิ่ง และรัดสายรัดคางหมวกนิรภัยให้แน่น',
      'ភ្ជាប់ឧបករណ៍ទប់ធ្លាក់ (Rope Grab) នឹងខ្សែជួយជីវិតបញ្ឈរ និងរឹតខ្សែចង្កាមួកសុវត្ថិភាព។',
      'Kamar qulfini (rope grab) vertikal qutqaruv arqoniga ulang va kaska bog‘ichini mahkamlang.',
    ],
  ],
  [
    '작업 하부 통행 금지 구역 설정 및 강풍·강우 등 악천후 시 즉시 작업 중지',
    [
      'Barricade the area below against entry and stop work immediately in strong winds or rain.',
      'Lập vùng cấm qua lại phía dưới và dừng làm việc ngay khi có gió mạnh, mưa lớn.',
      '下方设置禁止通行隔离区，遇强风、暴雨等恶劣天气立即停止作业。',
      'กั้นเขตห้ามผ่านด้านล่าง และหยุดงานทันทีเมื่อมีลมแรง ฝนตก หรือสภาพอากาศเลวร้าย',
      'ដាក់របាំងហាមឆ្លងកាត់ខាងក្រោម និងបញ្ឈប់ការងារភ្លាមពេលមានខ្យល់ខ្លាំង ឬភ្លៀង។',
      'Pastki hududda kirishni taqiqlang va kuchli shamol yoki yomg‘irda ishni darhol to‘xtating.',
    ],
  ],

  // =========================================================================
  // 3. system_scaffold (시스템·강관·외부 비계)
  // =========================================================================
  [
    '비계 조립·해체 작업계획서 작성 및 관리감독자 지휘 하에 순서 준수(임의 선해체 금지)',
    [
      'Prepare a scaffold assembly/dismantling plan and follow sequence under supervisor direction (no early removal).',
      'Lập kế hoạch lắp dựng/tháo dỡ giàn giáo và tuân thủ trình tự dưới sự chỉ huy của quản lý (cấm tháo trước tùy ý).',
      '编制脚手架搭设/拆除方案，在主管指挥下按序作业（严禁违规提前拆除）。',
      'จัดทำแผนประกอบ/รื้อถอนนั่งร้าน ปฏิบัติตามลำดับภายใต้การควบคุมของหัวหน้างาน (ห้ามรื้อก่อนกำหนด)',
      'រៀបចំផែនការដំឡើង/រុះរើរន្ទា និងអនុវត្តតាមលំដាប់ក្រោមការដឹកនាំរបស់អ្នកគ្រប់គ្រង (ហាមរុះមុនតាមចិត្ត)។',
      'Havoza o‘rnatish/yechish rejasini tuzing va rahbar boshchiligida tartibga rioya qiling (o‘zboshimchalik bilan yechmang).',
    ],
  ],
  [
    '작업발판 틈새 3cm 이하 밀착 고정 및 상부·중간 안전난간·발끝막이판 설치 확인',
    [
      'Fix work platforms tightly with gaps ≤3cm and verify top/mid guardrails and toe-boards.',
      'Cố định khít sàn thao tác (khe hở ≤3cm) và kiểm tra lắp đủ lan can trên/giữa, tấm chắn chân.',
      '紧固作业脚手板（缝隙≤3cm），确认上中层安全护栏及踢脚板安装齐全。',
      'ยึดแผ่นพื้นทำงานให้ชิดกัน (ช่องว่าง ≤3cm) พร้อมตรวจราวกันตกบน-กลางและแผ่นกันของตก',
      'ភ្ជាប់ក្តារជាន់ឲ្យជិតគ្នា (ចន្លោះ ≤3cm) និងពិនិត្យបង្កាន់ដៃលើ-កណ្តាល និងក្តារទប់ជើង។',
      'Ish taxtalarini ≤3cm oraliq bilan mahkamlang va yuqori/o‘rta to‘siq hamda oyoq taxtasini tekshiring.',
    ],
  ],
  [
    '벽이음(벽체 연결철물) 규정 간격 유지 및 해체 작업 전 임의 제거 절대 금지',
    [
      'Maintain wall ties at required intervals and never remove them prematurely before dismantling.',
      'Duy trì thanh neo tường đúng khoảng cách quy định; tuyệt đối không tháo trước khi đến lượt tháo dỡ.',
      '按规范间距保持连墙件设置，拆除作业前严禁擅自提前拆除。',
      'ติดตั้งตัวยึดผนัง (Wall Tie) ตามระยะมาตรฐาน และห้ามถอดออกก่อนถึงลำดับรื้อถอนเด็ดขาด',
      'រក្សាដែកភ្ជាប់ជញ្ជាំងតាមចម្ងាយកំណត់ និងហាមដោះចេញមុនពេលរុះរើជាដាច់ខាត។',
      'Devor bog‘lagichlarini me’yoriy oraliqda saqlang va yechishdan oldin aslo olib tashlamang.',
    ],
  ],
  [
    '안전대 부착설비 확보, 안전고리 2중 걸이 상시 체결 및 하부 출입통제 구역 설정',
    [
      'Provide harness anchor lines, keep dual lanyards clipped at all times, and barricade the area below.',
      'Lắp điểm neo dây an toàn, móc liên tục 2 móc (chuyển móc luân phiên) và rào chắn cấm vào bên dưới.',
      '配齐安全带挂设设施，全程双钩交替系挂，并在下方设置禁止入内隔离区。',
      'จัดจุดยึดเข็มขัดนิรภัย เกี่ยวตะขอคู่สลับกันตลอดเวลา และกั้นเขตห้ามเข้าด้านล่าง',
      'រៀបចំចំណុចភ្ជាប់ខ្សែក្រវាត់ ភ្ជាប់ទំពក់២ជាប់ជានិច្ច និងដាក់របាំងហាមចូលខាងក្រោម។',
      'Kamar tayanchini ta’minlang, qo‘sh ilgakni doim ulang va pastki hududga kirishni yoping.',
    ],
  ],

  // =========================================================================
  // 4. ladder (이동식 사다리)
  // =========================================================================
  [
    '평탄·견고하고 미끄럽지 않은 바닥에 설치하고 바닥면 높이 3.5m 이하 경작업에만 제한 사용',
    [
      'Set on a flat, firm, non-slip floor and limit strictly to light work at height ≤3.5m.',
      'Đặt trên nền phẳng, chắc, chống trượt và chỉ giới hạn cho công việc nhẹ ở độ cao ≤3,5m.',
      '安放在平整坚实防滑地面上，仅限地面高度3.5m以下的轻型作业使用。',
      'ตั้งบนพื้นเรียบ แข็งแรง ไม่ลื่น และจำกัดเฉพาะงานเบาที่ความสูงไม่เกิน 3.5m เท่านั้น',
      'ដាក់លើកម្រាលរាបស្មើ រឹងមាំ មិនរអិល និងប្រើសម្រាប់តែការងារស្រាលកម្ពស់ ≤3.5m ប៉ុណ្ណោះ។',
      'Tekis, mustahkam, sirpanmaydigan polga qo‘ying va faqat 3,5m gacha yengil ishlar bilan cheklang.',
    ],
  ],
  [
    '전도 방지를 위해 견고한 시설물 고정·아웃트리거 설치 또는 2인 1조(보조자 지지) 필수',
    [
      'Prevent tipping by securing to a solid structure, using outriggers, or working in 2-person teams.',
      'Chống đổ bằng cách buộc vào kết cấu chắc chắn, lắp chân chống (outrigger) hoặc làm 2 người (1 người giữ).',
      '为防倾倒须固定于坚固构件、加装防倒支腿(Outrigger)或严格落实2人1组扶持。',
      'ป้องกันบันไดล้มโดยยึดกับโครงสร้างแข็งแรง ติดตั้งขาค้ำยัน หรือทำงานเป็นคู่ 2 คน (มีคนจับด้านล่าง)',
      'ការពារដួលដោយចងភ្ជាប់នឹងសំណង់រឹងមាំ ដាក់ជើងទ្រ ឬធ្វើការ 2នាក់ (ម្នាក់ទប់ខាងក្រោម)។',
      'Ag‘darilishni oldini olish uchun mustahkam tuzilmaga bog‘lang, tayanch o‘rnating yoki 2 kishi ishlang.',
    ],
  ],
  [
    '이동식 사다리 최상부 발판 및 그 하단 디딤대 올라서기 금지(최대사용하중 준수)',
    [
      'Never stand on the top step or the step directly below it; obey maximum load capacity.',
      'Tuyệt đối không đứng lên bậc trên cùng và bậc ngay dưới nó (tuân thủ tải trọng tối đa).',
      '严禁站立在移动梯最顶层踏板及其下一级踏板上作业（遵守最大使用荷载）。',
      'ห้ามยืนบนขั้นบนสุดและขั้นถัดลงมาของบันไดเคลื่อนที่ (ปฏิบัติตามน้ำหนักใช้งานสูงสุด)',
      'ហាមឈរលើកាំលើបំផុត និងកាំទីពីរពីលើនៃជណ្តើរចល័ត (គោរពទម្ងន់ផ្ទុកអតិបរមា)។',
      'Narvonning eng yuqori va undan bir pog‘ona pastki qismiga aslo chiqmang (yuk me’yoriga rioya qiling).',
    ],
  ],
  [
    '안전모 필수 착용 및 작업 높이 2m 이상 시 안전모·안전대 동시 착용·체결(제42조 ④항)',
    [
      'Wear a safety helmet at all times; at heights ≥2m wear and clip both helmet and safety harness (Art. 42(4)).',
      'Luôn đội mũ bảo hộ; khi làm việc ở độ cao ≥2m phải đội mũ và đeo/móc cả dây an toàn (Điều 42(4)).',
      '必须佩戴安全帽；作业高度2m及以上时必须同时佩戴安全帽并系挂安全带（第42条第4款）。',
      'สวมหมวกนิรภัยทุกครั้ง และเมื่อทำงานสูงตั้งแต่ 2m ขึ้นไปต้องสวมทั้งหมวกและเกี่ยวเข็มขัดนิรภัย (มาตรา 42(4))',
      'ពាក់មួកសុវត្ថិភាពជានិច្ច ហើយពេលកម្ពស់ ≥2m ត្រូវពាក់មួក និងភ្ជាប់ខ្សែក្រវាត់សុវត្ថិភាព (មាត្រា 42(4))។',
      'Kaskani doim kiying; 2m va undan balandda kaska hamda xavfsizlik kamarini birga taqib ulang (42(4)-modda).',
    ],
  ],

  // =========================================================================
  // 5. awp (고소작업대)
  // =========================================================================
  [
    '작업 전 평탄 지반 확인·아웃트리거 완전 전개 및 과상승방지장치·비상정지장치 정상 점검',
    [
      'Check level ground, fully deploy outriggers, and inspect anti-entrapment & E-stop devices before work.',
      'Kiểm tra nền phẳng, mở hết chân chống lật và kiểm tra thiết bị chống nâng quá mức, nút dừng khẩn cấp.',
      '作业前确认地面平整、支腿完全展开，并检查防过升装置与急停开关正常。',
      'ตรวจพื้นเรียบ กางขาค้ำยันให้สุด และตรวจอุปกรณ์กันหนีบด้านบนกับปุ่มหยุดฉุกเฉินก่อนทำงาน',
      'ពិនិត្យដីរាបស្មើ ពង្រីកជើងទ្រឲ្យអស់ និងពិនិត្យឧបករណ៍ការពារកៀបលើ និងប៊ូតុងបញ្ឈប់បន្ទាន់។',
      'Tekis yerni tekshiring, tayanchlarni to‘liq oching va haddan ziyod ko‘tarilish/E-stop tizimini sinang.',
    ],
  ],
  [
    '작업대 붐대 상승 상태에서 탑승자 작업대 이탈 금지(불가피 시 안전대 부착설비 체결)',
    [
      'Never exit the elevated basket (if unavoidable, clip harness to an independent anchor first).',
      'Cấm rời khỏi giỏ khi cần nâng đang lên cao (nếu bất khả kháng phải móc dây an toàn vào điểm neo riêng).',
      '严禁在臂架升起状态下离开作业平台（确有必要时须先系挂独立安全带挂点）。',
      'ห้ามออกจากกระเช้าขณะบูมยกสูง (หากจำเป็นต้องเกี่ยวเข็มขัดเข้ากับจุดยึดนิรภัยก่อน)',
      'ហាមចេញពីកន្ត្រកពេលដៃលើកឡើងខ្ពស់ (បើចាំបាច់ត្រូវភ្ជាប់ខ្សែក្រវាត់នឹងចំណុចភ្ជាប់ជាមុន)។',
      'Ko‘tarilgan savatdan chiqmang (zarur bo‘lsa avval mustaqil tayanchga kamarni ulang).',
    ],
  ],
  [
    '상부 구조물·전로(전선) 근접 구간 작업감시자 배치 및 끼임·감전 위험 사전 확인',
    [
      'Assign a spotter near overhead structures/power lines and check crushing & electrocution hazards first.',
      'Bố trí người cảnh giới gần kết cấu trên cao/đường dây điện; kiểm tra trước nguy cơ kẹp và điện giật.',
      '靠近上部结构或电线区域时安排监护人，提前排查挤压与触电风险。',
      'จัดผู้เฝ้าระวังใกล้โครงสร้างด้านบนหรือสายไฟ และตรวจความเสี่ยงการหนีบกับไฟฟ้าดูดล่วงหน้า',
      'មានអ្នកឃ្លាំមើលជិតសំណង់ខាងលើ ឬខ្សែភ្លើង និងពិនិត្យហានិភ័យកៀប និងឆក់ភ្លើងជាមុន។',
      'Yuqori konstruksiya va elektr simlari yonida kuzatuvchi qo‘ying, qisilish va tok xavfini oldindan tekshiring.',
    ],
  ],
  [
    '정격하중 초과 적재·조작스위치 임의 고정 금지 및 탑승자 전원 안전모·안전대 착용',
    [
      'Do not exceed rated load or jam control switches; all riders must wear helmets and clipped harnesses.',
      'Không chở quá tải trọng định mức, cấm cố định công tắc tùy ý; mọi người phải đội mũ và móc dây an toàn.',
      '严禁超载及擅自固定操作开关，平台内全员佩戴安全帽并系挂安全带。',
      'ห้ามบรรทุกเกินพิกัด ห้ามล็อกสวิตช์ควบคุมค้างไว้ และทุกคนบนกระเช้าต้องสวมหมวกกับเข็มขัดนิรภัย',
      'ហាមផ្ទុកលើសទម្ងន់កំណត់ ហាមចងកុងតាក់ជាប់ និងអ្នកជិះទាំងអស់ត្រូវពាក់មួក និងខ្សែក្រវាត់។',
      'Me’yoriy yukdan oshirmang, boshqaruv tugmasini mahkamlamang; barcha xodimlar kaska va kamar taqsin.',
    ],
  ],

  // =========================================================================
  // 6. roof_skylight (지붕·채광창)
  // =========================================================================
  [
    '지붕 채광창(선라이트)·슬레이트 상부 견고한 덮개 설치 및 폭 30cm 이상 안전발판 확보',
    [
      'Install sturdy covers over roof skylights/slate and lay safety walkways at least 30cm wide.',
      'Lắp nắp che chắc chắn trên tấm lấy sáng/mái fibro và đặt ván đi an toàn rộng tối thiểu 30cm.',
      '在屋面采光窗、石棉瓦上方铺设坚固盖板，并确保宽度30cm以上安全走道板。',
      'ติดตั้งฝาครอบแข็งแรงคลุมแผ่นโปร่งแสง/กระเบื้องหลังคา และวางแผ่นทางเดินกว้างอย่างน้อย 30cm',
      'ដាក់គម្របរឹងមាំលើដំបូលពន្លឺ/ស័ង្កសី និងក្រាលក្តារដើរសុវត្ថិភាពទទឹងយ៉ាងតិច 30cm។',
      'Tom yorug‘lik oynasi va shifer ustiga mustahkam qopqoq hamda kamida 30cm kenglikda taxta yotqizing.',
    ],
  ],
  [
    '지붕 단부 안전난간 설치 또는 하부 추락방호망 설치 후 안전대 부착설비(구명줄) 체결',
    [
      'Install roof-edge guardrails or under-roof fall nets, and clip harness to horizontal lifelines.',
      'Lắp lan can mép mái hoặc lưới chống rơi phía dưới và móc dây an toàn vào dây cứu sinh.',
      '屋面临边安装安全护栏或下方挂设防坠网，并系挂安全带生命绳。',
      'ติดตั้งราวกันตกขอบหลังคาหรือตาข่ายกันตกด้านล่าง พร้อมเกี่ยวเข็มขัดเข้ากับเชือกนิรภัย',
      'ដំឡើងបង្កាន់ដៃគែមដំបូល ឬសំណាញ់ការពារក្រោម និងភ្ជាប់ខ្សែក្រវាត់នឹងខ្សែជួយជីវិត។',
      'Tom chetiga to‘siq yoki ostiga himoya to‘ri o‘rnating va kamarni qutqaruv arqoniga ulang.',
    ],
  ],
  [
    '취약 지붕재 직접 밟기 엄금 및 지정된 보행용 안전발판·통로로만 이동 준수',
    [
      'Never step directly on fragile roofing panels; walk strictly on designated walkway boards.',
      'Tuyệt đối không giẫm trực tiếp lên tấm mái dễ vỡ; chỉ đi trên ván đi và lối đi quy định.',
      '严禁直接踩踏脆弱屋面板，仅限沿指定安全走道板通行。',
      'ห้ามเหยียบแผ่นหลังคาที่เปราะบางโดยตรง ให้เดินเฉพาะบนแผ่นทางเดินที่กำหนดเท่านั้น',
      'ហាមជាន់ផ្ទាល់លើដំបូលងាយបែក ត្រូវដើរតែលើក្តារដើរ និងផ្លូវកំណត់ប៉ុណ្ណោះ។',
      'Mo‘rt tom qoplamasini aslo bosmang; faqat belgilangan xavfsiz yurish taxtalaridan yuring.',
    ],
  ],
  [
    '우천·강풍·결로 등 미끄럼 위험 기상 시 지붕 작업 즉시 중지 및 2인 1조 작업',
    [
      'Stop roof work immediately during rain, high winds, or condensation; always work in 2-person teams.',
      'Dừng làm việc trên mái ngay khi mưa, gió mạnh, đọng sương trơn trượt và làm theo nhóm 2 người.',
      '遇降雨、强风、结露等湿滑天气立即停止屋面作业，严格执行2人1组作业。',
      'หยุดงานบนหลังคาทันทีเมื่อมีฝน ลมแรง หรือน้ำค้างลื่น และทำงานเป็นคู่ 2 คนเสมอ',
      'បញ្ឈប់ការងារលើដំបូលភ្លាមពេលភ្លៀង ខ្យល់ខ្លាំង ឬរអិល និងធ្វើការជាគូ 2នាក់ជានិច្ច។',
      'Yomg‘ir, shamol yoki shudringda tom ishini darhol to‘xtating va doim 2 kishi bo‘lib ishlang.',
    ],
  ],

  // =========================================================================
  // 7. edge_opening (개구부·단부)
  // =========================================================================
  [
    '개구부·피트·작업발판 단부에 견고한 안전난간 또는 이탈방지 고정 덮개(위험표지) 우선 설치',
    [
      'Install sturdy guardrails or fixed anti-slip covers with warning signs at all openings, pits, and edges.',
      'Lắp trước lan can chắc chắn hoặc nắp đậy cố định chống trượt (có biển cảnh báo) tại lỗ mở, hố và mép sàn.',
      '在孔洞、基坑及平台临边优先安装坚固护栏或防移位固定盖板（附警示标识）。',
      'ติดตั้งราวกันตกแข็งแรงหรือฝาปิดยึดแน่นพร้อมป้ายเตือนที่ช่องเปิด บ่อ และขอบพื้นก่อนเสมอ',
      'ដំឡើងបង្កាន់ដៃរឹងមាំ ឬគម្របភ្ជាប់ជាប់មានស្លាកព្រមាននៅមាត់រន្ធ រណ្តៅ និងគែមជាន់ជាមុន។',
      'Teshik, chuqur va chetlarga avvalo mustahkam to‘siq yoki ogohlantiruvchi belgili mahkam qopqoq o‘rnating.',
    ],
  ],
  [
    '덮개·안전난간 일시 해체 시 관리감독자 승인 하에 안전대 부착설비 확보 및 안전고리 체결',
    [
      'If covers/guardrails must be temporarily removed, get supervisor approval and clip harness to an anchor.',
      'Khi tạm tháo nắp/lan can phải có quản lý phê duyệt, lắp điểm neo và móc dây an toàn liên tục.',
      '临时拆除盖板或护栏须经主管批准，落实安全带挂点并全程系挂安全钩。',
      'หากต้องถอดฝาปิด/ราวชั่วคราว ต้องได้รับอนุมัติจากหัวหน้างานและเกี่ยวเข็มขัดนิรภัยตลอดเวลา',
      'បើត្រូវដោះគម្រប/បង្កាន់ដៃបណ្តោះអាសន្ន ត្រូវមានការអនុញ្ញាតពីអ្នកគ្រប់គ្រង និងភ្ជាប់ខ្សែក្រវាត់។',
      'Qopqoq/to‘siq vaqtincha yechilsa, rahbar ruxsati bilan kamarni tayanchga ulab ishlang.',
    ],
  ],
  [
    '작업 종료 및 중단 시 해체한 개구부 덮개·안전난간 즉시 원상복구 확인',
    [
      'Immediately restore all removed opening covers and guardrails whenever work pauses or finishes.',
      'Khôi phục ngay nắp che lỗ mở và lan can ngay khi kết thúc hoặc tạm dừng công việc.',
      '作业结束或暂停时，立即将拆除的孔洞盖板与护栏恢复原状并确认。',
      'ติดตั้งฝาปิดช่องเปิดและราวกันตกกลับคืนสภาพเดิมทันทีเมื่อหยุดพักหรือเสร็จงาน',
      'ត្រូវដាក់គម្របរន្ធ និងបង្កាន់ដៃត្រឡប់ដូចដើមភ្លាមៗពេលឈប់សម្រាក ឬបញ្ចប់ការងារ។',
      'Ish to‘xtatilganda yoki tugaganda yechilgan qopqoq va to‘siqlarni darhol joyiga qaytaring.',
    ],
  ],
  [
    '어두운 피트·통로 적정 조도 확보, 단부 접근 경계표시 및 안전모 턱끈 착용 철저',
    [
      'Ensure adequate lighting in dark pits/passages, mark edge boundaries, and fasten helmet chinstraps.',
      'Đảm bảo đủ ánh sáng tại hố/lối đi tối, đặt cảnh báo mép hở và cài chặt quai mũ bảo hộ.',
      '确保昏暗基坑及通道照明充足，设置临边警戒标识并系紧安全帽下颌带。',
      'จัดแสงสว่างให้เพียงพอในบ่อ/ทางเดินมืด ทำเครื่องหมายเตือนขอบอันตราย และรัดสายคางหมวกนิรภัย',
      'ធានាពន្លឺគ្រប់គ្រាន់ក្នុងរណ្តៅ/ផ្លូវងងឹត ដាក់សញ្ញាព្រមានគែម និងរឹតខ្សែចង្កាមួកសុវត្ថិភាព។',
      'Qorong‘i chuqur/yo‘laklarni yetarli yoriting, chet belgisini qo‘ying va kaska bog‘ichini taqing.',
    ],
  ],

  // =========================================================================
  // 8. forklift (지게차)
  // =========================================================================
  [
    '지게차 작업구역과 보행자 통로 물리적 분리, 작업반경 출입 통제 및 유도자 배치',
    [
      'Physically separate forklift zones from walkways, block entry in work radius, and assign a spotter.',
      'Tách biệt vật lý khu vực xe nâng với lối đi bộ, cấm vào bán kính hoạt động và bố trí người dẫn đường.',
      '物理隔离叉车作业区与人行通道，管控作业半径出入并配备专职引导员。',
      'แยกเขตรถโฟล์คลิฟท์ออกจากทางเดินเท้าอย่างชัดเจน กั้นเขตห้ามเข้าและจัดผู้ให้สัญญาณ',
      'បែងចែកតំបន់រថយន្តលើកទំនិញពីផ្លូវថ្មើរជើង ហាមចូលរង្វង់ការងារ និងមានអ្នកផ្តល់សញ្ញា។',
      'Yuk ko‘targich zonasini piyodalar yo‘lidan ajrating, ish radiusini yoping va yo‘naltiruvchi qo‘ying.',
    ],
  ],
  [
    '지게차 포크 위 근로자 탑승·작업 및 상승된 포크·화물 하부 출입 절대 금지',
    [
      'Never ride or work on forklift forks and never enter under raised forks or loads.',
      'Tuyệt đối không đứng/làm việc trên càng xe nâng và cấm đi vào dưới càng hoặc hàng đang nâng.',
      '严禁人员站立在叉车货叉上作业，严禁进入升起的货叉及货物下方。',
      'ห้ามยืนทำงานบนงารถโฟล์คลิฟท์ และห้ามเข้าใต้งาหรือสินค้าที่ยกสูงอยู่โดยเด็ดขาด',
      'ហាមជិះ ឬធ្វើការលើជើងលើក និងហាមចូលក្រោមជើងលើក ឬទំនិញដែលកំពុងលើកខ្ពស់។',
      'Yuk ko‘targich vilkasiga chiqib ishlamang va ko‘tarilgan vilka yoki yuk ostiga aslo kirmang.',
    ],
  ],
  [
    '운전자 좌석 안전띠 필수 착용, 제한속도 준수 및 후진 경보음·후방감지기 정상 작동 확인',
    [
      'Always wear the driver seatbelt, obey speed limits, and verify reverse alarms & rear sensors daily.',
      'Tài xế luôn thắt dây an toàn, tuân thủ tốc độ giới hạn và kiểm tra còi lùi, cảm biến lùi hoạt động tốt.',
      '驾驶员全程系好安全带、严守限速，并确认倒车警报及后方感应器正常。',
      'คนขับต้องคาดเข็มขัดนิรภัย จำกัดความเร็ว และตรวจเสียงเตือนถอยหลังกับเซ็นเซอร์หลังให้พร้อมใช้',
      'អ្នកបើកត្រូវពាក់ខ្សែក្រវាត់ គោរពល្បឿនកំណត់ និងពិនិត្យសំឡេងរោទិ៍ និងសេនស័រថយក្រោយ។',
      'Haydovchi kamar taqsin, tezlikka rioya qilsin hamda orqa signal va datchiklarni tekshirsin.',
    ],
  ],
  [
    '적재 화물 편하중·과적 방지, 시야 가림 시 후진 주행 또는 유도자 신호에 따라 서행',
    [
      'Prevent uneven/overloading; drive in reverse or creep under spotter signals when forward view is blocked.',
      'Tránh lệch tải/quá tải; khi hàng che khuất tầm nhìn phải chạy lùi hoặc đi chậm theo tín hiệu người dẫn đường.',
      '严防偏载超载，视线受阻时必须倒车行驶或在引导员指挥下低速慢行。',
      'ป้องกันการบรรทุกเอียง/เกินพิกัด หากสินค้าบังสายตาให้ขับถอยหลังหรือขับช้าตามสัญญาณผู้ควบคุม',
      'ការពារការផ្ទុកផ្អៀង ឬលើសទម្ងន់ បើបាំងភ្នែកត្រូវបើកថយក្រោយ ឬបើកយឺតតាមសញ្ញាអ្នកដឹកនាំ។',
      'Yukni qiyshiq/ortiqcha yuklamang; oldi ko‘rinmasa orqaga yuring yoki yo‘naltiruvchi signaliga amal qiling.',
    ],
  ],

  // =========================================================================
  // 9. crane (크레인·양중)
  // =========================================================================
  [
    '인양 전 와이어로프·섬유로프·슬링벨트·샤클 손상·파단 위험 및 정격하중·안전계수 점검',
    [
      'Inspect wire/fiber ropes, sling belts, and shackles for wear/damage and verify rated load & safety factor before lifting.',
      'Kiểm tra hư hỏng/đứt gãy của cáp thép, dây vải, dây cẩu, ma ní và tải trọng định mức trước khi cẩu.',
      '吊装前检查钢丝绳、纤维绳、吊装带、卸扣的磨损断股风险及额定载荷与安全系数。',
      'ตรวจสภาพสลิง เชือกใยสังเคราะห์ สลิงผ้า และสะเก็นว่าชำรุดหรือไม่ พร้อมตรวจพิกัดน้ำหนักก่อนยก',
      'ពិនិត្យខ្សែកាប ខ្សែក្រណាត់ ខ្សែស្ទូច និងក្រវិលរកការខូចខាត ព្រមទាំងពិនិត្យទម្ងន់កំណត់មុនស្ទូច។',
      'Ko‘tarishdan oldin tros, tolali arqon, strop va shakl yeyilishini hamda me’yoriy yukini tekshiring.',
    ],
  ],
  [
    '인양물 하부 출입금지 구역 설정, 신호수 배치 및 운전자·신호수 간 표준 신호체계 통일',
    [
      'Set a no-entry zone under lifted loads, assign a signaler, and unify hand/radio signals with the operator.',
      'Lập khu vực cấm vào dưới vật cẩu, bố trí người ra tín hiệu và thống nhất tín hiệu chuẩn với tài xế cẩu.',
      '吊物下方设置禁入隔离区，配备专职信号工并与起重机司机统一标准指挥信号。',
      'กั้นเขตห้ามเข้าใต้ของที่ยก จัดผู้ให้สัญญาณ และใช้สัญญาณมาตรฐานเดียวกันกับคนขับเครน',
      'ដាក់តំបន់ហាមចូលក្រោមសម្ភារៈស្ទូច មានអ្នកផ្តល់សញ្ញា និងប្រើសញ្ញាស្តង់ដារជាមួយអ្នកបើកក្រេន។',
      'Ko‘tarilgan yuk ostini yoping, signalchi tayinlang va kran haydovchisi bilan yagona signaldan foydalaning.',
    ],
  ],
  [
    '훅 해지장치(이탈방지) 정상 작동 확인 및 중량물 2점 이상 균형 줄걸이·모서리 보호대 설치',
    [
      'Verify hook safety latch operation, rig heavy loads balanced at 2+ points, and install edge guards.',
      'Kiểm tra chốt khóa an toàn móc cẩu (chống tuột), móc cân bằng từ 2 điểm trở lên và lắp đệm bảo vệ góc cạnh.',
      '确认吊钩防脱装置（海绵/舌片）正常有效，重物采用2点以上平衡吊挂并加装护角。',
      'ตรวจสลักกันหลุดที่ตะขอเครนให้ใช้งานได้ เกี่ยวสลิงสมดุลอย่างน้อย 2 จุด และใส่แผ่นรองกันบาดมุม',
      'ពិនិត្យគន្លឹះការពាររបូតទំពក់ស្ទូច ចងសម្ភារៈធ្ងន់ឲ្យស្មើចាប់ពី 2ចំណុចឡើង និងដាក់ទ្រនាប់ការពារជ្រុង។',
      'Ilmoq qulfi (chiqib ketishdan himoya) sozligini tekshiring, yukni kamida 2 nuqtadan teng bog‘lang va qirra himoyasini qo‘ying.',
    ],
  ],
  [
    '인양 중 급정지·급선회 금지 및 인양물 손으로 직접 잡기 금지(보조 유도 로프 사용)',
    [
      'Avoid sudden stops or swings during lifting; never guide loads by hand (use tag lines instead).',
      'Cấm dừng đột ngột/quay gắt khi đang cẩu và tuyệt đối không dùng tay giữ trực tiếp vật cẩu (dùng dây dẫn hướng).',
      '吊装中严禁急停急转，严禁徒手扶稳吊物（必须使用辅助牵引绳）。',
      'ห้ามหยุดหรือหมุนเครนกะทันหันขณะยก และห้ามใช้มือจับของที่ยกโดยตรง (ให้ใช้เชือกประคองแทน)',
      'ហាមឈប់ ឬបង្វិលភ្លាមៗពេលកំពុងស្ទូច និងហាមប្រើដៃទប់ផ្ទាល់ (ត្រូវប្រើខ្សែទាញជំនួយ)។',
      'Ko‘tarishda keskin to‘xtash/burilishni taqiqlang va yukni qo‘l bilan ushlamang (yo‘naltiruvchi arqon ishlating).',
    ],
  ],

  // =========================================================================
  // 10. cargo_vehicle (화물차·트레일러)
  // =========================================================================
  [
    '화물차·트레일러 운행·상하차 구역과 보행자 통로 물리적 분리 및 우회전·후진 사각지대 출입 통제',
    [
      'Physically separate truck/trailer lanes from walkways and block right-turn/reversing blind-spot entry.',
      'Tách biệt rõ đường xe tải/xe đầu kéo với lối đi bộ; cấm vào vùng điểm mù khi lùi và rẽ phải.',
      '物理隔离货车/挂车行驶装卸区与人行通道，严禁人员进入倒车及右转盲区。',
      'แยกทางเดินรถบรรทุก/รถพ่วงออกจากทางเดินเท้าอย่างชัดเจน และห้ามเข้าจุดอับสายตาขณะถอยหรือเลี้ยวขวา',
      'បែងចែកផ្លូវឡានដឹកទំនិញ/រ៉ឺម៉កពីផ្លូវថ្មើរជើង និងហាមចូលតំបន់មើលមិនឃើញពេលថយ ឬបត់ស្តាំ។',
      'Yuk mashinasi/treyler yo‘lini piyodalar yo‘lidan ajrating va o‘ngga burilish/orqaga yurish ko‘rinmas zonasini yoping.',
    ],
  ],
  [
    '후진·우회전·교차 구간 전담 유도자(신호수) 배치 및 운전자·유도자 간 표준 신호체계 통일',
    [
      'Assign a dedicated spotter for reversing, right turns, and intersections with unified hand signals.',
      'Bố trí người dẫn đường chuyên trách khi lùi/rẽ phải/giao lộ và thống nhất tín hiệu với tài xế.',
      '倒车、右转及交叉路口必须配备专职指挥员，并与驾驶员统一指挥信号。',
      'จัดผู้ให้สัญญาณเฉพาะจุดขณะถอยหลัง เลี้ยวขวา และทางแยก พร้อมใช้สัญญาณมาตรฐานเดียวกัน',
      'ចាត់តាំងអ្នកផ្តល់សញ្ញាជំនាញពេលថយក្រោយ បត់ស្តាំ និងផ្លូវប្រសព្វ ដោយប្រើសញ្ញាស្តង់ដារតែមួយ។',
      'Orqaga yurish, o‘ngga burilish va chorrahalarda maxsus yo‘naltiruvchi tayinlang va yagona signaldan foydalaning.',
    ],
  ],
  [
    '후방카메라·후진 경보장치·사각지대 반사경·제동장치 일일 점검 및 구내 제한속도 서행 준수',
    [
      'Check backup cameras, reverse alarms, blind-spot mirrors, and brakes daily; obey site speed limits.',
      'Kiểm tra hàng ngày camera lùi, còi lùi, gương điểm mù, phanh và tuân thủ tốc độ quy định trong bãi.',
      '每日检查倒车影像、倒车警报、盲区镜及制动装置，严格遵守厂区限速慢行。',
      'ตรวจกล้องถอยหลัง สัญญาณเสียงถอย กระจกจุดอับ และระบบเบรกทุกวัน พร้อมขับช้าตามกำหนด',
      'ពិនិត្យកាមេរ៉ាថយ សំឡេងរោទិ៍ថយ កញ្ចក់មើលចំណុចងងឹត និងហ្វ្រាំងប្រចាំថ្ងៃ ព្រមទាំងបើកបរយឺតៗ។',
      'Orqa kamera, signal, ko‘rinmas zona oynasi va tormozni har kuni tekshiring; tezlikni oshirmang.',
    ],
  ],
  [
    '정차·적재함 작업 시 시동 정지·주차브레이크 체결·바퀴 고임목 설치 및 적재 화물 결속 상태 확인',
    [
      'Turn engine OFF, set parking brake, place wheel chocks, and verify cargo lashing before bed/unloading work.',
      'Khi dừng/làm việc trên thùng xe phải tắt máy, kéo phanh tay, chèn bánh xe và kiểm tra dây chằng hàng.',
      '停车及货厢作业时必须熄火、拉紧手刹、垫好止轮木并确认货物捆扎牢固。',
      'เมื่อจอดหรือทำงานบนกระบะต้องดับเครื่อง ดึงเบรกมือ วางหมอนหนุนล้อ และตรวจการรัดสินค้าให้แน่น',
      'ពេលឈប់ ឬធ្វើការលើទ្រុងឡាន ត្រូវពន្លត់ម៉ាស៊ីន ទាញហ្វ្រាំងដៃ ដាក់កំណល់កង់ និងពិនិត្យការចងទំនិញ។',
      'To‘xtash va kuzov ishlarida dvigatelni o‘chiring, qo‘l tormozini torting, tirgak va yuk bog‘ichini tekshiring.',
    ],
  ],

  // =========================================================================
  // 11. excavator (굴착기)
  // =========================================================================
  [
    '굴착기 작업계획서 작성 및 선회·작업반경 내 근로자 출입 통제·전담 유도자 배치',
    [
      'Prepare an excavator work plan, block entry inside the swing/work radius, and assign a dedicated spotter.',
      'Lập kế hoạch làm việc máy xúc, cấm người vào bán kính quay và bố trí người cảnh giới chuyên trách.',
      '编制挖掘机作业方案，严禁人员进入回转作业半径并配备专职指挥员。',
      'จัดทำแผนงานรถขุด ห้ามคนเข้าในรัศมีสวิง และจัดผู้ให้สัญญาณเฝ้าระวังเฉพาะจุด',
      'រៀបចំផែនការការងារអេស្កាវ៉ាទ័រ ហាមចូលក្នុងរង្វង់បង្វិល និងមានអ្នកផ្តល់សញ្ញាប្រចាំការ។',
      'Ekskavator ish rejasini tuzing, aylanish radiusiga kirishni taqiqlang va maxsus yo‘naltiruvchi qo‘ying.',
    ],
  ],
  [
    '굴착기 퀵커플러 안전핀 체결 확인 및 버킷·붐대 용도 외 사용(자재 인양·근로자 탑승) 금지',
    [
      'Verify quick-coupler safety pin lock; never use the bucket/boom for unauthorized lifting or worker riding.',
      'Kiểm tra khóa chốt an toàn khớp nối nhanh; cấm dùng gầu/cần để cẩu vật liệu sai mục đích hoặc chở người.',
      '确认快换接头安全销锁止牢固，严禁使用铲斗/大臂违规吊物或载人。',
      'ตรวจการล็อกสลักนิรภัยข้อต่อเร็ว ห้ามใช้บุ้งกี๋/บูมยกของผิดประเภทหรือให้คนโดยสาร',
      'ពិនិត្យការចាក់សោម្ជុលសុវត្ថិភាពឧបករណ៍ភ្ជាប់រហ័ស ហាមប្រើប៉ែលលើកសម្ភារៈខុសគោលដៅ ឬដឹកមនុស្ស។',
      'Tez ulagich xavfsizlik shtiftini tekshiring; kovsh/strelani yuk ko‘tarish yoki odam tashishga ishlatmang.',
    ],
  ],
  [
    '후방카메라·후진 경보장치·회전 경고등 정상 작동 확인 및 사각지대 보행·휴식 절대 금지',
    [
      'Verify rear camera, backup alarm, and rotating beacon daily; never walk or rest in blind spots.',
      'Kiểm tra camera lùi, còi lùi, đèn quay cảnh báo hoạt động tốt; cấm đi lại hoặc nghỉ ngơi ở điểm mù.',
      '确认倒车影像、倒车警报及警示灯正常，严禁在盲区行走或休息。',
      'ตรวจกล้องหลัง เสียงเตือนถอย และไฟหมุนเตือนให้พร้อมใช้ ห้ามเดินหรือพักผ่อนในจุดอับสายตา',
      'ពិនិត្យកាមេរ៉ាថយ សំឡេងរោទិ៍ និងភ្លើងវិលព្រមាន ហើយហាមដើរ ឬសម្រាកក្នុងតំបន់មើលមិនឃើញ។',
      'Orqa kamera, signal va chiroqni tekshiring; ko‘rinmas zonada yurish va dam olishni taqiqlang.',
    ],
  ],
  [
    '경사지·연약지반 전도 방지 지반 보강 및 주정차 시 버킷 지면 안착·시동 정지·안전레버 잠금',
    [
      'Reinforce soft/sloped ground against tipping; lower bucket to ground, shut engine OFF, and lock safety lever when parked.',
      'Gia cố nền yếu/dốc chống lật; khi đỗ phải hạ gầu xuống đất, tắt máy và khóa cần an toàn.',
      '加固坡地及软弱地基防倾覆；停机时必须铲斗落地、熄火并锁定安全操作杆。',
      'เสริมความแข็งแรงพื้นลาด/ดินอ่อนกันพลิกคว่ำ เมื่อจอดต้องวางบุ้งกี๋ลงพื้น ดับเครื่อง และล็อกคันโยกนิรภัย',
      'ពង្រឹងដីជម្រាល/ដីទន់ការពារក្រឡាប់ ពេលចតត្រូវទម្លាក់ប៉ែលដល់ដី ពន្លត់ម៉ាស៊ីន និងចាក់សោដងសុវត្ថិភាព។',
      'Nishab/yumshoq yerni mustahkamlang; to‘xtaganda kovshni yerga tushiring, dvigatelni o‘chirib xavfsizlik richagini qulflang.',
    ],
  ],

  // =========================================================================
  // 12. construction_machinery (일반 건설기계)
  // =========================================================================
  [
    '차량계 건설기계 작업계획서 작성 및 작업반경 내 근로자 출입 통제·전담 유도자 배치',
    [
      'Prepare a construction machinery work plan, block entry inside the work radius, and assign a spotter.',
      'Lập kế hoạch vận hành máy thi công, cấm người vào bán kính hoạt động và bố trí người cảnh giới.',
      '编制施工机械作业计划，严禁人员进入作业半径并配备专职指挥员。',
      'จัดทำแผนงานเครื่องจักรกลก่อสร้าง ห้ามคนเข้าในรัศมีทำงาน และจัดผู้ให้สัญญาณเฉพาะจุด',
      'រៀបចំផែនការការងារគ្រឿងចក្រសំណង់ ហាមចូលក្នុងរង្វង់ការងារ និងមានអ្នកផ្តល់សញ្ញាប្រចាំការ។',
      'Qurilish texnikasi ish rejasini tuzing, ish radiusiga kirishni taqiqlang va yo‘naltiruvchi qo‘ying.',
    ],
  ],
  [
    '후진 경보장치·후방카메라·제동장치 정상 작동 확인 및 장비 사각지대 보행·휴식 절대 금지',
    [
      'Verify reverse alarms, rear cameras, and brakes daily; never walk or rest in machinery blind spots.',
      'Kiểm tra còi lùi, camera lùi, phanh hoạt động tốt và cấm đi lại hoặc nghỉ ngơi ở điểm mù của máy.',
      '每日检查倒车警报、倒车影像及制动系统，严禁在机械盲区行走或休息。',
      'ตรวจเสียงเตือนถอย กล้องหลัง และระบบเบรกทุกวัน ห้ามเดินหรือพักผ่อนในจุดอับสายตาของเครื่องจักร',
      'ពិនិត្យសំឡេងរោទិ៍ថយ កាមេរ៉ា និងហ្វ្រាំងប្រចាំថ្ងៃ ហើយហាមដើរ ឬសម្រាកក្នុងតំបន់មើលមិនឃើញ។',
      'Orqa signal, kamera va tormozni tekshiring; texnika ko‘rinmas zonasida yurish va dam olishni taqiqlang.',
    ],
  ],
  [
    '경사지·연약지반 전도 방지 지반 보강·아웃트리거 전개 및 장비 주용도 외 사용 금지',
    [
      'Reinforce soft/sloped ground, deploy outriggers, and never use machinery outside its intended purpose.',
      'Gia cố nền dốc/yếu chống lật, mở chân chống (outrigger) và cấm dùng máy sai mục đích chính.',
      '加固软弱/坡地地基、展开支腿防倾覆，严禁将机械用于主用途以外作业。',
      'เสริมความแข็งแรงพื้นดิน กางขาค้ำยันกันพลิกคว่ำ และห้ามใช้เครื่องจักรผิดวัตถุประสงค์หลัก',
      'ពង្រឹងដីជម្រាល/ដីទន់ ពង្រីកជើងទ្រការពារក្រឡាប់ និងហាមប្រើគ្រឿងចក្រខុសគោលដៅ។',
      'Yumshoq/nishab yerni mustahkamlang, tayanchlarni oching va texnikani boshqa maqsadda ishlatmang.',
    ],
  ],
  [
    '운전자 이탈·주정차 시 원동기 정지·주차브레이크 체결 및 바퀴 고임목 설치 철저',
    [
      'Stop engine, engage parking brake, and place wheel chocks whenever parking or leaving the operator seat.',
      'Khi rời ghế lái hoặc đỗ máy phải tắt động cơ, kéo phanh đỗ và đặt chèn bánh xe đầy đủ.',
      '离机或停放时必须熄火、拉紧驻车制动并垫好止轮木。',
      'เมื่อจอดหรือลงจากที่นั่งคนขับต้องดับเครื่อง ดึงเบรกจอด และวางหมอนหนุนล้อทุกครั้ง',
      'ពេលចត ឬចុះពីកៅអីបើកបរ ត្រូវពន្លត់ម៉ាស៊ីន ទាញហ្វ្រាំងចត និងដាក់កំណល់កង់ឲ្យបានត្រឹមត្រូវ។',
      'To‘xtaganda yoki o‘rindiqdan tushganda dvigatelni o‘chiring, qo‘l tormozini torting va tirgak qo‘ying.',
    ],
  ],

  // =========================================================================
  // 13. press (프레스·절곡·전단기)
  // =========================================================================
  [
    '광전자식·양수조작식 방호장치 상시 정상 작동 유지 및 임의 해제·우회 엄격 금지',
    [
      'Keep light-curtain and two-hand safety devices active at all times; never disable or bypass them.',
      'Duy trì thiết bị bảo vệ quang điện/hai tay luôn hoạt động bình thường; cấm tháo bỏ hoặc vô hiệu hóa.',
      '确保光电式及双手操作安全装置全程有效，严禁擅自解除或短接。',
      'ดูแลม่านแสงนิรภัยและสวิตช์กดสองมือให้ทำงานเสมอ ห้ามปลดหรือบายพาสโดยเด็ดขาด',
      'រក្សាឧបករណ៍ការពារពន្លឺ និងបញ្ជាដៃពីរឲ្យដំណើរការជានិច្ច ហាមបិទ ឬផ្តាច់ចោល។',
      'Fotoelektr va ikki qo‘lli himoya qurilmalarini doim ishchi holatda tuting; aslo o‘chirmang.',
    ],
  ],
  [
    '금형 점검·청소·교체 시 주전원 차단(LOTO) 후 안전블록(Safety Block) 반드시 삽입',
    [
      'Shut OFF main power (LOTO) and always insert a Safety Block before inspecting, cleaning, or changing dies.',
      'Ngắt nguồn điện chính (LOTO) và luôn chèn khối an toàn (Safety Block) khi kiểm tra, vệ sinh, thay khuôn.',
      '检修、清扫或更换模具时必须切断主电源(LOTO)并插入安全垫块(Safety Block)。',
      'ตัดไฟหลัก (LOTO) และใส่แท่งนิรภัย (Safety Block) ทุกครั้งก่อนตรวจ ทำความสะอาด หรือเปลี่ยนแม่พิมพ์',
      'ផ្តាច់ភ្លើងមេ (LOTO) និងដាក់ដុំសុវត្ថិភាព (Safety Block) ជានិច្ចមុនពិនិត្យ សម្អាត ឬប្តូរពុម្ព។',
      'Qolipni tekshirish, tozalash yoki almashtirishda elektrni o‘chiring (LOTO) va Safety Block qo‘ying.',
    ],
  ],
  [
    '금형 내부 이물질 제거 시 맨손 진입 절대 금지 및 전용 긴 집게·에어건 사용',
    [
      'Never reach inside dies with bare hands; use long tongs or air guns to clear scrap/debris.',
      'Tuyệt đối không thò tay trần vào trong khuôn; dùng kẹp dài chuyên dụng hoặc súng xì hơi để lấy phế liệu.',
      '清除模具内异物严禁徒手伸入，必须使用专用长钳或风枪。',
      'ห้ามยื่นมือเปล่าเข้าในแม่พิมพ์เด็ดขาด ให้ใช้คีมด้ามยาวหรือปืนลมเฉพาะทางเขี่ยเศษออก',
      'ហាមលូកដៃទទេចូលក្នុងពុម្ពជាដាច់ខាត ត្រូវប្រើដង្កៀបវែង ឬកាំភ្លើងខ្យល់ជំនាញ។',
      'Qolip ichidan chiqindi olishda aslo yalang qo‘l tiqmang; uzun qisqich yoki havo to‘pponchasidan foydalaning.',
    ],
  ],
  [
    '풋스위치(발판) 오조작 방지 견고한 덮개 설치 및 양수조작 모드 우선 적용',
    [
      'Install a sturdy guard cover over foot pedals to prevent accidental press and prioritize two-hand mode.',
      'Lắp nắp che chắc chắn cho bàn đạp chân để tránh đạp nhầm và ưu tiên chế độ vận hành hai tay.',
      '脚踏开关加装坚固防误踩护罩，优先采用双手操作模式。',
      'ติดตั้งฝาครอบกันเหยียบพลาดที่สวิตช์เท้า และเลือกใช้โหมดกดสองมือเป็นหลัก',
      'ដាក់គម្របរឹងមាំលើឈ្នាន់ជើងការពារជាន់ច្រឡំ និងផ្តល់អាទិភាពដល់ការបញ្ជាដៃពីរ។',
      'Oyoq pedalini tasodifiy bosishdan himoya qopqog‘i bilan yoping va ikki qo‘lli rejimni ustun qo‘ying.',
    ],
  ],

  // =========================================================================
  // 14. conveyor_rotary (컨베이어·회전체)
  // =========================================================================
  [
    '정비·청소·이물질 제거·점검 전 반드시 설비 운전 정지 및 주전원 차단·LOTO 잠금 부착',
    [
      'Stop the machine, shut OFF main power, and apply LOTO locks before maintenance, cleaning, or unjamming.',
      'Dừng máy, ngắt nguồn điện chính và khóa LOTO trước khi bảo dưỡng, vệ sinh, gỡ kẹt hoặc kiểm tra.',
      '检修、清扫、除异物及点检前必须停机并切断主电源、执行LOTO上锁挂牌。',
      'หยุดเครื่อง ตัดไฟหลัก และล็อกกุญแจ LOTO ทุกครั้งก่อนซ่อมบำรุง ทำความสะอาด หรือเอาของติดออก',
      'ត្រូវបញ្ឈប់ម៉ាស៊ីន ផ្តាច់ភ្លើងមេ និងចាក់សោ LOTO មុនជួសជុល សម្អាត ឬដោះសម្ភារៈជាប់។',
      'Ta’mirlash, tozalash va tekshiruvdan oldin uskunani to‘xtating, elektrni o‘chiring va LOTO qulfini osing.',
    ],
  ],
  [
    '회전축·벨트·물림점 덮개·울 및 덮개 개방 시 자동정지 연동장치(인터록) 정상 유지',
    [
      'Keep covers/enclosures and open-cover auto-stop interlocks working on all rotating shafts, belts, and nip points.',
      'Duy trì nắp che/rào chắn và công tắc liên động tự dừng khi mở nắp tại trục quay, dây đai, điểm kẹp.',
      '保持旋转轴、皮带及咬合点防护罩/围栏及开盖自动停机联锁装置完好有效。',
      'ดูแลฝาครอบและสวิตช์อินเตอร์ล็อกหยุดอัตโนมัติเมื่อเปิดฝาที่เพลาหมุน สายพาน และจุดหนีบให้พร้อมเสมอ',
      'រក្សាគម្របការពារ និងប្រព័ន្ធឈប់ស្វ័យប្រវត្តិពេលបើកគម្របលើដងវិល ខ្សែពាន និងចំណុចកៀប។',
      'Aylanuvchi val, kamar va qisilish joylarida qopqoq hamda ochilganda to‘xtatuvchi blokirovkani soz tuting.',
    ],
  ],
  [
    '비상정지 스위치(풀코드 등) 위치·작동 확인 및 설비 가동 중 신체 접근·손 진입 엄금',
    [
      'Check E-stop/pull-cord locations & function daily; never put hands or body near running machinery.',
      'Kiểm tra vị trí, hoạt động của nút dừng khẩn cấp/dây kéo; cấm tiếp cận hay đưa tay vào khi máy đang chạy.',
      '确认急停开关（拉绳等）位置及功能正常，严禁设备运转中靠近或伸手进入。',
      'ตรวจตำแหน่งและการทำงานของสวิตช์หยุดฉุกเฉิน/สายดึง และห้ามนำมือหรือร่างกายเข้าใกล้ขณะเครื่องเดิน',
      'ពិនិត្យទីតាំង និងដំណើរការប៊ូតុងបញ្ឈប់បន្ទាន់ និងហាមដាក់ដៃ ឬខ្លួនជិតពេលម៉ាស៊ីនកំពុងដើរ។',
      'Favqulodda to‘xtatish tugmasi/trosini tekshiring; mashina ishlayotganda qo‘l yoki tana yaqinlashtirmang.',
    ],
  ],
  [
    '회전체 말림 위험 면장갑·느슨한 작업복 착용 금지 및 전용 수공구 사용 철저',
    [
      'Do not wear cotton gloves or loose clothing near rotating parts; always use dedicated hand tools.',
      'Cấm đeo găng tay vải, mặc quần áo rộng dễ bị cuốn vào bộ phận quay và luôn dùng dụng cụ chuyên dụng.',
      '严禁佩戴易卷入旋转体的线手套及宽松工作服，严格使用专用手工工具。',
      'ห้ามสวมถุงมือผ้าหรือเสื้อหลวมที่เสี่ยงถูกดึงเข้าจุดหมุน และใช้เครื่องมือเฉพาะทางทุกครั้ง',
      'ហាមពាក់ស្រោមដៃក្រណាត់ ឬអាវរលុងជិតផ្នែកវិល ហើយត្រូវប្រើឧបករណ៍ដៃជំនាញជានិច្ច។',
      'Aylanuvchi qismlar yonida ip qo‘lqop va keng kiyim kiymang; faqat maxsus qo‘l asboblaridan foydalaning.',
    ],
  ],

  // =========================================================================
  // 15. excavation_shoring (굴착·가시설·거푸집)
  // =========================================================================
  [
    '굴착 깊이 1.5m 이상 시 지질에 맞는 굴착면 기울기 준수 또는 흙막이 지보공 우선 설치',
    [
      'For excavations ≥1.5m deep, maintain proper slope angle for the soil or install shoring first.',
      'Khi đào sâu ≥1,5m phải tạo độ dốc phù hợp địa chất hoặc lắp hệ chống sạt lở đất trước.',
      '开挖深度1.5m及以上时，必须按土质保持安全放坡或优先架设挡土支护。',
      'เมื่อขุดลึกตั้งแต่ 1.5m ขึ้นไป ต้องทำลาดเอียงตามสภาพดินหรือติดตั้งค้ำยันกันดินพังก่อนเสมอ',
      'ពេលជីកជម្រៅ ≥1.5m ត្រូវរក្សាជម្រាលសុវត្ថិភាពតាមប្រភេទដី ឬដំឡើងទម្រទប់ដីជាមុន។',
      '1,5m va undan chuqur qazishda tuproqqa mos qiyalik qiling yoki avval tayanch qalqon o‘rnating.',
    ],
  ],
  [
    '작업 시작 전 및 우천·해빙 후 굴착면 균열·용수·지반 이완 상태 관리감독자 사전 점검',
    [
      'Have a supervisor inspect slopes for cracks, groundwater, or loose soil before work and after rain/thaw.',
      'Quản lý kiểm tra trước vết nứt, nước ngầm, đất sụt lở tại vách đào trước khi làm và sau mưa/tan băng.',
      '开工前及雨后、解冻后，由主管预先检查边坡裂缝、渗水及土体松动情况。',
      'ให้หัวหน้างานตรวจรอยร้าว น้ำซึม และดินหลวมที่ผนังบ่อขุดก่อนเริ่มงานและหลังฝนตก/ดินละลาย',
      'អ្នកគ្រប់គ្រងត្រូវពិនិត្យស្នាមប្រេះ ទឹកជ្រាប និងដីរលុងមុនចាប់ផ្តើមការងារ និងក្រោយភ្លៀង។',
      'Ishdan oldin va yomg‘ir/erishdan so‘ng rahbar devordagi yoriq, suv sizishi va bo‘sh tuproqni tekshirsin.',
    ],
  ],
  [
    '굴착면 상부 가장자리 토사·장비·중량물 적재 금지 및 가시설 부재 임의 해체 엄금',
    [
      'Never stack soil, equipment, or heavy loads near trench edges, and never remove shoring members arbitrarily.',
      'Cấm chất đất, máy móc, vật nặng sát mép hố đào và tuyệt đối không tự ý tháo thanh chống tạm.',
      '严禁在基坑上沿堆放土方、设备或重物，严禁擅自拆除临时支护构件。',
      'ห้ามกองดิน เครื่องจักร หรือของหนักใกล้ขอบบ่อขุด และห้ามถอดชิ้นส่วนค้ำยันเองโดยพลการ',
      'ហាមគរដី គ្រឿងចក្រ ឬវត្ថុធ្ងន់ជិតមាត់រណ្តៅ និងហាមដោះគ្រឿងទម្របណ្តោះអាសន្នតាមចិត្ត។',
      'Chuqur chetiga tuproq, texnika va og‘ir yuk qo‘ymang; tayanch qismlarini o‘zboshimchalik bilan yechmang.',
    ],
  ],
  [
    '거푸집·동바리 조립도 준수·수평연결재 고정 및 콘크리트 타설 시 편심하중 방지',
    [
      'Follow formwork/shoring assembly drawings, fix horizontal braces, and prevent eccentric loads during pouring.',
      'Tuân thủ bản vẽ lắp cốp pha/cây chống, cố định thanh giằng ngang và tránh đổ bê tông lệch tải.',
      '严格按模板及支撑搭设图施工，固定水平拉杆，浇筑混凝土时严防偏心荷载。',
      'ปฏิบัติตามแบบประกอบแบบหล่อ/ค้ำยัน ยึดคานค้ำแนวนอน และป้องกันน้ำหนักเอียงขณะเทคอนกรีต',
      'អនុវត្តតាមប្លង់ដំឡើងពុម្ព/ជន្ទល់ ភ្ជាប់ដែកទប់ផ្តេក និងការពារទម្ងន់ផ្អៀងពេលចាក់បេតុង។',
      'Qolip/tayanch chizmasiga rioya qiling, gorizontal bog‘ichlarni mahkamlang va beton quyishda qiyshiq yukdan saqlaning.',
    ],
  ],

  // =========================================================================
  // 16. confined_space (밀폐공간)
  // =========================================================================
  [
    '밀폐공간(탱크·맨홀·정화조·양생장) 출입 전 지정 측정자가 산소(18~23.5%)·유해가스 농도 측정',
    [
      'Have a designated tester measure O2 (18-23.5%) and toxic gases before entering tanks, manholes, or curing spaces.',
      'Người đo được chỉ định phải đo nồng độ oxy (18~23,5%) và khí độc trước khi vào bồn, hố ga, khu dưỡng hộ.',
      '进入密闭空间（储罐、窨井、化粪池、养护区）前由专人测量氧气(18~23.5%)及有害气体浓度。',
      'ให้ผู้ตรวจที่กำหนดวัดค่าออกซิเจน (18-23.5%) และก๊าซพิษก่อนเข้าถัง บ่อพัก หรือเขตบ่มคอนกรีตทุกครั้ง',
      'អ្នកវាស់កំណត់ត្រូវវាស់អុកស៊ីសែន (18-23.5%) និងឧស្ម័នពុលមុនចូលធុង អណ្តូងលូ ឬកន្លែងបិទជិត។',
      'Yopiq joyga (bak, quduq) kirishdan oldin mas’ul xodim O2 (18-23,5%) va zaharli gazlarni o‘lchasin.',
    ],
  ],
  [
    '작업 전·작업 중 강제 급·배기 환기장치 지속 가동 및 적정공기 유지 상태 실시간 모니터링',
    [
      'Run forced supply/exhaust ventilation continuously before & during work and monitor safe air in real time.',
      'Vận hành liên tục quạt cấp/hút gió cưỡng bức trước và trong khi làm, giám sát chất lượng không khí liên tục.',
      '作业前及作业中持续开启强制送排风设备，实时监测合格空气状态。',
      'เปิดพัดลมดูด-เป่าอากาศต่อเนื่องก่อนและระหว่างทำงาน พร้อมเฝ้าติดตามคุณภาพอากาศตลอดเวลา',
      'បើកកង្ហារបញ្ចូល-បញ្ចេញខ្យល់ជាប់ជានិច្ចមុន និងពេលធ្វើការ ព្រមទាំងតាមដានខ្យល់ជាប្រចាំ។',
      'Ishdan oldin va davomida majburiy shamollatishni uzluksiz ishlating hamda havoni real vaqtda nazorat qiling.',
    ],
  ],
  [
    '유해가스 잔류·환기 곤란 시 공기호흡기·송기마스크 필수 착용(방독마스크 대체 금지)',
    [
      'Wear SCBA or supplied-air respirators if toxic gas remains or ventilation is limited (never use cartridge masks).',
      'Đeo bình khí thở/mặt nạ cấp khí khi còn khí độc hoặc khó thông gió (cấm dùng mặt nạ lọc bụi/phòng độc thay thế).',
      '残留有害气体或通风困难时必须佩戴空气呼吸器/送气面罩（严禁用防毒面具替代）。',
      'สวมเครื่องช่วยหายใจแบบถังอากาศหรือหน้ากากส่งอากาศเมื่อมีก๊าซตกค้าง (ห้ามใช้หน้ากากกรองแทน)',
      'ពាក់ម៉ាសផ្គត់ផ្គង់ខ្យល់ ឬធុងអុកស៊ីសែនពេលមានឧស្ម័នពុល (ហាមប្រើម៉ាសចម្រោះជំនួស)។',
      'Zaharli gaz qolsa yoki shamollatish qiyin bo‘lsa havo apparati/niqobini taqing (filtrli niqob taqiqlanadi).',
    ],
  ],
  [
    '외부 감시인 상시 배치, 출입 인원 점검 및 이상 발생 시 보호구 없이 단독 구조 진입 엄금',
    [
      'Station an outside watchperson, track headcount, and never enter alone without breathing gear to rescue.',
      'Bố trí người canh bên ngoài, kiểm đếm người ra vào và cấm tự ý vào cứu hộ khi không có thiết bị thở.',
      '外部专人全程监护并清点出入人数，遇险时严禁无呼吸防护独自施救。',
      'จัดผู้เฝ้าระวังภายนอก เช็กจำนวนคนเข้าออก และห้ามเข้าไปช่วยคนเดียวโดยไม่มีชุดช่วยหายใจเด็ดขาด',
      'មានអ្នកឃ្លាំមើលខាងក្រៅ រាប់ចំនួនអ្នកចេញចូល និងហាមចូលជួយដោយគ្មានឧបករណ៍ដកដង្ហើមជាដាច់ខាត។',
      'Tashqarida kuzatuvchi qo‘ying, kiruvchilarni sanang va nafas himoyasisiz qutqarishga yolg‘iz kirmang.',
    ],
  ],

  // =========================================================================
  // 17. electrical (전기·감전)
  // =========================================================================
  [
    '전기설비 점검·보수 전 전원 차단, 개폐기 잠금장치(LOTO)·통전금지 표지판 및 검전기 무전압 확인',
    [
      'Cut power, lock out switches (LOTO) with warning tags, and verify zero voltage with a tester before electrical work.',
      'Ngắt nguồn điện, khóa cầu dao (LOTO), treo biển cấm đóng điện và dùng bút thử điện kiểm tra không còn điện.',
      '电气检修前切断电源、对开关执行LOTO上锁并悬挂禁止合闸标牌，用验电器确认无电。',
      'ตัดไฟ ล็อกสวิตช์ (LOTO) ติดป้ายห้ามสับไฟ และใช้เครื่องตรวจไฟยืนยันว่าไม่มีแรงดันก่อนทำงาน',
      'ផ្តាច់ភ្លើង ចាក់សោឌីសង់ទ័រ (LOTO) ព្យួរស្លាកហាមបើកភ្លើង និងវាស់បញ្ជាក់ថាគ្មានចរន្តភ្លើង។',
      'Elektr ishlaridan oldin tokni o‘chiring, LOTO qulfini osing va indikator bilan kuchlanish yo‘qligini tekshiring.',
    ],
  ],
  [
    '충전부 근접 작업 시 절연용 방호구 설치 및 해당 전압 정격 절연장갑·절연화·절연모 착용',
    [
      'Install insulating barriers near live parts and wear voltage-rated insulating gloves, boots, and helmet.',
      'Lắp tấm chắn cách điện khi làm gần phần mang điện; mang găng tay, ủng, mũ cách điện đúng cấp điện áp.',
      '临近带电体作业须装设绝缘遮蔽罩，并佩戴相应电压等级的绝缘手套、绝缘鞋及安全帽。',
      'ติดตั้งแผ่นฉนวนป้องกันใกล้จุดมีไฟ และสวมถุงมือ รองเท้า หมวกฉนวนตามระดับแรงดันไฟฟ้า',
      'ដាក់របាំងអ៊ីសូឡង់ជិតផ្នែកមានភ្លើង ហើយពាក់ស្រោមដៃ ស្បែកជើង និងមួកអ៊ីសូឡង់តាមកម្រិតវ៉ុល។',
      'Tokli qismlar yonida izolyatsiya to‘sig‘ini o‘rnating hamda mos kuchlanishli qo‘lqop, etik va kaska kiying.',
    ],
  ],
  [
    '단락접지기구 설치로 잔류전하 방전 및 유자격자 외 고압 충전부 접근한계거리 엄수',
    [
      'Install short-circuit grounding to discharge residual charge and keep unqualified workers outside high-voltage clearance.',
      'Lắp dây tiếp địa ngắn mạch để xả điện tích dư và giữ khoảng cách an toàn với phần cao áp cho người không có chuyên môn.',
      '装设短路接地线释放残余电荷，非持证人员严守高压带电体安全距离。',
      'ต่อสายดินลัดวงจรเพื่อคายประจุตกค้าง และห้ามผู้ไม่มีคุณสมบัติเข้าใกล้ระยะอันตรายไฟฟ้าแรงสูง',
      'ដំឡើងខ្សែដីបញ្ចេញចរន្តសេសសល់ និងរក្សាចម្ងាយសុវត្ថិភាពពីចរន្តតង់ស្យុងខ្ពស់សម្រាប់អ្នកគ្មានជំនាញ។',
      'Qoldiq zaryadni chiqarish uchun yerga ulang va malakasiz xodimlarni yuqori kuchlanishdan uzoq tuting.',
    ],
  ],
  [
    '젖은 손·습윤 장소 전기기계기구 취급 금지 및 누전차단기·접지 상태 작업 전 점검',
    [
      'Never handle electrical tools with wet hands or in damp areas; check GFCI/ELB and grounding before work.',
      'Cấm chạm thiết bị điện khi tay ướt hoặc nơi ẩm ướt; kiểm tra aptomat chống giật (ELB) và tiếp địa trước khi làm.',
      '严禁湿手或在潮湿场所操作电气工具，作业前检查漏电保护器与接地状态。',
      'ห้ามจับเครื่องมือไฟฟ้าด้วยมือเปียกหรือในที่ชื้นแฉะ และตรวจเบรกเกอร์กันดูด (ELB) กับสายดินก่อนทำงาน',
      'ហាមកាន់ឧបករណ៍អគ្គិសនីដោយដៃសើម ឬកន្លែងសើម និងពិនិត្យឌីសង់ទ័រការពារឆក់ និងខ្សែដីមុនធ្វើការ។',
      'Nam qo‘l yoki zax joyda elektr asbob ishlatmang; ishdan oldin ELB avtomati va yerga ulanishni tekshiring.',
    ],
  ],

  // =========================================================================
  // Built-in Seed Cases (CON-001 ~ SVC-003) exact 1:1 entries
  // =========================================================================
  [
    '비계 이동 시 작업자는 반드시 하부로 내려온 후 이동하고 작업 전 4개 바퀴 브레이크를 완전 고정',
    [
      'Climb down completely before moving scaffold; lock all 4 wheel brakes before work.',
      'Phải xuống khỏi giàn giáo trước khi di chuyển và khóa chặt cả 4 phanh bánh xe.',
      '移动脚手架前作业人员必须全部下架，作业前锁死全部4个轮刹。',
      'ลงจากนั่งร้านก่อนเคลื่อนย้ายทุกครั้ง และล็อกเบรกล้อทั้ง 4 ล้อให้แน่นก่อนทำงาน',
      'ត្រូវចុះពីរន្ទាជាមុនសិនមុននឹងរំកិល ហើយចាក់សោហ្វ្រាំងកង់ទាំង ៤ មុនធ្វើការ។',
      'Havozani siljitishdan oldin albatta pastga tushing va ishdan oldin 4 g‘ildirak tormozini qulflang.',
    ],
  ],
  [
    '작업발판 4면 상·중간 안전난간(높이 90~120cm) 및 발끝막이판(10cm 이상) 상시 설치 유지',
    [
      'Keep guardrails (90-120cm) and toe-boards (≥10cm) installed on all 4 sides.',
      'Luôn lắp đầy đủ lan can an toàn 4 phía (90~120cm) và tấm chắn chân (≥10cm).',
      '作业平台四面全程保持安装安全护栏(90~120cm)及踢脚板(10cm以上)。',
      'ติดตั้งราวกันตกทั้ง 4 ด้าน (90-120cm) และแผ่นกันของตก (≥10cm) ให้ครบถ้วนเสมอ',
      'ត្រូវដំឡើងបង្កាន់ដៃសុវត្ថិភាពទាំង 4 ជ្រុង (90-120cm) និងក្តារទប់ជើង (≥10cm) ជានិច្ច។',
      '4 tomonda xavfsizlik to‘siqlari (90-120sm) va oyoq taxtalarini (≥10sm) to‘liq o‘rnating.',
    ],
  ],
  [
    '비계 높이 2m 이상 또는 편심 하중 발생 구간은 아웃트리거(지지대) 전면 전개 후 수평 확인',
    [
      'Deploy outriggers firmly on level ground for scaffolds ≥2m or eccentric loads.',
      'Mở rộng chân chống lật (outrigger) cố định chắc chắn khi giàn cao từ 2m trở lên.',
      '脚手架高度2m及以上或偏心荷载区必须展开防倾倒支撑架并确认水平。',
      'กางขาค้ำยันกันล้ม (Outrigger) ให้แนบพื้นเสมอกันเมื่อสูงตั้งแต่ 2m ขึ้นไป',
      'ត្រូវពង្រីកជើងទ្រការពារដួលឲ្យជាប់នឹងដីសម្រាប់រន្ទាខ្ពស់ចាប់ពី 2m ឡើង។',
      '2m dan baland havozalarda ag‘darilishga qarshi tayanchlarni yerga mahkamlab tekisligini tekshiring.',
    ],
  ],
  [
    '고소작업 시 안전모 턱끈 결속 및 안전대 부착설비 체결 상태 2인 1조 상호 점검 실시',
    [
      'Fasten helmet chinstrap and harness hook; cross-check in 2-person teams before ascending.',
      'Cài quai mũ bảo hộ và móc dây an toàn; kiểm tra chéo theo nhóm 2 người.',
      '高空作业系紧安全帽下颌带与安全带，落实2人1组互检。',
      'รัดสายรัดคางหมวกนิรภัยและเกี่ยวเข็มขัดนิรภัย ตรวจเช็กคู่กัน 2 คน',
      'ពាក់មួកសុវត្ថិភាពរឹតខ្សែចង្កា និងខ្សែក្រវាត់សុវត្ថិភាពដោយពិនិត្យគ្នា 2នាក់។',
      'Kaska bog‘ichini taqing, himoya kamarini ulang va 2 kishi o‘zaro tekshiring.',
    ],
  ],
  [
    '깊이 1.5m 이상 굴착 시 지질별 적정 기울기 확보 또는 조립식 간이흙막이(트렌치박스 등) 선설치',
    [
      'Install shoring/trench boxes or keep safe slope angle for excavations ≥1.5m deep.',
      'Hố đào sâu từ 1,5m trở lên phải lắp khung chống sạt lở hoặc tạo độ dốc an toàn.',
      '开挖深度1.5m以上必须先装挡土支护或按规范放坡。',
      'ขุดลึกเกิน 1.5m ต้องติดตั้งค้ำยันกันดินพังหรือทำลาดเอียงตามมาตรฐานก่อนลง',
      'រណ្តៅជម្រៅលើស 1.5m ត្រូវដំឡើងទម្រទប់ដី ឬជីកជម្រាលសុវត្ថិភាពជាមុន។',
      '1,5m dan chuqur qazishda tayanch qalqon o‘rnating yoki xavfsiz qiyalik qiling.',
    ],
  ],
  [
    '굴착면 상단으로부터 굴착 깊이 이상 이격하여 토사·자재 적치 및 중장비 접근 통제',
    [
      'Keep excavated soil, materials, and heavy equipment well away from trench edges.',
      'Để đất đào, vật liệu và máy móc cách xa mép hố đào theo khoảng cách an toàn.',
      '弃土、材料及重型机械必须远离坑边安全距离堆放与停靠。',
      'กองดิน วัสดุ และเครื่องจักรหนักให้ห่างจากขอบบ่อขุดในระยะปลอดภัย',
      'ត្រូវទុកដីជីក សម្ភារៈ និងគ្រឿងចក្រឲ្យឆ្ងាយពីមាត់រណ្តៅជីក។',
      'Qazilgan tuproq, material va og‘ir texnikani chuqur chetidan uzoqroqda saqlang.',
    ],
  ],
  [
    '우천·해빙기·진동 작업 직후 관리감독자가 굴착면 균열·부석·용수 여부를 반드시 선점검',
    [
      'Inspect slopes for cracks, loose soil, or groundwater right after rain, thaw, or vibration.',
      'Sau mưa hoặc rung chấn, quản lý phải kiểm tra vết nứt, rò nước trước khi làm.',
      '雨后、解冻期或振动作业后，主管必须先排查边坡裂缝、松土与渗水。',
      'หลังฝนตกหรือมีแรงสั่นสะเทือน ต้องตรวจรอยแตกและน้ำซึมที่ผนังดินก่อนเสมอ',
      'ក្រោយភ្លៀង ត្រូវពិនិត្យស្នាមប្រេះ និងទឹកជ្រាបលើជញ្ជាំងដីមុនចូលធ្វើការ។',
      'Yomg‘ir va tebranishdan so‘ng devorlardagi yoriq va suv sizishini tekshiring.',
    ],
  ],
  [
    '굴착부 내 상시 대피용 사다리(작업반경 15m 이내) 설치 및 상부 감시자 배치 후 진입',
    [
      'Place escape ladders inside trenches (within 15m) and assign a dedicated top spotter.',
      'Đặt thang thoát hiểm trong hố đào (trong phạm vi 15m) và bố trí người cảnh giới phía trên.',
      '基坑内15m以内设置逃生爬梯并安排坑上专职监护人员。',
      'ติดตั้งบันไดหนีภัยในบ่อขุด (ภายใน 15m) และจัดผู้เฝ้าระวังด้านบนตลอดเวลา',
      'ដាក់ជណ្តើរគេចខ្លួនក្នុងរណ្តៅ (ក្នុងចម្ងាយ 15m) និងមានអ្នកឃ្លាំមើលនៅខាងលើ។',
      'Chuqur ichiga (15m ichida) chiqish narvoni qo‘ying va tepada kuzatuvchi tayinlang.',
    ],
  ],
  [
    '지붕 진입 전 모든 채광창·슬레이트 구간에 견고한 덮개 또는 전용 추락방지망(철망) 선설치',
    [
      'Install sturdy covers or dedicated safety nets over all skylights/slate before roof entry.',
      'Lắp nắp che chắc chắn hoặc lưới chống rơi trên tất cả tấm lấy sáng trước khi lên mái.',
      '上屋面前须在所有采光窗上方铺设坚固盖板或专用防坠网。',
      'ติดตั้งฝาครอบแข็งแรงหรือตาข่ายกันตกคลุมแผ่นโปร่งแสงทุกจุดก่อนขึ้นหลังคา',
      'ត្រូវដាក់គម្របរឹងមាំ ឬសំណាញ់ការពារធ្លាក់លើដំបូលពន្លឺទាំងអស់ជាមុន។',
      'Tomga chiqishdan oldin barcha yorug‘lik oynalariga mustahkam qopqoq yoki to‘r o‘rnating.',
    ],
  ],
  [
    '지붕 이동 구간에는 폭 30cm 이상의 견고한 작업발판을 설치하고 발판 위로만 보행',
    [
      'Lay non-slip walkways at least 30cm wide and walk strictly on the boards.',
      'Lắp ván đi chống trượt rộng tối thiểu 30cm và chỉ di chuyển trên ván.',
      '屋面通行路径铺设宽度30cm以上防滑走道板，严禁板外行走。',
      'วางแผ่นทางเดินกันลื่นกว้างอย่างน้อย 30cm และเดินบนแผ่นทางเดินเท่านั้น',
      'ត្រូវក្រាលក្តារដើរទទឹងយ៉ាងតិច 30cm ហើយដើរតែលើក្តារប៉ុណ្ណោះ។',
      'Kamida 30cm kenglikdagi sirpanmaydigan yurish taxtalarini qo‘ying va faqat ulardan yuring.',
    ],
  ],
  [
    '지붕 하부 추락방호망 설치를 원칙으로 하며, 설치 곤란 시 수평 구명줄 설치 후 안전대 상시 체결',
    [
      'Install under-roof fall nets or horizontal lifelines and stay clipped in at all times.',
      'Lắp lưới chống rơi dưới mái hoặc dây cứu sinh ngang và móc dây an toàn liên tục.',
      '屋面下方张挂安全平网，或架设水平生命绳全程系挂安全带。',
      'ขึงตาข่ายกันตกใต้หลังคา หรือติดตั้งเชือกนิรภัยแนวนอนและเกี่ยวเข็มขัดตลอดเวลา',
      'ដាក់សំណាញ់ការពារក្រោមដំបូល ឬខ្សែជួយជីវិត និងពាក់ខ្សែក្រវាត់សុវត្ថិភាពជានិច្ច។',
      'Tom ostiga himoya to‘ri yoki gorizontal arqon torting va kamarni doim ulang.',
    ],
  ],
  [
    '지붕 가장자리 및 경사 구간에는 안전난간 또는 추락경고 표지를 설치하고 2인 1조 작업 실시',
    [
      'Place edge guardrails or warning markers and always work in 2-person teams.',
      'Lắp lan can mép mái, biển cảnh báo và làm việc theo nhóm 2 người.',
      '屋面临边设置护栏或警示标识，严格执行2人1组作业。',
      'ติดตั้งราวกันตกขอบหลังคาและทำงานเป็นคู่ 2 คนเสมอ',
      'ដាក់បង្កាន់ដៃគែមដំបូល និងធ្វើការជាគូ 2នាក់ជានិច្ច។',
      'Tom chetiga to‘siq qo‘ying va ishni albatta 2 kishi bo‘lib bajaring.',
    ],
  ],
  [
    '가능한 갈탄·숯탄 사용을 배제하고 전기 열풍기 등 일산화탄소 미발생 양생 공법으로 대체',
    [
      'Replace charcoal heaters with electric heaters whenever possible to prevent CO gas.',
      'Thay thế bếp than bằng máy sưởi điện để tránh phát sinh khí độc CO.',
      '尽量以电热风机替代炭炉养护，从源头杜绝一氧化碳产生。',
      'หลีกเลี่ยงเตาถ่านและเปลี่ยนเป็นเครื่องเป่าลมร้อนไฟฟ้าเพื่อป้องกันก๊าซ CO',
      'ជៀសវាងការប្រើធ្យូងដុត ហើយប្តូរទៅម៉ាស៊ីនកំដៅអគ្គិសនីដើម្បីការពារឧស្ម័ន CO។',
      'Is gazi (CO) chiqmasligi uchun ko‘mir pechi o‘rniga elektr isitkichdan foydalaning.',
    ],
  ],
  [
    '밀폐공간 출입 전·중 반드시 복합가스측정기로 산소 및 CO·H2S 농도를 측정·기록',
    [
      'Measure and record O2 (18-23.5%), CO, and H2S levels before and during entry.',
      'Đo nồng độ oxy (18~23,5%) và khí CO/H2S trước và trong khi vào không gian kín.',
      '进出前后必须使用复合气体检测仪测量并记录氧气及CO/H2S浓度。',
      'ตรวจวัดและบันทึกค่าออกซิเจน (18-23.5%) และก๊าซ CO/H2S ก่อนและระหว่างเข้าทำงาน',
      'វាស់កម្រិតអុកស៊ីសែន (18-23.5%) និង CO/H2S មុន និងពេលកំពុងចូល។',
      'Kirishdan oldin va ish vaqtida kislorod (18-23,5%) va CO/H2S miqdorini o‘lchang.',
    ],
  ],
  [
    '출입 전 충분한 강제 환기를 실시하고 적정공기 미확보 시 송기마스크 착용 후 2인 1조 투입',
    [
      'Continuously ventilate with blowers; wear supplied-air respirators in 2-person teams if air is unsafe.',
      'Thông gió cưỡng bức liên tục; đeo mặt nạ cấp khí và vào 2 người nếu không khí chưa đạt chuẩn.',
      '持续机械强制通风，空气未达标时佩戴送风式呼吸器2人1组作业。',
      'เปิดพัดลมระบายอากาศตลอดเวลา และสวมหน้ากากส่งอากาศเข้าเป็นคู่ 2 คนหากอากาศยังไม่ปลอดภัย',
      'បើកកង្ហារបញ្ចេញខ្យល់ជានិច្ច និងពាក់ម៉ាសផ្គត់ផ្គង់ខ្យល់ 2នាក់បើខ្យល់មិនទាន់សុវត្ថិភាព។',
      'Majburiy shamollatishni yoqing; havo xavfsiz bo‘lmasa havo beruvchi niqob bilan 2 kishi kiring.',
    ],
  ],
  [
    '밀폐공간 입구 출입금지 표지 부착, 외부 감시자 상시 배치 및 무전기·구조장비 비치',
    [
      'Post no-entry signs and station an outside spotter with radio & rescue gear.',
      'Gắn biển cấm vào, bố trí người cảnh giới bên ngoài cùng bộ đàm và thiết bị cứu hộ.',
      '入口悬挂禁止入内标识，外部专人监护并备齐对讲机与救援装备。',
      'ติดป้ายห้ามเข้า จัดผู้เฝ้าระวังด้านนอกพร้อมวิทยุสื่อสารและอุปกรณ์กู้ภัย',
      'ដាក់ស្លាកហាមចូល មានអ្នកឃ្លាំមើលខាងក្រៅ វិទ្យុទាក់ទង និងឧបករណ៍សង្គ្រោះ។',
      'Kirish joyiga taqiq belgisini iling, tashqarida kuzatuvchi va qutqaruv jihozini tayyorlang.',
    ],
  ],
  [
    '청소·점검·수리·이물질 제거 시 반드시 주전원 차단 후 개인 자물쇠 잠금(LOTO) 및 표지판 부착',
    [
      'Shut OFF main power and apply personal Lock & Tag (LOTO) before cleaning, inspection, or repair.',
      'Ngắt nguồn điện chính, khóa cá nhân (LOTO) và treo biển báo trước khi vệ sinh, sửa chữa.',
      '清扫、检修、除异物前必须切断主电源并执行个人上锁挂牌(LOTO)。',
      'ตัดไฟหลัก ล็อกกุญแจส่วนตัว (LOTO) และติดป้ายเตือนก่อนทำความสะอาดหรือซ่อมบำรุง',
      'ផ្តាច់ភ្លើងមេ ចាក់សោផ្ទាល់ខ្លួន (LOTO) និងព្យួរស្លាកព្រមានមុនសម្អាត ឬជួសជុល។',
      'Tozalash va ta’mirlashdan oldin asosiy elektrni o‘chiring hamda shaxsiy qulf (LOTO) osing.',
    ],
  ],
  [
    '컨베이어 풀리·롤러 물림점 전체에 완전 밀폐형 방호덮개 설치 및 개방 시 즉시 정지 인터록 적용',
    [
      'Keep full guards with safety interlocks over all pulley and roller pinch points.',
      'Lắp nắp che kín có công tắc liên động tại mọi điểm kẹp của puly và con lăn.',
      '皮带轮与滚筒咬合点全面安装密闭防护罩及开盖即停联锁装置。',
      'ติดตั้งฝาครอบนิรภัยพร้อมสวิตช์อินเตอร์ล็อกปิดจุดหนีบของลูกกลิ้งและพูลเลย์ทั้งหมด',
      'ដំឡើងគម្របការពារជិត និងប្រព័ន្ធឈប់ស្វ័យប្រវត្តិលើចំណុចកៀបទាំងអស់។',
      'Barcha rolik va shkiv qisilish nuqtalariga blokirovkali himoya qopqog‘i o‘rnating.',
    ],
  ],
  [
    '컨베이어 전 구간에 작업자가 어느 위치에서도 당길 수 있는 비상정지 풀코드 스위치 설치·점검',
    [
      'Install and test emergency pull-cord stop switches along the entire conveyor.',
      'Lắp đặt và kiểm tra dây kéo dừng khẩn cấp dọc theo toàn bộ băng tải.',
      '输送机全线配备并定期点检拉绳式急停开关。',
      'ติดตั้งและทดสอบสายดึงหยุดฉุกเฉินตลอดแนวสายพานลำเลียง',
      'ដំឡើង និងពិនិត្យខ្សែទាញបញ្ឈប់បន្ទាន់តាមបណ្តោយខ្សែពានទាំងមូល។',
      'Konveyer bo‘ylab favqulodda to‘xtatish troslarini o‘rnating va sinab turing.',
    ],
  ],
  [
    '회전체 작업 시 소매 밀착 착용 및 면장갑 착용 금지, 설비 가동 중 청소 절대 금지 교육 철저',
    [
      'Avoid loose sleeves and cotton gloves near rotating parts; never clean while running.',
      'Không mặc áo rộng hay đeo găng tay vải gần bộ phận quay; cấm vệ sinh khi máy đang chạy.',
      '严禁戴线手套或穿宽松袖口靠近旋转部位，严禁运转中清扫。',
      'ห้ามสวมถุงมือผ้าหรือเสื้อหลวมใกล้จุดหมุน และห้ามทำความสะอาดขณะเครื่องทำงาน',
      'ហាមពាក់ស្រោមដៃក្រណាត់ ឬអាវរលុងជិតផ្នែកវិល និងហាមសម្អាតពេលម៉ាស៊ីនកំពុងដើរ។',
      'Aylanuvchi qismlar yonida keng yeng va ip qo‘lqop kiymang; ishlab turganda tozalamang.',
    ],
  ],
  [
    '사업장 내 보행자 전용 통로(방호울·바닥 도색)를 명확히 분리하고 지게차 구역 보행 출입 금지',
    [
      'Physically separate pedestrian lanes and prohibit walking inside forklift zones.',
      'Phân tách rõ lối đi bộ bằng rào chắn/vạch sơn; cấm đi vào khu vực xe nâng hoạt động.',
      '用护栏或划线明确区分人行通道，严禁行人进入叉车作业区。',
      'แยกทางเดินเท้ากับทางรถโฟล์คลิฟท์ให้ชัดเจน ห้ามคนเดินเข้าเขตทำงานของรถ',
      'បែងចែកផ្លូវថ្មើរជើងឲ្យច្បាស់ និងហាមដើរចូលតំបន់រថយន្តលើកទំនិញធ្វើការ។',
      'Piyodalar yo‘lagini aniq ajrating va yuk ko‘targich hududiga kirishni taqiqlang.',
    ],
  ],
  [
    '지게차 전·후방 접근경고등(블루스팟/레드존), 후진 경보음, 후방카메라·감지기 설치 및 매일 점검',
    [
      'Inspect BlueSpot/RedZone lights, backup alarms, and rear cameras/sensors daily.',
      'Kiểm tra hàng ngày đèn BlueSpot/RedZone, còi lùi và camera/cảm biến lùi.',
      '每日点检蓝光/红区警示灯、倒车蜂鸣器及倒车影像感应器。',
      'ตรวจไฟเตือน BlueSpot/RedZone เสียงเตือนถอยหลัง และกล้องมองหลังทุกวัน',
      'ពិនិត្យភ្លើងព្រមាន BlueSpot/RedZone សំឡេងរោទិ៍ថយ និងកាមេរ៉ាជារៀងរាល់ថ្ងៃ។',
      'BlueSpot/RedZone chiroqlari, orqa signal va kamerani har kuni tekshiring.',
    ],
  ],
  [
    '시야 확보 곤란 구간 및 교차로에서는 반드시 일단정지·경적 울림, 필요 시 전담 신호수 배치',
    [
      'Make a full stop and sound the horn at intersections; assign a spotter in blind spots.',
      'Dừng hẳn và bấm còi tại ngã tư; bố trí người dẫn đường ở khu vực khuất tầm nhìn.',
      '交叉路口必须一停二鸣笛三通过，视线受阻时安排专职引导员。',
      'หยุดรถและบีบแตรทุกทางแยก และจัดคนให้สัญญาณในจุดอับสายตา',
      'ឈប់ និងស៊ីផ្លេនៅផ្លូវប្រសព្វ ព្រមទាំងមានអ្នកផ្តល់សញ្ញានៅកន្លែងងងឹតភ្នែក។',
      'Chorrahada to‘liq to‘xtab signal bering; ko‘rinmaydigan joyda yo‘l ko‘rsatuvchi qo‘ying.',
    ],
  ],
  [
    '지게차 운행 시 좌석 안전띠 상시 착용, 공장 내 제한속도 준수 및 포크 지상 15~20cm 유지 주행',
    [
      'Wear seatbelts at all times, obey speed limits, and keep forks 15-20cm off the floor.',
      'Luôn thắt dây an toàn, tuân thủ tốc độ giới hạn và giữ càng nâng cách đất 15~20cm.',
      '驾驶全程系好安全带、严守限速，行驶时货叉保持离地15~20cm。',
      'คาดเข็มขัดนิรภัยทุกครั้ง จำกัดความเร็ว และยกงาสูงจากพื้น 15-20cm ขณะขับ',
      'ពាក់ខ្សែក្រវាត់សុវត្ថិភាព គោរពល្បឿនកំណត់ និងរក្សាជើងលើកខ្ពស់ពីដី 15-20cm។',
      'Xavfsizlik kamarini taqing, tezlikka rioya qiling va vilkani yerdan 15-20cm baland tuting.',
    ],
  ],
  [
    '고소작업대 탑승 중 어떠한 경우에도 난간을 밟고 올라서거나 발판·사다리를 추가 적치 금지',
    [
      'Never climb onto guardrails or place ladders/boxes inside the aerial lift basket.',
      'Tuyệt đối không giẫm lên lan can hoặc đặt thêm thang, bục lên sàn xe nâng người.',
      '高空作业车内严禁踩踏护栏或在平台内垫放梯子、垫块作业。',
      'ห้ามเหยียบราวกันตกหรือวางบันไดเสริมบนกระเช้ารถกระเช้าไฟฟ้าโดยเด็ดขาด',
      'ហាមជាន់លើបង្កាន់ដៃ ឬដាក់ជណ្តើរបន្ថែមលើកម្រាលរថយន្តលើកមនុស្សជាដាច់ខាត។',
      'Hech qachon platforma to‘sig‘iga chiqmang va ichiga narvon yoki quti qo‘ymang.',
    ],
  ],
  [
    '탑승 즉시 작업대 내부 전용 부착고리에 안전대(안전블록)를 체결하고 안전모 턱끈 결속',
    [
      'Attach safety harness to the dedicated basket anchor and fasten helmet chinstrap immediately.',
      'Móc dây an toàn vào điểm neo trong giỏ và cài chặt quai mũ bảo hộ ngay khi lên.',
      '登车即刻将安全带系挂在平台专用挂点，并系紧安全帽下颌带。',
      'เกี่ยวเข็มขัดนิรภัยเข้ากับจุดยึดภายในกระเช้าและรัดสายรัดคางหมวกนิรภัยทันที',
      'ភ្ជាប់ខ្សែក្រវាត់សុវត្ថិភាពទៅកងក្នុងកន្ត្រក និងរឹតខ្សែមួកសុវត្ថិភាពភ្លាម។',
      'Kamar ilgagini savat ichidagi maxsus halqaga ulang va kaska bog‘ichini mahkamlang.',
    ],
  ],
  [
    '과상승방지봉(리미트 스위치), 비상하강장치, 경사경보장치 작동 상태를 작업 전 매일 점검',
    [
      'Inspect anti-entrapment limit bars, emergency lowering, and tilt alarms daily before work.',
      'Kiểm tra hàng ngày thanh chống kẹp trần, van hạ khẩn cấp và còi báo nghiêng.',
      '每日点检防过升挤压装置、紧急下降阀及倾斜报警功能。',
      'ตรวจเช็กอุปกรณ์กันหนีบด้านบน ระบบลดระดับฉุกเฉิน และสัญญาณเตือนเอียงทุกวัน',
      'ពិនិត្យឧបករណ៍ការពារកៀបលើ ប្រព័ន្ធបន្ទាបបន្ទាន់ និងសញ្ញាព្រមានផ្អៀងរាល់ថ្ងៃ។',
      'Haddan ziyod ko‘tarilishdan himoya, favqulodda tushirish va qiyalik signalini har kuni tekshiring.',
    ],
  ],
  [
    '하부 간섭으로 작업대 접근 불가 시 무리하게 작업하지 말고 굴절형(붐형) 고소작업대로 교체 투입',
    [
      'If blocked below, stop work and switch to an articulating boom lift instead of reaching out.',
      'Khi bị vướng phía dưới, không với người mà chuyển sang xe nâng cần gập phù hợp.',
      '下部设备阻碍无法靠近时，严禁探身作业，应更换曲臂式作业车。',
      'หากเข้าไม่ถึงจุดซ่อม ห้ามเอื้อมตัวออกนอกราว ให้เปลี่ยนใช้รถกระเช้าแบบบูมพับ',
      'បើមិនដល់កន្លែងជួសជុល ហាមលូកខ្លួនចេញ ត្រូវប្តូរទៅរថយន្តលើកដៃបត់វិញ។',
      'Pastda to‘siq bo‘lsa, cho‘zilib ishlamang — bukiluvchi strelali ko‘targichga almashtiring.',
    ],
  ],
  [
    '사다리는 원칙적으로 이동 통로로만 사용하며, 불가피한 경작업은 높이 3.5m 이하·2인 1조·아웃트리거 부착 시 제한 허용',
    [
      'Use ladders for access only; light work up to 3.5m is allowed only with outriggers and 2-person support.',
      'Ưu tiên dùng giàn làm việc; nếu bắt buộc dùng thang (≤3,5m) phải có chân chống và 2 người giữ.',
      '梯子原则上仅作通道；确需轻作业须限高3.5m以下、2人1组并加装防倒支腿。',
      'ใช้บันไดเพื่อขึ้นลงเท่านั้น หากจำเป็นต้องทำงานเบา (≤3.5m) ต้องมีขาค้ำและทำงานคู่ 2 คน',
      'ប្រើជណ្តើរសម្រាប់ឡើងចុះប៉ុណ្ណោះ បើចាំបាច់កម្ពស់ ≤3.5m ត្រូវមានជើងទ្រ និង 2នាក់ទប់។',
      'Narvondan faqat o‘tish uchun foydalaning; ≤3,5m yengil ishda 2 kishi va tayanch majburiy.',
    ],
  ],
  [
    'A형 사다리 최상단 발판과 그 하단 1단 발판은 절대 올라서지 않고, 높이 부족 시 이동식 작업대(말비계 등) 사용',
    [
      'Never stand on the top step or the step below it; switch to a work platform if height is insufficient.',
      'Tuyệt đối không đứng lên bậc trên cùng và bậc kế tiếp của thang chữ A; chuyển sang giàn làm việc.',
      '严禁站立在人字梯最顶层及次顶层踏板上，高度不足时改用移动工作台。',
      'ห้ามยืนบนขั้นบนสุดและขั้นรองลงมาของบันไดทรง A ให้เปลี่ยนใช้นั่งร้านแทนหากความสูงไม่พอ',
      'ហាមឈរលើកាំលើបំផុត និងកាំទីពីរពីលើនៃជណ្តើរអក្សរ A ត្រូវប្រើរន្ទាជំនួសបើមិនដល់។',
      'A-shaklli narvonning eng yuqori va undan pastki pog‘onasiga aslo chiqmang; ish platformasidan foydalaning.',
    ],
  ],
  [
    '조명·전기 설비 교체 전 반드시 분전반 차단기 OFF·잠금 및 검전기로 무전압 확인 후 작업',
    [
      'Switch OFF and lock the breaker, then verify zero voltage with a tester before replacing lighting/electrical fixtures.',
      'Ngắt aptomat tại tủ điện, khóa lại và dùng bút thử điện kiểm tra không còn điện trước khi thay đèn.',
      '更换灯具或电气设备前必须断开配电箱断路器、上锁并用验电笔确认无电。',
      'ปิดและล็อกเบรกเกอร์ที่ตู้ไฟ พร้อมใช้ไขควงวัดไฟตรวจว่าไม่มีไฟก่อนเปลี่ยนหลอดไฟทุกครั้ง',
      'ផ្តាច់ឌីសង់ទ័រនៅទូភ្លើង ចាក់សោ និងប្រើឧបករណ៍វាស់ភ្លើងបញ្ជាក់ថាគ្មានចរន្តមុនប្តូរអំពូល។',
      'Chiroq/elektr almashtirishdan oldin avtomatni o‘chiring, qulflang va indikator bilan tok yo‘qligini tekshiring.',
    ],
  ],
  [
    '높이 2m 미만 사다리 작업이라도 반드시 안전모(턱끈 결속)를 착용하고 바닥 미끄럼방지 조치 실시',
    [
      'Even below 2m, always wear a helmet with fastened chinstrap and prevent floor slipping.',
      'Ngay cả dưới 2m vẫn phải đội mũ bảo hộ cài quai và chống trơn trượt sàn trước khi đặt thang.',
      '即使2m以下梯子作业也须系紧安全帽下颌带，并做好地面防滑措施。',
      'แม้ทำงานสูงไม่ถึง 2m ก็ต้องสวมหมวกนิรภัยรัดสายคางและป้องกันพื้นลื่นก่อนตั้งบันได',
      'ទោះកម្ពស់ក្រោម 2m ក៏ត្រូវពាក់មួកសុវត្ថិភាពរឹតខ្សែចង្កា និងការពារកម្រាលរអិល។',
      '2m dan past bo‘lsa ham kaska bog‘ichini taqing va pol sirpanishini oldini oling.',
    ],
  ],
  [
    '압축기·파쇄기 막힘 제거 및 청소 전 반드시 주전원 차단 + LOTO 잠금장치 체결 + 잔압 제거',
    [
      'Shut OFF main power, apply LOTO lock, and release residual hydraulic pressure before clearing jams.',
      'Ngắt nguồn điện chính, khóa LOTO và xả áp suất dư trước khi xử lý kẹt hoặc vệ sinh.',
      '处理卡料或清扫前必须切断主电源、执行LOTO上锁并释放残余压力。',
      'ตัดไฟหลัก ล็อกกุญแจ LOTO และปล่อยแรงดันตกค้างก่อนแก้ไขของติดขัดทุกครั้ง',
      'ផ្តាច់ភ្លើងមេ ចាក់សោ LOTO និងបញ្ចេញសម្ពាធសេសសល់មុនដោះសម្ភារៈជាប់។',
      'Tiqilib qolgan chiqindini olishdan oldin tokni o‘chiring, LOTO qulflang va qoldiq bosimni tushiring.',
    ],
  ],
  [
    '투입구 점검문·덮개 개방 시 유압·구동 전원이 즉시 차단되는 안전인터록 장치 상시 유지',
    [
      'Keep hopper door safety interlocks working at all times; never bypass sensors.',
      'Duy trì công tắc liên động cửa nạp tự ngắt nguồn hoạt động bình thường; cấm vô hiệu hóa cảm biến.',
      '确保投料口检修门安全联锁完好，严禁屏蔽或短接传感器。',
      'ดูแลสวิตช์อินเตอร์ล็อกฝาช่องป้อนให้ตัดไฟทันทีเสมอ ห้ามปิดหรือดัดแปลงเซ็นเซอร์',
      'រក្សាប្រព័ន្ធឈប់ស្វ័យប្រវត្តិទ្វារមាត់ចាក់ឲ្យដំណើរការជានិច្ច ហាមបិទសេនស័រ។',
      'Qopqoq blokirovkasini doim soz holda saqlang; sensorlarni aslo o‘chirmang.',
    ],
  ],
  [
    '투입구 주변 안전난간 및 비상정지장치 설치, 투입구 내부로 신체(손·발) 진입 절대 금지',
    [
      'Install guardrails & E-stops around hoppers; never put hands or feet inside.',
      'Lắp lan can, nút dừng khẩn cấp quanh phễu nạp; tuyệt đối không đưa tay chân vào trong.',
      '投料口周边设护栏与急停按钮，严禁将手脚伸入料斗内部。',
      'ติดตั้งราวกันตกและปุ่มหยุดฉุกเฉิน ห้ามยื่นมือหรือเท้าเข้าในช่องป้อนเด็ดขาด',
      'ដំឡើងបង្កាន់ដៃ និងប៊ូតុងបញ្ឈប់បន្ទាន់ ហាមលូកដៃ ឬជើងចូលក្នុងមាត់ចាក់។',
      'Bunker atrofida to‘siq va favqulodda to‘xtatish tugmasi bo‘lsin; qo‘l-oyoq tiqmang.',
    ],
  ],
  [
    '이물질 제거 시 반드시 외부 안전구역에서 긴 전용 보조도구(갈고리·막대)를 사용하고 2인 1조 작업',
    [
      'Use long dedicated hooks/rods from outside the hazard zone and work in 2-person teams.',
      'Đứng ngoài vùng nguy hiểm dùng móc dài chuyên dụng và làm việc theo nhóm 2 người.',
      '站在外部安全区使用专用长钩处理卡料，并严格2人1组作业。',
      'ใช้ตะขอด้ามยาวจากภายนอกเขตอันตราย และทำงานเป็นคู่ 2 คน',
      'ប្រើទំពក់ដងវែងពីខាងក្រៅតំបន់គ្រោះថ្នាក់ និងធ្វើការជាគូ 2នាក់។',
      'Xavfsiz tashqi hududdan uzun maxsus ilgak bilan va 2 kishi bo‘lib ishlang.',
    ],
  ],
  [
    '화물차 도크 후진 시 차량 뒤편 및 도크 하부 접근 절대 금지, 반드시 측면 안전위치에서 신호수 유도',
    [
      'Never stand behind reversing trucks or under docks; guide from a visible side safety zone.',
      'Cấm đứng sau xe tải đang lùi hoặc dưới gầm dock; dẫn đường từ bên hông dễ thấy.',
      '货车倒车靠台时严禁站在车后及月台下方，引导员须在侧面安全区指挥。',
      'ห้ามยืนหลังรถบรรทุกขณะถอยเข้าชานชาลา ให้ยืนให้สัญญาณจากด้านข้างที่คนขับมองเห็น',
      'ហាមឈរពីក្រោយឡានពេលថយក្រោយ ត្រូវឈរផ្តល់សញ្ញាពីចំហៀងដែលអ្នកបើកមើលឃើញ។',
      'Orqaga yurayotgan yuk mashinasi orqasida turmang; haydovchiga ko‘rinadigan yon tomondan boshqaring.',
    ],
  ],
  [
    '접안 완료 → 시동 정지 → 바퀴 고임목 설치 → 도크레벨러 고정 확인 후에만 하역·지게차 진입 허용',
    [
      'Allow unloading/forklift entry only after full stop, engine OFF, wheel chocks placed, and dock locked.',
      'Chỉ cho bốc xếp/xe nâng vào sau khi xe tải dừng hẳn, tắt máy, chèn bánh và khóa cầu dẫn.',
      '确认停稳、熄火、垫好止轮木并锁定登车桥后，方可允许装卸及叉车进出。',
      'เริ่มขนถ่ายได้เมื่อรถหยุดสนิท ดับเครื่อง วางหมอนหนุนล้อ และล็อกสะพานปรับระดับแล้ว',
      'ចាប់ផ្តើមលើកទំនិញតែពេលឡានឈប់ស្ងៀម ពន្លត់ម៉ាស៊ីន ដាក់កំណល់កង់ និងចាក់សោស្ពាន។',
      'To‘liq to‘xtab, dvigatel o‘chirilgach, tirgak qo‘yilib ko‘prik qulflangach yuklashni boshlang.',
    ],
  ],
  [
    '도크 내 지게차 이동선과 보행·검수 구역을 명확히 구획하고 전 직원 야간 고시인성 형광조끼 착용',
    [
      'Separate forklift paths from checking areas and wear high-visibility vests.',
      'Tách biệt làn xe nâng với khu kiểm hàng và mặc áo phản quang khi làm việc.',
      '明确区分叉车通道与理货区，全员穿戴高可视反光背心。',
      'แยกทางเดินรถโฟล์คลิฟท์ออกจากจุดตรวจสินค้า และสวมเสื้อสะท้อนแสงทุกคน',
      'បែងចែកផ្លូវរថយន្តលើកទំនិញពីកន្លែងពិនិត្យទំនិញ និងពាក់អាវចំណាំងផ្លាត។',
      'Yuk ko‘targich yo‘lini tekshiruv zonasidan ajrating va nur qaytaruvchi nimcha kiying.',
    ],
  ],
  [
    '지게차 상하차 중 화물차 오발진 방지를 위해 운전자 대기실 지정 또는 차키 보관함 운영',
    [
      'Prevent accidental truck departure by collecting keys or designating driver wait areas.',
      'Thu chìa khóa hoặc bố trí phòng chờ tài xế để tránh xe tải tự ý khởi hành.',
      '实行司机候车室或钥匙暂管制度，防止装卸中货车误启动。',
      'เก็บกุญแจรถหรือจัดห้องพักคนขับเพื่อป้องกันรถบรรทุกออกตัวโดยไม่ตั้งใจ',
      'រក្សាសោឡាន ឬកំណត់កន្លែងរង់ចាំសម្រាប់អ្នកបើក ដើម្បីការពារឡានចេញដំណើរដោយចៃដន្យ។',
      'Yuklash paytida mashina yurib ketmasligi uchun kalitni oling yoki haydovchini kutish xonasiga qo‘ying.',
    ],
  ],

  // =========================================================================
  // 18. vehicle_hydraulic_repair (차량·기계 정비·유압 작업)
  // =========================================================================
  [
    '차량·기계 하부 정비·수리 전 반드시 원동기(시동)·주전원 차단, 주차브레이크 체결 및 바퀴 고임목 설치',
    [
      'Shut OFF engine/main power, engage parking brake, and chock wheels before under-vehicle or machinery repair.',
      'Trước khi sửa chữa gầm xe/máy móc, bắt buộc tắt động cơ/ngắt nguồn chính, kéo phanh tay và chèn bánh xe.',
      '车底或机械检修前必须熄火断电、拉紧手刹并垫好车轮止轮木。',
      'ก่อนซ่อมบำรุงใต้รถ/เครื่องจักร ต้องดับเครื่อง ตัดไฟหลัก ดึงเบรกมือ และหนุนหมอนรองล้อทุกครั้ง',
      'មុនជួសជុលក្រោមឡាន ឬម៉ាស៊ីន ត្រូវពន្លត់ម៉ាស៊ីន ផ្តាច់ភ្លើងមេ ទាញហ្វ្រាំងដៃ និងដាក់កំណល់កង់។',
      'Avtomobil/texnika ostini ta’mirlashdan oldin dvigatel va elektrni o‘chiring, qo‘l tormozini torting va g‘ildirak tirgagini qo‘ying.',
    ],
  ],
  [
    '상승된 적재함·붐·암·차량 리프트 하부 작업 시 안전지주·안전블록(안전지지대) 2중 체결 후 진입(제176조·제205조)',
    [
      'Install dual safety props/blocks under raised cargo beds, booms, arms, or vehicle lifts before entering (Art. 176 & 205).',
      'Lắp khóa kép 2 tầng thanh chống/khối an toàn dưới thùng xe, cần cẩu, cầu nâng đang nâng trước khi vào (Điều 176 & 205).',
      '在举升的货箱、臂架或举升机下方作业前须双重安装安全支柱/安全垫块后再进入(第176条·第205条)。',
      'ก่อนเข้าทำงานใต้กระบะยก บูม แขน หรือลิฟต์ยกรถ ต้องติดตั้งขาค้ำ/แท่งนิรภัยล็อก 2 ชั้นให้แน่น (มาตรา 176 และ 205)',
      'មុនចូលធ្វើការក្រោមទ្រុងឡាន ដៃស្ទូច ឬលីហ្វលើកឡាន ត្រូវដាក់ជើងទ្រ/ដុំសុវត្ថិភាព 2 ជាន់ឲ្យជាប់ (មាត្រា 176 និង 205)។',
      'Ko‘tarilgan kuzov, strela yoki ko‘targich ostiga kirishdan oldin 2 qatlamli xavfsizlik tayanchi/blokini mahkamlang (176, 205-modda).',
    ],
  ],
  [
    '유압 실린더·유압 호스·밸브 누유 및 잔압 제거 상태 사전 확인 후 수리·교체 작업 실시',
    [
      'Check hydraulic cylinders, hoses, and valves for leaks and bleed residual pressure before repair or replacement.',
      'Kiểm tra rò rỉ xi-lanh, ống thủy lực, van và xả hết áp suất dư trước khi sửa chữa hoặc thay thế.',
      '维修更换前先检查液压缸、油管与阀门渗漏，并确认彻底释放残余液压。',
      'ตรวจการรั่วซึมของกระบอกไฮดรอลิก สาย และวาล์ว พร้อมระบายแรงดันตกค้างให้หมดก่อนซ่อมหรือเปลี่ยน',
      'ពិនិត្យការលេចធ្លាយស៊ីឡាំង ទុយោ វ៉ាល់អ៊ីដ្រូលីក និងបញ្ចេញសម្ពាធសេសសល់មុនជួសជុល ឬផ្លាស់ប្តូរ។',
      'Ta’mirlash/almashtirishdan oldin gidravlik silindr, shlang va klapanlarda oqish yo‘qligini hamda qoldiq bosim tushirilganini tekshiring.',
    ],
  ],
  [
    '정비·수리 작업지휘자 지정 및 작업 중 오조작 방지 운전석 시동키 분리·‘수리 중 조작금지’ 표지 부착',
    [
      'Assign a repair supervisor, remove the ignition key, and post a "Do Not Operate — Under Repair" tag in the cab.',
      'Chỉ định người chỉ huy sửa chữa, rút chìa khóa khởi động và treo biển "Cấm vận hành — Đang sửa chữa" tại cabin.',
      '指派检修指挥员，拔下驾驶室钥匙并悬挂“检修中禁止操作”警示牌以防误操作。',
      'แต่งตั้งผู้ควบคุมงานซ่อม ถอดกุญแจสตาร์ทออก และติดป้าย "ห้ามเดินเครื่องระหว่างซ่อม" ที่ห้องคนขับ',
      'ចាត់តាំងអ្នកដឹកនាំជួសជុល ដកសោម៉ាស៊ីនចេញ និងបិទផ្លាក "ហាមបញ្ជាកំពុងជួសជុល" នៅកាប៊ីន។',
      'Ta’mirlash rahbarini tayinlang, kalitni chiqarib oling va kabinaga "Ta’mirlanmoqda — boshqarish taqiqlanadi" belgisini osing.',
    ],
  ],

  // =========================================================================
  // Purified Generic KOSHA TEMPLATES (T01~T12, 48 measures) exact 1:1 entries
  // =========================================================================
  [
    '높이 2m 이상 고소작업 시 작업발판·안전난간·추락방호망 우선 설치',
    [
      'For work at height ≥2m, install work platforms, guardrails, and safety nets first.',
      'Khi làm việc trên cao từ 2m trở lên, ưu tiên lắp sàn thao tác, lan can an toàn và lưới chống rơi.',
      '2m及以上高处作业前，优先搭设作业平台、安全护栏及防坠网。',
      'งานที่สูงตั้งแต่ 2m ขึ้นไป ต้องติดตั้งนั่งร้าน ราวกันตก และตาข่ายกันตกเป็นอันดับแรก',
      'សម្រាប់ការងារលើកម្ពស់ចាប់ពី 2m ឡើង ត្រូវដំឡើងក្តារជាន់ បង្កាន់ដៃ និងសំណាញ់ការពារធ្លាក់ជាមុន។',
      '2m va undan baland ishlarda avval ish maydonchasi, to‘siq va himoya to‘rini o‘rnating.',
    ],
  ],
  [
    '안전대 부착설비 확보 및 안전대 고리 체결 상태 작업 전 필수 확인',
    [
      'Secure harness anchor points and verify safety harness hooks are properly clipped before work.',
      'Đảm bảo điểm neo dây an toàn và kiểm tra móc dây an toàn đã cài chắc chắn trước khi làm việc.',
      '确保安全带挂点可靠，作业前必查安全钩系挂状态。',
      'จัดเตรียมจุดยึดเข็มขัดนิรภัยและตรวจสอบการเกี่ยวตะขอเข็มขัดให้แน่นก่อนเริ่มงาน',
      'រៀបចំចំណុចភ្ជាប់ខ្សែក្រវាត់ និងពិនិត្យការភ្ជាប់ទំពក់សុវត្ថិភាពឲ្យជាប់មុនធ្វើការ។',
      'Himoya kamari ulanish nuqtasini tayyorlang va ishdan oldin ilgak mahkamlanganini tekshiring.',
    ],
  ],
  [
    '작업구간 단부·개구부 덮개 고정 및 지정 안전통로 확보 철저',
    [
      'Secure covers over all edges/openings in the work zone and keep designated safe walkways clear.',
      'Cố định chặt nắp che mép sàn/lỗ mở trong khu vực làm việc và duy trì lối đi an toàn quy định.',
      '严密固定作业区临边与孔洞盖板，并确保指定安全通道畅通。',
      'ยึดฝาปิดช่องเปิดและขอบพื้นในเขตทำงานให้แน่น พร้อมจัดทางเดินปลอดภัยตามกำหนด',
      'ភ្ជាប់គម្របរន្ធ និងគែមក្នុងតំបន់ការងារឲ្យជាប់ ព្រមទាំងរក្សាផ្លូវដើរសុវត្ថិភាព។',
      'Ish zonasidagi chet va teshik qopqoqlarini mahkamlang hamda belgilangan xavfsiz yo‘lakni ta’minlang.',
    ],
  ],
  [
    '안전모 턱끈 체결, 미끄럼 방지 안전화 착용 및 2인 1조 안전작업 준수',
    [
      'Fasten helmet chinstrap, wear non-slip safety shoes, and work in 2-person teams.',
      'Cài quai mũ bảo hộ, đi giày bảo hộ chống trượt và tuân thủ làm việc theo nhóm 2 người.',
      '系紧安全帽下颌带，穿防滑安全鞋并严格落实2人1组安全作业。',
      'รัดสายรัดคางหมวกนิรภัย สวมรองเท้านิรภัยกันลื่น และทำงานเป็นคู่ 2 คนอย่างเคร่งครัด',
      'រឹតខ្សែចង្កាមួកសុវត្ថិភាព ពាក់ស្បែកជើងការពាររអិល និងអនុវត្តការងារជាគូ 2នាក់។',
      'Kaska bog‘ichini taqing, sirpanmaydigan poyabzal kiying va 2 kishi bo‘lib ishlang.',
    ],
  ],
  [
    '정비·청소·이물질 제거·에러 확인 전 반드시 설비 운전 정지',
    [
      'Always stop machinery completely before maintenance, cleaning, jam clearing, or fault checks.',
      'Bắt buộc dừng hẳn máy trước khi bảo dưỡng, vệ sinh, lấy dị vật hoặc kiểm tra lỗi.',
      '检修、清扫、除异物及排查故障前必须先彻底停机。',
      'หยุดเครื่องจักรให้สนิททุกครั้งก่อนซ่อมบำรุง ทำความสะอาด เอาสิ่งแปลกปลอมออก หรือตรวจข้อผิดพลาด',
      'ត្រូវបញ្ឈប់ម៉ាស៊ីនទាំងស្រុងជាមុន មុនពេលជួសជុល សម្អាត យកវត្ថុជាប់ ឬពិនិត្យកំហុស។',
      'Ta’mirlash, tozalash, tiqilmani olish yoki xatoni tekshirishdan oldin uskunani albatta to‘xtating.',
    ],
  ],
  [
    '주전원 차단 후 잠금장치(LOTO) 체결 및 작업중 조작금지 표지 부착',
    [
      'Shut OFF main power, apply LOTO locks, and attach a "Do Not Operate" warning tag.',
      'Ngắt nguồn điện chính, khóa LOTO và treo biển "Cấm vận hành khi đang làm việc".',
      '切断主电源后实施LOTO上锁，并悬挂“作业中禁止操作”警示牌。',
      'ตัดสวิตช์ไฟหลัก ล็อกกุญแจ LOTO และติดป้ายห้ามเดินเครื่องระหว่างทำงาน',
      'ផ្តាច់ភ្លើងមេ ចាក់សោ LOTO និងបិទផ្លាកហាមបញ្ជាពេលកំពុងធ្វើការ។',
      'Asosiy tokni o‘chirib LOTO qulfini qo‘ying va "Ish jarayonida yoqmang" belgisini osing.',
    ],
  ],
  [
    '회전체·로봇·차단문 인터록 및 방호덮개 임의 해제 절대 금지',
    [
      'Never disable or bypass interlocks or protective guards on rotating parts, robots, or safety doors.',
      'Tuyệt đối không tự ý tháo hoặc vô hiệu hóa khóa liên động và nắp che bộ phận quay, robot, cửa chắn.',
      '严禁擅自解除旋转体、机器人及安全门的联锁装置与防护罩。',
      'ห้ามปลดหรือปิดระบบอินเตอร์ล็อกและฝาครอบป้องกันของชิ้นส่วนหมุน หุ่นยนต์ และประตูนิรภัยเด็ดขาด',
      'ហាមដោះ ឬបិទប្រព័ន្ធឈប់ស្វ័យប្រវត្តិ និងគម្របការពារលើផ្នែកវិល រ៉ូបូត ឬទ្វារសុវត្ថិភាពដាច់ខាត។',
      'Aylanuvchi qismlar, robot va eshik blokirovkasi hamda himoya qopqog‘ini aslo o‘chirmang.',
    ],
  ],
  [
    '위험점 직접 신체 진입 금지 및 전용 수공구 사용',
    [
      'Never reach into hazard pinch points with bare hands; always use dedicated hand tools.',
      'Cấm đưa cơ thể trực tiếp vào điểm nguy hiểm; phải sử dụng dụng cụ cầm tay chuyên dụng.',
      '严禁身体直接伸入危险部位，必须使用专用手工具作业。',
      'ห้ามยื่นร่างกายเข้าใกล้จุดอันตรายโดยตรง ให้ใช้เครื่องมือช่างเฉพาะงานเท่านั้น',
      'ហាមលូកដៃ ឬខ្លួនចូលចំណុចគ្រោះថ្នាក់ដោយផ្ទាល់ ត្រូវប្រើឧបករណ៍ដៃជំនាញ។',
      'Xavfli nuqtalarga qo‘l yoki tana a’zolarini aslo tiqmang; maxsus qo‘l asbobidan foydalaning.',
    ],
  ],
  [
    '장비·차량 이동 및 조작 시 상부 구조물과 주변 협착 위험 구간 사전 확인',
    [
      'Check overhead structures and surrounding pinch hazards before moving or operating vehicles/equipment.',
      'Kiểm tra trước kết cấu phía trên và vùng nguy cơ kẹp xung quanh trước khi di chuyển hoặc vận hành xe/thiết bị.',
      '移动或操作机械车辆前，须提前核查上方结构物与周边挤压风险区域。',
      'ตรวจสอบโครงสร้างด้านบนและจุดเสี่ยงถูกหนีบรอบข้างก่อนเคลื่อนย้ายหรือบังคับรถ/เครื่องจักร',
      'ពិនិត្យសំណង់ខាងលើ និងតំបន់ហានិភ័យកៀបជុំវិញជាមុន មុននឹងរំកិល ឬបញ្ជាឡាន/គ្រឿងចក្រ។',
      'Texnika/avtomobilni harakatlantirishdan oldin yuqori konstruksiya va qisilish xavfli joylarini tekshiring.',
    ],
  ],
  [
    '유압장치·적재함·리프트 하부 점검·수리 시 안전지지대·안전블록 필수 체결',
    [
      'Always lock safety props or safety blocks before inspecting/repairing beneath hydraulics, cargo beds, or lifts.',
      'Khi kiểm tra/sửa chữa dưới thiết bị thủy lực, thùng xe, cầu nâng bắt buộc lắp thanh chống/khối an toàn.',
      '在液压装置、货箱或升降机下方检修时，必须可靠安装安全支柱与安全垫块。',
      'เมื่อตรวจซ่อมใต้ระบบไฮดรอลิก กระบะ หรือลิฟต์ ต้องติดตั้งขาค้ำนิรภัยและแท่งนิรภัยให้แน่นเสมอ',
      'ពេលពិនិត្យ ឬជួសជុលក្រោមអ៊ីដ្រូលីក ទ្រុងឡាន ឬលីហ្វ ត្រូវដាក់ជើងទ្រ/ដុំសុវត្ថិភាពជាចាំបាច់។',
      'Gidravlika, kuzov yoki ko‘targich ostini tekshirish/ta’mirlashda xavfsizlik tayanchi va blokini albatta o‘rnating.',
    ],
  ],
  [
    '장비 아웃트리거·유압장치 조작 시 반경 내 신체 접근 절대 금지',
    [
      'Keep all body parts completely clear of the operating radius of outriggers and hydraulic actuators.',
      'Tuyệt đối không để cơ thể tiến vào bán kính hoạt động khi vận hành chân chống hoặc thiết bị thủy lực.',
      '操作机械支腿及液压装置时，严禁身体进入其动作半径内。',
      'ห้ามเข้าใกล้รัศมีการทำงานขณะกางขาค้ำยันหรือบังคับระบบไฮดรอลิกเด็ดขาด',
      'ហាមចូលក្នុងរង្វង់ដំណើរការពេលបញ្ជាជើងទ្រ ឬប្រព័ន្ធអ៊ីដ្រូលីកដាច់ខាត។',
      'Tayanch oyoqlari va gidravlika boshqarilayotganda ularning harakat radiusiga aslo yaqinlashmang.',
    ],
  ],
  [
    '승강기·리프트·차량 정비 전 주전원·시동 차단 및 불시 하강 방지 고정 완료',
    [
      'Cut main power/engine and mechanically lock against sudden drop before servicing elevators, lifts, or vehicles.',
      'Ngắt nguồn chính/tắt động cơ và cố định chống rơi bất ngờ trước khi bảo dưỡng thang máy, cầu nâng, xe.',
      '检修电梯、升降机或车辆前，须切断主电源/熄火并完成防意外坠落机械锁定。',
      'ตัดไฟหลัก/ดับเครื่อง และล็อกป้องกันการตกลงโดยไม่คาดคิดให้เรียบร้อยก่อนซ่อมลิฟต์หรือรถ',
      'ផ្តាច់ភ្លើងមេ ឬពន្លត់ម៉ាស៊ីន និងចាក់សោការពារធ្លាក់ភ្លាមៗឲ្យរួចរាល់មុនជួសជុលលីហ្វ ឬឡាន។',
      'Lift, ko‘targich yoki avtomobilni ta’mirlashdan oldin elektr/dvigatelni o‘chirib, kutilmagan tushishdan mahkamlang.',
    ],
  ],
  [
    '차량·장비 작업구역과 보행자 통로 물리적 분리 및 출입 통제',
    [
      'Physically separate vehicle/equipment work zones from pedestrian walkways and restrict entry.',
      'Tách biệt vật lý khu vực xe/thiết bị hoạt động với lối đi bộ và kiểm soát ra vào nghiêm ngặt.',
      '物理隔离车辆机械作业区与人行通道，严格管控人员进入。',
      'แยกเขตทำงานของรถ/เครื่องจักรออกจากทางเดินเท้าอย่างชัดเจนและควบคุมการเข้าออก',
      'បែងចែកតំបន់ឡាន/គ្រឿងចក្រឲ្យដាច់ពីផ្លូវថ្មើរជើង និងត្រួតពិនិត្យការចេញចូល។',
      'Avtomobil/texnika hududini piyodalar yo‘lagidan jismonan ajrating va kirishni cheklang.',
    ],
  ],
  [
    '후진 및 시야 사각지대 구간에 신호수(유도자) 필수 배치',
    [
      'Always assign a dedicated spotter/signalperson for reversing and blind-spot zones.',
      'Bắt buộc bố trí người dẫn đường (tín hiệu) tại khu vực lùi xe và điểm mù tầm nhìn.',
      '倒车及视线盲区必须配备专职信号员(引导员)。',
      'ต้องจัดผู้ให้สัญญาณ (ผู้นำทาง) ประจำจุดถอยหลังและจุดอับสายตาทุกครั้ง',
      'ត្រូវដាក់អ្នកផ្តល់សញ្ញាជាចាំបាច់នៅតំបន់ថយក្រោយ និងតំបន់មើលមិនឃើញ។',
      'Orqaga yurish va ko‘rinmas zonalarda albatta maxsus signalchi (yo‘naltiruvchi) tayinlang.',
    ],
  ],
  [
    '후진 경보음·경광등·후방카메라·제동장치 정상 작동 일일 점검',
    [
      'Inspect backup alarms, warning beacons, rear cameras, and brakes daily before operation.',
      'Kiểm tra hàng ngày còi lùi, đèn cảnh báo, camera lùi và hệ thống phanh hoạt động bình thường.',
      '每日作业前点检倒车蜂鸣器、警示灯、倒车影像及制动装置是否正常。',
      'ตรวจเช็กเสียงเตือนถอยหลัง ไฟไซเรน กล้องหลัง และระบบเบรกให้ทำงานปกติทุกวัน',
      'ពិនិត្យសំឡេងរោទិ៍ថយក្រោយ ភ្លើងសញ្ញា កាមេរ៉ាក្រោយ និងហ្វ្រាំងឲ្យដំណើរការធម្មតារៀងរាល់ថ្ងៃ។',
      'Orqaga yurish signali, mayoqcha, orqa kamera va tormoz tizimini har kuni tekshiring.',
    ],
  ],
  [
    '사내 제한속도(10km/h 이하) 준수 및 운전자 좌석 안전띠 착용',
    [
      'Observe the on-site speed limit (≤10km/h) and always fasten the driver seat belt.',
      'Tuân thủ tốc độ giới hạn trong nhà máy (≤10km/h) và tài xế luôn thắt dây an toàn.',
      '严守厂区限速(10km/h以下)规定，驾驶员全程系好座椅安全带。',
      'ขับขี่ไม่เกินความเร็วจำกัดในพื้นที่ (≤10km/h) และคนขับคาดเข็มขัดนิรภัยตลอดเวลา',
      'គោរពល្បឿនកំណត់ក្នុងបរិវេណ (≤10km/h) និងអ្នកបើកបរត្រូវពាក់ខ្សែក្រវាត់សុវត្ថិភាពជានិច្ច។',
      'Hudud ichida tezlik chekloviga (≤10km/soat) rioya qiling va haydovchi xavfsizlik kamarini taqsin.',
    ],
  ],
  [
    '중량물·자재 다단 적재 시 허용 단수 준수 및 전도방지 조치 실시',
    [
      'Observe maximum stack height for heavy loads/materials and secure against tipping.',
      'Tuân thủ số tầng xếp cho phép khi xếp hàng nặng/vật liệu và thực hiện biện pháp chống đổ.',
      '重物与材料多层堆垛时严守允许层数，并采取防倾倒措施。',
      'ปฏิบัติตามจำนวนชั้นที่กำหนดเมื่อวางซ้อนของหนัก/วัสดุ และยึดป้องกันการล้มทับ',
      'គោរពចំនួនជាន់អនុញ្ញាតពេលដាក់សម្ភារៈធ្ងន់ជាន់គ្នា និងអនុវត្តវិធានការការពារដួល។',
      'Og‘ir yuk/materiallarni taxlashda ruxsat etilgan qavat soniga amal qiling va ag‘darilishdan saqlang.',
    ],
  ],
  [
    '적재물·결속 벨트 해체 전 기울어짐·쏠림 위험 사전 확인',
    [
      'Check for tilting or shifting cargo before releasing tie-down straps or unstacking.',
      'Kiểm tra trước nguy cơ nghiêng lệch, xô đổ hàng hóa trước khi tháo dây chằng buộc.',
      '解开捆绑带或卸载前，须先确认货物有无倾斜、偏载滚落风险。',
      'ตรวจสอบความเสี่ยงการเอียงหรือไหลของสินค้าก่อนปลดสายรัดหรือขนถ่ายทุกครั้ง',
      'ពិនិត្យហានិភ័យផ្អៀង ឬរអិលទំនិញជាមុន មុននឹងដោះខ្សែចង។',
      'Yuk bog‘ichlarini yechishdan oldin yukning og‘ishi yoki siljish xavfini tekshiring.',
    ],
  ],
  [
    '중량물 이동·하강 및 전도 위험 반경 내 근로자 출입 절대 통제',
    [
      'Strictly prohibit workers from entering heavy-load travel, lowering, or tip-over zones.',
      'Tuyệt đối cấm người lao động vào vùng di chuyển, hạ tải hoặc bán kính có nguy cơ đổ của vật nặng.',
      '严禁作业人员进入重物移动、下放及可能倾倒的危险半径内。',
      'ห้ามคนงานเข้าในรัศมีการเคลื่อนย้าย การวางลง หรือพื้นที่เสี่ยงล้มทับของวัตถุหนักเด็ดขาด',
      'ហាមកម្មករចូលក្នុងរង្វង់ផ្លាស់ទី ទម្លាក់ ឬតំបន់ហានិភ័យដួលរបស់វត្ថុធ្ងន់ដាច់ខាត។',
      'Og‘ir yuk ko‘chirilayotgan, tushirilayotgan yoki ag‘darilish xavfi bor zonaga kirishni qat’iy taqiqlang.',
    ],
  ],
  [
    '중량 설비·자재 운반 시 바닥 단차 제거 및 전도방지 지지대·고임목 사용',
    [
      'Remove floor level changes and use anti-tip supports and chocks when moving heavy equipment/materials.',
      'Loại bỏ bậc gờ sàn và dùng giá đỡ chống đổ, chêm gỗ khi vận chuyển thiết bị/vật liệu nặng.',
      '搬运重型设备与材料时消除地面高差，并使用防倾倒支架及止轮木。',
      'กำจัดพื้นต่างระดับและใช้ขาค้ำกันล้ม/หมอนรองขณะเคลื่อนย้ายเครื่องจักรหรือวัสดุหนัก',
      'ដកកម្រិតកម្រាលខុសគ្នា និងប្រើជើងទ្រការពារដួល ឬកំណល់ពេលដឹកជញ្ជូនឧបករណ៍ធ្ងន់។',
      'Og‘ir uskuna/material tashishda pol notekisligini bartaraf eting va tayanch/tirgak ishlating.',
    ],
  ],
  [
    '굴착 깊이 1.5m 이상 시 적정 굴착면 기울기 준수 또는 흙막이 지보공 설치',
    [
      'For excavations ≥1.5m deep, maintain safe slope angles or install earth-retaining shoring.',
      'Khi đào sâu từ 1,5m trở lên phải đảm bảo độ dốc mái đào phù hợp hoặc lắp hệ chống vách đất.',
      '开挖深度1.5m及以上时，须按规定放坡或安装挡土支护。',
      'เมื่อขุดลึกตั้งแต่ 1.5m ขึ้นไป ต้องทำลาดเอียงที่เหมาะสมหรือติดตั้งค้ำยันกันดินพัง',
      'ពេលជីកជម្រៅចាប់ពី 1.5m ឡើង ត្រូវរក្សាជម្រាលត្រឹមត្រូវ ឬដំឡើងទម្រទប់ដី។',
      '1,5m va undan chuqur qazishda xavfsiz qiyalikni saqlang yoki tuproq tayanchini o‘rnating.',
    ],
  ],
  [
    '굴착 작업 전 지반 균열·용수·배면 상부 중량물 적재 여부 점검',
    [
      'Inspect ground cracks, water seepage, and heavy loads stacked near trench tops before excavating.',
      'Trước khi đào phải kiểm tra vết nứt nền đất, nước ngầm và vật nặng chất trên mép hố đào.',
      '开挖作业前检查地基裂缝、渗水及坑边上部是否堆放重物。',
      'ก่อนขุดต้องตรวจรอยแตกร้าวของดิน น้ำซึม และการกองของหนักบริเวณขอบด้านบนบ่อขุด',
      'មុនជីកដី ត្រូវពិនិត្យស្នាមប្រេះដី ទឹកជ្រាប និងការដាក់វត្ថុធ្ងន់លើមាត់រណ្តៅ។',
      'Qazishdan oldin yer yoriqlari, suv sizishi va tepa chetida og‘ir yuk yo‘qligini tekshiring.',
    ],
  ],
  [
    '굴착면 하부 작업 시 상부 굴착기·장비 동시 작업 금지 및 감시자 배치',
    [
      'Never run excavators/equipment above workers in a trench simultaneously; assign a dedicated spotter.',
      'Cấm máy xúc/thiết bị phía trên làm việc đồng thời khi có người dưới hố đào và phải bố trí người cảnh giới.',
      '坑底作业时严禁上部挖掘机同步作业，并指派专职监护人员。',
      'ห้ามรถขุด/เครื่องจักรด้านบนทำงานพร้อมกันขณะมีคนอยู่ก้นบ่อขุด และต้องจัดผู้เฝ้าระวัง',
      'ហាមអេស្កាវ៉ាទ័រខាងលើធ្វើការព្រមគ្នាពេលមានមនុស្សនៅបាតរណ្តៅ និងត្រូវមានអ្នកឃ្លាំមើល។',
      'Chuqur tubida ishlayotganda tepada ekskavator bilan bir vaqtda ishlashni taqiqlang va kuzatuvchi qo‘ying.',
    ],
  ],
  [
    '우수·지하수 유입 시 즉시 작업 중지 및 배수 조치 후 재개',
    [
      'Stop work immediately if rainwater or groundwater enters, and resume only after drainage and inspection.',
      'Khi nước mưa hoặc nước ngầm tràn vào phải dừng làm việc ngay và chỉ tiếp tục sau khi bơm thoát nước.',
      '发生雨水或地下水涌入时立即停工，完成排水排查后再复工。',
      'หากมีน้ำฝนหรือน้ำใต้ดินไหลเข้า ให้หยุดงานทันทีและสูบน้ำออกให้เรียบร้อยก่อนเริ่มใหม่',
      'ពេលមានទឹកភ្លៀង ឬទឹកក្រោមដីហូរចូល ត្រូវបញ្ឈប់ការងារភ្លាម ហើយបូមទឹកចេញមុនបន្ត។',
      'Yomg‘ir yoki yerosti suvi kirsa ishni darhol to‘xtating va suvni chiqarib bo‘lgach davom eting.',
    ],
  ],
  [
    '굴착기·장비의 되메우기·토사 투하 작업 반경 내 근로자 출입 절대 금지',
    [
      'Strictly keep workers out of the excavator/equipment backfilling and soil-dumping radius.',
      'Tuyệt đối cấm người lao động vào bán kính lấp đất, đổ đất của máy xúc/thiết bị.',
      '严禁作业人员进入挖掘机及机械回填、倾倒土方的作业半径内。',
      'ห้ามคนงานเข้าในรัศมีการถมดินหรือเทดินของรถขุดและเครื่องจักรเด็ดขาด',
      'ហាមកម្មករចូលក្នុងរង្វង់លុបដី ឬចាក់ដីរបស់អេស្កាវ៉ាទ័រ/គ្រឿងចក្រដាច់ខាត។',
      'Ekskavator/texnikaning tuproq to‘kish va ko‘mish radiusiga ishchilar kirishini qat’iy taqiqlang.',
    ],
  ],
  [
    '상부 굴착기 작업과 하부 수평맞추기·정리 인력 작업의 시간·공간 완전 분리',
    [
      'Completely separate upper excavator operations from lower manual leveling/finishing by time and space.',
      'Tách biệt hoàn toàn thời gian và không gian giữa máy xúc phía trên với nhân công san gạt phía dưới.',
      '上部挖掘机作业与下部人工找平整理必须在时间和空间上完全分离。',
      'แยกเวลาและพื้นที่การทำงานระหว่างรถขุดด้านบนกับคนงานปรับระดับด้านล่างออกจากกันโดยสิ้นเชิง',
      'បំបែកពេលវេលា និងទីកន្លែងឲ្យដាច់ស្រឡះរវាងអេស្កាវ៉ាទ័រខាងលើ និងកម្មកររៀបចំខាងក្រោម។',
      'Yuqoridagi ekskavator ishi va pastdagi qo‘l tekislash ishlarini vaqt va makon bo‘yicha to‘liq ajrating.',
    ],
  ],
  [
    '토사 투하 구역에 전담 신호수 배치 및 운전원-신호수 무전·수신호 체계 확립',
    [
      'Assign a dedicated spotter at soil-dumping zones with unified radio/hand signals to the operator.',
      'Bố trí người tín hiệu chuyên trách tại khu đổ đất và thống nhất liên lạc bộ đàm/tín hiệu tay với lái máy.',
      '土方倾倒区配备专职信号员，建立驾驶员与信号员对讲及手势信号体系。',
      'จัดผู้ให้สัญญาณประจำจุดเทดิน และกำหนดระบบวิทยุ/สัญญาณมือที่ชัดเจนระหว่างคนขับกับผู้ให้สัญญาณ',
      'ដាក់អ្នកផ្តល់សញ្ញាជំនាញនៅតំបន់ចាក់ដី និងបង្កើតប្រព័ន្ធវិទ្យុ/សញ្ញាដៃរវាងអ្នកបើក និងអ្នកផ្តល់សញ្ញា។',
      'Tuproq to‘kish zonasida maxsus signalchi qo‘ying va operator bilan yagona ratsiya/qo‘l signalini o‘rnating.',
    ],
  ],
  [
    '흙막이 배면 상단 토사 과적 금지 및 낙하 위험 구간 출입통제선 설치',
    [
      'Never overload soil behind shoring walls and barricade falling-object hazard zones.',
      'Cấm chất đất quá tải sau tường chống vách và căng dây cấm vào khu vực có nguy cơ vật rơi.',
      '严禁在挡土墙背面上方超载堆土，并在落物危险区设置警戒线。',
      'ห้ามกองดินเกินพิกัดด้านหลังกำแพงค้ำยัน และกั้นแนวเขตห้ามเข้าบริเวณเสี่ยงของตก',
      'ហាមគរដីលើសទម្ងន់ក្រោយជញ្ជាំងទប់ដី និងដាក់ខ្សែហាមចូលតំបន់ហានិភ័យវត្ថុធ្លាក់។',
      'Tuproq tayanchi ortiga ortiqcha tuproq yigmang va tushish xavfi bor zonani to‘sib qo‘ying.',
    ],
  ],
  [
    '크레인·윈치 인양 전 와이어로프·슬링벨트·클립 마모·손상 및 안전율 점검',
    [
      'Inspect wire ropes, sling belts, and clips for wear/damage and safety factor before crane/winch lifting.',
      'Kiểm tra độ mòn, hư hỏng và hệ số an toàn của cáp thép, dây cẩu, khóa cáp trước khi nâng bằng cẩu/tời.',
      '起重机与卷扬机吊装前，核查钢丝绳、吊带、绳卡磨损及安全系数。',
      'ตรวจสภาพการสึกหรอ ชำรุด และค่าความปลอดภัยของสลิงลวด สายพานยก และคลิปล็อกก่อนยกด้วยเครน/รอก',
      'ពិនិត្យការសឹករិចរឹល ខូចខាត និងមេគុណសុវត្ថិភាពនៃខ្សែកាប ខ្សែស្ទូច និងគ្លីបមុនលើក។',
      'Kran/lebyodka bilan ko‘tarishdan oldin tros, strop va qisqichlarning eskirishi va mustahkamligini tekshiring.',
    ],
  ],
  [
    '인양물 하부 및 장력 방향(파단 시 튕김 반경) 내 근로자 출입 통제',
    [
      'Restrict worker entry beneath lifted loads and within wire-rope snap-back/tension lines.',
      'Cấm người lao động vào dưới vật cẩu và vùng hướng căng dây (bán kính dây bật khi đứt).',
      '严禁人员进入吊物下方及受力张力方向(断绳回弹半径)内。',
      'ควบคุมห้ามคนงานเข้าใต้ของที่ยกและในแนวแรงดึง (รัศมีสายสลิงดีดกลับหากขาด)',
      'ហាមកម្មករចូលក្រោមសម្ភារៈស្ទូច និងក្នុងទិសដៅតឹង (រង្វង់ខ្សែលោតពេលដាច់)។',
      'Ko‘tarilayotgan yuk osti va tros taranglik (uzilganda sakrash) radiusiga kirishni taqiqlang.',
    ],
  ],
  [
    '정격 하중 준수 및 편하중·이탈 방지용 2줄 걸이·해지장치 체결 확인',
    [
      'Respect rated load, use 2-leg balanced rigging, and verify hook safety latches against slipping.',
      'Tuân thủ tải trọng định mức, dùng cẩu 2 dây cân bằng và kiểm tra chốt khóa móc chống tuột.',
      '严守额定载荷，采用2点平衡绑扎并确认吊钩防脱舌片完好。',
      'ปฏิบัติตามพิกัดน้ำหนัก ใช้สลิงคล้องสมดุล 2 เส้น และตรวจลิ้นล็อกตะขอกันหลุดให้เรียบร้อย',
      'គោរពទម្ងន់កំណត់ ប្រើខ្សែចង 2 ខ្សែស្មើគ្នា និងពិនិត្យគន្លឹះទំពក់ការពាររបូត។',
      'Nominal yukka amal qiling, 2 tasmali muvozanatli bog‘lash va ilgak qulfini tekshiring.',
    ],
  ],
  [
    '인양물 유도 시 맨손 접촉 금지 및 충분한 길이의 유도줄 사용',
    [
      'Never guide lifted loads with bare hands; always use a sufficiently long tag line.',
      'Cấm dùng tay không giữ vật đang cẩu; phải sử dụng dây dẫn hướng đủ dài.',
      '引导吊物时严禁徒手接触，必须使用足够长度的牵引绳。',
      'ห้ามใช้มือเปล่าจับประคองของที่กำลังยก ให้ใช้เชือกประคองที่มีความยาวเพียงพอเสมอ',
      'ហាមកាន់សម្ភារៈស្ទូចដោយដៃទទេ ត្រូវប្រើខ្សែទាញដឹកនាំដែលមានប្រវែងគ្រប់គ្រាន់។',
      'Ko‘tarilgan yukni yalang qo‘l bilan ushlamang; yetarli uzunlikdagi yo‘naltiruvchi arqon ishlating.',
    ],
  ],
  [
    '상부 작업 구역 하부에 출입금지 구역 설정 및 낙하물방지망·방호선반 설치',
    [
      'Establish exclusion zones below overhead work and install falling-object nets or protective canopies.',
      'Lập khu vực cấm vào phía dưới khu làm việc trên cao và lắp lưới/mái che chống vật rơi.',
      '高处作业区下方划定禁入区，并搭设防落物网或防护棚。',
      'กำหนดเขตห้ามเข้าด้านล่างพื้นที่ทำงานบนที่สูง และติดตั้งตาข่ายหรือแผงกันของตก',
      'កំណត់តំបន់ហាមចូលក្រោមការងារខាងលើ និងដំឡើងសំណាញ់ ឬដំបូលការពារវត្ថុធ្លាក់។',
      'Yuqoridagi ish hududi ostida kirish taqiqlangan zona belgilang va himoya to‘ri/soyaboni o‘rnating.',
    ],
  ],
  [
    '외벽 마감재·공구·자재 낙하 방지를 위한 공구걸이 체결 및 자재 결속 철저',
    [
      'Attach tool lanyards and tightly tie down facade panels and materials to prevent drops.',
      'Gắn dây chống rơi cho dụng cụ và buộc chặt vật liệu, tấm ốp mặt ngoài chống rơi.',
      '系挂工具防坠绳并紧固外墙饰材与物料，严防高空坠物。',
      'ผูกสายกันตกเครื่องมือและมัดยึดวัสดุ/แผ่นผนังภายนอกให้แน่นเพื่อป้องกันการตกหล่น',
      'ភ្ជាប់ខ្សែការពារឧបករណ៍ និងចងសម្ភារៈជញ្ជាំងខាងក្រៅឲ្យជាប់ដើម្បីការពារធ្លាក់។',
      'Asboblarga tushishdan saqlovchi tasma taqing va fasad materiallarini mahkam bog‘lang.',
    ],
  ],
  [
    '압력 배관·수압시험·벌목 작업 시 비래·회전 반경 밖 안전거리 확보',
    [
      'Maintain safe clearance outside flying-debris/kickback zones during pressure tests or tree felling.',
      'Giữ khoảng cách an toàn ngoài bán kính văng/xoay khi thử áp đường ống hoặc chặt cây.',
      '压力管道试压及伐木作业时，保持在飞溅与倒伏安全距离之外。',
      'รักษาระยะปลอดภัยนอกรัศมีการกระเด็นหรือโค่นล้มขณะทดสอบแรงดันท่อหรือตัดโค่นต้นไม้',
      'រក្សាចម្ងាយសុវត្ថិភាពក្រៅរង្វង់ខ្ទាត ឬរលំពេលសាកសម្ពាធទុយោ ឬកាប់ឈើ។',
      'Bosimli quvur sinovi yoki daraxt kesishda sachrash/qulash radiusidan xavfsiz masofada turing.',
    ],
  ],
  [
    '상·하 동시 작업 원칙 금지 및 안전모 턱끈 단단히 체결',
    [
      'Prohibit simultaneous upper/lower work in principle and keep helmet chinstraps tightly fastened.',
      'Nguyên tắc cấm làm việc đồng thời trên-dưới và luôn cài chặt quai mũ bảo hộ.',
      '原则上严禁上下交叉同时作业，并牢固系紧安全帽下颌带。',
      'ห้ามทำงานซ้อนกันบน-ล่างโดยหลักการ และรัดสายรัดคางหมวกนิรภัยให้แน่นเสมอ',
      'ហាមធ្វើការព្រមគ្នាលើ-ក្រោមជាគោលការណ៍ និងរឹតខ្សែចង្កាមួកសុវត្ថិភាពឲ្យតឹង។',
      'Yuqori va pastda bir vaqtda ishlashni taqiqlang hamda kaska bog‘ichini mahkam taqing.',
    ],
  ],
  [
    '인화성 물질(신너·희석제 등) 취급 구역 반경 11m 이내 용접·화기작업 엄금',
    [
      'Strictly prohibit welding or hot work within an 11m radius of flammable liquids (thinner, solvents).',
      'Nghiêm cấm hàn cắt, tạo tia lửa trong bán kính 11m quanh khu vực chất dễ cháy (dung môi, xăng thơm).',
      '严禁在易燃物(稀释剂、溶剂等)作业区半径11m以内进行焊接及动火作业。',
      'ห้ามงานเชื่อมหรืองานประกายไฟภายในรัศมี 11m จากพื้นที่สารไวไฟ (ทินเนอร์/ตัวทำละลาย) เด็ดขาด',
      'ហាមផ្សារ ឬធ្វើការងារមានភ្លើងក្នុងរង្វង់ 11m ពីតំបន់សារធាតុងាយឆេះ (សាំងក្រអូប) ដាច់ខាត។',
      'Yonuvchan moddalar (erituvchi, tiner) hududidan 11m radiusda payvandlash va olovli ishlar qat’iy taqiqlanadi.',
    ],
  ],
  [
    '화학설비·배관 플랜지 해체 전 내부 고온 응축수·잔류가스 완전 배출 및 냉각',
    [
      'Completely drain hot condensate/residual gas and cool down before opening chemical pipes or flanges.',
      'Xả sạch nước ngưng nóng, khí dư và làm nguội hoàn toàn trước khi tháo mặt bích thiết bị/đường ống hóa chất.',
      '拆卸化工设备及管道法兰前，须排尽内部高温冷凝水与残余气体并充分冷却。',
      'ระบายน้ำร้อนควบแน่นและก๊าซตกค้างออกให้หมดพร้อมลดอุณหภูมิก่อนถอดหน้าแปลนท่อ/อุปกรณ์เคมี',
      'បង្ហូរទឹកក្តៅ និងឧស្ម័នសេសសល់ឲ្យអស់ រួចទុកឲ្យត្រជាក់មុនដោះតំណទុយោគីមី។',
      'Kimyoviy uskuna/quvur flanetsini ochishdan oldin issiq kondensat va qoldiq gazni to‘liq chiqarib sovuting.',
    ],
  ],
  [
    '화기작업 전 가연물 제거·불티비산방지포 설치·소화기 비치 및 화재감시자 배치',
    [
      'Remove combustibles, place welding blankets, stage fire extinguishers, and assign a fire watch before hot work.',
      'Trước khi làm việc có lửa phải dọn vật dễ cháy, trải bạt chống tia lửa, đặt bình chữa cháy và bố trí người canh lửa.',
      '动火前清除可燃物、铺设防火毯、配备灭火器并安排动火监护人。',
      'ก่อนงานประกายไฟให้ย้ายวัสดุติดไฟ ปูผ้ากันสะเก็ดไฟ เตรียมถังดับเพลิง และจัดผู้เฝ้าระวังอัคคีภัย',
      'មុនការងារមានភ្លើង ត្រូវយកវត្ថុងាយឆេះចេញ ក្រាលកន្សែងការពារផ្កាភ្លើង ដាក់បំពង់ពន្លត់អគ្គិភ័យ និងអ្នកឃ្លាំមើល។',
      'Olovli ishdan oldin yonuvchan narsalarni oling, uchqun to‘suvchi mato, o‘t o‘chirgich va kuzatuvchi tayinlang.',
    ],
  ],
  [
    '작업 전 가스농도 측정 및 충분한 강제 환기 실시',
    [
      'Measure gas concentration and perform thorough forced ventilation before starting work.',
      'Đo nồng độ khí và thực hiện thông gió cưỡng bức đầy đủ trước khi làm việc.',
      '作业前须测定气体浓度并实施充分的强制通风。',
      'ตรวจวัดความเข้มข้นก๊าซและระบายอากาศด้วยพัดลมให้เพียงพอก่อนเริ่มงาน',
      'វាស់កំហាប់ឧស្ម័ន និងបញ្ចេញខ្យល់ដោយម៉ាស៊ីនឲ្យគ្រប់គ្រាន់មុនចាប់ផ្តើមការងារ។',
      'Ishdan oldin gaz konsentratsiyasini o‘lchang va yetarli majburiy shamollatish o‘tkazing.',
    ],
  ],
  [
    '전기·통신케이블 점검 및 충전부 인근 작업 전 반드시 전원 차단 및 검전 확인',
    [
      'Cut power and verify zero voltage with a tester before inspecting cables or working near live parts.',
      'Ngắt nguồn điện và thử không còn điện bằng bút/máy thử trước khi kiểm tra cáp hoặc làm gần phần có điện.',
      '检修电缆及临近带电部位作业前，必须先切断电源并验电确认无电。',
      'ตัดไฟและใช้เครื่องตรวจยืนยันว่าไม่มีไฟก่อนตรวจสายไฟหรือทำงานใกล้ส่วนที่มีไฟฟ้าทุกครั้ง',
      'ផ្តាច់ភ្លើង និងវាស់បញ្ជាក់គ្មានចរន្តមុនពិនិត្យខ្សែកាប ឬធ្វើការក្បែរផ្នែកមានចរន្តអគ្គិសនី។',
      'Kabelni tekshirish yoki kuchlanishli qism yaqinida ishlashdan oldin tokni o‘chirib indikator bilan tekshiring.',
    ],
  ],
  [
    '차단기 잠금장치(LOTO) 체결 및 충전부 절연용 방호구 설치',
    [
      'Lock breakers with LOTO devices and install insulating guards over nearby energized parts.',
      'Khóa aptomat bằng thiết bị LOTO và lắp tấm chắn cách điện cho các bộ phận mang điện.',
      '对断路器实施LOTO上锁，并在带电部位安装绝缘防护遮蔽。',
      'ล็อกเบรกเกอร์ด้วยอุปกรณ์ LOTO และติดตั้งแผ่นฉนวนป้องกันส่วนที่มีไฟฟ้า',
      'ចាក់សោឌីសង់ទ័រដោយ LOTO និងដំឡើងអ៊ីសូឡង់ការពារផ្នែកមានចរន្តអគ្គិសនី។',
      'Avtomatni LOTO bilan qulflang va kuchlanishli qismlarga izolyatsion himoya o‘rnating.',
    ],
  ],
  [
    '전동공구·이동전선 피복 손상 점검 및 누전차단기(ELB) 정상 작동 확인',
    [
      'Inspect power tools and extension cord insulation for damage and verify ELB/GFCI operation.',
      'Kiểm tra lớp vỏ cách điện dụng cụ điện, dây dẫn di động và xác nhận aptomat chống giật (ELB) hoạt động tốt.',
      '检查电动工具及移动电缆绝缘层破损，并确认漏电保护器(ELB)正常动作。',
      'ตรวจฉนวนหุ้มเครื่องมือไฟฟ้าและสายไฟต่อพ่วง พร้อมทดสอบการทำงานของเบรกเกอร์กันดูด (ELB)',
      'ពិនិត្យសំបកអ៊ីសូឡង់ឧបករណ៍អគ្គិសនី ខ្សែភ្លើង និងបញ្ជាក់ថាឌីសង់ទ័រការពារឆក់ (ELB) ដំណើរការល្អ។',
      'Elektr asboblar va uzaytirgich izolyatsiyasini tekshiring hamda ELB himoya avtomati sozligini tasdiqlang.',
    ],
  ],
  [
    '절연장갑·절연화·절연모 등 인증 절연보호구 필수 착용',
    [
      'Always wear certified insulating PPE including dielectric gloves, boots, and helmets.',
      'Bắt buộc đeo đầy đủ đồ bảo hộ cách điện đạt chuẩn như găng tay, giày, mũ cách điện.',
      '必须穿戴经认证的绝缘手套、绝缘鞋、绝缘安全帽等绝缘防护用品。',
      'ต้องสวมใส่อุปกรณ์ป้องกันไฟฟ้าที่ได้มาตรฐาน เช่น ถุงมือ รองเท้า และหมวกฉนวนไฟฟ้าทุกครั้ง',
      'ត្រូវពាក់ឧបករណ៍ការពារអ៊ីសូឡង់មានវិញ្ញាបនបត្រ ដូចជាស្រោមដៃ ស្បែកជើង និងមួកអ៊ីសូឡង់។',
      'Sertifikatlangan dielektrik qo‘lqop, etik va kaska kabi izolyatsion vositalarni albatta taqing.',
    ],
  ],
  [
    '밀폐공간(탱크·맨홀·저수조·양생장) 출입 전 산소(18~23.5%)·유해가스 농도 측정',
    [
      'Measure O2 (18-23.5%) and toxic gas levels before entering confined spaces (tanks, manholes, curing zones).',
      'Đo nồng độ oxy (18~23,5%) và khí độc trước khi vào không gian kín (bồn, hố ga, bể chứa, khu dưỡng hộ).',
      '进入密闭空间(储罐、人孔、蓄水池、养护区)前须测定氧气(18~23.5%)及有害气体浓度。',
      'วัดระดับออกซิเจน (18-23.5%) และก๊าซพิษก่อนเข้าที่อับอากาศ (ถัง บ่อพัก บ่อน้ำ เขตบ่มคอนกรีต)',
      'វាស់កម្រិតអុកស៊ីសែន (18-23.5%) និងឧស្ម័នពុលមុនចូលកន្លែងបិទជិត (ធុង រណ្តៅលូ អាងទឹក កន្លែងកំដៅ)។',
      'Yopiq joylarga (bak, quduq, rezervuar, quritish xonasi) kirishdan oldin O2 (18-23,5%) va zaharli gazni o‘lchang.',
    ],
  ],
  [
    '작업 전·중 지속적인 강제 환기 실시 및 외부 감시인 상시 배치',
    [
      'Run continuous forced ventilation before/during work and station a dedicated outside attendant at all times.',
      'Thông gió cưỡng bức liên tục trước và trong khi làm việc, đồng thời bố trí người cảnh giới bên ngoài thường trực.',
      '作业前及作业中持续强制通风，并在外部全程安排专职监护人。',
      'เปิดพัดลมระบายอากาศต่อเนื่องก่อนและระหว่างทำงาน พร้อมจัดผู้เฝ้าระวังด้านนอกตลอดเวลา',
      'បញ្ចេញខ្យល់ជាប់ជានិច្ចមុន និងអំឡុងពេលធ្វើការ ព្រមទាំងដាក់អ្នកឃ្លាំមើលខាងក្រៅជានិច្ច។',
      'Ishdan oldin va ish paytida uzluksiz majburiy shamollatish olib boring va tashqarida doimiy kuzatuvchi qo‘ying.',
    ],
  ],
  [
    '유해가스 발생 우려 시 송기마스크 등 호흡보호구 및 구명줄 착용',
    [
      'Wear supplied-air respirators and lifelines whenever hazardous gas exposure is possible.',
      'Đeo mặt nạ cấp khí (thiết bị bảo vệ hô hấp) và dây cứu sinh khi có nguy cơ phát sinh khí độc.',
      '存在有害气体风险时必须佩戴送风式呼吸器及救生绳。',
      'สวมหน้ากากส่งอากาศและสายช่วยชีวิตทุกครั้งเมื่อมีความเสี่ยงก๊าซพิษ',
      'ពាក់ម៉ាស់បញ្ជូនខ្យល់ និងខ្សែជួយជីវិតពេលមានហានិភ័យឧស្ម័នពុល។',
      'Zaharli gaz xavfi bo‘lsa havo yetkazuvchi respirator va qutqaruv arqonini taqing.',
    ],
  ],
  [
    '동료 쓰러짐 발견 시 맨몸 구조 진입 절대 금지, 119 신고 및 보호구 착용 구조',
    [
      'If a coworker collapses, never enter unprotected—call 119 immediately and rescue only with breathing gear.',
      'Khi thấy đồng nghiệp ngất xỉu, tuyệt đối không vào cứu bằng tay không; gọi ngay 119 và chỉ cứu khi có bình thở.',
      '发现同事晕倒时严禁无防护盲目施救，应立即拨打119并佩戴呼吸器救援。',
      'หากพบเพื่อนร่วมงานหมดสติ ห้ามเข้าช่วยโดยไม่มีอุปกรณ์ป้องกันเด็ดขาด โทร 119 และสวมชุดช่วยหายใจก่อนเข้าช่วย',
      'ពេលឃើញមិត្តរួមការងារដួលសន្លប់ ហាមចូលជួយដោយគ្មានឧបករណ៍ការពារ ត្រូវទូរស័ព្ទ 119 និងពាក់ឧបករណ៍ដកដង្ហើម។',
      'Hamkasbingiz hushidan ketsa himoyasiz aslo kirmang — darhol 119 ga qo‘ng‘iroq qiling va nafas olish apparati bilan qutqaring.',
    ],
  ],
];

/**
 * 1:1 Korean worker slogan -> 6-language dictionary covering all 17 EQUIPMENT_PRIORITY_GUIDES,
 * 10 built-in seed cases, and T01~T12 KOSHA template slogans.
 */
const SLOGAN_ENTRIES: ReadonlyArray<readonly [string, Lang6Tuple]> = [
  // 17 EQUIPMENT_PRIORITY_GUIDES slogans
  [
    '바퀴 잠금! 아웃트리거 고정! 비계 위 사다리·탑승 이동 절대 금지!',
    [
      'Lock wheels! Fix outriggers! Never use ladders on scaffolds or move while aboard!',
      'Khóa bánh xe! Cố định chân chống! Cấm đặt thang trên giàn hoặc di chuyển khi có người!',
      '锁紧轮刹！固定支腿！严禁架上垫梯及带人移动！',
      'ล็อกล้อ! ยึดขาค้ำ! ห้ามตั้งบันไดบนนั่งร้านหรือเลื่อนขณะมีคนอยู่!',
      'ចាក់សោកង់! ភ្ជាប់ជើងទ្រ! ហាមដាក់ជណ្តើរលើរន្ទា ឬរំកិលពេលមានមនុស្ស!',
      'G‘ildirakni qulflang! Tayanchlarni mahkamlang! Havozada narvon qo‘ymang va odam bilan siljitmang!',
    ],
  ],
  [
    '독립 구명줄 필수! 모서리 보호대 확인! 추락방지대 체결 후 하강!',
    [
      'Independent lifeline mandatory! Check edge guards! Clip rope-grab before descending!',
      'Bắt buộc có dây cứu sinh độc lập! Kiểm tra đệm góc! Móc khóa chống rơi trước khi xuống!',
      '必设独立生命绳！核查棱角护套！扣好防坠器再下降！',
      'ต้องมีเชือกนิรภัยอิสระ! ตรวจแผ่นรองมุม! เกี่ยวตัวล็อกกันตกก่อนโรยตัว!',
      'ត្រូវមានខ្សែជួយជីវិតដាច់ដោយឡែក! ពិនិត្យទ្រនាប់ជ្រុង! ភ្ជាប់ឧបករណ៍ទប់ធ្លាក់មុនចុះ!',
      'Mustaqil qutqaruv arqoni shart! Qirra himoyasini tekshiring! Tushishdan oldin qulfni ulang!',
    ],
  ],
  [
    '벽이음 임의 해체 금지! 발판 고정·안전고리 상시 체결!',
    [
      'Never remove wall ties early! Secure platforms & stay clipped in at all times!',
      'Cấm tự ý tháo thanh neo tường! Cố định sàn thao tác và móc dây an toàn liên tục!',
      '严禁擅拆连墙件！紧固脚手板、全程系挂安全钩！',
      'ห้ามถอดตัวยึดผนังก่อนกำหนด! ยึดแผ่นพื้นแน่นและเกี่ยวเข็มขัดนิรภัยตลอดเวลา!',
      'ហាមដោះដែកភ្ជាប់ជញ្ជាំងតាមចិត្ត! ភ្ជាប់ក្តារជាន់ និងខ្សែក្រវាត់សុវត្ថិភាពជានិច្ច!',
      'Devor bog‘lagichini o‘zboshimchalik bilan yechmang! Taxtani mahkamlang va kamarni doim ulang!',
    ],
  ],
  [
    '3.5m 이하 경작업만! 2인 1조·아웃트리거 고정! 최상부 탑승 금지!',
    [
      'Light work ≤3.5m only! 2-person team & outriggers! Never stand on top steps!',
      'Chỉ việc nhẹ ≤3,5m! Nhóm 2 người & chân chống cố định! Cấm đứng bậc trên cùng!',
      '仅限3.5m以下轻作业！2人1组·支腿固定！严禁站立顶层踏板！',
      'งานเบา ≤3.5m เท่านั้น! คู่ 2 คนและขาค้ำแน่น! ห้ามยืนขั้นบนสุด!',
      'ការងារស្រាល ≤3.5m ប៉ុណ្ណោះ! 2នាក់ និងជើងទ្រជាប់! ហាមឈរលើកាំលើបំផុត!',
      'Faqat ≤3,5m yengil ish! 2 kishi va tayanch shart! Eng ustki pog‘onaga chiqmang!',
    ],
  ],
  [
    '과상승방지 정상 작동! 작업대 이탈 금지! 안전고리 전용 고리 체결!',
    [
      'Verify anti-entrapment! Stay inside the basket! Clip harness to dedicated anchor!',
      'Kiểm tra chống nâng quá mức! Cấm rời khỏi giỏ! Móc dây an toàn vào móc chuyên dụng!',
      '核查防过升装置！严禁离开平台！安全钩系挂专用挂点！',
      'ตรวจระบบกันหนีบด้านบน! ห้ามออกจากกระเช้า! เกี่ยวเข็มขัดกับจุดยึดเฉพาะ!',
      'ពិនិត្យប្រព័ន្ធការពារកៀបលើ! ហាមចេញពីកន្ត្រក! ភ្ជាប់ខ្សែក្រវាត់នឹងកងជំនាញ!',
      'Haddan ziyod ko‘tarilish himoyasini tekshiring! Savatdan chiqmang! Kamarni maxsus halqaga ulang!',
    ],
  ],
  [
    '채광창 밟기 엄금! 폭 30cm 발판·덮개 확보 및 안전고리 체결!',
    [
      'Never step on skylights! Lay 30cm walkways, covers & clip your harness!',
      'Cấm giẫm lên tấm lấy sáng! Đặt ván đi rộng 30cm, nắp che và móc dây an toàn!',
      '严禁踩踏采光窗！铺设30cm走道板与盖板并系挂安全钩！',
      'ห้ามเหยียบแผ่นโปร่งแสง! วางแผ่นทางเดินกว้าง 30cm ฝาครอบ และเกี่ยวเข็มขัดนิรภัย!',
      'ហាមជាន់លើដំបូលពន្លឺ! ក្រាលក្តារទទឹង 30cm គម្រប និងភ្ជាប់ខ្សែក្រវាត់!',
      'Yorug‘lik oynasini aslo bosmang! 30cm taxta, qopqoq va kamarni ta’minlang!',
    ],
  ],
  [
    '단부 안전난간·개구부 덮개 완전 고정! 안전고리 체결 후 작업!',
    [
      'Fix edge guardrails & opening covers tightly! Clip your harness before work!',
      'Cố định chặt lan can mép sàn và nắp che lỗ mở! Móc dây an toàn trước khi làm!',
      '临边护栏与孔洞盖板完全固定！系挂安全钩后再作业！',
      'ยึดราวกันตกและฝาปิดช่องเปิดให้แน่น! เกี่ยวเข็มขัดนิรภัยก่อนเริ่มงาน!',
      'ភ្ជាប់បង្កាន់ដៃគែម និងគម្របរន្ធឲ្យជាប់! ភ្ជាប់ខ្សែក្រវាត់សុវត្ថិភាពមុនធ្វើការ!',
      'Chet to‘sig‘i va teshik qopqog‘ini mahkamlang! Ishdan oldin kamarni ulang!',
    ],
  ],
  [
    '보행자 통로 분리! 포크 탑승 금지! 사각지대 유도자·서행 필수!',
    [
      'Separate walkways! No riding on forks! Use a spotter & drive slowly in blind spots!',
      'Tách riêng lối đi bộ! Cấm đứng lên càng xe nâng! Có người dẫn đường và chạy chậm ở điểm mù!',
      '人车分流！严禁站立货叉！盲区必配引导员并低速慢行！',
      'แยกทางเดินเท้า! ห้ามขึ้นยืนบนงา! จุดอับสายตาต้องมีผู้ให้สัญญาณและขับช้า!',
      'បែងចែកផ្លូវថ្មើរជើង! ហាមជិះលើជើងលើក! តំបន់មើលមិនឃើញត្រូវមានអ្នកដឹកនាំ និងបើកយឺត!',
      'Piyodalar yo‘lini ajrating! Vilkaga chiqmang! Ko‘rinmas zonada yo‘naltiruvchi va sekin harakat shart!',
    ],
  ],
  [
    '줄걸이 손상 사전 폐기! 인양물 하부 출입 금지! 신호수 통일 신호!',
    [
      'Discard damaged slings! Never enter under lifted loads! Follow unified spotter signals!',
      'Loại bỏ ngay dây cẩu hỏng! Cấm vào dưới vật cẩu! Tuân thủ tín hiệu thống nhất của người chỉ huy!',
      '受损吊具提前报废！严禁进入吊物下方！严格执行统一指挥信号！',
      'ทิ้งสลิงชำรุดทันที! ห้ามเข้าใต้ของที่ยก! ปฏิบัติตามสัญญาณมาตรฐานของผู้ควบคุม!',
      'បោះចោលខ្សែស្ទូចខូចជាមុន! ហាមចូលក្រោមសម្ភារៈស្ទូច! គោរពសញ្ញាឯកភាព!',
      'Shikastlangan stroplarni tashlang! Yuk ostiga kirmang! Yagona signalga amal qiling!',
    ],
  ],
  [
    '우회전·후진 사각지대 출입 금지! 유도자 배치·고임목 체결 필수!',
    [
      'Stay out of right-turn & reversing blind spots! Use a spotter & wheel chocks every time!',
      'Cấm vào điểm mù khi lùi/rẽ phải! Luôn có người dẫn đường và chèn bánh!',
      '严禁进入倒车与右转盲区！专人指挥、熄火垫好止轮木！',
      'ห้ามเข้าจุดอับสายตาขณะถอย/เลี้ยวขวา! ต้องมีผู้ให้สัญญาณและหนุนล้อทุกครั้ง!',
      'ហាមចូលតំបន់មើលមិនឃើញពេលថយ/បត់ស្តាំ! ត្រូវមានអ្នកផ្តល់សញ្ញា និងដាក់កំណល់កង់!',
      'O‘ngga burilish/orqaga yurish ko‘rinmas zonasiga kirmang! Yo‘naltiruvchi va tirgak shart!',
    ],
  ],
  [
    '굴착기 반경 출입 금지! 퀵커플러 안전핀 체결! 용도 외 사용 엄금!',
    [
      'Stay outside excavator swing radius! Lock quick-coupler pin! No unauthorized use!',
      'Cấm vào bán kính máy xúc! Khóa chốt an toàn khớp nối nhanh! Cấm dùng sai mục đích!',
      '严禁进入挖掘机回转半径！锁紧快换接头安全销！严禁违规使用！',
      'ห้ามเข้าในรัศมีรถขุด! ล็อกสลักนิรภัยข้อต่อเร็ว! ห้ามใช้งานผิดประเภท!',
      'ហាមចូលរង្វង់អេស្កាវ៉ាទ័រ! ចាក់សោម្ជុលសុវត្ថិភាព! ហាមប្រើខុសគោលដៅ!',
      'Ekskavator radiusiga kirmang! Tez ulagich shtiftini qulflang! Boshqa maqsadda ishlatmang!',
    ],
  ],
  [
    '장비 작업반경 출입 금지! 후진 시 유도자 필수! 사각지대 접근 엄금!',
    [
      'Stay out of machinery work zones! Spotter required for reversing! Avoid blind spots!',
      'Cấm vào bán kính máy thi công! Bắt buộc có người dẫn đường khi lùi! Tránh xa điểm mù!',
      '严禁进入机械作业半径！倒车必配指挥员！严禁靠近盲区！',
      'ห้ามเข้าในรัศมีเครื่องจักร! ถอยหลังต้องมีผู้ให้สัญญาณ! ห้ามเข้าจุดอับสายตา!',
      'ហាមចូលរង្វង់គ្រឿងចក្រ! ថយក្រោយត្រូវមានអ្នកផ្តល់សញ្ញា! ហាមចូលតំបន់មើលមិនឃើញ!',
      'Texnika ish radiusiga kirmang! Orqaga yurishda yo‘naltiruvchi shart! Ko‘rinmas zonadan uzoq turing!',
    ],
  ],
  [
    '방호장치 해제 금지! 금형 안엔 손 대신 집게와 안전블록!',
    [
      'Never disable guards! Use tongs and safety blocks inside dies—never bare hands!',
      'Cấm tắt thiết bị bảo vệ! Dùng kẹp và khối an toàn trong khuôn—tuyệt đối không dùng tay!',
      '严禁解除防护装置！模具内用长钳和安全垫块，绝不用手！',
      'ห้ามปลดอุปกรณ์ป้องกัน! ใช้คีมและแท่งนิรภัยในแม่พิมพ์—ห้ามใช้มือเด็ดขาด!',
      'ហាមបិទឧបករណ៍ការពារ! ប្រើដង្កៀប និងដុំសុវត្ថិភាពក្នុងពុម្ព ហាមប្រើដៃ!',
      'Himoya qurilmasini o‘chirmang! Qolip ichida qo‘l emas, qisqich va Safety Block ishlating!',
    ],
  ],
  [
    '정비·청소 전 무조건 운전정지! 전원 차단·LOTO 확인 후 진입!',
    [
      'Always stop machines before cleaning or repair! Cut power & apply LOTO before entry!',
      'Luôn dừng máy trước khi bảo dưỡng, vệ sinh! Ngắt điện và khóa LOTO trước khi vào!',
      '检修清扫前一律停机！断电并确认LOTO上锁后再进入！',
      'หยุดเครื่องทุกครั้งก่อนซ่อม/ทำความสะอาด! ตัดไฟและล็อก LOTO ก่อนเข้าเสมอ!',
      'បញ្ឈប់ម៉ាស៊ីនជានិច្ចមុនជួសជុល/សម្អាត! ផ្តាច់ភ្លើង និងពិនិត្យ LOTO មុនចូល!',
      'Ta’mirlash/tozalashdan oldin albatta to‘xtating! Elektrni o‘chirib LOTO qulflangach kiring!',
    ],
  ],
  [
    '기울기·흙막이 확보 전 굴착면 진입 금지! 상부 적재 엄금!',
    [
      'No trench entry without safe slope or shoring! Never stack loads near trench edges!',
      'Cấm xuống hố đào khi chưa có độ dốc/chống vách! Cấm chất tải sát mép hố!',
      '未落实放坡与支护严禁下坑！严禁坑边堆载！',
      'ห้ามลงบ่อขุดก่อนทำลาดเอียงหรือค้ำยัน! ห้ามกองของใกล้ขอบบ่อ!',
      'ហាមចូលរណ្តៅមុនមានជម្រាល ឬទម្រទប់ដី! ហាមគរសម្ភារៈលើមាត់រណ្តៅ!',
      'Qiyalik/tayanchsiz chuqurga kirmang! Chuqur chetiga yuk qo‘ymang!',
    ],
  ],
  [
    '출입 전 농도 측정! 연속 환기! 공기호흡기 없이 구조 진입 금지!',
    [
      'Test gas before entry! Ventilate continuously! Never rescue without breathing gear!',
      'Đo khí trước khi vào! Thông gió liên tục! Cấm vào cứu hộ không có bình thở!',
      '进前必测气！持续通风！无空气呼吸器严禁施救！',
      'วัดก๊าซก่อนเข้า! ระบายอากาศต่อเนื่อง! ห้ามเข้าช่วยโดยไม่มีถังอากาศ!',
      'វាស់ឧស្ម័នមុនចូល! បញ្ចេញខ្យល់ជាប់! ហាមចូលជួយដោយគ្មានឧបករណ៍ដកដង្ហើម!',
      'Kirishdan oldin gazni o‘lchang! Uzluksiz shamollating! Havo apparatisiz qutqarishga kirmang!',
    ],
  ],
  [
    '전원 차단! LOTO 잠금! 검전기 무전압 확인 전 접촉 절대 금지!',
    [
      'Cut power! Lock LOTO! Never touch before verifying zero voltage with a tester!',
      'Ngắt nguồn! Khóa LOTO! Tuyệt đối không chạm trước khi thử không còn điện!',
      '切断电源！LOTO上锁！未验电确认无电严禁接触！',
      'ตัดไฟ! ล็อก LOTO! ห้ามสัมผัสก่อนใช้เครื่องตรวจยืนยันว่าไม่มีไฟ!',
      'ផ្តាច់ភ្លើង! ចាក់សោ LOTO! ហាមប៉ះមុនវាស់បញ្ជាក់ថាគ្មានចរន្ត!',
      'Tokni o‘chiring! LOTO qulflang! Indikator bilan tekshirmasdan aslo tegmang!',
    ],
  ],

  // 10 Built-in seedCases slogans
  [
    '바퀴 잠그고! 난간 확인하고! 이동할 땐 무조건 내려온다!',
    [
      'Lock wheels! Check guardrails! Always climb down before moving!',
      'Khóa bánh xe! Kiểm tra lan can! Luôn xuống dưới trước khi di chuyển giàn giáo!',
      '锁紧脚轮！检查护栏！移动脚手架前必须先下来！',
      'ล็อกล้อให้แน่น! ตรวจราวกันตก! ลงจากนั่งร้านทุกครั้งก่อนเคลื่อนย้าย!',
      'ចាក់សោកង់! ពិនិត្យបង្កាន់ដៃ! ត្រូវចុះពីរន្ទាមុនពេលរំកិលជានិច្ច!',
      'G‘ildiraklarni qulflang! To‘siqni tekshiring! Siljitishdan oldin pastga tushing!',
    ],
  ],
  [
    '흙막이 없는 굴착부 진입 금지! 비 온 뒤 사면 균열 먼저 확인!',
    [
      'No entry into unshored trenches! Check slope cracks after rain first!',
      'Cấm vào hố đào không có chống vách! Kiểm tra vết nứt đất sau mưa trước!',
      '无支护严禁下坑！雨后先查边坡裂缝与渗水！',
      'ห้ามลงบ่อขุดที่ไม่มีค้ำยัน! ตรวจรอยร้าวดินหลังฝนตกก่อนทำงาน!',
      'ហាមចូលរណ្តៅជីកគ្មានទម្រការពារ! ពិនិត្យស្នាមប្រេះដីក្រោយភ្លៀងជាមុន!',
      'Mustahkamlanmagan chuqurga kirmang! Yomg‘irdan keyin yoriqlarni tekshiring!',
    ],
  ],
  [
    '채광창 절대 밟지 마라! 덮개·발판·안전대 없으면 지붕 출입 금지!',
    [
      'Never step on skylights! No roof entry without covers, walkways & harness!',
      'Tuyệt đối không giẫm lên tấm lấy sáng! Không có nắp che, ván đi và dây an toàn thì cấm lên mái!',
      '严禁踩踏采光瓦！无盖板、走道板、安全带禁止上屋面！',
      'ห้ามเหยียบแผ่นโปร่งแสงเด็ดขาด! ไม่มีฝาครอบ ทางเดิน และเข็มขัดนิรภัย ห้ามขึ้นหลังคา!',
      'ហាមជាន់លើដំបូលពន្លឺជាដាច់ខាត! គ្មានគម្រប ក្តារដើរ និងខ្សែក្រវាត់ ហាមឡើងដំបូល!',
      'Yorug‘lik oynasini aslo bosmang! Qopqoq, yo‘lak va kamarsiz tomga chiqmang!',
    ],
  ],
  [
    '측정 없이 진입 없다! 환기·감시·송기마스크가 생명을 지킨다!',
    [
      'No entry without gas test! Ventilation, spotter & air-line mask save lives!',
      'Không đo khí tuyệt đối không vào! Thông gió, người canh và mặt nạ cấp khí cứu mạng bạn!',
      '不测气体严禁进入！通风、监护、送气面罩守护生命！',
      'ไม่ตรวจวัดก๊าซ ห้ามเข้าเด็ดขาด! ระบายอากาศ ผู้เฝ้าระวัง และหน้ากากส่งอากาศช่วยชีวิต!',
      'គ្មានការវាស់ឧស្ម័ន ហាមចូលជាដាច់ខាត! បញ្ចេញខ្យល់ អ្នកយាម និងម៉ាសខ្យល់ជួយជីវិត!',
      'Gazni o‘lchamasdan kirmang! Shamollatish, kuzatuvchi va havo niqobi hayotni saqlaydi!',
    ],
  ],
  [
    '멈추지 않으면 손대지 마라! 전원 차단·잠금(LOTO)이 생명줄이다!',
    [
      'Never touch a running machine! Power OFF & LOTO is your lifeline!',
      'Máy chưa dừng tuyệt đối không chạm tay! Ngắt nguồn và khóa LOTO là dây cứu sinh!',
      '设备未停严禁伸手！断电上锁挂牌(LOTO)是保命线！',
      'เครื่องไม่หยุด ห้ามเอามือแตะเด็ดขาด! ตัดไฟและล็อกกุญแจ (LOTO) คือสายช่วยชีวิต!',
      'ម៉ាស៊ីនមិនឈប់ ហាមប៉ះជាដាច់ខាត! ផ្តាច់ភ្លើង និងចាក់សោ (LOTO) គឺជាខ្សែជីវិត!',
      'To‘xtamagan mashinaga tegmang! Elektrni o‘chirish va LOTO qulfi hayotingiz garovidir!',
    ],
  ],
  [
    '보행자는 통로로! 지게차는 멈추고 확인 후 후진!',
    [
      'Pedestrians stay in walkways! Forklifts stop & check before reversing!',
      'Người đi bộ đi đúng làn! Xe nâng dừng hẳn và quan sát kỹ trước khi lùi!',
      '行人走专道！叉车倒车先停稳确认！',
      'คนเดินในทางเดินเท้า! รถโฟล์คลิฟท์หยุดและตรวจให้แน่ใจก่อนถอยหลัง!',
      'អ្នកដើរត្រូវដើរតាមផ្លូវថ្មើរជើង! រថយន្តលើកទំនិញត្រូវឈប់ និងពិនិត្យមុនថយក្រោយ!',
      'Piyodalar faqat yo‘lakdan yursin! Yuk ko‘targich orqaga yurishdan oldin to‘xtab tekshirsin!',
    ],
  ],
  [
    '두 발은 바닥에! 안전대는 전용 고리에! 난간 밟기 절대 금지!',
    [
      'Both feet on the deck! Clip harness to anchor! Never stand on guardrails!',
      'Hai chân đứng vững trên sàn! Móc dây an toàn vào móc chuyên dụng! Cấm trèo lên lan can!',
      '双脚站稳底板！安全带挂专用环！严禁踩踏护栏！',
      'ยืนสองเท้าบนพื้นกระเช้า! เกี่ยวเข็มขัดกับจุดยึด! ห้ามเหยียบราวกันตกเด็ดขาด!',
      'ឈរជើងទាំងពីរលើកម្រាល! ភ្ជាប់ខ្សែក្រវាត់នឹងកង! ហាមជាន់លើបង្កាន់ដៃជាដាច់ខាត!',
      'Ikki oyoq polda tursin! Kamarni maxsus ilgakka ulang! To‘siqqa aslo chiqmang!',
    ],
  ],
  [
    '사다리 맨 위는 절대 금지! 2인 1조·안전모·전원 차단부터!',
    [
      'Never stand on top ladder steps! Work in pairs, wear helmet & cut power first!',
      'Cấm đứng bậc trên cùng của thang! Làm 2 người, đội mũ bảo hộ và ngắt điện trước!',
      '严禁站立人字梯顶层！2人1组、戴安全帽、先断电验电！',
      'ห้ามเหยียบขั้นบนสุดของบันได! ทำคู่ 2 คน สวมหมวกนิรภัย และตัดไฟก่อนเสมอ!',
      'ហាមឈរលើកាំខាងលើបំផុតនៃជណ្តើរ! ធ្វើការ 2នាក់ ពាក់មួកសុវត្ថិភាព និងផ្តាច់ភ្លើងមុន!',
      'Narvonning eng ustki pog‘onasiga chiqmang! 2 kishi ishlang, kaska kiying va tokni o‘chiring!',
    ],
  ],
  [
    '대기 상태는 멈춤이 아니다! 전원 차단·잠금 없이 투입구 접근 금지!',
    [
      'Standby is NOT stopped! No hopper access without power OFF & LOTO!',
      'Chế độ chờ không phải là đã dừng! Cấm lại gần miệng nạp nếu chưa ngắt điện và khóa LOTO!',
      '待机不等于停机！未断电上锁严禁接近投料口！',
      'โหมดสแตนด์บายไม่ใช่เครื่องหยุด! ห้ามเข้าใกล้ช่องป้อนหากยังไม่ตัดไฟและล็อก LOTO!',
      'ស្ថានភាពរង់ចាំមិនមែនឈប់ទេ! ហាមចូលជិតមាត់ចាក់សំរាមបើមិនទាន់ផ្តាច់ភ្លើង និង LOTO!',
      'Kutish rejimi to‘xtash emas! Elektrni o‘chirib LOTO qulflamasdan bunker yaqiniga bormang!',
    ],
  ],
  [
    '차 뒤엔 서지 마라! 시동 끄고 고임목 확인 후 하역 시작!',
    [
      'Never stand behind a truck! Engine OFF & wheel chocks before loading!',
      'Đừng đứng sau xe tải! Tắt máy và chèn bánh trước khi bốc xếp!',
      '严禁站在车后！熄火垫好止轮木后再开始装卸！',
      'ห้ามยืนหลังรถบรรทุก! ดับเครื่องและหนุนล้อให้เรียบร้อยก่อนขนถ่าย!',
      'ហាមឈរពីក្រោយឡានដឹកទំនិញ! ពន្លត់ម៉ាស៊ីន និងដាក់កំណល់កង់មុនលើកទំនិញ!',
      'Yuk mashinasi orqasida turmang! Dvigatelni o‘chirib g‘ildirak tagiga tirgak qo‘ying!',
    ],
  ],

  // KOSHA Template T01~T12 generic slogans (for general API cases without specific equipment profile)
  [
    '발판 확보! 난간 설치! 안전고리 체결 전 고소작업 금지!',
    [
      'Secure platforms! Install guardrails! Clip your harness before work at height!',
      'Đảm bảo sàn thao tác! Lắp lan can! Không làm việc trên cao khi chưa móc dây an toàn!',
      '搭稳平台！装好护栏！未挂安全钩严禁高空作业！',
      'จัดพื้นทำงานให้มั่นคง! ติดตั้งราวกันตก! เกี่ยวเข็มขัดนิรภัยก่อนทำงานที่สูง!',
      'ធានាក្តារជាន់! ដំឡើងបង្កាន់ដៃ! ហាមធ្វើការលើទីខ្ពស់មុនភ្ជាប់ខ្សែក្រវាត់!',
      'Platformani mustahkamlang! To‘siq o‘rnating! Kamarni ulamasdan balandlikda ishlamang!',
    ],
  ],
  [
    '멈추고! 잠그고! 확인한 뒤에 손대자! (LOTO 필수)',
    [
      'Stop it! Lock it! Verify before touching! (LOTO required)',
      'Dừng máy! Khóa lại! Kiểm tra xong mới chạm tay! (Bắt buộc LOTO)',
      '停机！上锁！确认无误再动手！（LOTO必须）',
      'หยุด! ล็อก! ตรวจให้แน่ใจก่อนลงมือ! (ต้องทำ LOTO)',
      'បញ្ឈប់! ចាក់សោ! ពិនិត្យមុនប៉ះ! (ចាំបាច់ LOTO)',
      'To‘xtating! Qulflang! Tekshirgandan keyingina teging! (LOTO shart)',
    ],
  ],
  [
    '상부 장애물 확인! 장비 가동 반경 신체 접근 절대 금지!',
    [
      'Check overhead obstacles! Keep body out of equipment operating radius!',
      'Kiểm tra vật cản phía trên! Tuyệt đối không đưa cơ thể vào bán kính máy hoạt động!',
      '核查上部障碍物！严禁身体进入设备运转半径！',
      'ตรวจสิ่งกีดขวางด้านบน! ห้ามนำร่างกายเข้าในรัศมีเครื่องจักรทำงาน!',
      'ពិនិត្យឧបសគ្គខាងលើ! ហាមដាក់ខ្លួនចូលក្នុងរង្វង់គ្រឿងចក្រ!',
      'Yuqori to‘siqlarni tekshiring! Tanangizni uskuna ish radiusiga yaqinlashtirmang!',
    ],
  ],
  [
    '장비 반경 접근 금지! 사람과 차의 길을 확실히 나누자!',
    [
      'Stay out of equipment radius! Clearly separate people from vehicles!',
      'Cấm vào bán kính thiết bị! Tách bạch rõ đường người và đường xe!',
      '严禁靠近设备半径！人车通道务必彻底分离！',
      'ห้ามเข้าใกล้รัศมีเครื่องจักร! แยกทางคนกับทางรถให้ชัดเจน!',
      'ហាមចូលរង្វង់គ្រឿងចក្រ! បែងចែកផ្លូវមនុស្ស និងផ្លូវឡានឲ្យច្បាស់!',
      'Texnika radiusiga kirmang! Piyoda va transport yo‘lini aniq ajrating!',
    ],
  ],
  [
    '중량물 하부·전도 반경 출입 금지! 기울면 즉시 대피!',
    [
      'Stay out from under heavy loads & tipping zones! Evacuate immediately if tilting!',
      'Cấm vào dưới vật nặng và vùng có thể đổ! Thấy nghiêng phải tránh ngay lập tức!',
      '严禁进入重物下方及倾倒半径！遇倾斜立即撤离！',
      'ห้ามเข้าใต้ของหนักและเขตรัศมีล้ม! หากเอียงให้รีบหลบทันที!',
      'ហាមចូលក្រោមវត្ថុធ្ងន់ និងតំបន់ដួល! បើផ្អៀងត្រូវគេចភ្លាម!',
      'Og‘ir yuk osti va ag‘darilish zonasiga kirmang! Og‘ib ketsa darhol qoching!',
    ],
  ],
  [
    '흙막이 없이 굴착 진입 금지! 상·하 동시작업 절대 금지!',
    [
      'No trench entry without shoring! Never work simultaneously above and below!',
      'Cấm vào hố đào không chống vách! Tuyệt đối không làm việc đồng thời trên-dưới!',
      '无支护严禁进入基坑！严禁上下同时作业！',
      'ห้ามลงบ่อขุดที่ไม่มีค้ำยัน! ห้ามทำงานพร้อมกันทั้งบนและล่าง!',
      'ហាមចូលរណ្តៅគ្មានទម្រ! ហាមធ្វើការលើ-ក្រោមក្នុងពេលតែមួយ!',
      'Tayanchsiz chuqurga kirmang! Tepada va pastda bir vaqtda ishlamang!',
    ],
  ],
  [
    '장비 투하 중 하부 진입 금지! 상·하 동시작업 절대 엄금!',
    [
      'Never enter below during equipment dumping! No simultaneous upper/lower work!',
      'Cấm vào phía dưới khi máy đang đổ đất! Nghiêm cấm làm việc đồng thời trên-dưới!',
      '设备卸土时严禁进入下方！严禁上下交叉同时作业！',
      'ห้ามเข้าด้านล่างขณะเครื่องจักรเทดิน! ห้ามทำงานบน-ล่างพร้อมกันเด็ดขาด!',
      'ហាមចូលខាងក្រោមពេលគ្រឿងចក្រចាក់ដី! ហាមធ្វើការលើ-ក្រោមព្រមគ្នា!',
      'Texnika tuproq to‘kayotganda pastga kirmang! Tepa-pastda bir vaqtda ishlamang!',
    ],
  ],
  [
    '달기구 사전 점검! 인양물 하부·와이어 반경 출입 금지!',
    [
      'Inspect rigging gear first! Stay out from under lifted loads & wire snap zones!',
      'Kiểm tra thiết bị cẩu trước! Cấm vào dưới vật cẩu và vùng dây cáp bật!',
      '吊具提前点检！严禁进入吊物下方及钢丝绳弹射半径！',
      'ตรวจอุปกรณ์ยกก่อน! ห้ามเข้าใต้ของที่ยกและรัศมีสลิงดีด!',
      'ពិនិត្យឧបករណ៍ស្ទូចជាមុន! ហាមចូលក្រោមសម្ភារៈស្ទូច និងរង្វង់ខ្សែកាប!',
      'Ko‘tarish jihozlarini oldindan tekshiring! Yuk osti va tros radiusiga kirmang!',
    ],
  ],
  [
    '상·하 동시작업 금지! 낙하·비래 위험 반경 출입 통제!',
    [
      'No simultaneous upper/lower work! Keep out of falling & flying object zones!',
      'Cấm làm việc đồng thời trên-dưới! Kiểm soát chặt vùng vật rơi và bắn văng!',
      '严禁上下同时作业！严格管控高空坠物及飞溅风险区！',
      'ห้ามทำงานบน-ล่างพร้อมกัน! กั้นเขตอันตรายของตกและกระเด็น!',
      'ហាមធ្វើការលើ-ក្រោមព្រមគ្នា! ហាមចូលតំបន់គ្រោះថ្នាក់វត្ថុធ្លាក់ ឬខ្ទាត!',
      'Tepa-pastda bir vaqtda ishlamang! Tushuvchi va uchuvchi jismlar zonasini yoping!',
    ],
  ],
  [
    '화기·인화물 동시 작업 절대 금지! 설비 개방 전 잔압·고온 확인!',
    [
      'Never combine hot work with flammables! Check residual pressure & heat before opening!',
      'Tuyệt đối không làm việc phát lửa gần chất dễ cháy! Kiểm tra áp suất dư và nhiệt trước khi mở!',
      '严禁动火与易燃物同时作业！开盖前必查残压与高温！',
      'ห้ามทำงานมีประกายไฟใกล้สารไวไฟ! ตรวจแรงดันค้างและความร้อนก่อนเปิดอุปกรณ์!',
      'ហាមធ្វើការផ្សារជិតសារធាតុងាយឆេះ! ពិនិត្យសម្ពាធសេសសល់ និងកម្តៅមុនបើក!',
      'Olovli ishni yonuvchan moddalar bilan birga qilmang! Ochishdan oldin bosim va issiqlikni tekshiring!',
    ],
  ],
  [
    '전원 차단! 검전 확인! 절연 보호구 없이 충전부 접근 금지!',
    [
      'Cut power! Verify zero voltage! Never approach live parts without insulated PPE!',
      'Ngắt điện! Kiểm tra không còn điện! Cấm lại gần phần mang điện không có đồ bảo hộ cách điện!',
      '切断电源！验电确认！无绝缘护具严禁靠近带电体！',
      'ตัดไฟ! ตรวจว่าไม่มีไฟ! ห้ามเข้าใกล้จุดมีไฟโดยไม่มีอุปกรณ์ฉนวนป้องกัน!',
      'ផ្តាច់ភ្លើង! វាស់បញ្ជាក់គ្មានចរន្ត! ហាមចូលជិតផ្នែកមានភ្លើងគ្មានឧបករណ៍អ៊ីសូឡង់!',
      'Tokni o‘chiring! Kuchlanish yo‘qligini tekshiring! Izolyatsiya vositasisiz yaqinlashmang!',
    ],
  ],
  [
    '측정하고! 환기하고! 감시인 없으면 밀폐공간 출입 금지!',
    [
      'Test gas! Ventilate! Never enter a confined space without an outside watchperson!',
      'Đo khí! Thông gió! Không có người cảnh giới tuyệt đối không vào không gian kín!',
      '先测气！再通风！无外部监护人严禁进入密闭空间！',
      'ตรวจวัดก๊าซ! ระบายอากาศ! ไม่มีผู้เฝ้าระวังห้ามเข้าที่อับอากาศเด็ดขาด!',
      'វាស់ឧស្ម័ន! បញ្ចេញខ្យល់! គ្មានអ្នកឃ្លាំមើលហាមចូលកន្លែងបិទជិត!',
      'Gazni o‘lchang! Shamollating! Kuzatuvchisiz yopiq joyga aslo kirmang!',
    ],
  ],
  [
    '시동 차단·키 분리! 적재함 하부 진입 전 안전지주·안전블록 필수 체결!',
    [
      'Engine OFF & key out! Always lock safety props/blocks before entering under a raised cargo bed!',
      'Tắt máy & rút chìa khóa! Bắt buộc khóa thanh chống/khối an toàn trước khi vào dưới thùng xe!',
      '熄火拔钥匙！进入货箱下方前必装安全支柱与安全垫块！',
      'ดับเครื่องและถอดกุญแจ! ต้องล็อกขาค้ำ/แท่งนิรภัยก่อนเข้าใต้กระบะทุกครั้ง!',
      'ពន្លត់ម៉ាស៊ីន និងដកសោ! ត្រូវដាក់ជើងទ្រ/ដុំសុវត្ថិភាពជាមុនមុនចូលក្រោមទ្រុងឡាន!',
      'Dvigatelni o‘chirib kalitni oling! Kuzov ostiga kirishdan oldin tayanch/blokni albatta mahkamlang!',
    ],
  ],
  [
    '안전지지대 체결! 장비 가동·하강 반경 신체 접근 절대 금지!',
    [
      'Lock safety props! Keep all body parts out of equipment moving and lowering zones!',
      'Khóa thanh chống an toàn! Tuyệt đối không đưa cơ thể vào vùng máy hoạt động và hạ xuống!',
      '锁紧安全支架！严禁身体接近设备运行及下降半径！',
      'ล็อกขาค้ำนิรภัย! ห้ามนำร่างกายเข้าใกล้รัศมีการทำงานและการลดระดับของเครื่องจักรเด็ดขาด!',
      'ដាក់ជើងទ្រសុវត្ថិភាព! ហាមចូលជិតរង្វង់ដំណើរការ និងការទម្លាក់ចុះរបស់គ្រឿងចក្រដាច់ខាត!',
      'Xavfsizlik tayanchini mahkamlang! Texnika harakat va tushish radiusiga aslo yaqinlashmang!',
    ],
  ],
];

const MEASURE_TRANSLATION_MAP = buildLookupMap(MEASURE_ENTRIES);
const SLOGAN_TRANSLATION_MAP = buildLookupMap(SLOGAN_ENTRIES);
const TBM_TRANSLATION_MAP = buildLookupMap(STANDARD_TBM_I18N);

/**
 * Seasonal 1-line warning translations (Zero API).
 */
const SEASONAL_TRANSLATIONS: Record<
  Exclude<SeasonRiskId, 'always'>,
  Record<ActiveForeignLang, string>
> = {
  winter: {
    en: 'Winter Alert: Test O2/CO & ventilate heated curing areas; de-ice slippery walkways.',
    vi: 'Cảnh báo mùa đông: Đo khí O2/CO & thông gió khu dưỡng hộ; chống trơn trượt băng giá.',
    zh: '冬季警示：密闭养护区先测氧/CO并通风，结冰通道及时除雪防滑。',
    th: 'เตือนหน้าหนาว: วัดค่า O2/CO และระบายอากาศเขตบ่มคอนกรีต พร้อมป้องกันพื้นลื่นน้ำแข็ง',
    km: 'ប្រុងប្រយ័ត្នរដូវរងា៖ វាស់ O2/CO និងបញ្ចេញខ្យល់តំបន់កំដៅ និងការពារផ្លូវរអិលទឹកកក។',
    uz: 'Qish ogohlantirishi: Yopiq isitish joyida O2/CO o‘lchang va muzlagan yo‘llarni tozalang.',
  },
  thaw: {
    en: 'Thaw Season Alert: Inspect excavation slopes for cracks & shoring shifts before work.',
    vi: 'Cảnh báo mùa tan băng: Kiểm tra vết nứt taluy và khung chống sạt lở trước khi làm.',
    zh: '解冻期警示：作业前严查边坡裂缝与挡土支护变形，严防坍塌。',
    th: 'เตือนช่วงดินละลาย: ตรวจรอยร้าวบ่อขุดและค้ำยันกันดินพังก่อนเข้าทำงานทุกครั้ง',
    km: 'ប្រុងប្រយ័ត្នរដូវរលាយទឹកកក៖ ពិនិត្យស្នាមប្រេះដី និងទម្រការពារបាក់ដីមុនធ្វើការ។',
    uz: 'Erish mavsumi: Ishdan oldin qazish devoridagi yoriq va tayanchlarni tekshiring.',
  },
  monsoon: {
    en: 'Rainy Season Alert: Check GFCI/grounding on wet tools; drain trenches & prevent roof slips.',
    vi: 'Cảnh báo mùa mưa: Kiểm tra chống giật/tiếp địa thiết bị điện; thoát nước hố đào & chống trượt.',
    zh: '雨季警示：潮湿区核查漏电保护与接地，雨后排水防滑后再开工。',
    th: 'เตือนหน้าฝน: ตรวจเบรกเกอร์กันดูดและสายดิน ระบายน้ำบ่อขุด และระวังหลังคาลื่น',
    km: 'ប្រុងប្រយ័ត្នរដូវភ្លៀង៖ ពិនិត្យឌីសង់ទ័រការពារឆក់ បង្ហូរទឹករណ្តៅ និងការពាររអិល។',
    uz: 'Yomg‘ir mavsumi: Elektr asboblar himoyasini tekshiring, chuqurdan suvni chiqaring.',
  },
  heatwave: {
    en: 'Heatwave Alert: Follow Water-Shade-Rest (10-15 min/hr) and watch coworkers for heatstroke.',
    vi: 'Cảnh báo nắng nóng: Tuân thủ Nước-Bóng mát-Nghỉ ngơi (10-15 phút/giờ) phòng say nắng.',
    zh: '高温警示：落实饮水·遮阳·每小时休息10~15分钟，互查中暑征兆。',
    th: 'เตือนอากาศร้อนจัด: ปฏิบัติตามหลัก น้ำ-ร่มเงา-พัก (10-15 นาที/ชม.) ป้องกันโรคลมแดด',
    km: 'ប្រុងប្រយ័ត្នកំដៅខ្លាំង៖ អនុវត្ត ទឹក-ម្លប់-សម្រាក (10-15នាទី/ម៉ោង) ការពារខ្យល់គរ។',
    uz: 'Jazirama ogohlantirishi: Suv-Soya-Dam (soatiga 10-15 daqiqa) qoidasiga rioya qiling.',
  },
};

/**
 * Looks up a verified 1:1 foreign translation for an exact Korean preventive measure sentence.
 * Returns `null` for inline-edited, newly added, or unique KOSHA API sentences to prevent mistranslation.
 */
export function translateMeasureVerbatim(
  koMeasure: string,
  lang: ForeignLanguageCode
): string | null {
  if (lang === 'none') return null;
  const key = normalizeKoKey(koMeasure);
  if (!key) return null;
  const tuple = MEASURE_TRANSLATION_MAP.get(key);
  if (!tuple) return null;
  return tuple[LANG_INDEX[lang]] ?? null;
}

/**
 * Looks up a verified 1:1 foreign translation for an exact Korean worker slogan.
 * Returns `null` if unmatched so wrong-equipment slogans are never displayed.
 */
export function translateSloganVerbatim(
  koSlogan: string,
  lang: ForeignLanguageCode
): string | null {
  if (lang === 'none') return null;
  const key = normalizeKoKey(koSlogan);
  if (!key) return null;
  const tuple = SLOGAN_TRANSLATION_MAP.get(key);
  if (!tuple) return null;
  return tuple[LANG_INDEX[lang]] ?? null;
}

export function translateTbmVerbatim(
  koTbm: string,
  lang: ForeignLanguageCode
): string | null {
  if (lang === 'none') return null;
  const key = normalizeKoKey(koTbm);
  if (!key) return null;
  const tuple = TBM_TRANSLATION_MAP.get(key);
  if (!tuple) return null;
  return tuple[LANG_INDEX[lang]] ?? null;
}

export function getCaseTranslations(
  accidentCase: AccidentCase,
  lang: ForeignLanguageCode
): CaseTranslationPack | null {
  if (lang === 'none') return null;
  const koMeasures = accidentCase.preventive_measures || [];
  const measures = koMeasures.map((m) => translateMeasureVerbatim(m, lang));
  const matchedMeasureCount = measures.filter((t): t is string => Boolean(t)).length;
  const totalMeasureCount = koMeasures.length;
  const slogan = translateSloganVerbatim(accidentCase.worker_slogan || '', lang);
  const fallbackCoreRules =
    matchedMeasureCount === 0
      ? getEquipGroupCoreRules(accidentCase.equip_group, lang)
      : [];
  const koTbm = accidentCase.tbm_checklist || [];
  const tbm = koTbm.map((item) => translateTbmVerbatim(item, lang));
  const matchedTbmCount = tbm.filter((t): t is string => Boolean(t)).length;

  return {
    slogan,
    measures,
    matchedMeasureCount,
    totalMeasureCount,
    hasPartialOrSkippedMeasures: totalMeasureCount > 0 && matchedMeasureCount < totalMeasureCount,
    fallbackCoreRules,
    hasRenderedMeasureTranslations: matchedMeasureCount > 0 || fallbackCoreRules.length > 0,
    tbm,
    matchedTbmCount,
  };
}

export function getSeasonalTranslation(
  season: SeasonRiskId,
  lang: ForeignLanguageCode
): string | null {
  if (season === 'always' || lang === 'none') return null;
  return SEASONAL_TRANSLATIONS[season]?.[lang] ?? null;
}

export function getForeignLanguageNativeLabel(lang: ForeignLanguageCode): string {
  return FOREIGN_LANGUAGE_OPTIONS.find((o) => o.code === lang)?.nativeLabel ?? '';
}
