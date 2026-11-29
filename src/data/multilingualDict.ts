import { AccidentCase, ForeignLanguageCode, HazardType, SeasonRiskId } from '../types/safety';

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
  slogan: string;
  measures: [string, string, string, string];
}

/**
 * 100% offline static multilingual safety dictionary (Zero Translation API).
 * Provides authentic worker safety slogans & 4 key preventive measures per built-in case,
 * plus hazard-level fallbacks so newly uploaded custom JSON cases also render bilingual text immediately.
 */
const CASE_TRANSLATIONS: Record<string, Record<ActiveForeignLang, CaseTranslationPack>> = {
  'CON-001': {
    en: {
      slogan: 'Lock wheels! Check guardrails! Always climb down before moving!',
      measures: [
        'Climb down completely before moving scaffold; lock all 4 wheel brakes before work.',
        'Keep guardrails (90-120cm) and toe-boards installed on all 4 sides.',
        'Deploy outriggers firmly on level ground for scaffolds 2m or higher.',
        'Fasten helmet chinstrap and harness hook; verify in pairs before ascending.',
      ],
    },
    vi: {
      slogan: 'Khóa bánh xe! Kiểm tra lan can! Luôn xuống dưới trước khi di chuyển giàn giáo!',
      measures: [
        'Phải xuống khỏi giàn giáo trước khi di chuyển và khóa chặt cả 4 phanh bánh xe.',
        'Luôn lắp đầy đủ lan can an toàn 4 phía và tấm chắn chân.',
        'Mở rộng chân chống lật (outrigger) cố định chắc chắn khi làm việc từ 2m trở lên.',
        'Cài quai mũ bảo hộ và móc dây an toàn; kiểm tra chéo theo nhóm 2 người.',
      ],
    },
    zh: {
      slogan: '锁紧脚轮！检查护栏！移动脚手架前必须先下来！',
      measures: [
        '移动脚手架前作业人员必须全部下架，作业前锁死全部4个轮刹。',
        '作业平台四面必须全程保持安装安全护栏及踢脚板。',
        '脚手架高度2米及以上时，必须展开防倾倒支撑架并确认水平。',
        '高空作业系紧安全帽下颌带与安全带，落实两人互检。',
      ],
    },
    th: {
      slogan: 'ล็อกล้อให้แน่น! ตรวจราวกันตก! ลงจากนั่งร้านทุกครั้งก่อนเคลื่อนย้าย!',
      measures: [
        'ลงจากนั่งร้านก่อนเคลื่อนย้ายทุกครั้ง และล็อกเบรกล้อทั้ง 4 ล้อให้แน่นก่อนทำงาน',
        'ติดตั้งราวกันตกทั้ง 4 ด้านและแผ่นกันของตกให้ครบถ้วนเสมอ',
        'กางขาค้ำยันกันล้ม (Outrigger) ให้แนบพื้นเสมอกันเมื่อสูงตั้งแต่ 2 เมตรขึ้นไป',
        'รัดสายรัดคางหมวกนิรภัยและเกี่ยวเข็มขัดนิรภัย ตรวจเช็กคู่กัน 2 คน',
      ],
    },
    km: {
      slogan: 'ចាក់សោកង់! ពិនិត្យបង្កាន់ដៃ! ត្រូវចុះពីរន្ទាមុនពេលរំកិលជានិច្ច!',
      measures: [
        'ត្រូវចុះពីរន្ទាជាមុនសិនមុននឹងរំកិល ហើយចាក់សោហ្វ្រាំងកង់ទាំង ៤ មុនធ្វើការ។',
        'ត្រូវដំឡើងបង្កាន់ដៃសុវត្ថិភាពទាំង ៤ ជ្រុង និងក្តារទប់ជើងជានិច្ច។',
        'ត្រូវពង្រីកជើងទ្រការពារដួលឲ្យជាប់នឹងដីសម្រាប់រន្ទាខ្ពស់ចាប់ពី ២ម៉ែត្រឡើង។',
        'ពាក់មួកសុវត្ថិភាពរឹតខ្សែចង្កា និងខ្សែក្រវាត់សុវត្ថិភាពដោយពិនិត្យគ្នា ២នាក់។',
      ],
    },
    uz: {
      slogan: 'G‘ildiraklarni qulflang! To‘siqni tekshiring! Siljitishdan oldin pastga tushing!',
      measures: [
        'Havozani siljitishdan oldin albatta pastga tushing va ishdan oldin 4 g‘ildirak tormozini qulflang.',
        'Ish maydonchasining 4 tomonida xavfsizlik to‘siqlari va oyoq taxtalarini to‘liq o‘rnating.',
        '2 metrdan baland havozalarda ag‘darilishga qarshi tayanchlarni yerga mahkamlang.',
        'Kaska bog‘ichini taqing, himoya kamarini ulang va 2 kishi o‘zaro tekshiring.',
      ],
    },
  },
  'CON-002': {
    en: {
      slogan: 'No entry into unshored trenches! Check slope cracks after rain first!',
      measures: [
        'Install shoring/trench boxes or keep safe slope angle for excavations over 1.5m.',
        'Keep excavated soil, materials, and heavy equipment well away from trench edges.',
        'Inspect slopes for cracks, loose soil, or groundwater right after rain or vibration.',
        'Place escape ladders inside trenches and assign a dedicated top spotter.',
      ],
    },
    vi: {
      slogan: 'Cấm vào hố đào không có chống vách! Kiểm tra vết nứt đất sau mưa trước!',
      measures: [
        'Hố đào sâu từ 1,5m trở lên phải lắp khung chống sạt lở hoặc tạo độ dốc an toàn.',
        'Để đất đào, vật liệu và máy móc cách xa mép hố đào theo khoảng cách an toàn.',
        'Sau mưa hoặc rung chấn, quản lý phải kiểm tra vết nứt, rò nước trước khi làm.',
        'Đặt thang thoát hiểm trong hố đào và bố trí người cảnh giới phía trên.',
      ],
    },
    zh: {
      slogan: '无支护严禁下坑！雨后先查边坡裂缝与渗水！',
      measures: [
        '开挖深度1.5米以上必须先装挡土支护或按规范放坡。',
        '弃土、材料及重型机械必须远离坑边安全距离堆放与停靠。',
        '雨后或振动作业后，主管必须先排查边坡裂缝、松土与渗水。',
        '基坑内设置逃生爬梯并安排坑上专职监护人员。',
      ],
    },
    th: {
      slogan: 'ห้ามลงบ่อขุดที่ไม่มีค้ำยัน! ตรวจรอยร้าวดินหลังฝนตกก่อนทำงาน!',
      measures: [
        'ขุดลึกเกิน 1.5 ม. ต้องติดตั้งค้ำยันกันดินพังหรือทำลาดเอียงตามมาตรฐานก่อนลง',
        'กองดิน วัสดุ และเครื่องจักรหนักให้ห่างจากขอบบ่อขุดในระยะปลอดภัย',
        'หลังฝนตกหรือมีแรงสั่นสะเทือน ต้องตรวจรอยแตกและน้ำซึมที่ผนังดินก่อนเสมอ',
        'ติดตั้งบันไดหนีภัยในบ่อขุดและจัดผู้เฝ้าระวังด้านบนตลอดเวลา',
      ],
    },
    km: {
      slogan: 'ហាមចូលរណ្តៅជីកគ្មានទម្រការពារ! ពិនិត្យស្នាមប្រេះដីក្រោយភ្លៀងជាមុន!',
      measures: [
        'រណ្តៅជម្រៅលើស ១.៥ម ត្រូវដំឡើងទម្រទប់ដី ឬជីកជម្រាលសុវត្ថិភាពជាមុន។',
        'ត្រូវទុកដីជីក សម្ភារៈ និងគ្រឿងចក្រឲ្យឆ្ងាយពីមាត់រណ្តៅជីក។',
        'ក្រោយភ្លៀង ត្រូវពិនិត្យស្នាមប្រេះ និងទឹកជ្រាបលើជញ្ជាំងដីមុនចូលធ្វើការ។',
        'ដាក់ជណ្តើរសម្រាប់គេចខ្លួនក្នុងរណ្តៅ និងមានអ្នកឃ្លាំមើលនៅខាងលើ។',
      ],
    },
    uz: {
      slogan: 'Mustahkamlanmagan chuqurga kirmang! Yomg‘irdan keyin yoriqlarni tekshiring!',
      measures: [
        '1,5 m dan chuqur qazishda tayanch qalqon o‘rnating yoki xavfsiz qiyalik qiling.',
        'Qazilgan tuproq, material va og‘ir texnikani chuqur chetidan uzoqroqda saqlang.',
        'Yomg‘ir va tebranishdan so‘ng devorlardagi yoriq va suv sizishini tekshiring.',
        'Chuqur ichiga chiqish narvoni qo‘ying va tepada doimiy kuzatuvchi tayinlang.',
      ],
    },
  },
  'CON-003': {
    en: {
      slogan: 'Never step on skylights! No roof entry without covers, walkways & harness!',
      measures: [
        'Install sturdy covers or dedicated safety nets over all skylights before entry.',
        'Lay non-slip walkways at least 30cm wide and walk strictly on the boards.',
        'Install under-roof fall nets or horizontal lifelines and stay clipped in at all times.',
        'Place edge guardrails or warning markers and always work in pairs.',
      ],
    },
    vi: {
      slogan: 'Tuyệt đối không giẫm lên tấm lấy sáng! Không có nắp che, ván đi và dây an toàn thì cấm lên mái!',
      measures: [
        'Lắp nắp che chắc chắn hoặc lưới chống rơi trên tất cả tấm lấy sáng trước khi lên mái.',
        'Lắp ván đi chống trượt rộng tối thiểu 30cm và chỉ di chuyển trên ván.',
        'Lắp lưới chống rơi dưới mái hoặc dây cứu sinh ngang và móc dây an toàn liên tục.',
        'Lắp lan can mép mái, biển cảnh báo và làm việc theo nhóm 2 người.',
      ],
    },
    zh: {
      slogan: '严禁踩踏采光瓦！无盖板、走道板、安全带禁止上屋面！',
      measures: [
        '上屋面前须在所有采光窗上方铺设坚固盖板或专用防坠网。',
        '屋面通行路径铺设宽度30cm以上防滑走道板，严禁板外行走。',
        '屋面下方张挂安全平网，或架设水平生命绳全程系挂安全带。',
        '屋面临边设置护栏或警示标识，严格执行两人结伴作业。',
      ],
    },
    th: {
      slogan: 'ห้ามเหยียบแผ่นโปร่งแสงเด็ดขาด! ไม่มีฝาครอบ ทางเดิน และเข็มขัดนิรภัย ห้ามขึ้นหลังคา!',
      measures: [
        'ติดตั้งฝาครอบแข็งแรงหรือตาข่ายกันตกคลุมแผ่นโปร่งแสงทุกจุดก่อนขึ้นหลังคา',
        'วางแผ่นทางเดินกันลื่นกว้างอย่างน้อย 30 ซม. และเดินบนแผ่นทางเดินเท่านั้น',
        'ขึงตาข่ายกันตกใต้หลังคา หรือติดตั้งเชือกนิรภัยแนวนอนและเกี่ยวเข็มขัดตลอดเวลา',
        'ติดตั้งราวกันตกขอบหลังคาและทำงานเป็นคู่ 2 คนเสมอ',
      ],
    },
    km: {
      slogan: 'ហាមជាន់លើដំបូលពន្លឺជាដាច់ខាត! គ្មានគម្រប ក្តារដើរ និងខ្សែក្រវាត់ ហាមឡើងដំបូល!',
      measures: [
        'ត្រូវដាក់គម្របរឹងមាំ ឬសំណាញ់ការពារធ្លាក់លើដំបូលពន្លឺទាំងអស់ជាមុន។',
        'ត្រូវក្រាលក្តារដើរទទឹងយ៉ាងតិច ៣០ស.ម ហើយដើរតែលើក្តារប៉ុណ្ណោះ។',
        'ដាក់សំណាញ់ការពារក្រោមដំបូល ឬខ្សែជួយជីវិត និងពាក់ខ្សែក្រវាត់សុវត្ថិភាពជានិច្ច។',
        'ដាក់បង្កាន់ដៃគែមដំបូល និងធ្វើការជាគូ ២នាក់ជានិច្ច។',
      ],
    },
    uz: {
      slogan: 'Yorug‘lik oynasini aslo bosmang! Qopqoq, yo‘lak va kamarsiz tomga chiqmang!',
      measures: [
        'Tomga chiqishdan oldin barcha yorug‘lik oynalariga mustahkam qopqoq yoki to‘r o‘rnating.',
        'Kamida 30 sm kenglikdagi sirpanmaydigan yurish taxtalarini qo‘ying va faqat ulardan yuring.',
        'Tom ostiga himoya to‘ri yoki gorizontal arqon torting va kamarni doim ulang.',
        'Tom chetiga to‘siq qo‘ying va ishni albatta 2 kishi bo‘lib bajaring.',
      ],
    },
  },
  'CON-004': {
    en: {
      slogan: 'No entry without gas test! Ventilation, spotter & air-line mask save lives!',
      measures: [
        'Replace charcoal heaters with electric heaters whenever possible to prevent CO gas.',
        'Measure and record O2 (18-23.5%) and CO (<30ppm) before and during entry.',
        'Continuously ventilate with blowers; wear supplied-air respirators if air is unsafe.',
        'Post no-entry signs, station an outside spotter with radio & rescue gear.',
      ],
    },
    vi: {
      slogan: 'Không đo khí tuyệt đối không vào! Thông gió, người canh và mặt nạ cấp khí cứu mạng bạn!',
      measures: [
        'Thay thế bếp than bằng máy sưởi điện để tránh phát sinh khí độc CO.',
        'Đo nồng độ oxy (18~23,5%) và khí CO (<30ppm) trước và trong khi vào không gian kín.',
        'Thông gió cưỡng bức liên tục; đeo mặt nạ cấp khí nếu không khí chưa đạt chuẩn.',
        'Gắn biển cấm vào, bố trí người cảnh giới bên ngoài cùng bộ đàm và thiết bị cứu hộ.',
      ],
    },
    zh: {
      slogan: '不测气体严禁进入！通风、监护、送气面罩守护生命！',
      measures: [
        '尽量以电热风机替代炭炉养护，从源头杜绝一氧化碳产生。',
        '进出前后必须使用复合气体检测仪测量并记录氧气及CO浓度。',
        '持续机械强制通风，空气未达标时必须佩戴送风式呼吸器结伴作业。',
        '入口悬挂禁止入内标识，外部专人监护并备齐对讲机与救援装备。',
      ],
    },
    th: {
      slogan: 'ไม่ตรวจวัดก๊าซ ห้ามเข้าเด็ดขาด! ระบายอากาศ ผู้เฝ้าระวัง และหน้ากากส่งอากาศช่วยชีวิต!',
      measures: [
        'หลีกเลี่ยงเตาถ่านและเปลี่ยนเป็นเครื่องเป่าลมร้อนไฟฟ้าเพื่อป้องกันก๊าซ CO',
        'ตรวจวัดและบันทึกค่าออกซิเจน (18-23.5%) และก๊าซ CO (<30ppm) ก่อนและระหว่างเข้าทำงาน',
        'เปิดพัดลมระบายอากาศตลอดเวลา และสวมหน้ากากส่งอากาศหากอากาศยังไม่ปลอดภัย',
        'ติดป้ายห้ามเข้า จัดผู้เฝ้าระวังด้านนอกพร้อมวิทยุสื่อสารและอุปกรณ์กู้ภัย',
      ],
    },
    km: {
      slogan: 'គ្មានការវាស់ឧស្ម័ន ហាមចូលជាដាច់ខាត! បញ្ចេញខ្យល់ អ្នកយាម និងម៉ាសខ្យល់ជួយជីវិត!',
      measures: [
        'ជៀសវាងការប្រើធ្យូងដុត ហើយប្តូរទៅម៉ាស៊ីនកំដៅអគ្គិសនីដើម្បីការពារឧស្ម័ន CO។',
        'វាស់កម្រិតអុកស៊ីសែន (18-23.5%) និង CO (<30ppm) មុន និងពេលកំពុងចូល។',
        'បើកកង្ហារបញ្ចេញខ្យល់ជានិច្ច និងពាក់ម៉ាសផ្គត់ផ្គង់ខ្យល់បើខ្យល់មិនទាន់សុវត្ថិភាព។',
        'ដាក់ស្លាកហាមចូល មានអ្នកឃ្លាំមើលខាងក្រៅ វិទ្យុទាក់ទង និងឧបករណ៍សង្គ្រោះ។',
      ],
    },
    uz: {
      slogan: 'Gazni o‘lchamasdan kirmang! Shamollatish, kuzatuvchi va havo niqobi hayotni saqlaydi!',
      measures: [
        'Is gazi (CO) chiqmasligi uchun ko‘mir pechi o‘rniga elektr isitkichdan foydalaning.',
        'Kirishdan oldin va ish vaqtida kislorod (18-23,5%) va CO (<30ppm) miqdorini o‘lchang.',
        'Majburiy shamollatishni yoqing; havo xavfsiz bo‘lmasa havo beruvchi niqob taqing.',
        'Kirish joyiga taqiq belgisini iling, tashqarida kuzatuvchi va qutqaruv jihozini tayyorlang.',
      ],
    },
  },
  'MFG-001': {
    en: {
      slogan: 'Never touch a running machine! Power OFF & LOTO is your lifeline!',
      measures: [
        'Shut off main power and apply personal Lock & Tag (LOTO) before cleaning or repair.',
        'Keep full guards with safety interlocks over all pulley and roller pinch points.',
        'Install and test emergency pull-cord stop switches along the entire conveyor.',
        'Avoid loose sleeves and cotton gloves near rotating parts; never clean while running.',
      ],
    },
    vi: {
      slogan: 'Máy chưa dừng tuyệt đối không chạm tay! Ngắt nguồn và khóa LOTO là dây cứu sinh!',
      measures: [
        'Ngắt nguồn điện chính, khóa cá nhân (LOTO) và treo biển báo trước khi vệ sinh, sửa chữa.',
        'Lắp nắp che kín có công tắc liên động tại mọi điểm kẹp của puly và con lăn.',
        'Lắp đặt và kiểm tra dây kéo dừng khẩn cấp dọc theo toàn bộ băng tải.',
        'Không mặc áo rộng hay đeo găng tay vải gần bộ phận quay; cấm vệ sinh khi máy đang chạy.',
      ],
    },
    zh: {
      slogan: '设备未停严禁伸手！断电上锁挂牌(LOTO)是保命线！',
      measures: [
        '清扫、检修、除异物前必须切断主电源并执行个人上锁挂牌(LOTO)。',
        '皮带轮与滚筒咬合点全面安装密闭防护罩及开盖即停联锁装置。',
        '输送机全线配备并定期点检拉绳式急停开关。',
        '严禁戴线手套或穿宽松袖口靠近旋转部位，严禁运转中清扫。',
      ],
    },
    th: {
      slogan: 'เครื่องไม่หยุด ห้ามเอามือแตะเด็ดขาด! ตัดไฟและล็อกกุญแจ (LOTO) คือสายช่วยชีวิต!',
      measures: [
        'ตัดไฟหลัก ล็อกกุญแจส่วนตัว (LOTO) และติดป้ายเตือนก่อนทำความสะอาดหรือซ่อมบำรุง',
        'ติดตั้งฝาครอบนิรภัยพร้อมสวิตช์อินเตอร์ล็อกปิดจุดหนีบของลูกกลิ้งและพูลเลย์ทั้งหมด',
        'ติดตั้งและทดสอบสายดึงหยุดฉุกเฉินตลอดแนวสายพานลำเลียง',
        'ห้ามสวมถุงมือผ้าหรือเสื้อหลวมใกล้จุดหมุน และห้ามทำความสะอาดขณะเครื่องทำงาน',
      ],
    },
    km: {
      slogan: 'ម៉ាស៊ីនមិនឈប់ ហាមប៉ះជាដាច់ខាត! ផ្តាច់ភ្លើង និងចាក់សោ (LOTO) គឺជាខ្សែជីវិត!',
      measures: [
        'ផ្តាច់ភ្លើងមេ ចាក់សោផ្ទាល់ខ្លួន (LOTO) និងព្យួរស្លាកព្រមានមុនសម្អាត ឬជួសជុល។',
        'ដំឡើងគម្របការពារជិត និងប្រព័ន្ធឈប់ស្វ័យប្រវត្តិលើចំណុចកៀបទាំងអស់។',
        'ដំឡើង និងពិនិត្យខ្សែទាញបញ្ឈប់បន្ទាន់តាមបណ្តោយខ្សែពានទាំងមូល។',
        'ហាមពាក់ស្រោមដៃក្រណាត់ ឬអាវរលុងជិតផ្នែកវិល និងហាមសម្អាតពេលម៉ាស៊ីនកំពុងដើរ។',
      ],
    },
    uz: {
      slogan: 'To‘xtamagan mashinaga tegmang! Elektrni o‘chirish va LOTO qulfi hayotingiz garovidir!',
      measures: [
        'Tozalash va ta’mirlashdan oldin asosiy elektrni o‘chiring hamda shaxsiy qulf (LOTO) osing.',
        'Barcha rolik va shkiv qisilish nuqtalariga blokirovkali himoya qopqog‘i o‘rnating.',
        'Konveyer bo‘ylab favqulodda to‘xtatish troslarini o‘rnating va sinab turing.',
        'Aylanuvchi qismlar yonida keng yeng va ip qo‘lqop kiymang; ishlab turganda tozalamang.',
      ],
    },
  },
  'MFG-002': {
    en: {
      slogan: 'Pedestrians stay in walkways! Forklifts stop & check before reversing!',
      measures: [
        'Physically separate pedestrian lanes and prohibit walking inside forklift zones.',
        'Inspect backup alarms, BlueSpot warning lights, and rear cameras daily.',
        'Make a full stop and sound the horn at intersections; use a signaler in blind spots.',
        'Wear seatbelts at all times, obey speed limits, and keep forks 15-20cm off the floor.',
      ],
    },
    vi: {
      slogan: 'Người đi bộ đi đúng làn! Xe nâng dừng hẳn và quan sát kỹ trước khi lùi!',
      measures: [
        'Phân tách rõ lối đi bộ bằng rào chắn/vạch sơn; cấm đi vào khu vực xe nâng hoạt động.',
        'Kiểm tra hàng ngày còi lùi, đèn cảnh báo BlueSpot và camera lùi.',
        'Dừng hẳn và bấm còi tại ngã tư; bố trí người dẫn đường ở khu vực khuất tầm nhìn.',
        'Luôn thắt dây an toàn, tuân thủ tốc độ giới hạn và giữ càng nâng cách đất 15~20cm.',
      ],
    },
    zh: {
      slogan: '行人走专道！叉车倒车先停稳确认！',
      measures: [
        '用护栏或划线明确区分人行通道，严禁行人进入叉车作业区。',
        '每日点检倒车蜂鸣器、蓝光警示灯(BlueSpot)及倒车影像是否正常。',
        '交叉路口必须一停二鸣笛三通过，视线受阻时安排专职引导员。',
        '驾驶全程系好安全带、严守限速，行驶时货叉保持离地15~20cm。',
      ],
    },
    th: {
      slogan: 'คนเดินในทางเดินเท้า! รถโฟล์คลิฟท์หยุดและตรวจให้แน่ใจก่อนถอยหลัง!',
      measures: [
        'แยกทางเดินเท้ากับทางรถโฟล์คลิฟท์ให้ชัดเจน ห้ามคนเดินเข้าเขตทำงานของรถ',
        'ตรวจเสียงเตือนถอยหลัง ไฟเตือน BlueSpot และกล้องมองหลังทุกวันก่อนใช้งาน',
        'หยุดรถและบีบแตรทุกทางแยก และจัดคนให้สัญญาณในจุดอับสายตา',
        'คาดเข็มขัดนิรภัยทุกครั้ง จำกัดความเร็ว และยกงาสูงจากพื้น 15-20 ซม. ขณะขับ',
      ],
    },
    km: {
      slogan: 'អ្នកដើរត្រូវដើរតាមផ្លូវថ្មើរជើង! រថយន្តលើកទំនិញត្រូវឈប់ និងពិនិត្យមុនថយក្រោយ!',
      measures: [
        'បែងចែកផ្លូវថ្មើរជើងឲ្យច្បាស់ និងហាមដើរចូលតំបន់រថយន្តលើកទំនិញធ្វើការ។',
        'ពិនិត្យសំឡេងរោទ៍ថយក្រោយ ភ្លើងព្រមាន BlueSpot និងកាមេរ៉ាជារៀងរាល់ថ្ងៃ។',
        'ឈប់ និងស៊ីផ្លេនៅផ្លូវប្រសព្វ ព្រមទាំងមានអ្នកផ្តល់សញ្ញានៅកន្លែងងងឹតភ្នែក។',
        'ពាក់ខ្សែក្រវាត់សុវត្ថិភាព គោរពល្បឿនកំណត់ និងរក្សាជើងលើកខ្ពស់ពីដី 15-20ស.ម។',
      ],
    },
    uz: {
      slogan: 'Piyodalar faqat yo‘lakdan yursin! Yuk ko‘targich orqaga yurishdan oldin to‘xtab tekshirsin!',
      measures: [
        'Piyodalar yo‘lagini aniq ajrating va yuk ko‘targich hududiga kirishni taqiqlang.',
        'Orqaga yurish signali, BlueSpot chirog‘i va orqa kamerani har kuni tekshiring.',
        'Chorrahada to‘liq to‘xtab signal bering; ko‘rinmaydigan joyda yo‘l ko‘rsatuvchi qo‘ying.',
        'Xavfsizlik kamarini taqing, tezlikka rioya qiling va vilkani yerdan 15-20 sm baland tuting.',
      ],
    },
  },
  'MFG-003': {
    en: {
      slogan: 'Both feet on the deck! Clip harness to anchor! Never stand on guardrails!',
      measures: [
        'Never climb onto guardrails or place ladders/boxes inside the aerial lift basket.',
        'Attach safety harness to the dedicated basket anchor and fasten helmet chinstrap.',
        'Inspect anti-entrapment limit bars, emergency lowering, and tilt alarms daily.',
        'If blocked below, stop work and switch to an articulating boom lift instead of reaching out.',
      ],
    },
    vi: {
      slogan: 'Hai chân đứng vững trên sàn! Móc dây an toàn vào móc chuyên dụng! Cấm trèo lên lan can!',
      measures: [
        'Tuyệt đối không giẫm lên lan can hoặc đặt thêm thang, bục lên sàn xe nâng người.',
        'Móc dây an toàn vào điểm neo trong giỏ và cài chặt quai mũ bảo hộ ngay khi lên.',
        'Kiểm tra hàng ngày thanh chống kẹp trần, van hạ khẩn cấp và còi báo nghiêng.',
        'Khi bị vướng phía dưới, không với người mà chuyển sang xe nâng cần gập phù hợp.',
      ],
    },
    zh: {
      slogan: '双脚站稳底板！安全带挂专用环！严禁踩踏护栏！',
      measures: [
        '高空作业车内严禁踩踏护栏或在平台内垫放梯子、垫块作业。',
        '登车即刻将安全带系挂在平台专用挂点，并系紧安全帽下颌带。',
        '每日点检防过升挤压装置、紧急下降阀及倾斜报警功能。',
        '下部设备阻碍无法靠近时，严禁探身作业，应更换曲臂式作业车。',
      ],
    },
    th: {
      slogan: 'ยืนสองเท้าบนพื้นกระเช้า! เกี่ยวเข็มขัดกับจุดยึด! ห้ามเหยียบราวกันตกเด็ดขาด!',
      measures: [
        'ห้ามเหยียบราวกันตกหรือวางบันไดเสริมบนกระเช้ารถกระเช้าไฟฟ้าโดยเด็ดขาด',
        'เกี่ยวเข็มขัดนิรภัยเข้ากับจุดยึดภายในกระเช้าและรัดสายรัดคางหมวกนิรภัยทันที',
        'ตรวจเช็กอุปกรณ์กันหนีบด้านบน ระบบลดระดับฉุกเฉิน และสัญญาณเตือนเอียงทุกวัน',
        'หากเข้าไม่ถึงจุดซ่อม ห้ามเอื้อมตัวออกนอกราว ให้เปลี่ยนใช้รถกระเช้าแบบบูมพับ',
      ],
    },
    km: {
      slogan: 'ឈរជើងទាំងពីរលើកម្រាល! ភ្ជាប់ខ្សែក្រវាត់នឹងកង! ហាមជាន់លើបង្កាន់ដៃជាដាច់ខាត!',
      measures: [
        'ហាមជាន់លើបង្កាន់ដៃ ឬដាក់ជណ្តើរបន្ថែមលើកម្រាលរថយន្តលើកមនុស្សជាដាច់ខាត។',
        'ភ្ជាប់ខ្សែក្រវាត់សុវត្ថិភាពទៅកងក្នុងកន្ត្រក និងរឹតខ្សែមួកសុវត្ថិភាពភ្លាម។',
        'ពិនិត្យឧបករណ៍ការពារកៀបលើ ប្រព័ន្ធបន្ទាបបន្ទាន់ និងសញ្ញាព្រមានផ្អៀងរាល់ថ្ងៃ។',
        'បើមិនដល់កន្លែងជួសជុល ហាមលូកខ្លួនចេញ ត្រូវប្តូរទៅរថយន្តលើកដៃបត់វិញ។',
      ],
    },
    uz: {
      slogan: 'Ikki oyoq polda tursin! Kamarni maxsus ilgakka ulang! To‘siqqa aslo chiqmang!',
      measures: [
        'Hech qachon platforma to‘sig‘iga chiqmang va ichiga narvon yoki quti qo‘ymang.',
        'Kamar ilgagini savat ichidagi maxsus halqaga ulang va kaska bog‘ichini mahkamlang.',
        'Haddan ziyod ko‘tarilishdan himoya, favqulodda tushirish va qiyalik signalini har kuni tekshiring.',
        'Pastda to‘siq bo‘lsa, cho‘zilib ishlamang — bukiluvchi strelali ko‘targichga almashtiring.',
      ],
    },
  },
  'SVC-001': {
    en: {
      slogan: 'Never stand on top ladder steps! Work in pairs, wear helmet & cut power first!',
      measures: [
        'Use ladders for access only; for light work up to 3.5m use outriggers and 2-person support.',
        'Never stand on the top step or the step directly below it; switch to a work platform.',
        'Switch OFF and lock the breaker, then verify zero voltage with a tester before work.',
        'Always wear a helmet with fastened chinstrap and clear slippery floors first.',
      ],
    },
    vi: {
      slogan: 'Cấm đứng bậc trên cùng của thang! Làm 2 người, đội mũ bảo hộ và ngắt điện trước!',
      measures: [
        'Ưu tiên dùng giàn làm việc; nếu bắt buộc dùng thang (≤3,5m) phải có chân chống và 2 người giữ.',
        'Tuyệt đối không đứng lên bậc trên cùng và bậc kế tiếp của thang chữ A.',
        'Ngắt aptomat tại tủ điện, khóa lại và dùng bút thử điện kiểm tra không còn điện.',
        'Luôn đội mũ bảo hộ cài quai và lau sạch sàn trơn trước khi đặt thang.',
      ],
    },
    zh: {
      slogan: '严禁站立人字梯顶层！两人配合、戴安全帽、先断电验电！',
      measures: [
        '作业优先选用移动工作台；确需使用梯子(≤3.5m)须加装防倒支腿并两人配合。',
        '严禁站立在人字梯最顶层及次顶层踏板上作业。',
        '更换灯具前必须断开配电箱断路器、上锁并用验电笔确认无电。',
        '即使2米以下也须系紧安全帽下颌带，并清除地面水渍防滑。',
      ],
    },
    th: {
      slogan: 'ห้ามเหยียบขั้นบนสุดของบันได! ทำคู่ 2 คน สวมหมวกนิรภัย และตัดไฟก่อนเสมอ!',
      measures: [
        'ใช้บันไดเพื่อขึ้นลงเท่านั้น หากจำเป็นต้องทำงานเบา (≤3.5 ม.) ต้องมีขาค้ำและคนจับด้านล่าง',
        'ห้ามยืนบนขั้นบนสุดและขั้นรองลงมาของบันไดทรง A ให้เปลี่ยนใช้นั่งร้านแทน',
        'ปิดและล็อกเบรกเกอร์ที่ตู้ไฟ พร้อมใช้ไขควงวัดไฟตรวจว่าไม่มีไฟก่อนทุกครั้ง',
        'สวมหมวกนิรภัยรัดสายคางและเช็ดพื้นลื่นให้แห้งก่อนตั้งบันได',
      ],
    },
    km: {
      slogan: 'ហាមឈរលើកាំខាងលើបំផុតនៃជណ្តើរ! ធ្វើការ ២នាក់ ពាក់មួកសុវត្ថិភាព និងផ្តាច់ភ្លើងមុន!',
      measures: [
        'ប្រើជណ្តើរសម្រាប់ឡើងចុះប៉ុណ្ណោះ បើចាំបាច់ត្រូវមានជើងទ្រ និងមនុស្ស ២នាក់ទប់ខាងក្រោម។',
        'ហាមឈរលើកាំលើបំផុត និងកាំទីពីរពីលើនៃជណ្តើរអក្សរ A ជាដាច់ខាត។',
        'ផ្តាច់ឌីសង់ទ័រនៅទូភ្លើង ចាក់សោ និងប្រើឧបករណ៍វាស់ភ្លើងបញ្ជាក់ថាគ្មានចរន្ត។',
        'ពាក់មួកសុវត្ថិភាពរឹតខ្សែចង្កា និងសម្អាតកម្រាលរអិលមុនដាក់ជណ្តើរ។',
      ],
    },
    uz: {
      slogan: 'Narvonning eng ustki pog‘onasiga chiqmang! 2 kishi ishlang, kaska kiying va tokni o‘chiring!',
      measures: [
        'Imkon qadar ish platformasidan foydalaning; narvonda (≤3,5 m) 2 kishi va tayanch bilan ishlang.',
        'A-shaklli narvonning eng yuqori va undan pastki pog‘onasiga aslo chiqmang.',
        'Chiroq almashtirishdan oldin avtomatni o‘chiring va indikator bilan tok yo‘qligini tekshiring.',
        'Kaska bog‘ichini taqing va sirpanchiq polni oldindan tozalang.',
      ],
    },
  },
  'SVC-002': {
    en: {
      slogan: 'Standby is NOT stopped! No hopper access without power OFF & LOTO!',
      measures: [
        'Shut off main power, apply LOTO lock, and release hydraulic pressure before clearing jams.',
        'Keep hopper door safety interlocks working at all times; never bypass sensors.',
        'Install guardrails & E-stops around hoppers; never put hands or feet inside.',
        'Use long dedicated hooks from outside the hazard zone and work in pairs.',
      ],
    },
    vi: {
      slogan: 'Chế độ chờ không phải là đã dừng! Cấm lại gần miệng nạp nếu chưa ngắt điện và khóa LOTO!',
      measures: [
        'Ngắt nguồn điện chính, khóa LOTO và xả áp thủy lực trước khi xử lý kẹt rác.',
        'Duy trì công tắc liên động cửa nạp hoạt động bình thường; cấm vô hiệu hóa cảm biến.',
        'Lắp lan can, nút dừng khẩn cấp quanh phễu nạp; tuyệt đối không đưa tay chân vào trong.',
        'Đứng ngoài vùng nguy hiểm dùng móc dài chuyên dụng và làm việc theo nhóm 2 người.',
      ],
    },
    zh: {
      slogan: '待机不等于停机！未断电上锁严禁接近投料口！',
      measures: [
        '处理卡料或清扫前必须切断主电源、执行LOTO上锁并释放液压余压。',
        '确保投料口检修门安全联锁完好，严禁屏蔽或短接传感器。',
        '投料口周边设护栏与急停按钮，严禁将手脚伸入料斗内部。',
        '站在外部安全区使用专用长钩处理卡料，并严格两人监护作业。',
      ],
    },
    th: {
      slogan: 'โหมดสแตนด์บายไม่ใช่เครื่องหยุด! ห้ามเข้าใกล้ช่องป้อนหากยังไม่ตัดไฟและล็อก LOTO!',
      measures: [
        'ตัดไฟหลัก ล็อกกุญแจ LOTO และปล่อยแรงดันไฮดรอลิกก่อนแก้ไขของติดขัดทุกครั้ง',
        'ดูแลสวิตช์อินเตอร์ล็อกฝาช่องป้อนให้ใช้งานได้เสมอ ห้ามปิดหรือดัดแปลงเซ็นเซอร์',
        'ติดตั้งราวกันตกและปุ่มหยุดฉุกเฉิน ห้ามยื่นมือหรือเท้าเข้าในช่องป้อนเด็ดขาด',
        'ใช้ตะขอด้ามยาวจากภายนอกเขตอันตราย และทำงานเป็นคู่ 2 คน',
      ],
    },
    km: {
      slogan: 'ស្ថានភាពរង់ចាំមិនមែនឈប់ទេ! ហាមចូលជិតមាត់ចាក់សំរាមបើមិនទាន់ផ្តាច់ភ្លើង និង LOTO!',
      measures: [
        'ផ្តាច់ភ្លើងមេ ចាក់សោ LOTO និងបញ្ចេញសម្ពាធប្រេងមុនដោះសំរាមជាប់។',
        'រក្សាប្រព័ន្ធឈប់ស្វ័យប្រវត្តិទ្វារមាត់ចាក់ឲ្យដំណើរការជានិច្ច ហាមបិទសេនស័រ។',
        'ដំឡើងបង្កាន់ដៃ និងប៊ូតុងបញ្ឈប់បន្ទាន់ ហាមលូកដៃ ឬជើងចូលក្នុងមាត់ចាក់។',
        'ប្រើទំពក់ដងវែងពីខាងក្រៅតំបន់គ្រោះថ្នាក់ និងធ្វើការជាគូ ២នាក់។',
      ],
    },
    uz: {
      slogan: 'Kutish rejimi to‘xtash emas! Elektrni o‘chirib LOTO qulflamasdan bunker yaqiniga bormang!',
      measures: [
        'Tiqilib qolgan chiqindini olishdan oldin tokni o‘chiring, LOTO qulflang va bosimni tushiring.',
        'Qopqoq blokirovkasini doim soz holda saqlang; sensorlarni aslo o‘chirmang.',
        'Bunker atrofida to‘siq va favqulodda to‘xtatish tugmasi bo‘lsin; qo‘l-oyoq tiqmang.',
        'Xavfsiz tashqi hududdan uzun maxsus ilgak bilan va 2 kishi bo‘lib ishlang.',
      ],
    },
  },
  'SVC-003': {
    en: {
      slogan: 'Never stand behind a truck! Engine OFF & wheel chocks before loading!',
      measures: [
        'Never stand behind reversing trucks or under docks; guide from a visible side zone.',
        'Start loading only after full stop, engine OFF, wheel chocks placed, and dock locked.',
        'Separate forklift paths from checking areas and wear high-visibility vests.',
        'Prevent accidental truck departure by collecting keys or designating driver wait areas.',
      ],
    },
    vi: {
      slogan: 'Đừng đứng sau xe tải! Tắt máy và chèn bánh trước khi bốc xếp!',
      measures: [
        'Cấm đứng sau xe tải đang lùi hoặc dưới gầm dock; dẫn đường từ bên hông dễ thấy.',
        'Chỉ cho xe nâng vào sau khi xe tải dừng hẳn, tắt máy, chèn bánh và khóa cầu dẫn.',
        'Tách biệt làn xe nâng với khu kiểm hàng và mặc áo phản quang khi làm việc.',
        'Thu chìa khóa hoặc bố trí phòng chờ tài xế để tránh xe tải tự ý khởi hành.',
      ],
    },
    zh: {
      slogan: '严禁站在车后！熄火垫好止轮木后再开始装卸！',
      measures: [
        '货车倒车靠台时严禁站在车后及月台下方，引导员须在侧面安全区指挥。',
        '确认停稳、熄火、垫好止轮木并锁定登车桥后，方可允许叉车进出装卸。',
        '明确区分叉车通道与理货区，全员穿戴高可视反光背心。',
        '实行司机候车室或钥匙暂管制度，防止装卸中货车误启动。',
      ],
    },
    th: {
      slogan: 'ห้ามยืนหลังรถบรรทุก! ดับเครื่องและหนุนล้อให้เรียบร้อยก่อนขนถ่าย!',
      measures: [
        'ห้ามยืนหลังรถบรรทุกขณะถอยเข้าชานชาลา ให้ยืนให้สัญญาณจากด้านข้างที่คนขับมองเห็น',
        'เริ่มขนถ่ายได้เมื่อรถหยุดสนิท ดับเครื่อง วางหมอนหนุนล้อ และล็อกสะพานปรับระดับแล้ว',
        'แยกทางเดินรถโฟล์คลิฟท์ออกจากจุดตรวจสินค้า และสวมเสื้อสะท้อนแสงทุกคน',
        'เก็บกุญแจรถหรือจัดห้องพักคนขับเพื่อป้องกันรถบรรทุกออกตัวโดยไม่ตั้งใจ',
      ],
    },
    km: {
      slogan: 'ហាមឈរពីក្រោយឡានដឹកទំនិញ! ពន្លត់ម៉ាស៊ីន និងដាក់កំណល់កង់មុនលើកទំនិញ!',
      measures: [
        'ហាមឈរពីក្រោយឡានពេលថយក្រោយ ត្រូវឈរផ្តល់សញ្ញាពីចំហៀងដែលអ្នកបើកមើលឃើញ។',
        'ចាប់ផ្តើមលើកទំនិញតែពេលឡានឈប់ស្ងៀម ពន្លត់ម៉ាស៊ីន ដាក់កំណល់កង់ និងចាក់សោស្ពាន។',
        'បែងចែកផ្លូវរថយន្តលើកទំនិញពីកន្លែងពិនិត្យទំនិញ និងពាក់អាវចំណាំងផ្លាត។',
        'រក្សាសោឡាន ឬកំណត់កន្លែងរង់ចាំសម្រាប់អ្នកបើក ដើម្បីការពារឡានចេញដំណើរដោយចៃដន្យ។',
      ],
    },
    uz: {
      slogan: 'Yuk mashinasi orqasida turmang! Dvigatelni o‘chirib g‘ildirak tagiga tirgak qo‘ying!',
      measures: [
        'Orqaga yurayotgan yuk mashinasi orqasida turmang; haydovchiga ko‘rinadigan yon tomondan boshqaring.',
        'To‘liq to‘xtab, dvigatel o‘chirilgach va g‘ildirak tirgagi qo‘yilgach yuklashni boshlang.',
        'Yuk ko‘targich yo‘lini tekshiruv zonasidan ajrating va nur qaytaruvchi nimcha kiying.',
        'Yuklash paytida mashina yurib ketmasligi uchun kalitni oling yoki haydovchini kutish xonasiga qo‘ying.',
      ],
    },
  },
};

/**
 * Equipment-specific 6-language translation packs (Zero API) so cargo vehicles,
 * excavators, construction machinery, cranes, ladders, and forklifts never cross-contaminate
 * in bilingual mode.
 */
const EQUIPMENT_FALLBACK_TRANSLATIONS: Record<
  'cargo_vehicle' | 'excavator' | 'construction_machinery' | 'crane' | 'forklift' | 'ladder',
  Record<ActiveForeignLang, CaseTranslationPack>
> = {
  cargo_vehicle: {
    en: {
      slogan: 'Stay out of blind spots! Use a spotter & wheel chocks every time!',
      measures: [
        'Physically separate truck/trailer lanes from walkways and block blind-spot entry.',
        'Assign a dedicated spotter for reversing and right turns with unified hand signals.',
        'Check backup cameras, reverse alarms, blind-spot mirrors, and brakes daily; obey speed limits.',
        'Turn engine OFF, set parking brake, place wheel chocks, and verify cargo lashing before unloading.',
      ],
    },
    vi: {
      slogan: 'Cấm vào điểm mù khi lùi/rẽ phải! Luôn có người dẫn đường và chèn bánh!',
      measures: [
        'Tách biệt rõ đường xe tải/xe đầu kéo với lối đi bộ; cấm vào vùng điểm mù khi lùi và rẽ phải.',
        'Bố trí người dẫn đường chuyên trách khi lùi/rẽ phải và thống nhất tín hiệu với tài xế.',
        'Kiểm tra hàng ngày camera lùi, còi lùi, gương điểm mù, phanh và tuân thủ tốc độ quy định.',
        'Khi dừng/bốc xếp phải tắt máy, kéo phanh tay, chèn bánh xe và kiểm tra dây chằng hàng.',
      ],
    },
    zh: {
      slogan: '严禁进入倒车与右转盲区！专人指挥、熄火垫好止轮木！',
      measures: [
        '物理隔离货车/挂车行驶装卸区与人行通道，严禁人员进入倒车及右转盲区。',
        '倒车、右转及交叉路口必须配备专职指挥员，并与驾驶员统一指挥信号。',
        '每日检查倒车影像、倒车警报、盲区镜及制动装置，严格遵守厂区限速慢行。',
        '停车及货厢作业时必须熄火、拉紧手刹、垫好止轮木并确认货物捆扎牢固。',
      ],
    },
    th: {
      slogan: 'ห้ามเข้าจุดอับสายตาขณะถอย/เลี้ยวขวา! ต้องมีผู้ให้สัญญาณและหนุนล้อทุกครั้ง!',
      measures: [
        'แยกทางเดินรถบรรทุก/รถพ่วงออกจากทางเดินเท้าอย่างชัดเจน และห้ามเข้าจุดอับสายตาขณะถอยหรือเลี้ยว',
        'จัดผู้ให้สัญญาณเฉพาะจุดขณะถอยหลังและเลี้ยวขวา พร้อมใช้สัญญาณมาตรฐานเดียวกัน',
        'ตรวจกล้องถอยหลัง สัญญาณเสียงถอย กระจกจุดอับ และระบบเบรกทุกวัน พร้อมขับช้าตามกำหนด',
        'เมื่อจอดหรือขนถ่ายต้องดับเครื่อง ดึงเบรกมือ วางหมอนหนุนล้อ และตรวจการรัดสินค้าให้แน่น',
      ],
    },
    km: {
      slogan: 'ហាមចូលតំបន់មើលមិនឃើញពេលថយ/បត់ស្តាំ! ត្រូវមានអ្នកផ្តល់សញ្ញា និងដាក់កំណល់កង់!',
      measures: [
        'បែងចែកផ្លូវឡានដឹកទំនិញ/រ៉ឺម៉កពីផ្លូវថ្មើរជើង និងហាមចូលតំបន់មើលមិនឃើញពេលថយ ឬបត់ស្តាំ។',
        'ចាត់តាំងអ្នកផ្តល់សញ្ញាជំនាញពេលថយក្រោយ/បត់ស្តាំ និងប្រើសញ្ញាស្តង់ដារតែមួយជាមួយអ្នកបើកបរ។',
        'ពិនិត្យកាមេរ៉ាថយ សំឡេងរោទិ៍ថយ កញ្ចក់មើលចំណុចងងឹត និងហ្វ្រាំងប្រចាំថ្ងៃ ព្រមទាំងបើកបរយឺតៗ។',
        'ពេលឈប់ ឬលើកដាក់ទំនិញ ត្រូវពន្លត់ម៉ាស៊ីន ទាញហ្វ្រាំងដៃ ដាក់កំណល់កង់ និងពិនិត្យការចងទំនិញ។',
      ],
    },
    uz: {
      slogan: 'Orqaga yurish va o‘ngga burilish ko‘rinmas zonasiga kirmang! Yo‘naltiruvchi va tirgak shart!',
      measures: [
        'Yuk mashinasi/treyler yo‘lini piyodalar yo‘lidan ajrating va burilish/orqaga yurish ko‘rinmas zonasini yoping.',
        'Orqaga yurish va o‘ngga burilishda maxsus yo‘naltiruvchi tayinlang va yagona signaldan foydalaning.',
        'Orqa kamera, signal, ko‘rinmas zona oynasi va tormozni har kuni tekshiring; tezlikni oshirmang.',
        'To‘xtash va yuklashda dvigatelni o‘chiring, qo‘l tormozini torting, g‘ildirak tirgagi va yuk bog‘ichini tekshiring.',
      ],
    },
  },
  excavator: {
    en: {
      slogan: 'Stay outside excavator swing radius! Lock quick-coupler safety pin!',
      measures: [
        'Prepare an excavator work plan, block entry inside swing radius, and assign a spotter.',
        'Verify quick-coupler safety pin lock; never use the bucket for unauthorized lifting or riding.',
        'Check ground stability before travel; keep safe distance from slopes and trench edges.',
        'Lower bucket to ground, engage safety lever, and turn engine OFF before leaving the cab.',
      ],
    },
    vi: {
      slogan: 'Cấm vào bán kính quay máy xúc! Khóa chốt an toàn khớp nối nhanh!',
      measures: [
        'Lập kế hoạch làm việc máy xúc, cấm người vào bán kính quay và bố trí người cảnh giới.',
        'Kiểm tra khóa chốt an toàn khớp nối nhanh; cấm dùng gầu để cẩu hàng sai mục đích hoặc chở người.',
        'Kiểm tra độ vững nền đất trước khi di chuyển; giữ khoảng cách an toàn với mép hố đào và taluy.',
        'Hạ gầu xuống đất, khóa cần an toàn và tắt máy hoàn toàn trước khi rời cabin.',
      ],
    },
    zh: {
      slogan: '严禁进入挖掘机回转半径！务必锁紧快换接头安全销！',
      measures: [
        '编制挖掘机作业方案，严禁人员进入回转作业半径并配备专职指挥员。',
        '确认快换接头安全销锁止牢固，严禁使用铲斗违规吊物或载人。',
        '行驶作业前核查地面承载力，与边坡及基坑边缘保持安全距离。',
        '离机前必须将铲斗落地、锁定安全操作杆并彻底熄火。',
      ],
    },
    th: {
      slogan: 'ห้ามเข้าในรัศมีสวิงรถขุด! ล็อกสลักนิรภัยข้อต่อเร็วให้แน่นทุกครั้ง!',
      measures: [
        'จัดทำแผนงานรถขุด ห้ามคนเข้าในรัศมีสวิง และจัดผู้ให้สัญญาณเฝ้าระวังตลอดเวลา',
        'ตรวจการล็อกสลักนิรภัยข้อต่อเร็ว ห้ามใช้บุ้งกี๋ยกของผิดประเภทหรือโดยสาร',
        'ตรวจความแข็งแรงของพื้นดินก่อนเคลื่อนที่ และรักษาระยะห่างจากขอบบ่อและทางลาด',
        'วางบุ้งกี๋ลงพื้น ล็อกคันโยกนิรภัย และดับเครื่องยนต์ทุกครั้งก่อนลงจากรถ',
      ],
    },
    km: {
      slogan: 'ហាមចូលក្នុងរង្វង់បង្វិលអេស្កាវ៉ាទ័រ! ត្រូវចាក់សោម្ជុលសុវត្ថិភាពឧបករណ៍ភ្ជាប់រហ័ស!',
      measures: [
        'រៀបចំផែនការការងារអេស្កាវ៉ាទ័រ ហាមចូលក្នុងរង្វង់បង្វិល និងមានអ្នកផ្តល់សញ្ញាប្រចាំការ។',
        'ពិនិត្យការចាក់សោម្ជុលសុវត្ថិភាពឧបករណ៍ភ្ជាប់រហ័ស ហាមប្រើប៉ែលលើកសម្ភារៈខុសគោលដៅ ឬដឹកមនុស្ស។',
        'ពិនិត្យភាពរឹងមាំនៃដីមុនផ្លាស់ទី និងរក្សាចម្ងាយសុវត្ថិភាពពីគែមរណ្តៅ និងជម្រាល។',
        'ទម្លាក់ប៉ែលដល់ដី ចាក់សោដងសុវត្ថិភាព និងពន្លត់ម៉ាស៊ីនមុនចុះពីកាប៊ីន។',
      ],
    },
    uz: {
      slogan: 'Ekskavator aylanish zonasiga kirmang! Tez ulagich xavfsizlik shtiftini qulflang!',
      measures: [
        'Ekskavator ish rejasini tuzing, aylanish radiusiga kirishni taqiqlang va yo‘naltiruvchi qo‘ying.',
        'Tez ulagich xavfsizlik shtiftini tekshiring; kovshni yuk ko‘tarish yoki odam tashishga ishlatmang.',
        'Harakatdan oldin yer mustahkamligini tekshiring; chuqur cheti va qiyalikdan masofa saqlang.',
        'Kabinadan tushishdan oldin kovshni yerga tushiring, xavfsizlik richagini qulflang va dvigatelni o‘chiring.',
      ],
    },
  },
  construction_machinery: {
    en: {
      slogan: 'Block machinery work zones! Use a spotter & shut engine OFF before inspection!',
      measures: [
        'Prepare a machinery work plan, prohibit worker entry in operating zones, and assign a spotter.',
        'Verify ground compaction, outrigger deployment, parking brakes, and wheel chocks on slopes.',
        'Inspect backup alarms, cameras, beacons, and hydraulic hoses daily before operation.',
        'Stop engine, engage parking brake, and relieve pressure before any maintenance or leaving cab.',
      ],
    },
    vi: {
      slogan: 'Cấm vào vùng máy thi công hoạt động! Có người cảnh giới và tắt máy khi kiểm tra!',
      measures: [
        'Lập kế hoạch vận hành máy thi công, cấm người vào vùng hoạt động và bố trí người cảnh giới.',
        'Kiểm tra độ chắc nền đất, chân chống lật, phanh đỗ và chèn bánh khi làm việc trên dốc.',
        'Kiểm tra hàng ngày còi lùi, camera, đèn cảnh báo và hệ thống thủy lực trước khi vận hành.',
        'Tắt máy, kéo phanh đỗ và xả áp suất trước khi bảo dưỡng hoặc rời khỏi buồng lái.',
      ],
    },
    zh: {
      slogan: '严禁进入施工机械作业区！专人指挥、停机熄火后再检修！',
      measures: [
        '编制施工机械作业计划，严禁人员进入作业半径并配备专职指挥员。',
        '作业前确认地基承载力、支腿展开状态及坡道驻车制动与止轮木。',
        '每日开工前检查倒车警报、影像、警示灯及液压制动系统。',
        '检修或离机前必须停机熄火、拉紧驻车制动并释放残余压力。',
      ],
    },
    th: {
      slogan: 'ห้ามเข้าเขตการทำงานเครื่องจักรกลหนัก! มีผู้ให้สัญญาณและดับเครื่องก่อนตรวจซ่อม!',
      measures: [
        'จัดทำแผนงานเครื่องจักร ห้ามคนงานเข้าในรัศมีทำงาน และจัดผู้ให้สัญญาณเฉพาะ',
        'ตรวจความแน่นของพื้นดิน ขาค้ำยัน เบรกจอด และหมอนหนุนล้อบนทางลาดชัน',
        'ตรวจสัญญาณเสียงถอย กล้อง ไฟเตือน และระบบไฮดรอลิก/เบรกทุกวันก่อนใช้งาน',
        'ดับเครื่องยนต์ ดึงเบรกจอด และระบายแรงดันก่อนซ่อมบำรุงหรือลงจากรถทุกครั้ง',
      ],
    },
    km: {
      slogan: 'ហាមចូលតំបន់គ្រឿងចក្រសំណង់! មានអ្នកផ្តល់សញ្ញា និងពន្លត់ម៉ាស៊ីនមុនពិនិត្យ!',
      measures: [
        'រៀបចំផែនការការងារគ្រឿងចក្រ ហាមចូលក្នុងតំបន់ប្រតិបត្តិការ និងមានអ្នកផ្តល់សញ្ញា។',
        'ពិនិត្យភាពរឹងមាំនៃដី ជើងទ្រ ហ្វ្រាំងចត និងកំណល់កង់លើផ្លូវចំណោត។',
        'ពិនិត្យសំឡេងរោទិ៍ថយ កាមេរ៉ា ភ្លើងសញ្ញា និងប្រព័ន្ធធារាសាស្ត្រប្រចាំថ្ងៃមុនប្រើប្រាស់។',
        'ពន្លត់ម៉ាស៊ីន ទាញហ្វ្រាំងចត និងបញ្ចេញសម្ពាធមុនជួសជុល ឬចុះពីកាប៊ីន។',
      ],
    },
    uz: {
      slogan: 'Qurilish texnikasi ish zonasiga kirmang! Yo‘naltiruvchi qo‘ying va tekshiruvda dvigatelni o‘chiring!',
      measures: [
        'Texnika ish rejasini tuzing, ish zonasiga kirishni taqiqlang va yo‘naltiruvchi tayinlang.',
        'Yer mustahkamligi, tayanchlar, qo‘l tormozi va nishab joylarda g‘ildirak tirgaklarini tekshiring.',
        'Orqa signal, kamera, chiroq va gidravlika/tormoz tizimini har kuni ishdan oldin tekshiring.',
        'Ta’mirlash yoki tushishdan oldin dvigatelni o‘chiring, tormozni torting va bosimni tushiring.',
      ],
    },
  },
  crane: {
    en: {
      slogan: 'Never stand under suspended loads! Inspect slings & follow the signaler!',
      measures: [
        'Prohibit all entry beneath suspended loads and barricade the crane swing radius.',
        'Inspect wire ropes, nylon slings, hooks, latches, and shackles before every lift.',
        'Check rated load capacity, outrigger pads, and wind speed before lifting.',
        'Assign a dedicated signaler with standardized hand/radio signals and lift smoothly.',
      ],
    },
    vi: {
      slogan: 'Tuyệt đối không đứng dưới vật đang cẩu! Kiểm tra dây cáp và tuân theo người ra hiệu!',
      measures: [
        'Cấm tuyệt đối người đi vào dưới vật đang nâng và rào chắn bán kính quay của cần cẩu.',
        'Kiểm tra dây cáp, dây cẩu, móc cẩu, khóa an toàn và ma ní trước mỗi lần nâng.',
        'Kiểm tra tải trọng định mức, chân chống lật và tốc độ gió trước khi cẩu.',
        'Bố trí người ra hiệu chuyên trách với tín hiệu thống nhất và nâng hạ êm ái.',
      ],
    },
    zh: {
      slogan: '吊物下方严禁站人！吊装前查索具、听专人指挥！',
      measures: [
        '严禁任何人员进入吊物下方及起重机回转半径，现场设置警戒隔离。',
        '每次吊装前检查钢丝绳、吊带、吊钩防脱装置及卸扣有无磨损缺陷。',
        '作业前核定额定起重量、支腿垫板稳固性及风速条件，严禁超载斜吊。',
        '配备专职指挥员统一手势与对讲信号，试吊确认平衡后再平稳起吊。',
      ],
    },
    th: {
      slogan: 'ห้ามยืนใต้ของที่ยกเด็ดขาด! ตรวจสลิงและปฏิบัติตามผู้ให้สัญญาณ!',
      measures: [
        'ห้ามเข้าใต้สิ่งของที่กำลังยกและกั้นเขตรัศมีการหมุนของเครนอย่างชัดเจน',
        'ตรวจเช็กลวดสลิง สายพานยก ตะขอ ตัวล็อกกันหลุด และห่วงสเก็นก่อนยกทุกครั้ง',
        'ตรวจสอบพิกัดน้ำหนักยก ขาค้ำยัน และความเร็วลมก่อนเริ่มยกของ',
        'จัดผู้ให้สัญญาณเฉพาะด้วยสัญญาณมือ/วิทยุที่เป็นมาตรฐานและยกอย่างนุ่มนวล',
      ],
    },
    km: {
      slogan: 'ហាមឈរក្រោមបន្ទុកកំពុងលើកជាដាច់ខាត! ពិនិត្យខ្សែកាប និងស្តាប់អ្នកផ្តល់សញ្ញា!',
      measures: [
        'ហាមចូលក្រោមវត្ថុដែលកំពុងលើក និងដាក់របាំងការពារតំបន់បង្វិលរបស់ដងស្ទូច។',
        'ពិនិត្យខ្សែកាប ខ្សែស្ទូច ទំពក់ សោការពាររបូត និងសោភ្ជាប់មុនលើករាល់ដង។',
        'ពិនិត្យទម្ងន់កំណត់ ជើងទ្រ និងល្បឿនខ្យល់មុនពេលលើកបន្ទុក។',
        'មានអ្នកផ្តល់សញ្ញាជំនាញប្រើសញ្ញាដៃ ឬវិទ្យុឯកភាពគ្នា ហើយលើកដោយថ្នមៗ។',
      ],
    },
    uz: {
      slogan: 'Ko‘tarilgan yuk ostida aslo turmang! Troslarni tekshiring va signalchiga bo‘ysuning!',
      measures: [
        'Osilgan yuk ostiga kirishni qat’iyan taqiqlang va kran aylanish hududini to‘sing.',
        'Har bir ko‘tarishdan oldin tros, strop, ilgak qulfi va bog‘lamalarni tekshiring.',
        'Ishdan oldin ruxsat etilgan yuk og‘irligi, tayanchlar va shamol tezligini tekshiring.',
        'Maxsus signalchi tayinlang, yagona ishora/ratsiya bilan yukni sekin ko‘taring.',
      ],
    },
  },
  forklift: CASE_TRANSLATIONS['MFG-002'],
  ladder: CASE_TRANSLATIONS['SVC-001'],
};

const FIRE_EXPLOSION_FALLBACK: Record<ActiveForeignLang, CaseTranslationPack> = {
  en: {
    slogan: 'Clear flammables! Check gas & ventilate! Fire watch & extinguisher ready!',
    measures: [
      'Remove all flammable materials and cover sparks with fireproof blankets before hot work.',
      'Measure combustible gas/vapor levels and maintain continuous forced ventilation.',
      'Obtain a hot-work permit and station a dedicated fire watcher with extinguishers nearby.',
      'Ground static electricity and forbid smoking or open flames near hazardous materials.',
    ],
  },
  vi: {
    slogan: 'Dọn sạch vật dễ cháy! Đo khí và thông gió! Sẵn sàng bình chữa cháy và người canh lửa!',
    measures: [
      'Di dời vật liệu dễ cháy và che chắn tia lửa bằng tấm chống cháy trước khi hàn cắt.',
      'Đo nồng độ khí/hơi dễ cháy nổ và duy trì thông gió cưỡng bức liên tục.',
      'Xin giấy phép làm việc sinh nhiệt, bố trí người canh lửa và bình chữa cháy tại chỗ.',
      'Tiếp địa chống tĩnh điện và nghiêm cấm hút thuốc, nguồn lửa gần hóa chất dễ cháy.',
    ],
  },
  zh: {
    slogan: '清除易燃物！先测气体并通风！配齐灭火器与专职看火人！',
    measures: [
      '动火作业前彻底清理周边易燃物，并铺设防火毯隔离焊渣火花。',
      '作业前及作业中持续检测可燃气体浓度并保持强制通风。',
      '严格办理动火审批，现场配备专职看火人员及足量灭火器材。',
      '落实防静电接地，严禁在危化品区域吸烟或使用明火。',
    ],
  },
  th: {
    slogan: 'เคลียร์วัตถุไวไฟ! ตรวจวัดก๊าซและระบายอากาศ! เตรียมถังดับเพลิงและผู้เฝ้าระวังไฟ!',
    measures: [
      'เคลื่อนย้ายวัสดุไวไฟและใช้ผ้ากันไฟคลุมป้องกันสะเก็ดไฟก่อนงานเชื่อมตัดทุกครั้ง',
      'ตรวจวัดค่าก๊าซ/ไอระเหยไวไฟและเปิดระบบระบายอากาศอย่างต่อเนื่อง',
      'ขอใบอนุญาตทำงานที่มีประกายไฟ พร้อมจัดผู้เฝ้าระวังไฟและถังดับเพลิงใกล้จุดงาน',
      'ต่อสายดินป้องกันไฟฟ้าสถิต และห้ามสูบบุหรี่หรือจุดประกายไฟใกล้สารไวไฟ',
    ],
  },
  km: {
    slogan: 'សម្អាតវត្ថុងាយឆេះ! វាស់ឧស្ម័ន និងបញ្ចេញខ្យល់! ត្រៀមបំពង់ពន្លត់អគ្គិភ័យ និងអ្នកយាមភ្លើង!',
    measures: [
      'យកសម្ភារៈងាយឆេះចេញ និងគ្របផ្កាភ្លើងដោយភួយការពារភ្លើងមុនផ្សារ ឬកាត់។',
      'វាស់កម្រិតឧស្ម័នងាយឆេះ និងបើកកង្ហារបញ្ចេញខ្យល់ជានិច្ច។',
      'សុំលិខិតអនុញ្ញាតការងារមានភ្លើង មានអ្នកឃ្លាំមើលភ្លើង និងបំពង់ពន្លត់អគ្គិភ័យក្បែរនោះ។',
      'តភ្ជាប់ខ្សែដីការពារអគ្គិសនីឋិតិវន្ត និងហាមជក់បារី ឬប្រើភ្លើងក្បែរសារធាតុងាយឆេះ។',
    ],
  },
  uz: {
    slogan: 'Yonuvchan moddalarni oling! Gazni o‘lchang va shamollating! O‘t o‘chirgich tayyor tursin!',
    measures: [
      'Payvandlash va kesishdan oldin yonuvchan materiallarni olib tashlang va yong‘inga chidamli mato yoping.',
      'Yonuvchan gaz va bug‘ miqdorini o‘lchang hamda uzluksiz shamollatishni ta’minlang.',
      'Olovli ishlar ruxsatnomasini oling, kuzatuvchi va o‘t o‘chirgichni ish joyida shay tuting.',
      'Statik elektrga qarshi yerga ulang, xavfli moddalar yonida chekish va olovni taqiqlang.',
    ],
  },
};

const ELECTRIC_SHOCK_FALLBACK: Record<ActiveForeignLang, CaseTranslationPack> = {
  en: {
    slogan: 'Power OFF & LOTO! Test voltage first! Wear insulated PPE!',
    measures: [
      'Shut off main power, apply LOTO locks/tags, and discharge residual voltage before work.',
      'Always verify zero voltage with a voltage detector before touching any conductor.',
      'Wear insulated gloves, helmet, and boots, and install insulating covers on live parts.',
      'Check GFCI/ELCB breakers and equipment grounding, especially in wet conditions.',
    ],
  },
  vi: {
    slogan: 'Ngắt nguồn và khóa LOTO! Thử điện trước khi chạm! Đeo bảo hộ cách điện!',
    measures: [
      'Ngắt nguồn điện chính, khóa LOTO, treo biển cảnh báo và xả điện dư trước khi làm.',
      'Luôn dùng bút/máy thử điện kiểm tra chắc chắn không còn điện trước khi chạm vào.',
      'Mang găng tay, mũ, ủng cách điện và lắp tấm che cách điện cho phần mang điện.',
      'Kiểm tra aptomat chống giật (ELCB) và tiếp địa thiết bị, đặc biệt nơi ẩm ướt.',
    ],
  },
  zh: {
    slogan: '停电上锁挂牌(LOTO)！先验电后作业！穿戴绝缘防护用具！',
    measures: [
      '电气作业前必须切断电源、上锁挂牌(LOTO)并完成放电接地。',
      '接触导体前务必使用验电器确认无电压，严禁带电冒险作业。',
      '规范佩戴绝缘手套、绝缘安全帽及绝缘鞋，邻近带电体加装绝缘遮蔽。',
      '核查漏电保护器与设备接地完好，潮湿环境严禁违规接线。',
    ],
  },
  th: {
    slogan: 'ตัดไฟและล็อก LOTO! ตรวจวัดไฟก่อนสัมผัส! สวมอุปกรณ์ป้องกันฉนวนไฟฟ้า!',
    measures: [
      'ตัดแหล่งจ่ายไฟหลัก ล็อกกุญแจ LOTO ติดป้ายเตือน และคายประจุไฟฟ้าก่อนทำงาน',
      'ใช้เครื่องตรวจวัดแรงดันไฟยืนยันว่าไม่มีกระแสไฟทุกครั้งก่อนสัมผัสตัวนำ',
      'สวมถุงมือ หมวก และรองเท้าฉนวนไฟฟ้า พร้อมติดตั้งแผ่นกั้นฉนวนส่วนที่มีไฟ',
      'ตรวจเบรกเกอร์กันดูด (ELCB/GFCI) และสายดิน โดยเฉพาะในพื้นที่เปียกชื้น',
    ],
  },
  km: {
    slogan: 'ផ្តាច់ភ្លើង និងចាក់សោ LOTO! តេស្តភ្លើងជាមុន! ពាក់ឧបករណ៍ការពារអ៊ីសូឡង់!',
    measures: [
      'ផ្តាច់ភ្លើងមេ ចាក់សោ LOTO ដាក់ស្លាកហាមបើក និងបញ្ចេញចរន្តសេសសល់មុនធ្វើការ។',
      'ត្រូវប្រើឧបករណ៍តេស្តភ្លើងពិនិត្យឲ្យច្បាស់ថាគ្មានភ្លើងមុននឹងប៉ះខ្សែភ្លើង។',
      'ពាក់ស្រោមដៃ មួក ស្បែកជើងអ៊ីសូឡង់ និងដាក់គម្របការពារផ្នែកមានចរន្តភ្លើង។',
      'ពិនិត្យឌីសង់ទ័រការពារឆក់ និងខ្សែដីជានិច្ច ជាពិសេសនៅកន្លែងសើម។',
    ],
  },
  uz: {
    slogan: 'Elektrni o‘chiring va LOTO qulflang! Kuchlanishni tekshiring! Izolyatsion vosita kiying!',
    measures: [
      'Ishdan oldin asosiy elektrni o‘chiring, LOTO qulf/belgi qo‘ying va qoldiq zaryadni tushiring.',
      'Sim yoki uskunaga tegishdan oldin indikator bilan kuchlanish yo‘qligini tekshiring.',
      'Izolyatsion qo‘lqop, kaska va etik kiying, kuchlanishli qismlarni himoya qoplamasi bilan yoping.',
      'UZO (oqimdan himoya) avtomati va yerga ulanishni, ayniqsa nam joylarda tekshiring.',
    ],
  },
};

const GENERAL_SAFETY_FALLBACK: Record<ActiveForeignLang, CaseTranslationPack> = {
  en: {
    slogan: 'Check hazards before work! Wear full PPE! Stop work immediately if unsafe!',
    measures: [
      'Conduct a 5-minute pre-work TBM risk check and follow the approved work plan.',
      'Install safety guards, warning barriers, and restrict unauthorized access to hazard zones.',
      'Wear all required personal protective equipment (helmet, boots, harness, goggles) properly.',
      'Work in pairs for high-risk tasks and stop work immediately if any danger appears.',
    ],
  },
  vi: {
    slogan: 'Kiểm tra rủi ro trước khi làm! Đeo đủ bảo hộ! Dừng việc ngay khi mất an toàn!',
    measures: [
      'Thực hiện kiểm tra rủi ro TBM 5 phút trước khi làm và tuân thủ đúng quy trình an toàn.',
      'Lắp đặt thiết bị che chắn, rào cảnh báo và kiểm soát người vào khu vực nguy hiểm.',
      'Trang bị và đeo đúng cách đầy đủ phương tiện bảo vệ cá nhân theo tính chất công việc.',
      'Làm việc theo nhóm 2 người ở công việc nguy hiểm và dừng việc ngay khi có dấu hiệu bất thường.',
    ],
  },
  zh: {
    slogan: '作业前查隐患！规范佩戴护具！发现危险立即停工！',
    measures: [
      '开工前落实5分钟TBM风险排查，严格按照安全作业规程施工。',
      '完善安全防护装置与警戒隔离，严禁无关人员进入危险区域。',
      '按作业要求规范佩戴安全帽、安全鞋等全套个人防护用品。',
      '高风险作业坚持双人互保，遇异常征兆立即停止作业并报告。',
    ],
  },
  th: {
    slogan: 'ตรวจจุดเสี่ยงก่อนทำงาน! สวมอุปกรณ์ป้องกันครบ! พบอันตรายหยุดงานทันที!',
    measures: [
      'ทำ TBM ตรวจประเมินความเสี่ยง 5 นาทีก่อนเริ่มงาน และปฏิบัติตามขั้นตอนปลอดภัยอย่างเคร่งครัด',
      'ติดตั้งการ์ดป้องกัน แผงกั้นเตือน และควบคุมไม่ให้ผู้ไม่เกี่ยวข้องเข้าเขตอันตราย',
      'สวมใส่อุปกรณ์ป้องกันส่วนบุคคล (PPE) ที่จำเป็นให้ถูกต้องครบถ้วนตลอดการทำงาน',
      'ทำงานเป็นคู่ในงานเสี่ยงสูง และหยุดงานแจ้งหัวหน้าทันทีเมื่อพบสิ่งผิดปกติ',
    ],
  },
  km: {
    slogan: 'ពិនិត្យហានិភ័យមុនធ្វើការ! ពាក់ឧបករណ៍ការពារគ្រប់! ឈប់ធ្វើការភ្លាមបើមានគ្រោះថ្នាក់!',
    measures: [
      'ធ្វើការត្រួតពិនិត្យហានិភ័យ TBM ៥នាទីមុនធ្វើការ និងអនុវត្តតាមផែនការសុវត្ថិភាព។',
      'ដំឡើងរបាំងការពារ ស្លាកព្រមាន និងហាមអ្នកមិនពាក់ព័ន្ធចូលតំបន់គ្រោះថ្នាក់។',
      'ពាក់ឧបករណ៍ការពារផ្ទាល់ខ្លួន (PPE) ឲ្យបានត្រឹមត្រូវគ្រប់គ្រាន់តាមប្រភេទការងារ។',
      'ធ្វើការជាគូ ២នាក់សម្រាប់ការងារគ្រោះថ្នាក់ ហើយឈប់ធ្វើការភ្លាមបើឃើញសញ្ញាមិនប្រក្រតី។',
    ],
  },
  uz: {
    slogan: 'Ishdan oldin xavfni tekshiring! Himoya vositasini taqing! Xavf bo‘lsa ishni darhol to‘xtating!',
    measures: [
      'Ish boshlashdan oldin 5 daqiqalik TBM xavf tekshiruvini o‘tkazing va xavfsiz ish rejasiga amal qiling.',
      'Himoya to‘siqlari va ogohlantirish belgilarini o‘rnating, xavfli hududga begonalarni kiritmang.',
      'Ish turiga mos shaxsiy himoya vositalarini (kaska, poyabzal, kamar) to‘liq va to‘g‘ri kiying.',
      'Yuqori xavfli ishlarni 2 kishi bajaring va xavf belgilari paydo bo‘lsa ishni darhol to‘xtating.',
    ],
  },
};

/**
 * Fallback translations by HazardType for cases without an exact built-in ID or equipment match.
 * Covers all major hazard families (fall, caught, struck, confined, collapse, fire_explosion,
 * electric_shock, and general) so fire/drowning/other hazards never misroute to scaffold-fall rules.
 */
const HAZARD_FALLBACK_TRANSLATIONS: Record<
  'fall' | 'caught' | 'struck' | 'confined' | 'collapse' | 'fire_explosion' | 'electric_shock' | 'general',
  Record<ActiveForeignLang, CaseTranslationPack>
> = {
  fall: CASE_TRANSLATIONS['CON-001'],
  caught: CASE_TRANSLATIONS['MFG-001'],
  struck: EQUIPMENT_FALLBACK_TRANSLATIONS.cargo_vehicle,
  confined: CASE_TRANSLATIONS['CON-004'],
  collapse: CASE_TRANSLATIONS['CON-002'],
  fire_explosion: FIRE_EXPLOSION_FALLBACK,
  electric_shock: ELECTRIC_SHOCK_FALLBACK,
  general: GENERAL_SAFETY_FALLBACK,
};

function resolveEquipmentFallbackKey(
  c: AccidentCase
): keyof typeof EQUIPMENT_FALLBACK_TRANSLATIONS | null {
  const equip = (c.equipment || '').trim();
  const title = (c.title || '').trim();
  const check = (re: RegExp) => re.test(equip) || re.test(title);

  if (check(/지게차|포크리프트/)) return 'forklift';
  if (check(/트레일러|화물자동차|화물차량|화물차|덤프트럭|덤프|암롤|카고트럭|카고|탑차|윙바디|운반차량/)) {
    return 'cargo_vehicle';
  }
  if (check(/굴착기|포크레인|백호/)) return 'excavator';
  if (check(/롤러|로더|불도저|항타기|레미콘|콘크리트\s*펌프카|펌프카|아스팔트\s*피니셔|건설기계/)) {
    return 'construction_machinery';
  }
  if (check(/타워크레인|크레인|호이스트|양중|줄걸이|인양물/)) return 'crane';
  if (check(/사다리/)) return 'ladder';
  return null;
}

function resolveHazardFallbackKey(
  hazard: HazardType
): 'fall' | 'caught' | 'struck' | 'confined' | 'collapse' | 'fire_explosion' | 'electric_shock' | 'general' {
  const h = (hazard || '').trim();
  if (/화재|폭발|화상|인화/.test(h)) return 'fire_explosion';
  if (/감전|전기|누전/.test(h)) return 'electric_shock';
  if (/질식|중독|산소|밀폐|가스|화학/.test(h)) return 'confined';
  if (/끼임|협착|말림|절단/.test(h)) return 'caught';
  if (/붕괴|무너짐|매몰/.test(h)) return 'collapse';
  if (/부딪힘|충돌|맞음|낙하|깔림|뒤집힘|전도/.test(h)) return 'struck';
  if (/떨어짐|추락|고소/.test(h)) return 'fall';
  return 'general';
}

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

export function getCaseTranslations(
  accidentCase: AccidentCase,
  lang: ForeignLanguageCode
): CaseTranslationPack | null {
  if (lang === 'none') return null;
  const exact = CASE_TRANSLATIONS[accidentCase.id]?.[lang];
  if (exact) return exact;
  const equipKey = resolveEquipmentFallbackKey(accidentCase);
  if (equipKey) {
    return EQUIPMENT_FALLBACK_TRANSLATIONS[equipKey][lang] ?? null;
  }
  const key = resolveHazardFallbackKey(accidentCase.hazard_type);
  return HAZARD_FALLBACK_TRANSLATIONS[key]?.[lang] ?? null;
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
