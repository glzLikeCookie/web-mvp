/**
 * 八字计算工具
 * 基于 mystilight-8char 规则引擎，负责全部命理计算。
 * AI 生成层只做解释与对话，不参与规则计算。
 */

const { getCurrentEightCharJSON } = require('mystilight-8char').default;

// 天干地支
const TIANGAN = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
const DIZHI = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
const SHENGXIAO = ['鼠', '牛', '虎', '兔', '龙', '蛇', '马', '羊', '猴', '鸡', '狗', '猪'];

// 天干→五行
const GAN_WUXING = {
  '甲': '木', '乙': '木', '丙': '火', '丁': '火', '戊': '土',
  '己': '土', '庚': '金', '辛': '金', '壬': '水', '癸': '水',
};

/**
 * 使用 mystilight-8char 计算完整命盘
 * @param {Object} baziData - { birthDate: "YYYY-MM-DD", birthHour: number, gender: 'male'|'female' }
 * @returns {Object} 富结构命盘数据
 */
function calcBaZi(baziData = {}) {
  if (!baziData || !baziData.birthDate) return {};

  const parsed = parseBirthDate(baziData.birthDate);
  if (!parsed) return { error: '无法解析出生日期' };

  const hour = Number(baziData.birthHour ?? 12);
  const gender = baziData.gender === 'female' ? 0 : 1;

  const mResult = getCurrentEightCharJSON({
    year: parsed.year,
    month: parsed.month,
    day: parsed.day,
    hour,
    minute: 0,
    gender,
    sect: 2,
  });

  return buildChartFromMystilight(mResult, baziData);
}

/**
 * 解析出生日期字符串
 */
function parseBirthDate(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const parts = dateStr.split(/[-/]/);
  if (parts.length < 3) return null;
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  const day = parseInt(parts[2], 10);
  if (isNaN(year) || isNaN(month) || isNaN(day)) return null;
  return { year, month, day };
}

/**
 * 将 mystilight 输出转换为 web-mvp chart 对象
 * 保持向后兼容的同时注入全部富数据
 */
function buildChartFromMystilight(m, baziData) {
  const p = m.pillars;

  const yearGanZhi = p.year.gan + p.year.zhi;
  const monthGanZhi = p.month.gan + p.month.zhi;
  const dayGanZhi = p.day.gan + p.day.zhi;
  const hourGanZhi = p.time.gan + p.time.zhi;
  const dayMaster = p.dayMasterGan || p.day.gan;
  const dayWuxing = GAN_WUXING[dayMaster] || '未知';

  // 日主十神（以日干对日干为"比"）
  const dayShishen = p.day.shiShenGan || '比';

  // 生肖从年支推导
  const yearZhi = p.year.zhi;
  const zhiIndex = DIZHI.indexOf(yearZhi);
  const shengxiao = zhiIndex >= 0 ? SHENGXIAO[zhiIndex] : '未知';

  // 提取当前大运/流年/流月信息
  const currentDaYun = m.currentYun?.daYun?.ganZhi?.join('') || '';
  const currentLiuNian = m.currentYun?.liuNian?.ganZhi?.join('') || '';
  const currentLiuYue = m.currentYun?.liuYue?.ganZhi?.join('') || '';

  // 神煞汇总
  const shenshaSummary = buildShenshaSummary(m.shensha);

  return {
    // --- 向后兼容字段 ---
    year: yearGanZhi,
    month: monthGanZhi,
    day: dayGanZhi,
    hour: hourGanZhi,
    shengxiao,
    wuxing: dayWuxing,
    shishen: dayShishen,

    // --- 基础信息 ---
    dayMaster,
    gender: m.gender,
    sect: m.sect,

    // --- 四柱详情 ---
    pillars: {
      year: { gan: p.year.gan, zhi: p.year.zhi, wuXing: p.year.wuXing, naYin: p.year.naYin, shiShenGan: p.year.shiShenGan, shiShenZhi: p.year.shiShenZhi, diShi: p.year.diShi, hideGan: p.year.hideGan, hideGanAttr: p.year.hideGanAttr, xunKong: p.year.xunKong },
      month: { gan: p.month.gan, zhi: p.month.zhi, wuXing: p.month.wuXing, naYin: p.month.naYin, shiShenGan: p.month.shiShenGan, shiShenZhi: p.month.shiShenZhi, diShi: p.month.diShi, hideGan: p.month.hideGan, hideGanAttr: p.month.hideGanAttr, xunKong: p.month.xunKong },
      day: { gan: p.day.gan, zhi: p.day.zhi, wuXing: p.day.wuXing, naYin: p.day.naYin, shiShenGan: p.day.shiShenGan, shiShenZhi: p.day.shiShenZhi, diShi: p.day.diShi, hideGan: p.day.hideGan, hideGanAttr: p.day.hideGanAttr, xunKong: p.day.xunKong },
      hour: { gan: p.time.gan, zhi: p.time.zhi, wuXing: p.time.wuXing, naYin: p.time.naYin, shiShenGan: p.time.shiShenGan, shiShenZhi: p.time.shiShenZhi, diShi: p.time.diShi, hideGan: p.time.hideGan, hideGanAttr: p.time.hideGanAttr, xunKong: p.time.xunKong },
    },

    // --- 五行力量 ---
    wuXingPower: m.wuXingPower,

    // --- 身强身弱 ---
    shenQiang: m.yuanHaiZiping?.shenQiang || null,
    shidu: m.yuanHaiZiping?.shidu || null,

    // --- 月令 / 太岁 ---
    yueLing: m.yuanHaiZiping?.yueLing || null,
    taiSui: m.yuanHaiZiping?.taiSui || null,

    // --- 神煞 ---
    shensha: m.shensha || null,
    shenshaSummary,

    // --- 大运 / 流年 / 流月 ---
    yun: m.yun,
    dayunArr: m.dayunArr || [],
    currentDaYun,
    currentLiuNian,
    currentLiuYue,
    currentXiaoYun: m.currentYun?.xiaoYun?.ganZhi?.join('') || '',

    // --- 天干 / 地支关系 ---
    ganRelations: m.ganRelations || [],
    zhiRelations: m.zhiRelations || [],

    // --- 命宫 / 身宫 / 胎元 ---
    mingGong: m.mingGong || '',
    shenGong: m.shenGong || '',
    taiYuan: m.taiYuan || '',

    // --- 分析文本 ---
    analysis: m.analysis || {},
    rishi: m.analysis?.rishi || [],
    xiYongShen: m.analysis?.XiYongShen || [],

    // --- 性格 / 外貌分析 ---
    selfAppearance: m.selfAppearance || null,
    spouseAppearance: m.spouseAppearance || null,
    familyBackground: m.familyBackground || null,
    educationAndTalent: m.educationAndTalent || null,

    // --- 元数据 ---
    calcDurationMs: m.meta?.durationMs || 0,
  };
}

/**
 * 从 mystilight shensha 对象中汇总出命主的关键神煞
 */
function buildShenshaSummary(shensha) {
  if (!shensha) return '';

  const parts = [];
  const pillarLabels = { nian: '年', yue: '月', ri: '日', shi: '时' };

  Object.entries(pillarLabels).forEach(([key, label]) => {
    const data = shensha[key];
    if (!data || typeof data !== 'object') return;
    const items = Object.values(data).filter(Boolean);
    if (items.length > 0) {
      parts.push(`${label}柱:${items.join('、')}`);
    }
  });

  return parts.join('；') || '';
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
