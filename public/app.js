/* ================================================================
   app.js — 御策司 AI 命理师 前端逻辑
   基于 mystilight-8char 后端规则引擎 + 五层 AI prompt 架构
   ================================================================ */

// ===== STATE =====
var state = {
  mode: 'overview',
  messages: [],
  freeCount: 3,
  usedCount: 0,
  baziData: null,
  typing: false,
  chartResult: null,       // 后端返回的完整 chart（mystilight 富数据）
  chartSummary: '',        // 后端返回的一致性摘要
  anchorFeedback: {},      // { anchorId: '符合'|'部分符合'|'不符合' }
  birthFormOpen: false,
};

var divineState = { throwCount: 0, results: [], question: '', isThowing: false };
var incenseState = { burning: false, progress: 100, selectedDeity: 'caishen', startTime: null, duration: 60000, timerId: null, deityPanelOpen: false };
var INCENSE_TYPES = { caishen: { name: '财神', duration: 60000, icon: '🧧', src: '/data/img/财神.png', sub: '招财进宝' }, wushen: { name: '武神', duration: 60000, icon: '⚔️', src: '/data/img/武神.png', sub: '镇宅护身' }, yinyuan: { name: '月老', duration: 60000, icon: '💕', src: '/data/img/月老（姻缘神）.png', sub: '姻缘天定' }, yuhuang: { name: '玉皇大帝', duration: 60000, icon: '👑', src: '/data/img/玉皇大帝.png', sub: '万神之主' }, rulai: { name: '如来', duration: 60000, icon: '☸️', src: '/data/img/如来.png', sub: '慈悲为怀' }, guanyin: { name: '观世音', duration: 60000, icon: '🪷', src: '/data/img/观世音.png', sub: '大慈大悲' }, mazu: { name: '妈祖', duration: 60000, icon: '🌊', src: '/data/img/妈祖.png', sub: '海上女神' } };
var STORAGE_KEY = 'incense_burn_v2';

var DEMO_SCENE_MAP = { overview: 'bazi', fortune: 'bazi', ability: 'bazi', anchor: 'anchor_verify', chat: 'bazi' };
var demoSessionId = localStorage.getItem('demo_session_id') || ('sess_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8));
localStorage.setItem('demo_session_id', demoSessionId);

// ===== MAIN TAB SWITCHING =====
function switchMainTab(tab) {
  state.mode = tab;
  var pages = document.querySelectorAll('.pg');
  for (var i = 0; i < pages.length; i++) pages[i].classList.remove('on');
  var tabs = document.querySelectorAll('.tt>div');
  for (var j = 0; j < tabs.length; j++) tabs[j].classList.remove('active');

  var pageEl = document.getElementById('page-' + tab);
  if (pageEl) pageEl.classList.add('on');
  var tabEl = document.getElementById('tab-' + tab);
  if (tabEl) tabEl.classList.add('active');

  if (tab === 'fortune') renderFortunePage();
  if (tab === 'ability') renderAbilityPage();
  if (tab === 'anchor') { renderAnchorPage(); updateYearOptions(); }
  if (tab === 'chat') updateQuickQuestions();

  if (tab === 'incense') { restoreIncenseState(); closeDeityPanel(); }
}

// ===== BIRTH FORM TOGGLE =====
function toggleBirthForm() {
  state.birthFormOpen = !state.birthFormOpen;
  var form = document.getElementById('birthForm');
  if (state.birthFormOpen) {
    form.classList.add('on');
  } else {
    form.classList.remove('on');
  }
}

// ===== LUNAR / SOLAR TOGGLE =====
document.addEventListener('DOMContentLoaded', function () {
  initDateDisplay();
  initRegionSelectors();
  var calEl = document.getElementById('calendarType');
  if (calEl) {
    calEl.addEventListener('change', function () {
      var isLunar = this.value === 'lunar';
      document.getElementById('solarDateRow').style.display = isLunar ? 'none' : 'grid';
      document.getElementById('lunarDateRow').style.display = isLunar ? 'grid' : 'none';
      document.getElementById('lunarLeapInline').style.display = isLunar ? 'flex' : 'none';
    });
    calEl.dispatchEvent(new Event('change'));
  }
  updateBaZi();
  updateFreeCounter();

  var submitAnchorsBtn = document.getElementById('submitAnchorsBtn');
  if (submitAnchorsBtn) submitAnchorsBtn.addEventListener('click', submitAnchors);
  var timeRangeTypeEl = document.getElementById('timeRangeType');
  if (timeRangeTypeEl) timeRangeTypeEl.addEventListener('change', updateYearOptions);
});

// ===== DATE DISPLAY =====
var TGL = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
var DZL = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
var LM = ['正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '冬', '腊'];
var LD = ['初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十', '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十', '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十'];
var LDATA = { 2024: [2, [2, 10]], 2025: [0, [1, 29]], 2026: [0, [2, 17]], 2027: [6, [2, 6]], 2028: [0, [1, 26]], 2029: [0, [2, 13]], 2030: [0, [2, 3]], 2031: [0, [1, 23]], 2032: [0, [2, 11]] };

function getLunar(date) {
  var y = date.getFullYear(), m = date.getMonth() + 1, d = date.getDate();
  var data = LDATA[y]; if (!data) return y + '年';
  var lm = data[0], sM = data[1][0], sD = data[1][1];
  var sp = new Date(y, sM - 1, sD);
  var diff = Math.round((date - sp) / 86400000);
  if (diff < 0) return (y - 1) + '年腊月';
  var month = 1, day = diff + 1;
  for (var i = 1; i <= (lm || 12); i++) {
    var md = (i % 2 === 0) ? 30 : 29;
    if (i === 2 && lm) md = 29; if (i === 12) md = 30;
    if (day > md) { day -= md; month++; } else break;
  }
  var gy = y - 4;
  var pref = TGL[((gy) % 10 + 10) % 10] + DZL[((gy) % 12 + 12) % 12] + '年';
  var mn = (lm && month > lm) ? '闰' + LM[month - 2] : LM[month - 1];
  return pref + mn + (LD[day - 1] || day);
}

function initDateDisplay() {
  var now = new Date();
  document.getElementById('gregorianDate').textContent = now.getFullYear() + '年' + (now.getMonth() + 1) + '月' + now.getDate() + '日';
  document.getElementById('lunarDate').textContent = getLunar(now);
}

// ===== REGION SELECTORS =====
var REGION_DATA = {};
var REGION_GEO = { '北京市': [116.407, 39.904], '上海市': [121.473, 31.230], '天津市': [117.201, 39.085], '重庆市': [106.551, 29.563], '广东省': [113.264, 23.129], '浙江省': [120.153, 30.287], '江苏省': [118.796, 32.060], '四川省': [104.066, 30.572], '湖北省': [114.305, 30.593], '山东省': [117.000, 36.675] };

async function initRegionSelectors() {
  var provinceEl = document.getElementById('provinceSelect');
  var cityEl = document.getElementById('citySelect');
  var districtEl = document.getElementById('districtSelect');
  if (!provinceEl || !cityEl || !districtEl) return;
  if (!Object.keys(REGION_DATA).length) {
    try {
      var pRes = await fetch('/data/cn-region/china-division/package/dist/provinces.json');
      var cRes = await fetch('/data/cn-region/china-division/package/dist/cities.json');
      var aRes = await fetch('/data/cn-region/china-division/package/dist/areas.json');
      var provinces = await pRes.json();
      var cities = await cRes.json();
      var areas = await aRes.json();
      var pMap = {};
      provinces.forEach(function (p) { pMap[p.code] = p.name; REGION_DATA[p.name] = {}; });
      var cMap = {};
      cities.forEach(function (c) {
        var pName = pMap[c.provinceCode];
        if (!pName) return;
        if (!REGION_DATA[pName][c.name]) REGION_DATA[pName][c.name] = {};
        cMap[c.code] = { provinceName: pName, cityName: c.name };
      });
      areas.forEach(function (a) {
        var cityInfo = cMap[a.cityCode];
        if (!cityInfo) return;
        REGION_DATA[cityInfo.provinceName][cityInfo.cityName][a.name] = REGION_GEO[cityInfo.provinceName] || [120, 30];
      });
    } catch (e) { console.warn('region data load failed', e); }
  }
  function fillOptions(el, list) {
    el.innerHTML = '';
    list.forEach(function (item) {
      var opt = document.createElement('option');
      opt.value = item; opt.textContent = item;
      el.appendChild(opt);
    });
  }
  function syncGeo() {
    var p = provinceEl.value, c = cityEl.value, d = districtEl.value;
    var geo = (((REGION_DATA[p] || {})[c] || {})[d]) || REGION_GEO[p] || [120, 30];
    document.getElementById('longitude').value = geo[0];
    if (districtEl.dataset) districtEl.dataset.latitude = String(geo[1]);
  }
  function onProvinceChange() {
    var cities = Object.keys(REGION_DATA[provinceEl.value] || {});
    fillOptions(cityEl, cities);
    onCityChange();
  }
  function onCityChange() {
    var p = provinceEl.value, c = cityEl.value;
    var districts = Object.keys(((REGION_DATA[p] || {})[c] || {}));
    fillOptions(districtEl, districts);
    syncGeo();
  }
  fillOptions(provinceEl, Object.keys(REGION_DATA));
  provinceEl.addEventListener('change', onProvinceChange);
  cityEl.addEventListener('change', onCityChange);
  districtEl.addEventListener('change', syncGeo);
  onProvinceChange();
}

// ===== LUNAR <-> SOLAR =====
var CHINESE_MONTH_NAMES = ['正月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '冬月', '腊月'];
var CHINESE_DAY_NAMES = ['初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十', '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十', '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十'];

function parseBirth(dateValue, timeValue) {
  var parts = dateValue.split('-').map(Number);
  var timeParts = timeValue.split(':').map(Number);
  return new Date(parts[0], parts[1] - 1, parts[2], timeParts[0], timeParts[1], 0);
}

function formatDateOnly(date) {
  var y = date.getFullYear();
  var m = String(date.getMonth() + 1).padStart(2, '0');
  var d = String(date.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + d;
}

function getChineseParts(date) {
  var fmt = new Intl.DateTimeFormat('zh-u-ca-chinese', { year: 'numeric', month: 'long', day: 'numeric' });
  var parts = fmt.formatToParts(date);
  var bag = {};
  parts.forEach(function (part) { if (part.type !== 'literal') bag[part.type] = part.value; });
  return bag;
}

function parseChineseMonthDay(parts) {
  var monthRaw = parts.month || '';
  var dayRaw = parts.day || '';
  var isLeap = monthRaw.startsWith('闰');
  var monthName = isLeap ? monthRaw.slice(1) : monthRaw;
  var month = CHINESE_MONTH_NAMES.indexOf(monthName) + 1;
  var day = /^\d+$/.test(dayRaw) ? Number(dayRaw) : CHINESE_DAY_NAMES.indexOf(dayRaw) + 1;
  return { month: month, day: day, isLeap: isLeap };
}

function parseChineseLunarParts(date) {
  var parts = getChineseParts(date);
  var parsed = parseChineseMonthDay(parts);
  return { year: Number(parts.relatedYear || ''), month: parsed.month, day: parsed.day, isLeap: parsed.isLeap };
}

function lunarToSolar(lunarYear, lunarMonth, lunarDay, isLeapMonth, timeValue) {
  var timeParts = timeValue.split(':').map(Number);
  var hour = timeParts[0], minute = timeParts[1];
  var start = new Date(lunarYear - 1, 10, 1, hour, minute, 0);
  var end = new Date(lunarYear + 1, 2, 1, hour, minute, 0);
  for (var d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    var probe = new Date(d.getFullYear(), d.getMonth(), d.getDate(), hour, minute, 0);
    var lunar = parseChineseLunarParts(probe);
    if (lunar.year === lunarYear && lunar.month === lunarMonth && lunar.day === lunarDay && lunar.isLeap === isLeapMonth) {
      return probe;
    }
  }
  return null;
}

// ===== BAZI CALCULATION (client-side for display) =====
var STEMS = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
var BRANCHES = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
var STEM_ELEMENTS = ['木', '木', '火', '火', '土', '土', '金', '金', '水', '水'];
var STEM_POLARITY = ['阳', '阴', '阳', '阴', '阳', '阴', '阳', '阴', '阳', '阴'];
var HIDDEN_STEMS = { 子: ['癸'], 丑: ['己', '癸', '辛'], 寅: ['甲', '丙', '戊'], 卯: ['乙'], 辰: ['戊', '乙', '癸'], 巳: ['丙', '戊', '庚'], 午: ['丁', '己'], 未: ['己', '丁', '乙'], 申: ['庚', '壬', '戊'], 酉: ['辛'], 戌: ['戊', '辛', '丁'], 亥: ['壬', '甲'] };
var ELEMENT_ORDER = ['木', '火', '土', '金', '水'];
var YEAR_START_STEM = [2, 4, 6, 8, 0, 2, 4, 6, 8, 0];
var PRINCIPAL_TERM_NAMES = ['立春', '惊蛰', '清明', '立夏', '芒种', '小暑', '立秋', '白露', '寒露', '立冬', '大雪', '小寒'];
var TERM_C_21 = [3.87, 5.63, 4.81, 5.52, 5.678, 7.108, 7.5, 7.646, 8.318, 7.438, 7.18, 5.4055];
var TERM_MONTHS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 1];
var NAYIN = ['海中金', '炉中火', '大林木', '路旁土', '剑锋金', '山头火', '涧下水', '城头土', '白蜡金', '杨柳木', '泉中水', '屋上土', '霹雳火', '松柏木', '长流水', '砂中金', '山下火', '平地木', '壁上土', '金箔金', '覆灯火', '天河水', '大驿土', '钗钏金', '桑柘木', '大溪水', '沙中土', '天上火', '石榴木', '大海水'];
var FLOW_MONTH_NAMES = ['寅月', '卯月', '辰月', '巳月', '午月', '未月', '申月', '酉月', '戌月', '亥月', '子月', '丑月'];

function stemIndex(s) { return STEMS.indexOf(s); }
function branchIndex(s) { return BRANCHES.indexOf(s); }
function elementOfStem(s) { return STEM_ELEMENTS[stemIndex(s)]; }
function polarityOfStem(s) { return STEM_POLARITY[stemIndex(s)]; }
function cyclical(idx) { return STEMS[((idx) % 10 + 10) % 10] + BRANCHES[((idx) % 12 + 12) % 12]; }

function solarTermDay(year, orderIndex) {
  var y = year % 100;
  var day = Math.floor(y * 0.2422 + TERM_C_21[orderIndex]) - Math.floor((y - 1) / 4);
  return day;
}

function getPrincipalTermsForYear(year) {
  return PRINCIPAL_TERM_NAMES.map(function (name, index) {
    var month = TERM_MONTHS[index];
    var actualYear = month === 1 ? year + 1 : year;
    return { name: name, date: new Date(actualYear, month - 1, solarTermDay(actualYear, index), 12, 0, 0) };
  });
}

function getMonthIndex(date) {
  var year = date.getFullYear();
  var termsCurrent = getPrincipalTermsForYear(year);
  var currentLichun = termsCurrent[0].date;
  if (date < currentLichun) {
    var termsPrev = getPrincipalTermsForYear(year - 1);
    for (var i = termsPrev.length - 1; i >= 0; i--) { if (date >= termsPrev[i].date) return i; }
    return 11;
  }
  for (var j = termsCurrent.length - 1; j >= 0; j--) { if (date >= termsCurrent[j].date) return j; }
  return 0;
}

function getYearPillar(date) {
  var year = date.getFullYear();
  var lichun = new Date(year, 1, solarTermDay(year, 0), 12, 0, 0);
  var actualYear = date < lichun ? year - 1 : year;
  return cyclical(actualYear - 1864);
}

function getMonthPillar(date, yearPillar) {
  var monthIndex = getMonthIndex(date);
  var yearStemIdx = stemIndex(yearPillar[0]);
  var firstStem = YEAR_START_STEM[yearStemIdx];
  return STEMS[(firstStem + monthIndex) % 10] + BRANCHES[(2 + monthIndex) % 12];
}

function getDayPillar(date) {
  var diffDays = Math.floor((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(1900, 0, 31)) / 86400000);
  return cyclical(diffDays + 40);
}

function getHourBranchIndex(hour, minute) {
  var totalMinutes = hour * 60 + minute;
  if (totalMinutes >= 23 * 60 || totalMinutes < 60) return 0;
  return Math.floor((totalMinutes + 60) / 120);
}

function getHourPillar(date, dayPillar) {
  var dayStemIdx = stemIndex(dayPillar[0]);
  var branchIdx = getHourBranchIndex(date.getHours(), date.getMinutes());
  var startStem = (dayStemIdx % 5) * 2;
  return STEMS[(startStem + branchIdx) % 10] + BRANCHES[branchIdx];
}

function stepPillar(pillar, offset) {
  return STEMS[(stemIndex(pillar[0]) + offset + 100) % 10] + BRANCHES[(branchIndex(pillar[1]) + offset + 120) % 12];
}

function tenGod(dayStem, targetStem) {
  var dayElement = elementOfStem(dayStem);
  var targetElement = elementOfStem(targetStem);
  var samePol = polarityOfStem(dayStem) === polarityOfStem(targetStem);
  if (dayElement === targetElement) return samePol ? '比肩' : '劫财';
  if (ELEMENT_ORDER[(ELEMENT_ORDER.indexOf(dayElement) + 1) % 5] === targetElement) return samePol ? '食神' : '伤官';
  if (ELEMENT_ORDER[(ELEMENT_ORDER.indexOf(dayElement) + 2) % 5] === targetElement) return samePol ? '偏财' : '正财';
  if (ELEMENT_ORDER[(ELEMENT_ORDER.indexOf(targetElement) + 2) % 5] === dayElement) return samePol ? '七杀' : '正官';
  return samePol ? '偏印' : '正印';
}

function buildPillars(date) {
  var yearPillar = getYearPillar(date);
  var monthPillar = getMonthPillar(date, yearPillar);
  var dayPillar = getDayPillar(date);
  var hourPillar = getHourPillar(date, dayPillar);
  return [
    { label: '年柱', value: yearPillar, meaning: '早年·家庭' },
    { label: '月柱', value: monthPillar, meaning: '事业·根基' },
    { label: '日柱', value: dayPillar, meaning: '自己·婚姻' },
    { label: '时柱', value: hourPillar, meaning: '晚年·子女' },
  ].map(function (p) {
    return {
      label: p.label, value: p.value, meaning: p.meaning,
      hidden: HIDDEN_STEMS[p.value[1]],
      stemGod: p.label === '日柱' ? '日主' : tenGod(dayPillar[0], p.value[0]),
      branchGods: HIDDEN_STEMS[p.value[1]].map(function (s) { return tenGod(dayPillar[0], s); }),
    };
  });
}

function elementStats(pillars) {
  var stats = { '木': 0, '火': 0, '土': 0, '金': 0, '水': 0 };
  pillars.forEach(function (p) {
    stats[elementOfStem(p.value[0])] += 1;
    HIDDEN_STEMS[p.value[1]].forEach(function (s) { stats[elementOfStem(s)] += 0.5; });
  });
  return stats;
}

function getNearestJie(date, forward) {
  var candidates = [];
  for (var y = date.getFullYear() - 1; y <= date.getFullYear() + 1; y++) {
    getPrincipalTermsForYear(y).forEach(function (term) { candidates.push(term); });
  }
  return candidates.filter(function (term) { return forward ? term.date > date : term.date < date; })
    .sort(function (a, b) { return forward ? a.date - b.date : b.date - a.date; })[0];
}

function buildLuckCycles(date, gender, yearPillar, monthPillar) {
  var yearStem = yearPillar[0];
  var isYangYear = polarityOfStem(yearStem) === '阳';
  var forward = (gender === 'male' && isYangYear) || (gender === 'female' && !isYangYear);
  var refTerm = getNearestJie(date, forward);
  var totalDays = Math.abs(refTerm.date - date) / 86400000;
  var totalMonths = totalDays * 4;
  var years = Math.floor(totalMonths / 12);
  var months = Math.floor(totalMonths % 12);
  var days = Math.round((totalMonths - years * 12 - months) * 30);
  var startAge = Math.max(1, +(years + months / 12 + days / 360).toFixed(2));
  var startDate = new Date(date);
  startDate.setFullYear(startDate.getFullYear() + years);
  startDate.setMonth(startDate.getMonth() + months);
  startDate.setDate(startDate.getDate() + days);

  var cycles = [];
  for (var i = 0; i < 8; i++) {
    var idx = i + 1;
    cycles.push({
      index: idx,
      pillar: stepPillar(monthPillar, forward ? idx : -idx),
      startAge: +(startAge + i * 10).toFixed(2),
      endAge: +(startAge + idx * 10).toFixed(2),
      startYear: startDate.getFullYear() + i * 10,
      direction: forward ? '顺排' : '逆排',
    });
  }
  return { direction: forward ? '顺排' : '逆排', startAge: startAge, cycles: cycles };
}

function getNayin(pillar) {
  var JIAZI = [];
  for (var i = 0; i < 60; i++) JIAZI.push(cyclical(i));
  var idx = JIAZI.indexOf(pillar);
  return idx < 0 ? '未知' : NAYIN[Math.floor(idx / 2)];
}

function buildYearFlow(baseYear, count) {
  count = count || 12;
  var result = [];
  for (var i = 0; i < count; i++) {
    var year = baseYear + i;
    result.push({ year: year, pillar: cyclical(year - 1864) });
  }
  return result;
}

function buildFlowMonths(flowYearPillar, year) {
  var startStem = YEAR_START_STEM[stemIndex(flowYearPillar[0])];
  return FLOW_MONTH_NAMES.map(function (label, index) {
    return { label: label, pillar: STEMS[(startStem + index) % 10] + BRANCHES[(2 + index) % 12], year: year };
  });
}

function applyTrueSolar(date, longitude, enabled) {
  if (!enabled) return new Date(date.getTime());
  var offsetMinutes = Math.round((Number(longitude) - 120) * 4);
  return new Date(date.getTime() + offsetMinutes * 60 * 1000);
}

// ===== CORE: UPDATE BAZI =====
function updateBaZi() {
  var calendarType = document.getElementById('calendarType').value;
  var birthDateVal = document.getElementById('birthDate').value;
  var birthTimeVal = document.getElementById('birthTime').value;
  var date;

  if (calendarType === 'solar') {
    date = parseBirth(birthDateVal, birthTimeVal);
  } else {
    var lunarYear = parseInt(document.getElementById('lunarYear').value);
    var lunarMonth = parseInt(document.getElementById('lunarMonth').value);
    var lunarDay = parseInt(document.getElementById('lunarDay').value);
    var isLeapMonth = document.getElementById('isLeapMonth').checked;
    date = lunarToSolar(lunarYear, lunarMonth, lunarDay, isLeapMonth, birthTimeVal);
    if (date) document.getElementById('birthDate').value = formatDateOnly(date);
    if (!date) { alert('无法解析阴历日期'); return; }
  }

  if (!date) return;

  var longitude = document.getElementById('longitude').value;
  var useTrueSolar = document.getElementById('useTrueSolar').checked;
  var gender = document.getElementById('gender').value;
  var adjustedDate = applyTrueSolar(date, longitude, useTrueSolar);

  // Build client-side bazi data
  var pillars = buildPillars(adjustedDate);
  var elements = elementStats(pillars);
  var yearPillar = pillars[0].value;
  var monthPillar = pillars[1].value;
  var dayPillar = pillars[2].value;
  var dayMaster = dayPillar[0];
  var luck = buildLuckCycles(adjustedDate, gender, yearPillar, monthPillar);
  var currentYear = new Date().getFullYear();
  var yearFlow = buildYearFlow(currentYear, 12);
  var selectedYear = yearFlow[0];
  var monthFlow = buildFlowMonths(selectedYear.pillar, selectedYear.year);
  var nayinSummary = pillars.map(function (p) { return { label: p.label, pillar: p.value, nayin: getNayin(p.value) }; });

  // Find current luck cycle
  var currentLuck = null;
  for (var i = 0; i < luck.cycles.length; i++) {
    var c = luck.cycles[i];
    if (currentYear >= c.startYear && currentYear <= c.startYear + 9) { currentLuck = c; break; }
  }
  if (!currentLuck) currentLuck = luck.cycles[0];

  state.baziData = {
    birthDate: birthDateVal,
    birthTime: birthTimeVal,
    birthHour: document.getElementById('birthHour').value,
    gender: gender,
    calendarType: calendarType,
    useTrueSolar: useTrueSolar,
    pillars: pillars,
    elements: elements,
    luck: luck,
    yearFlow: yearFlow,
    monthFlow: monthFlow,
    dayMaster: dayMaster,
    nayin: nayinSummary,
    currentLuck: currentLuck,
    currentYearPillar: cyclical(currentYear - 1864),
    currentMonthPillar: monthFlow[0] ? monthFlow[0].pillar : '',
  };

  // Update birth bar
  var province = document.getElementById('provinceSelect').value || '';
  var city = document.getElementById('citySelect').value || '';
  var locStr = province ? province + (city ? ' ' + city : '') : '';
  document.getElementById('birthSummary').textContent = birthDateVal + ' ' + birthTimeVal + ' ' + (gender === 'male' ? '男' : '女') + (locStr ? ' ' + locStr : '');
  document.getElementById('birthSub').textContent = (useTrueSolar ? '真太阳时已开启' : '') + (calendarType === 'lunar' ? ' · 阴历输入' : '');

  // Render overview page
  renderOverview();
  updateContextStatus();

  // Collapse form
  state.birthFormOpen = false;
  document.getElementById('birthForm').classList.remove('on');

  // Init session with backend
  ensureDemoSession('bazi', {
    birthDate: birthDateVal,
    birthHour: document.getElementById('birthHour').value,
    gender: gender,
    location: {}
  });
}

// ===== RENDER: OVERVIEW =====
function renderOverview() {
  var d = state.baziData;
  if (!d) return;

  var dayMaster = d.dayMaster;
  var wuxing = elementOfStem(dayMaster);
  var currentLuck = d.currentLuck;
  var currentYearPillar = d.currentYearPillar;
  var currentMonthPillar = d.currentMonthPillar;
  var elements = d.elements;
  var topEl = Object.entries(elements).sort(function (a, b) { return b[1] - a[1]; });
  var topNames = topEl.slice(0, 2).map(function (e) { return e[0]; }).join('');
  var bottomEl = topEl[topEl.length - 1];
  var weakName = bottomEl[0];

  // Build conclusion
  var conclusions = {
    '甲': '你属于"积极进取、敢于开创、行动力强"的类型，像一棵向阳而生的大树，目标感强，善于开拓新局面。',
    '乙': '你属于"柔韧灵活、善于适应、注重细节"的类型，像藤蔓一样能在复杂环境中找到自己的位置。',
    '丙': '你属于"热情开朗、感染力强、乐于分享"的类型，像太阳一样能给周围带来温暖和能量。',
    '丁': '你属于"内在敏感、心思细腻、洞察力强"的类型，像烛火一样专注而深刻，善于察觉他人情绪。',
    '戊': '你属于"稳重可靠、脚踏实地、责任感强"的类型，像大地一样能承载和滋养身边的人。',
    '己': '你属于"温和包容、善于协调、注重平衡"的类型，像土壤一样能调和各方需求。',
    '庚': '你属于"果断刚毅、原则性强、不畏挑战"的类型，像刀剑一样能斩断阻碍、重塑局面。',
    '辛': '你属于"精致细腻、追求完美、审美敏锐"的类型，像珠宝一样需要打磨才能绽放光芒。',
    '壬': '你属于"智慧灵动、适应力强、善于变通"的类型，像江河一样顺势而为却能穿石。',
    '癸': '你属于"沉静内敛、直觉敏锐、富有洞察"的类型，像雨露一样润物无声却影响深远。',
  };

  var conclusion = conclusions[dayMaster] || ('你的日主为' + dayMaster + '，五行属' + wuxing + '。');

  // Render overview card
  var ovHtml = '';
  ovHtml += '<div class="ov-daymaster">' + dayMaster + '<span style="font-size:16px;color:var(--text-d);margin-left:4px">' + wuxing + '</span></div>';
  ovHtml += '<div class="ov-subtitle">命盘倾向：' + topNames + '偏显，' + weakName + '有制衡空间</div>';
  ovHtml += '<div class="ov-conclusion">' + conclusion + '</div>';
  ovHtml += '<div class="ov-tags">';
  ovHtml += '<div class="ov-tag"><strong>事业</strong>' + getCareerTag(d) + '</div>';
  ovHtml += '<div class="ov-tag"><strong>感情</strong>' + getLoveTag(d) + '</div>';
  ovHtml += '<div class="ov-tag"><strong>财务</strong>' + getWealthTag(d) + '</div>';
  ovHtml += '</div>';
  document.getElementById('overviewContent').innerHTML = ovHtml;

  // Render pillars
  var pillarsRow = document.getElementById('pillarsRow');
  var pHtml = '';
  d.pillars.forEach(function (p) {
    pHtml += '<div class="pillar-card">';
    pHtml += '<div class="pc-label">' + p.label + '</div>';
    pHtml += '<div class="pc-value">' + p.value + '</div>';
    pHtml += '<div class="pc-meaning">' + p.meaning + '</div>';
    pHtml += '<div class="pc-detail">' + p.stemGod + ' · ' + p.hidden.join('、') + '</div>';
    pHtml += '</div>';
  });
  pillarsRow.innerHTML = pHtml;

  // Pillars detail section
  var detailHtml = '';
  d.pillars.forEach(function (p, i) {
    var nayinInfo = d.nayin[i];
    detailHtml += '<div style="font-size:10px;color:var(--text-f);margin:4px 0;padding:4px 8px;background:rgba(255,255,255,.01);border-radius:4px">';
    detailHtml += '<strong>' + p.label + '</strong> ' + p.value + ' | 天干' + p.value[0] + '(' + elementOfStem(p.value[0]) + ') 地支' + p.value[1];
    detailHtml += ' | 十神:' + p.stemGod + '(干)/' + p.branchGods.join(',') + '(支)';
    if (nayinInfo) detailHtml += ' | 纳音:' + nayinInfo.nayin;
    detailHtml += '</div>';
  });
  document.getElementById('pillarsDetail').innerHTML = detailHtml;

  // Render stage card
  var stageRow = document.getElementById('stageRow');
  stageRow.innerHTML = '';
  stageRow.innerHTML += '<div class="stage-item"><div class="si-label">当前大运</div><div class="si-value">' + (currentLuck ? currentLuck.pillar : '—') + '</div><div class="si-sub">' + (currentLuck ? currentLuck.startYear + '年起' : '') + '</div></div>';
  stageRow.innerHTML += '<div class="stage-item current"><div class="si-label">今年流年</div><div class="si-value">' + currentYearPillar + '</div><div class="si-sub">' + currentYear + '年</div></div>';
  stageRow.innerHTML += '<div class="stage-item"><div class="si-label">当前流月</div><div class="si-value">' + currentMonthPillar + '</div></div>';
}

function getCareerTag(d) {
  var p = d.pillars;
  var officerCount = 0;
  p.forEach(function (p) {
    if (p.stemGod === '正官' || p.stemGod === '七杀') officerCount++;
    p.branchGods.forEach(function (g) { if (g === '正官' || g === '七杀') officerCount += 0.5; });
  });
  if (officerCount >= 2) return '规则感强 · 适合制度型路径';
  if (officerCount >= 1) return '有条理 · 兼顾规则与灵活';
  return '适合自主型 · 创意类方向';
}

function getLoveTag(d) {
  var peach = d.pillars.filter(function (p) { return p.value[1] === '午' || p.value[1] === '卯'; }).length;
  if (peach >= 2) return '关系牵引明显 · 需建立边界';
  if (peach >= 1) return '感情自然发展 · 顺其自然';
  return '理性主导 · 感情需要时间培养';
}

function getWealthTag(d) {
  var wealthCount = 0;
  d.pillars.forEach(function (p) {
    if (p.stemGod === '正财' || p.stemGod === '偏财') wealthCount++;
    p.branchGods.forEach(function (g) { if (g === '正财' || g === '偏财') wealthCount += 0.5; });
  });
  if (wealthCount >= 2) return '财务敏感度高 · 适合稳步积累';
  if (wealthCount >= 1) return '收入稳定 · 适合长期规划';
  return '重能力变现 · 适合深耕专业技能';
}

// ===== RENDER: FORTUNE PAGE =====
function renderFortunePage() {
  var d = state.baziData;
  if (!d) return;

  // WuXing bars
  var elements = d.elements;
  var maxVal = Math.max.apply(null, Object.values(elements));
  var barHtml = '';
  var barClasses = { '木': 'wx-mu', '火': 'wx-huo', '土': 'wx-tu', '金': 'wx-jin', '水': 'wx-shui' };
  var labels = { '木': '🪵', '火': '🔥', '土': '🏔️', '金': '⚜️', '水': '💧' };

  ELEMENT_ORDER.forEach(function (el) {
    var val = elements[el] || 0;
    var pct = maxVal > 0 ? Math.round((val / maxVal) * 100) : 0;
    var tag = '';
    if (val >= maxVal * 0.85) tag = '<span class="wx-tag strong">偏旺</span>';
    else if (val <= maxVal * 0.35) tag = '<span class="wx-tag weak">偏弱</span>';
    barHtml += '<div class="wx-item">';
    barHtml += '<div class="wx-label">' + (labels[el] || el) + '</div>';
    barHtml += '<div class="wx-bar-wrap"><div class="wx-bar ' + (barClasses[el] || '') + '" style="width:' + pct + '%">' + (pct > 20 ? el : '') + '</div></div>';
    barHtml += '<div class="wx-val">' + val.toFixed(1) + tag + '</div>';
    barHtml += '</div>';
  });
  document.getElementById('wuxingBars').innerHTML = barHtml;

  // WuXing conclusion
  var topEl = Object.entries(elements).sort(function (a, b) { return b[1] - a[1]; });
  var strongest = topEl[0][0];
  var weakest = topEl[topEl.length - 1][0];
  var wxC = '你的命盘中' + strongest + '力量较明显，' + weakest + '偏弱。';
  if (strongest === '木') wxC += '表现为思考、学习、感受力较强，但在规则边界、执行收口上需要后天补足。';
  if (strongest === '火') wxC += '表现为热情、表达、感染力较强，但需要注意耐心和持续力。';
  if (strongest === '土') wxC += '表现为稳重、可靠、承载能力强，但需要注意灵活性和变通。';
  if (strongest === '金') wxC += '表现为果断、原则性强、执行力好，但需要注意人际柔和度。';
  if (strongest === '水') wxC += '表现为智慧、适应力、直觉力较强，但需要注意行动力和坚持。';
  document.getElementById('wuxingConclusion').textContent = '五行结论：' + wxC;

  // Dayun timeline
  var luck = d.luck;
  var currentYear = new Date().getFullYear();
  var tlHtml = '';
  luck.cycles.forEach(function (c) {
    var status = 'future';
    if (currentYear >= c.startYear + 9) status = 'past';
    else if (currentYear >= c.startYear && currentYear <= c.startYear + 9) status = 'current';

    var badge = status === 'past' ? '已走过' : (status === 'current' ? '当前' : '未来');
    tlHtml += '<div class="tl-item ' + status + '">';
    tlHtml += '<div class="tl-dot"></div>';
    tlHtml += '<div class="tl-age">' + c.startAge.toFixed(1) + '-' + c.endAge.toFixed(1) + '岁</div>';
    tlHtml += '<div class="tl-pillar">' + c.pillar + '</div>';
    tlHtml += '<div class="tl-badge">' + badge + '</div>';
    tlHtml += '</div>';
  });
  document.getElementById('dayunTimeline').innerHTML = tlHtml;

  // Liunian content
  var yearFlow = d.yearFlow;
  var liunianHtml = '';
  yearFlow.slice(0, 5).forEach(function (yf, i) {
    var isCurrent = i === 0;
    liunianHtml += '<div class="future-year' + (isCurrent ? ' current' : '') + '">';
    liunianHtml += '<div class="fy-header">' + yf.year + '年 ' + yf.pillar + (isCurrent ? ' ← 今年' : '') + '</div>';
    liunianHtml += '<div class="fy-content">流年' + yf.pillar + '，结合大运走势，' + (isCurrent ? '今年重点关注事业判断与方向调整。' : '需结合当年大运与命局具体分析。') + '</div>';
    liunianHtml += '</div>';
  });
  document.getElementById('liunianContent').innerHTML = liunianHtml;
}

// ===== RENDER: ABILITY PAGE =====
function renderAbilityPage() {
  var d = state.baziData;
  if (!d) return;

  var p = d.pillars;
  var dm = d.dayMaster;

  var groups = [
    {
      title: '💼 事业能力',
      items: [
        { title: getCareerTag(d), basis: '官杀信息来自四柱十神分布' },
        { title: '适合' + (elementOfStem(dm) === '金' || elementOfStem(dm) === '土' ? '制度型、管理型、专业型' : '创意型、表达型、自主型') + '路径', basis: '日主' + dm + '五行属' + elementOfStem(dm) },
      ]
    },
    {
      title: '📚 学习能力',
      items: [
        { title: '学习吸收和证照运更值得看', basis: '印星与文昌贵人综合判断' },
        { title: '适合系统学习、考试、证照、长期积累', basis: '命局结构偏' + (elementOfStem(dm) === '水' || elementOfStem(dm) === '木' ? '灵活' : '稳健') },
      ]
    },
    {
      title: '💕 人际关系',
      items: [
        { title: getLoveTag(d), basis: '桃花与十神关系信号' },
        { title: '建议建立边界感，避免过度被关系牵动', basis: '日柱' + p[2].value + '综合解读' },
      ]
    },
    {
      title: '🎨 表达创造',
      items: [
        { title: '表达、创作和输出能力偏' + (elementOfStem(dm) === '火' || elementOfStem(dm) === '水' ? '强' : '稳'), basis: '食伤星分布判断' },
        { title: '适合内容、策划、创意、审美类方向', basis: '日主五行特征' },
      ]
    },
  ];

  var html = '';
  groups.forEach(function (g, i) {
    html += '<div class="ability-group' + (i === 0 ? ' open' : '') + '">';
    html += '<div class="ag-header" onclick="toggleAbilityGroup(this)">';
    html += '<span class="ag-title">' + g.title + '</span>';
    html += '<span class="ag-arrow">▼</span>';
    html += '</div>';
    html += '<div class="ag-body">';
    g.items.forEach(function (item) {
      html += '<div class="ability-item"><div class="ai-title">' + item.title + '</div><div class="ai-basis">命理依据：' + item.basis + '</div></div>';
    });
    html += '</div>';
    html += '</div>';
  });
  document.getElementById('abilityContent').innerHTML = html;
}

function toggleAbilityGroup(header) {
  var group = header.parentElement;
  group.classList.toggle('open');
}

// ===== RENDER: ANCHOR PAGE =====
function renderAnchorPage() {
  var d = state.baziData;
  if (!d) return;

  // Generate anchor events based on chart data
  var events = buildAnchorEvents(d);
  var html = '';
  events.forEach(function (a, i) {
    var status = state.anchorFeedback[a.id] || 'unset';
    html += '<div class="anchor-card">';
    html += '<div class="ac-title">锚点 ' + (i + 1) + '：' + a.title + '</div>';
    html += '<div class="ac-window">窗口：' + a.window + '</div>';
    html += '<div class="ac-question">' + a.question + '</div>';
    html += '<div class="ac-basis">依据：' + a.basis + '</div>';
    html += '<div class="anchor-btns">';
    html += '<button class="anchor-btn' + (status === '符合' ? ' selected-yes' : '') + '" onclick="setAnchorStatus(\'' + a.id + '\',\'符合\',this)">✓ 符合</button>';
    html += '<button class="anchor-btn' + (status === '部分符合' ? ' selected-partial' : '') + '" onclick="setAnchorStatus(\'' + a.id + '\',\'部分符合\',this)">△ 部分符合</button>';
    html += '<button class="anchor-btn' + (status === '不符合' ? ' selected-no' : '') + '" onclick="setAnchorStatus(\'' + a.id + '\',\'不符合\',this)">✗ 不符合</button>';
    html += '</div>';
    html += '</div>';
  });
  document.getElementById('anchorList').innerHTML = html || '<div style="text-align:center;padding:24px;color:var(--text-f)">暂无锚点数据</div>';
}

function buildAnchorEvents(d) {
  var currentLuck = d.currentLuck;
  var yearPillar = d.currentYearPillar;
  var luckWindow = currentLuck ? (currentLuck.startYear + '-' + (currentLuck.startYear + 9) + '年 ' + currentLuck.pillar + '大运') : '当前大运';
  var yearWindow = new Date().getFullYear() + '年 ' + yearPillar + '流年';

  var events = [
    {
      id: 'anchor_career',
      title: '事业方向或学习规划出现明显调整',
      window: luckWindow,
      question: '在这步大运中，你是否经历过事业方向的调整、岗位变化或重要的学习/考试节点？',
      basis: '大运' + (currentLuck ? currentLuck.pillar : '') + '引动月柱，五行交互明显',
    },
    {
      id: 'anchor_relationship',
      title: '关系、人际或合作议题变得更重要',
      window: yearWindow,
      question: '这段时间，你的重要关系（伴侣、合作伙伴、密友）是否出现了明显变化或重新确认？',
      basis: '流年与命局形成关系牵引',
    },
    {
      id: 'anchor_money',
      title: '收入结构或财务观念出现重要转变',
      window: luckWindow,
      question: '你是否经历过收入模式的变化、大额支出/收入，或对金钱的观念发生了重要转变？',
      basis: '财星与日主互动信号',
    },
    {
      id: 'anchor_move',
      title: '居住地、工作环境或生活节奏明显改变',
      window: yearWindow,
      question: '你是否经历了搬家、换城市、换工作环境或生活节奏的显著变化？',
      basis: '驿马与流年变动信号',
    },
  ];
  return events;
}

function setAnchorStatus(id, status, btn) {
  state.anchorFeedback[id] = status;
  var card = btn.parentElement.parentElement;
  var buttons = card.querySelectorAll('.anchor-btn');
  buttons.forEach(function (b) {
    b.classList.remove('selected-yes', 'selected-partial', 'selected-no');
  });
  if (status === '符合') btn.classList.add('selected-yes');
  if (status === '部分符合') btn.classList.add('selected-partial');
  if (status === '不符合') btn.classList.add('selected-no');

  // Auto-submit feedback
  submitAnchorToServer();
  updateContextStatus();
}

function submitAnchorToServer() {
  var feedback = [];
  Object.keys(state.anchorFeedback).forEach(function (id) {
    feedback.push({ id: id, status: state.anchorFeedback[id] });
  });
  fetch('/api/session/anchor-feedback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId: demoSessionId, anchorFeedback: feedback })
  }).catch(function () { });
}

function submitAnchors() {
  submitAnchorToServer();
  var confirmed = Object.values(state.anchorFeedback).filter(function (v) { return v === '符合'; }).length;
  updateContextStatus();
  alert('锚点反馈已提交！当前已确认 ' + confirmed + ' 条。');
}

function updateYearOptions() {
  var timeRangeTypeEl = document.getElementById('timeRangeType');
  var yearSelect = document.getElementById('yearSelect');
  if (!timeRangeTypeEl || !yearSelect) return;
  var timeRangeType = timeRangeTypeEl.value;
  var currentYear = new Date().getFullYear();
  var birthYear = currentYear - 30;
  if (state.baziData && state.baziData.birthDate) {
    var parsed = parseInt(String(state.baziData.birthDate).slice(0, 4), 10);
    if (!isNaN(parsed) && parsed > 1900) birthYear = parsed;
  }
  yearSelect.innerHTML = '';
  if (timeRangeType === 'year') {
    for (var i = birthYear; i <= currentYear + 20; i++) {
      var opt = document.createElement('option');
      opt.value = i; opt.textContent = i + '年';
      if (i === currentYear) opt.selected = true;
      yearSelect.appendChild(opt);
    }
  } else {
    for (var d = Math.floor(birthYear / 10) * 10; d <= Math.floor((currentYear + 20) / 10) * 10; d += 10) {
      var opt2 = document.createElement('option');
      opt2.value = d; opt2.textContent = d + '-' + (d + 9) + '年';
      yearSelect.appendChild(opt2);
    }
  }
}

function updateAnchorsByTime() {
  renderAnchorPage();
}

// ===== CONTEXT STATUS BAR =====
function updateContextStatus() {
  var d = state.baziData;
  if (!d) {
    document.getElementById('contextStatus').textContent = '尚未生成命盘';
    return;
  }
  var parts = [];
  if (d.currentLuck) parts.push(d.currentLuck.pillar + '大运');
  parts.push(d.currentYearPillar + '流年');
  var confirmed = Object.values(state.anchorFeedback).filter(function (v) { return v === '符合'; }).length;
  if (confirmed > 0) parts.push('已验证锚点' + confirmed + '条');
  document.getElementById('contextStatus').textContent = parts.join(' · ');
}

// ===== CHAT =====
function updateQuickQuestions() {
  var qs = document.getElementById('quickQuestions');
  if (!qs) return;
  var list = ['我的命格特点是什么？', '今年事业运如何？', '我的姻缘什么时候来？', '适合做什么工作？'];
  var h = '';
  for (var i = 0; i < list.length; i++) {
    h += '<span class="quick-chip" onclick="sendMessageFromChip(this.textContent)">' + list[i] + '</span>';
  }
  qs.innerHTML = h;
}

function sendMessageFromChip(text) {
  var input = document.getElementById('msgInput');
  input.value = text;
  sendMessage();
}

function askAbout(question) {
  document.getElementById('msgInput').value = question;
  switchMainTab('chat');
  sendMessage();
}

function handleKey(e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); } }
function autoResize(el) { el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight, 110) + 'px'; }
function updateCharHint() { var l = document.getElementById('msgInput').value.length; document.getElementById('charHint').textContent = l > 0 ? l + '/300' : ''; }
function updateFreeCounter() { var left = state.freeCount - state.usedCount; var el = document.getElementById('freeCounter'); el.textContent = '今日免费：' + left + ' / ' + state.freeCount; el.className = 'free-counter' + (left === 0 ? ' warn' : ''); }

function addChatBubble(role, content, isTyping) {
  var scroll = document.getElementById('chatScroll');
  var empty = document.getElementById('chatEmpty');
  if (empty) empty.style.display = 'none';

  var div = document.createElement('div');
  div.className = 'msg ' + (role === 'user' ? 'user' : 'ai');

  if (isTyping) {
    div.innerHTML = '<div class="bubble"><div class="typing-dots"><span></span><span></span><span></span></div></div>';
    scroll.appendChild(div);
    scroll.scrollTop = scroll.scrollHeight;
    return div;
  }

  // Process tagged content
  var processed = content
    .replace(/【判断】/g, '<div class="tag-block"><strong>【判断】</strong>')
    .replace(/【依据】/g, '</div><div class="tag-block"><strong>【依据】</strong>')
    .replace(/【趋势】/g, '</div><div class="tag-block"><strong>【趋势】</strong>')
    .replace(/【建议】/g, '</div><div class="tag-block"><strong>【建议】</strong>')
    .replace(/【事业】/g, '</div><div class="tag-block"><strong>【事业】</strong>')
    .replace(/【感情】/g, '</div><div class="tag-block"><strong>【感情】</strong>')
    .replace(/【财运】/g, '</div><div class="tag-block"><strong>【财运】</strong>')
    .replace(/【健康】/g, '</div><div class="tag-block"><strong>【健康】</strong>')
    .replace(/\n/g, '<br>');

  div.innerHTML = '<div class="bubble">' + processed + '</div>';
  scroll.appendChild(div);
  scroll.scrollTop = scroll.scrollHeight;
  return div;
}

async function sendMessage() {
  var input = document.getElementById('msgInput');
  var text = input.value.trim();
  if (!text || state.typing) return;
  if (state.usedCount >= state.freeCount) { alert('今日免费次数已用完'); return; }

  // Switch to chat tab
  switchMainTab('chat');

  state.typing = true;
  var sendBtn = document.getElementById('sendBtn');
  sendBtn.disabled = true;
  state.messages.push({ role: 'user', content: text });
  addChatBubble('user', text);
  input.value = '';
  autoResize(input);
  updateCharHint();

  var typingDiv = addChatBubble('ai', '', true);

  var reply = await getAIResponse(text);
  if (typingDiv) typingDiv.remove();
  addChatBubble('ai', reply);
  state.messages.push({ role: 'assistant', content: reply });
  state.usedCount++;
  updateFreeCounter();
  state.typing = false;
  sendBtn.disabled = false;
  updateContextStatus();
}

async function getAIResponse(q) {
  var b = state.baziData || {};
  var formInfo = getBirthInfoFromForm();
  var birthDate = b.birthDate || formInfo.birthDate;
  var birthHour = (b.birthHour !== undefined && b.birthHour !== null && b.birthHour !== '') ? b.birthHour : formInfo.birthHour;
  var gender = b.gender || formInfo.gender;

  try {
    await ensureDemoSession('bazi', { birthDate: birthDate, birthHour: birthHour, gender: gender, location: {} });
    var resp = await fetch('/api/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: demoSessionId,
        userMessage: q,
        clientRequestId: 'req_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8)
      })
    });
    if (!resp.ok) throw new Error('ask failed');
    var data = await resp.json();
    if (data && data.chart) {
      state.chartResult = data.chart;
      state.chartSummary = data.chartSummary || '';
      updateContextStatus();
    }
    return data && data.reply ? data.reply : '暂时没有拿到有效结果，请稍后重试。';
  } catch (e) {
    return '服务暂时繁忙，请稍后重试。若首次使用，请先在上方完整填写命盘信息并点击生成命盘。';
  }
}

function getBirthInfoFromForm() {
  var birthDateEl = document.getElementById('birthDate');
  var birthHourEl = document.getElementById('birthHour');
  var birthTimeEl = document.getElementById('birthTime');
  var genderEl = document.getElementById('gender');
  var birthHour = (birthHourEl && birthHourEl.value !== '') ? birthHourEl.value : '';
  if (birthHour === '' && birthTimeEl && birthTimeEl.value) {
    var t = birthTimeEl.value.split(':');
    if (t.length >= 1) {
      var hh = parseInt(t[0], 10);
      if (!isNaN(hh)) birthHour = String(Math.floor(((hh + 1) % 24) / 2));
    }
  }
  return {
    birthDate: birthDateEl && birthDateEl.value ? birthDateEl.value : '',
    birthHour: birthHour,
    gender: genderEl && genderEl.value ? genderEl.value : 'male'
  };
}

async function ensureDemoSession(scene, b) {
  var birthInfo = {
    birthDate: b && b.birthDate ? b.birthDate : '',
    birthHour: b && b.birthHour !== undefined ? b.birthHour : '',
    gender: b && b.gender ? b.gender : 'male',
    location: b && b.location ? b.location : {}
  };
  var r = await fetch('/api/session/init', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId: demoSessionId, userId: 'web_local_user', scene: scene || 'bazi', birthInfo: birthInfo })
  });
  if (!r.ok) throw new Error('session init failed');
  var data = await r.json();
  if (data && data.sessionId) {
    demoSessionId = data.sessionId;
    localStorage.setItem('demo_session_id', demoSessionId);
  }
}

// ===== INCENSE (preserved) =====
function toggleDeityPanel() {
  if (incenseState.burning) return;
  var panel = document.getElementById('deityTabPanel');
  var btn = document.getElementById('deityTabBtn');
  if (incenseState.deityPanelOpen) {
    panel.classList.remove('open'); btn.classList.remove('open');
    incenseState.deityPanelOpen = false;
  } else {
    panel.classList.add('open'); btn.classList.add('open');
    incenseState.deityPanelOpen = true;
  }
}

function closeDeityPanel() {
  var panel = document.getElementById('deityTabPanel');
  var btn = document.getElementById('deityTabBtn');
  if (panel) panel.classList.remove('open');
  if (btn) btn.classList.remove('open');
  incenseState.deityPanelOpen = false;
}

function pickDeity(type, el) {
  if (incenseState.burning) return;
  incenseState.selectedDeity = type;
  var cfg = INCENSE_TYPES[type];
  document.getElementById('deityTabLabel').textContent = cfg.icon + ' ' + cfg.name;
  var items = document.querySelectorAll('.deity-tab-item');
  for (var i = 0; i < items.length; i++) { items[i].classList.remove('sel'); items[i].querySelector('.deity-tab-sel').textContent = ''; }
  el.classList.add('sel'); el.querySelector('.deity-tab-sel').textContent = '✓';
  var imgEl = document.getElementById('deityShowImg');
  var fbEl = document.getElementById('deityShowFb');
  imgEl.src = cfg.src; imgEl.alt = cfg.name; imgEl.style.display = 'block'; fbEl.style.display = 'none';
  imgEl.onerror = function () { this.style.display = 'none'; fbEl.style.display = 'flex'; fbEl.textContent = cfg.icon; };
  document.getElementById('burnDeityLabel').textContent = cfg.icon + ' ' + cfg.name;
  closeDeityPanel();
}

function updateStickVisual(n, progress) {
  var el = document.getElementById('stick' + n);
  var totalH = parseInt(el.getAttribute('data-h')) || 80;
  var unburntH = Math.round((progress / 100) * totalH);
  var ashLength = 15;
  document.getElementById('s' + n + 'u').style.height = unburntH + 'px';
  var ashEl = document.getElementById('s' + n + 'b');
  ashEl.style.height = ashLength + 'px';
  ashEl.style.bottom = (unburntH - ashLength) + 'px';
  var flameEl = document.getElementById('f' + n);
  if (flameEl) { flameEl.style.bottom = unburntH + 'px'; flameEl.style.opacity = progress > 0 ? '1' : '0'; }
}

function resetSticksUI(progress) { progress = progress || 100; for (var n = 1; n <= 3; n++) updateStickVisual(n, progress); }

function saveIncenseSnapshot() {
  var snap = { burning: incenseState.burning, progress: incenseState.progress, selectedDeity: incenseState.selectedDeity, startTime: incenseState.startTime, duration: incenseState.duration, savedAt: Date.now() };
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(snap)); } catch (e) { }
}

function loadIncenseSnapshot() { try { var raw = localStorage.getItem(STORAGE_KEY); return raw ? JSON.parse(raw) : null; } catch (e) { return null; } }
function clearIncenseSnapshot() { try { localStorage.removeItem(STORAGE_KEY); } catch (e) { } }

function formatRemaining(ms) { var m = Math.floor(ms / 60000); var h = Math.floor(m / 60); var mr = m % 60; if (h > 0) return '剩余 ' + h + '小时 ' + mr + '分'; return '剩余 ' + mr + '分'; }

function restoreIncenseState() {
  var snap = loadIncenseSnapshot();
  if (!snap || !snap.burning) { resetSticksUI(100); hideBurnUI(); return; }
  var elapsed = Date.now() - snap.startTime;
  var nowProgress = Math.max(0, 100 - (elapsed / snap.duration) * 100);
  if (nowProgress <= 0) { showBurnComplete(); clearIncenseSnapshot(); return; }
  incenseState.burning = true;
  incenseState.progress = nowProgress;
  incenseState.startTime = Date.now() - elapsed;
  incenseState.duration = snap.duration;
  incenseState.selectedDeity = snap.selectedDeity;
  var cfg = INCENSE_TYPES[snap.selectedDeity];
  resetSticksUI(nowProgress);
  document.getElementById('burnPct').textContent = Math.round(nowProgress) + '%';
  document.getElementById('burnBarFill').style.width = nowProgress + '%';
  document.getElementById('burnElapsed').textContent = formatRemaining(Math.max(0, snap.duration - elapsed));
  document.getElementById('burnDeityLabel').textContent = cfg.icon + ' ' + cfg.name;
  document.getElementById('deityTabLabel').textContent = cfg.icon + ' ' + cfg.name;
  var imgEl = document.getElementById('deityShowImg');
  var fbEl = document.getElementById('deityShowFb');
  imgEl.src = cfg.src; imgEl.alt = cfg.name; imgEl.style.display = 'block'; fbEl.style.display = 'none';
  imgEl.onerror = function () { this.style.display = 'none'; fbEl.style.display = 'flex'; fbEl.textContent = cfg.icon; };
  document.getElementById('deityTabBtn').disabled = true;
  document.getElementById('deityTabBtn').style.opacity = '.5';
  document.getElementById('btnIncense').disabled = true;
  document.getElementById('btnIncenseTxt').textContent = '🕯️ 燃香中...';
  document.getElementById('btnIncense').classList.remove('rs');
  document.getElementById('burnProgressWrap').classList.add('on');
  document.getElementById('burnComplete').classList.remove('on');
  startBurnAnimation();
}

function hideBurnUI() {
  document.getElementById('burnProgressWrap').classList.remove('on');
  document.getElementById('burnComplete').classList.remove('on');
  document.getElementById('btnIncense').disabled = false;
  document.getElementById('btnIncense').classList.remove('rs');
  document.getElementById('btnIncenseTxt').textContent = '上香供奉';
  document.getElementById('deityTabBtn').disabled = false;
  document.getElementById('deityTabBtn').style.opacity = '1';
  document.getElementById('burnElapsed').textContent = '可随时上香';
}

function lightIncense() {
  if (incenseState.burning) return;
  var type = incenseState.selectedDeity;
  var cfg = INCENSE_TYPES[type];
  var duration = cfg ? cfg.duration : 3600000;
  incenseState.burning = true; incenseState.progress = 100; incenseState.startTime = Date.now(); incenseState.duration = duration;
  resetSticksUI(100);
  document.getElementById('smokeWrap').classList.add('on');
  document.getElementById('burnProgressWrap').classList.add('on');
  document.getElementById('burnComplete').classList.remove('on');
  document.getElementById('btnIncense').disabled = true;
  document.getElementById('btnIncenseTxt').textContent = '🕯️ 燃香中...';
  document.getElementById('btnIncense').classList.remove('rs');
  document.getElementById('deityTabBtn').disabled = true;
  document.getElementById('deityTabBtn').style.opacity = '.5';
  document.getElementById('burnPct').textContent = '100%';
  document.getElementById('burnBarFill').style.width = '100%';
  saveIncenseSnapshot();
  startBurnAnimation();
}

function startBurnAnimation() {
  if (incenseState.timerId) { cancelAnimationFrame(incenseState.timerId); incenseState.timerId = null; }
  var startTime = incenseState.startTime;
  var duration = incenseState.duration;
  var lastSec = -1;
  function tick() {
    if (!incenseState.burning) return;
    var elapsed = Date.now() - startTime;
    var remaining = Math.max(0, 100 - (elapsed / duration) * 100);
    incenseState.progress = remaining;
    document.getElementById('burnPct').textContent = Math.round(remaining) + '%';
    document.getElementById('burnBarFill').style.width = remaining + '%';
    document.getElementById('burnElapsed').textContent = formatRemaining(Math.max(0, duration - elapsed));
    for (var n = 1; n <= 3; n++) updateStickVisual(n, remaining);
    if (remaining > 0) {
      incenseState.timerId = requestAnimationFrame(tick);
      var currSec = Math.floor(elapsed / 1000);
      if (currSec !== lastSec) { lastSec = currSec; saveIncenseSnapshot(); }
    } else { burnComplete(); }
  }
  incenseState.timerId = requestAnimationFrame(tick);
}

function burnComplete() {
  incenseState.burning = false; incenseState.progress = 0;
  if (incenseState.timerId) { cancelAnimationFrame(incenseState.timerId); incenseState.timerId = null; }
  for (var n = 1; n <= 3; n++) { updateStickVisual(n, 0); var flameEl = document.getElementById('f' + n); if (flameEl) flameEl.style.opacity = '0'; }
  document.getElementById('smokeWrap').classList.remove('on');
  document.getElementById('burnPct').textContent = '0%';
  document.getElementById('burnBarFill').style.width = '0%';
  document.getElementById('burnElapsed').textContent = '香已燃尽';
  clearIncenseSnapshot();
  document.getElementById('burnProgressWrap').classList.remove('on');
  document.getElementById('burnComplete').classList.add('on');
  var btn = document.getElementById('btnIncense');
  btn.disabled = false;
  btn.classList.add('rs');
  btn.querySelector('.bi2-txt').textContent = '再次上香';
  document.getElementById('deityTabBtn').disabled = false;
  document.getElementById('deityTabBtn').style.opacity = '1';
}

document.addEventListener('visibilitychange', function () {
  if (document.hidden && incenseState.burning) { saveIncenseSnapshot(); }
  else if (!document.hidden && incenseState.burning) {
    var snap = loadIncenseSnapshot();
    if (snap && snap.burning) {
      var elapsed = Date.now() - snap.startTime;
      var nowP = Math.max(0, 100 - (elapsed / snap.duration) * 100);
      if (nowP <= 0) { burnComplete(); } else {
        incenseState.progress = nowP;
        document.getElementById('burnPct').textContent = Math.round(nowP) + '%';
        document.getElementById('burnBarFill').style.width = nowP + '%';
        for (var n = 1; n <= 3; n++) updateStickVisual(n, nowP);
        document.getElementById('burnElapsed').textContent = formatRemaining(Math.max(0, snap.duration - elapsed));
      }
    }
  }
});
window.addEventListener('beforeunload', function () { if (incenseState.burning) saveIncenseSnapshot(); });

// ===== DIVINE (preserved) =====
var RCFG = { yang: { icon: '🌟', label: '圣杯', cls: 'y', desc: '一平一凸（一阴一阳）', interp: '神明赞同你的提议，是大吉之兆', img: '/data/img/圣杯.png' }, yin: { icon: '🌙', label: '阴杯', cls: 'i', desc: '两凸（两阴朝上，平贴于地）', interp: '神明不赞同，此事不可行', img: '/data/img/阴杯.png' }, xiao: { icon: '😄', label: '笑杯', cls: 'x', desc: '两平（两阳朝上）', interp: '神明笑而不答，需重新理清思路', img: '/data/img/笑杯.png' } };

function delay(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

async function startDivine() {
  if (divineState.isThowing) return;
  var q = document.getElementById('divineQuestion').value.trim();
  if (!q) { alert('请先输入你的抉择问题'); return; }
  divineState.question = q; divineState.throwCount = 0; divineState.results = []; divineState.isThowing = true;
  document.getElementById('dot1').classList.remove('on');
  document.getElementById('dot2').classList.remove('on');
  document.getElementById('dot3').classList.remove('on');
  document.getElementById('cupResult1').textContent = '';
  document.getElementById('cupResult2').textContent = '';
  document.getElementById('divineResultCard').innerHTML = '<div class="re">正在请神示下...</div>';
  document.getElementById('btnThrow').disabled = true;
  for (var i = 0; i < 2; i++) { divineState.throwCount = i + 1; await throwOnce(i + 1); await delay(800); }
  divineState.isThowing = false;
  showFinalResult();
}

async function throwOnce(round) {
  var overlay = document.getElementById('throwOverlay');
  document.getElementById('throwOverlayText').textContent = '请示中...';
  overlay.classList.add('on');
  await delay(1800);
  overlay.classList.remove('on');
  var rv = Math.random();
  var result = rv < 0.33 ? 'yang' : rv < 0.66 ? 'yin' : 'xiao';
  divineState.results.push(result);
  document.getElementById('dot' + round).classList.add('on');
  var card = document.getElementById('divineResultCard');
  card.innerHTML = '<div class="re">正在请神示下...</div>';
}

function showFinalResult() {
  var rs = divineState.results; var yc = 0, ic = 0, xc = 0;
  for (var i = 0; i < rs.length; i++) { if (rs[i] === 'yang') yc++; else if (rs[i] === 'yin') ic++; else xc++; }
  var final;
  if (xc >= 2) final = { icon: '😄', label: '笑杯（重新请示）', cls: 'x', desc: '多次笑杯，神明尚未明确答复', interp: '请静心冥想后，重新默念问题，再次请示', img: RCFG.xiao.img };
  else if (yc > ic) final = { icon: '🌟', label: '大 吉', cls: 'y', desc: '三杯多阳，大吉之兆', interp: '神明明确肯定：「' + divineState.question + '」此事可行，大胆去做，神明庇佑！', img: RCFG.yang.img };
  else if (ic > yc) final = { icon: '🌙', label: '凶', cls: 'i', desc: '三杯多阴，此事需谨慎', interp: '神明警示：「' + divineState.question + '」此事目前时机不利，建议暂缓或调整方向', img: RCFG.yin.img };
  else final = { icon: '⚖️', label: '平 局', cls: 'i', desc: '阴阳各半，运势不明', interp: '神明示意：「' + divineState.question + '」此事吉凶参半，需耐心等待时机', img: RCFG.yang.img };
  document.getElementById('divineResultCard').innerHTML = '<div style="display:flex; flex-direction:column; align-items:center; gap:15px"><div style="padding:8px; background:linear-gradient(135deg, #e6c882, #c9983a); border-radius:12px; box-shadow:0 4px 12px rgba(0,0,0,0.3)"><div style="background:#fff; padding:10px; border-radius:8px; display:flex; align-items:center; justify-content:center"><img src="' + final.img + '" style="width:150px; height:150px; object-fit:contain" alt="' + final.label + '"></div></div><div class="rt ' + final.cls + '">' + final.icon + ' ' + final.label + '</div><div class="rd">' + final.desc + '</div><div class="ri">' + final.interp + '</div></div>';
}

function resetDivine() {
  divineState.question = ''; divineState.throwCount = 0; divineState.results = []; divineState.isThowing = false;
  document.getElementById('divineQuestion').value = '';
  document.getElementById('dot1').classList.remove('on');
  document.getElementById('dot2').classList.remove('on');
  document.getElementById('dot3').classList.remove('on');
  document.getElementById('cupResult1').textContent = '';
  document.getElementById('cupResult2').textContent = '';
  document.getElementById('divineResultCard').innerHTML = '<div class="re">请先输入问题，再点击下方「请示」按钮</div>';
  document.getElementById('btnThrow').disabled = false;
}

// ===== INIT =====
initDateDisplay();
initRegionSelectors();
updateFreeCounter();
