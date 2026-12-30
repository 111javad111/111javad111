/* ===== کدخدای ایران — داده‌های بازی ===== */
const GAME = {
  GRID: 30,
  TILE: 44,
  DAYS_PER_SEASON: 15,
  DAY_MS: 3600000,       // طول یک روز در سرعت ۱ = یک ساعت واقعی (سرعت ۲: نیم ساعت، سرعت ۳: ۲۰ دقیقه)
  SAVE_KEY: 'kodkhodai_iran_save_v1',
  WIN_POP: 80,
  WIN_HAPPY: 70
};

const SEASONS = [
  { name: 'بهار', icon: '🌸', grass: '#7fb069', grass2: '#88b972', fertile: '#6da352', desert: '#e5c98b', tree: '#4f8a4b' },
  { name: 'تابستان', icon: '☀️', grass: '#9db55c', grass2: '#a8bf66', fertile: '#7fa348', desert: '#e8c47a', tree: '#477c3f' },
  { name: 'پاییز', icon: '🍂', grass: '#c0a255', grass2: '#c9ad62', fertile: '#a68c44', desert: '#dec084', tree: '#c07a32' },
  { name: 'زمستان', icon: '❄️', grass: '#c9d3cf', grass2: '#d4deda', fertile: '#b7c6bf', desert: '#e0d9c4', tree: '#7d8c85' }
];

const RES_NAMES = {
  gold: 'طلا', food: 'غذا', wood: 'چوب', stone: 'سنگ', knowledge: 'دانش'
};
const RES_ICONS = {
  gold: '🪙', food: '🍞', wood: '🪵', stone: '🪨', knowledge: '📚'
};

/* انواع زمین */
const TERRAIN = {
  fertile: { name: 'زمین حاصلخیز', buildable: true, farmBonus: 1.35 },
  grass:   { name: 'چمنزار', buildable: true, farmBonus: 1.0 },
  desert:  { name: 'کویر', buildable: true, farmBonus: 0.45 },
  forest:  { name: 'جنگل', buildable: true, farmBonus: 0.7 },
  mountain:{ name: 'کوهستان', buildable: true, farmBonus: 0 },
  water:   { name: 'آب / رود', buildable: false, farmBonus: 0 }
};

/* ساختمان‌ها */
const BUILDINGS = {
  house: {
    name: 'خانه', icon: '🏠', cat: 'مسکن', cost: { wood: 8, stone: 4, gold: 10 },
    housing: 6, desc: 'جای زندگی ۶ شهروند. در زمستان به هیزم نیاز دارد.'
  },
  farm: {
    name: 'مزرعه', icon: '🌾', cat: 'تولید', cost: { wood: 6, gold: 8 },
    workers: 2, prod: { food: 4 }, needsWater: true,
    desc: 'غذا تولید می‌کند (بهار تا پاییز). تابستان به آب‌انبار یا قنات نیاز دارد.'
  },
  woodcutter: {
    name: 'چوب‌بری', icon: '🪓', cat: 'تولید', cost: { wood: 5, gold: 10 },
    workers: 2, prod: { wood: 3 },
    desc: 'چوب برای ساخت‌وساز و هیزم زمستان فراهم می‌کند.'
  },
  quarry: {
    name: 'سنگ‌کن', icon: '⛏️', cat: 'تولید', cost: { wood: 8, gold: 12 },
    workers: 2, prod: { stone: 2 },
    desc: 'سنگ برای دیوار، مسجد و عمارت‌ها می‌آورد.'
  },
  mill: {
    name: 'آسیاب', icon: '⚙️', cat: 'تولید', cost: { wood: 10, stone: 6, gold: 18 },
    workers: 1, aura: { type: 'farm', radius: 5, bonus: 1.25 },
    desc: 'مزارع اطراف ۲۵٪ غذای بیشتر می‌دهند.'
  },
  ab_anbar: {
    name: 'آب‌انبار', icon: '💧', cat: 'آب و اقلیم', cost: { stone: 10, gold: 15 },
    aura: { type: 'water', radius: 7 },
    desc: 'آب تابستان مزارع و خانه‌های اطراف را تأمین می‌کند.'
  },
  qanat: {
    name: 'سرچشمه قنات', icon: '🕳️', cat: 'آب و اقلیم', cost: { stone: 12, gold: 22 },
    aura: { type: 'water', radius: 10 },
    desc: 'محدوده وسیع‌تری را آبیاری می‌کند؛ در کویر حیاتی است.'
  },
  badgir: {
    name: 'بادگیر', icon: '🌬️', cat: 'آب و اقلیم', cost: { stone: 8, wood: 6, gold: 18 },
    aura: { type: 'cool', radius: 6 },
    desc: 'خانه‌های اطراف را در تابستان خنک نگه می‌دارد.'
  },
  bazaar: {
    name: 'بازار', icon: '🛍️', cat: 'بازرگانی', cost: { wood: 12, stone: 8, gold: 25 },
    workers: 2, prod: { gold: 3 }, trade: true,
    desc: 'کاروان‌ها به شهر می‌آیند و دادوستد ممکن می‌شود.'
  },
  caravanserai: {
    name: 'کاروانسرا', icon: '🐪', cat: 'بازرگانی', cost: { stone: 16, wood: 12, gold: 40 },
    workers: 2, prod: { gold: 5 }, trade: true, tradeBonus: 0.12,
    desc: 'قیمت‌های بازار بهتر و کاروان‌ها پرتکرارتر می‌شوند.'
  },
  workshop: {
    name: 'کارگاه قالی', icon: '🧶', cat: 'بازرگانی', cost: { wood: 10, gold: 25 },
    workers: 2, prod: { gold: 5 }, morale: 3,
    desc: 'قالی و سفال می‌فروشد و به روحیه شهر کمک می‌کند.'
  },
  qahvehkhane: {
    name: 'قهوه‌خانه', icon: '☕', cat: 'فرهنگ', cost: { wood: 12, gold: 30 },
    workers: 1, prod: { gold: 2 }, morale: 10, interact: 'story',
    desc: 'نقال شاهنامه می‌گوید؛ شادی مردم را بالا می‌برد. در حالت قدم‌زدن با E تعامل کنید.'
  },
  mosque: {
    name: 'مسجد', icon: '🕌', cat: 'فرهنگ', cost: { stone: 18, wood: 6, gold: 45 },
    workers: 1, prod: { knowledge: 1 }, morale: 8, interact: 'pray',
    desc: 'آرامش و دانش. نقشه شهر را با گنبدی فیروزه‌ای زینت می‌دهد.'
  },
  school: {
    name: 'مدرسه', icon: '📚', cat: 'فرهنگ', cost: { stone: 14, wood: 10, gold: 40 },
    workers: 1, prod: { knowledge: 3 }, interact: 'study',
    desc: 'دانشمندان پرورش می‌دهد و دانش لازم برای فناوری‌ها را می‌سازد.'
  },
  zurkhane: {
    name: 'زورخانه', icon: '💪', cat: 'فرهنگ', cost: { stone: 12, wood: 10, gold: 35 },
    workers: 1, morale: 6, defense: 6, interact: 'train',
    desc: 'پهلوانان تربیت می‌کند: هم روحیه بالا، هم دفاع شهر.'
  },
  garden: {
    name: 'باغ', icon: '🌳', cat: 'فرهنگ', cost: { wood: 6, gold: 12 },
    prod: { food: 1 }, morale: 5,
    desc: 'سایه، میوه و شادی.'
  },
  chaparkhane: {
    name: 'چاپارخانه', icon: '🐎', cat: 'امنیت', cost: { wood: 10, gold: 30 },
    workers: 1, prod: { knowledge: 1 }, earlyWarning: true,
    desc: 'از حمله راهزنان زودتر خبر می‌آورد و اگر دیوار باشد غافلگیری کمتر است.'
  },
  wall: {
    name: 'دیوار', icon: '🧱', cat: 'امنیت', cost: { stone: 6, gold: 4 },
    defense: 3,
    desc: 'دیوار دفاعی شهر در برابر راهزنان.'
  },
  tower: {
    name: 'برج نگهبانی', icon: '🗼', cat: 'امنیت', cost: { stone: 14, wood: 6, gold: 25 },
    workers: 1, defense: 14,
    desc: 'نگهبانان بالای برج راهزنان را دور می‌کنند.'
  }
};

const BUILD_CATS = ['مسکن', 'تولید', 'آب و اقلیم', 'بازرگانی', 'فرهنگ', 'امنیت'];

/* فناوری‌ها */
const TECHS = [
  { id: 'qanat', name: 'مهندسی قنات', icon: '💧', cost: 40, desc: 'مزارع در تابستان دیگر به آب‌انبار نزدیک نیاز ندارند و ۱۵٪ غذای بیشتر می‌دهند.' },
  { id: 'masonry', name: 'معماری بومی', icon: '🏛️', cost: 50, desc: 'هزینه ساخت تمام ساختمان‌ها ۲۰٪ کمتر می‌شود.' },
  { id: 'irrigation', name: 'آبیاری نوین', icon: '🌾', cost: 70, desc: 'تمام مزارع ۳۵٪ غذای بیشتر می‌دهند.' },
  { id: 'medicine', name: 'پزشکی و بهداشت', icon: '⚕️', cost: 85, desc: 'روحیه مردم بالاتر می‌ماند و تلفات زمستان و قحطی کاهش می‌یابد.' },
  { id: 'printing', name: 'دیوان و چاپ', icon: '📜', cost: 100, desc: 'مالیات ۲۰٪ کارآمدتر و مدرسه دانش بیشتری می‌دهد.' },
  { id: 'gunpowder', name: 'باروت و تفنگ', icon: '🔫', cost: 120, desc: 'دفاع شهر ۳۰ امتیاز بیشتر می‌شود.' }
];

/* مأموریت‌های پیشرو */
const QUESTS = [
  { id: 0, text: '۶ خانه و ۴ مزرعه بسازید', reward: { gold: 40, wood: 10 }, check: s => countType(s, 'house') >= 6 && countType(s, 'farm') >= 4 },
  { id: 1, text: 'جمعیت شهر را به ۲۵ نفر برسانید', reward: { gold: 50, stone: 10 }, check: s => s.pop >= 25 },
  { id: 2, text: 'یک بازار بسازید و با کاروان دادوستد کنید', reward: { gold: 60, knowledge: 15 }, check: s => countType(s, 'bazaar') >= 1 && s.trades >= 1 },
  { id: 3, text: 'قهوه‌خانه بسازید و شادی را به ۶۰٪ برسانید', reward: { gold: 70, knowledge: 25 }, check: s => countType(s, 'qahvehkhane') >= 1 && s.happiness >= 60 },
  { id: 4, text: 'آب‌انبار بسازید و ۱ فناوری پژوهش کنید', reward: { gold: 90, stone: 20 }, check: s => countType(s, 'ab_anbar') >= 1 && s.techs.length >= 1 },
  { id: 5, text: 'دفاع شهر را به ۵۰ برسانید', reward: { gold: 120, wood: 20 }, check: s => calcDefense(s) >= 50 },
  { id: 6, text: 'شهر را به ۸۰ نفر و ۷۰٪ شادی برسانید و شاه شوید!', reward: {}, check: s => s.pop >= GAME.WIN_POP && s.happiness >= GAME.WIN_HAPPY }
];

function countType(state, key) {
  return state.buildings.filter(b => b.type === key).length;
}

function calcDefense(state) {
  let d = 0;
  for (const b of state.buildings) d += BUILDINGS[b.type].defense || 0;
  if (state.techs.includes('gunpowder')) d += 30;
  return d;
}

const FIRST_NAMES = ['علی', 'فاطمه', 'حسین', 'زینب', 'محمد', 'مریم', 'حسن', 'سکینه', 'رضا', 'نرگس', 'جعفر', 'معصومه', 'یوسف', 'خدیجه', 'عباس', 'سمیه', 'کاظم', 'زهرا', 'مهدی', 'احمد', 'طاهره', 'قاسم', 'لیلا', 'امیر', 'شیرین', 'فرهاد', 'سلمی', 'بهرام', 'ناهید', 'سهراب', 'رودابه', 'کیخسرو', 'بانو', 'داریوش', 'آرش', 'مانی', 'سارا', 'پریسا', 'سعید', 'حمید'];

const LAST_NAMES = ['کدخدازاده', 'نانوا', 'آهنگر', 'سفالگر', 'باغبان', 'تاجر', 'سوار', 'قالی‌باف', 'کشاورز', 'چوب‌بر', 'سنگ‌تراش', 'نقال', 'طبیب', 'علما', 'قنات‌کار', 'ساربان', 'درودگر', 'رنگرز'];

const CITIZEN_LINES = [
  'امسال محصول گندم خوب بود، خدا شکر!',
  'دیشب نقال قهوه‌خانه داستان رستم و سهراب گفت، چه لذتی داشت!',
  'مالیات کمی زیاد نیست کدخدا؟',
  'بادگیر خانه ما تابستان را قابل تحمل کرد.',
  'کاروان امروز از یزد رسید، خبرهای تازه آورده…',
  'شنیدم در جاده کویر راهزنان پرسه می‌زنند، خدا ما را حفظ کند.',
  'بچه‌ها امروز در مدرسه خطاطی یاد گرفتند.',
  'آب‌انبار پر است، خیالم راحت است.',
  'زمستان سختی در راه است، هیزم کافی داریم؟',
  'بازار امروز حسابی شلوغ بود!',
  'زورخانه ورزش جوانان را حسابی سرحال کرده.',
  'از کدخدا راضی‌ایم، عدالت برقرار است.'
];

const TRADE_GOODS = [
  { key: 'food', name: 'گندم و آذوقه', icon: '🍞', base: 2 },
  { key: 'wood', name: 'چوب و هیزم', icon: '🪵', base: 3 },
  { key: 'stone', name: 'سنگ و مصالح', icon: '🪨', base: 3 },
  { key: 'gold', name: 'طلا و سکه', icon: '🪙', base: 1 }
];
