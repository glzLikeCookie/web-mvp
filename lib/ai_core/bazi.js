/**
 * 八字计算工具
 * 基于万年历和天干地支算法
 */

// 天干地支
const TIANGAN = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
const DIZHI = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];

// 地支对应的生肖
const SHENGXIAO = ['鼠', '牛', '虎', '兔', '龙', '蛇', '马', '羊', '猴', '鸡', '狗', '猪'];

// 节气映射（近似，公历日期）
const JIEQI = {
  '小寒': [1, 5], '大寒': [1, 20], '立春': [2, 4], '雨水': [2, 19],
  '惊蛰': [3, 6], '春分': [3, 21], '清明': [4, 5], '谷雨': [4, 20],
  '立夏': [5, 6], '小满': [5, 21], '芒种': [6, 6], '夏至': [6, 21],
  '小暑': [7, 7], '大暑': [7, 23], '立秋': [8, 8], '处暑': [8, 23],
  '白露': [9, 8], '秋分': [9, 23], '寒露': [10, 8], '霜降': [10, 23],
  '立冬': [11, 7], '小雪': [11, 22], '大雪': [12, 7], '冬至': [12, 22],
};

/**
 * 计算指定日期的公历信息
 * @param {string} dateStr - YYYY-MM-DD格式
 * @param {number} hour - 出生小时（0-23）
 */
function calcBaZi(dateStr, hour = 12) {
  const date = new Date(dateStr);
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();

  // 计算年干支（以立春为界）
  const yearGanZhi = getYearGanZhi(year, month, day);

  // 计算月干支（以节气为界）
  const monthGanZhi = getMonthGanZhi(year, month, day);

  // 计算日干支
  const dayGanZhi = getDayGanZhi(year, month, day);

  // 计算时干支
  const hourGanZhi = getHourGanZhi(dayGanZhi, hour);

  // 获取生肖
  const shengxiao = getShengXiao(year);

  return {
    year: yearGanZhi,
    month: monthGanZhi,
    day: dayGanZhi,
    hour: hourGanZhi,
    shengxiao,
    wuxing: getWuxing(dayGanZhi),
    shishen: getShishen(dayGanZhi),
  };
}

/**
 * 计算年干支
 * 以立春为分界线（公历2月4日左右）
 */
function getYearGanZhi(year, month, day) {
  // 立春前属于上一年
  // 立春大约在2月4日，这里简化处理：2月4日之前算上一年
  let actualYear = year;
  if (month < 2 || (month === 2 && day < 4)) {
    actualYear = year - 1;
  }
  
  const baseYear = 1984; // 甲子年
  const offset = actualYear - baseYear;
  const ganIndex = ((offset % 10) + 10) % 10;
  const zhiIndex = ((offset % 12) + 12) % 12;
  return TIANGAN[ganIndex] + DIZHI[zhiIndex];
}

/**
 * 计算月干支（简化版，以节气管月）
 * 月干 = 年干定位 + 月数（1月=寅）
 */
function getMonthGanZhi(year, month, day) {
  // 以节气大致分界，每月约15日
  const monthStartDay = JIEQI_MAPPING[month - 1];
  const jieqiDay = monthStartDay || 15;
  const adjustedMonth = day >= jieqiDay ? month : month - 1;

  const yearGan = getYearGanZhi(year, month, day).charAt(0);
  const yearGanIndex = TIANGAN.indexOf(yearGan);

  // 月干口诀：甲己之年丙作首，乙庚之年戊为头...
  const monthStartGan = [2, 4, 6, 8, 0, 2, 4, 6, 8, 0]; // 年干甲→丙，乙→戊...
  const baseGan = (monthStartGan[yearGanIndex] + (adjustedMonth - 1)) % 10;
  const baseZhi = (adjustedMonth + 1) % 12;

  return TIANGAN[baseGan] + DIZHI[baseZhi];
}

const JIEQI_MAPPING = [4, 4, 5, 5, 5, 5, 6, 6, 7, 7, 7, 6];

/**
 * 计算日干支
 * 从已知基准日推算天数差
 * 基准日：1900年1月31日 为甲子日（干支序号0,0）
 */
function getDayGanZhi(year, month, day) {
  // 基准日：1900年1月31日 为甲子日
  const baseDate = new Date(1900, 0, 31); // 月份从0开始
  const targetDate = new Date(year, month - 1, day);
  
  // 计算天数差
  const daysDiff = Math.floor((targetDate - baseDate) / (1000 * 60 * 60 * 24));
  
  // 甲子为序号0，所以直接用天数差取模
  const ganIndex = ((daysDiff % 10) + 10) % 10;
  const zhiIndex = ((daysDiff % 12) + 12) % 12;
  
  return TIANGAN[ganIndex] + DIZHI[zhiIndex];
}

/**
 * 计算时干支
 * @param {string} dayGanZhi - 日干支
 * @param {number} hour - 小时
 */
function getHourGanZhi(dayGanZhi, hour) {
  const dayGan = dayGanZhi.charAt(0);
  const dayGanIndex = TIANGAN.indexOf(dayGan);

  // 时干口诀：甲己还生甲，乙庚丙作初...
  const hourStartGan = [0, 2, 4, 6, 8, 0, 2, 4, 6, 8]; // 日干对应时干起点

  // 时支：子时23-1，丑1-3...亥21-23
  let zhiIndex = Math.floor((hour + 1) / 2) % 12;
  const ganIndex = (hourStartGan[dayGanIndex] + Math.floor((hour + 1) / 2)) % 10;

  return TIANGAN[ganIndex] + DIZHI[zhiIndex];
}

/**
 * 获取生肖
 */
function getShengXiao(year) {
  const baseYear = 2008; // 鼠年
  const offset = (year - baseYear) % 12;
  return SHENGXIAO[offset >= 0 ? offset : offset + 12];
}

/**
 * 根据日干获取五行属性
 */
function getWuxing(dayGanZhi) {
  const gan = dayGanZhi.charAt(0);
  const wuxingMap = {
    '甲': '木', '乙': '木', '丙': '火', '丁': '火', '戊': '土',
    '己': '土', '庚': '金', '辛': '金', '壬': '水', '癸': '水',
  };
  return wuxingMap[gan] || '未知';
}

/**
 * 获取日主（十神基础）
 */
function getShishen(dayGanZhi) {
  const gan = dayGanZhi.charAt(0);
  const shishenMap = {
    '甲': '比', '乙': '劫', '丙': '印', '丁': '枭', '戊': '比',
    '己': '劫', '庚': '食', '辛': '伤', '壬': '财', '癸': '才',
  };
  return shishenMap[gan] || '未知';
}

/**
 * 获取时辰名称
 */
function getHourName(hour) {
  const index = Math.floor((hour + 1) / 2) % 12;
  return DIZHI[index] + '时';
}

module.exports = {
  calcBaZi,
  getHourName,
  TIANGAN,
  DIZHI,
};
