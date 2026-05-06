const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const eventLogPath = path.join(root, 'logs', 'events.ndjson');

function readNdjson(filePath) {
  if (!fs.existsSync(filePath)) return [];
  return fs.readFileSync(filePath, 'utf8')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch (_) {
        return null;
      }
    })
    .filter(Boolean);
}

function average(values) {
  if (!values.length) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function pct(num, den) {
  if (!den) return '0.00%';
  return `${((num / den) * 100).toFixed(2)}%`;
}

function main() {
  const events = readNdjson(eventLogPath);
  const byType = {};
  events.forEach((e) => {
    byType[e.eventType] = (byType[e.eventType] || 0) + 1;
  });

  const replies = events.filter((e) => e.eventType === 'reply_generated' || e.eventType === 'reply_failed');
  const generated = replies.filter((e) => e.eventType === 'reply_generated');
  const failed = replies.filter((e) => e.eventType === 'reply_failed');

  const elapsed = generated
    .map((e) => Number(e.payload && e.payload.elapsedMs ? e.payload.elapsedMs : 0))
    .filter((x) => x > 0);
  const totalTokens = generated
    .map((e) => Number(e.payload && e.payload.totalTokens ? e.payload.totalTokens : 0))
    .reduce((a, b) => a + b, 0);
  const followUpHits = generated.filter((e) => Boolean(e.payload && e.payload.followUpDetected)).length;
  const consistencyAdjusted = generated.filter((e) => Boolean(e.payload && e.payload.consistencyAdjusted)).length;

  const byScene = {};
  const byTemplateVersion = {};
  generated.forEach((e) => {
    const scene = (e.payload && e.payload.scene) || 'unknown';
    if (!byScene[scene]) byScene[scene] = { total: 0, failed: 0 };
    byScene[scene].total += 1;
    const ver = (e.payload && e.payload.sceneTemplateVersion) || 'unknown';
    byTemplateVersion[ver] = (byTemplateVersion[ver] || 0) + 1;
  });
  failed.forEach((e) => {
    const scene = (e.payload && e.payload.scene) || 'unknown';
    if (!byScene[scene]) byScene[scene] = { total: 0, failed: 0 };
    byScene[scene].failed += 1;
  });

  const count = (type) => byType[type] || 0;
  const askSuccess = count('ask_success');
  const followupContinue = count('followup_continue');
  const copyCount = count('reply_copy');
  const reportClick = count('report_generate_click');
  const vipClick = count('vip_open_click');

  console.log('== Unified Event Stream ==');
  console.log(`events_total=${events.length}`);
  console.log(`event_types=${Object.keys(byType).length}`);
  Object.keys(byType).sort().forEach((type) => {
    console.log(`${type}=${byType[type]}`);
  });

  console.log('');
  console.log('== Ask Metrics (from reply events) ==');
  console.log(`total_ask=${replies.length}`);
  console.log(`failed_ask=${failed.length}`);
  console.log(`fail_rate=${pct(failed.length, replies.length)}`);
  console.log(`avg_elapsed_ms=${average(elapsed).toFixed(2)}`);
  console.log(`total_tokens=${totalTokens}`);
  console.log(`followup_detected_rate=${pct(followUpHits, generated.length)}`);
  console.log(`consistency_adjusted_rate=${pct(consistencyAdjusted, generated.length)}`);

  console.log('');
  console.log('== User Behavior ==');
  console.log(`ask_success=${askSuccess}`);
  console.log(`followup_continue=${followupContinue}`);
  console.log(`followup_continue_rate=${pct(followupContinue, askSuccess)}`);
  console.log(`reply_copy=${copyCount}`);
  console.log(`reply_copy_rate=${pct(copyCount, askSuccess)}`);
  console.log(`report_generate_click=${reportClick}`);
  console.log(`report_click_rate=${pct(reportClick, askSuccess)}`);
  console.log(`vip_open_click=${vipClick}`);
  console.log(`vip_click_rate=${pct(vipClick, askSuccess)}`);

  console.log('');
  console.log('== Scene Fail Rate ==');
  Object.keys(byScene).sort().forEach((scene) => {
    const item = byScene[scene];
    console.log(`${scene}: ${item.failed}/${item.total} (${pct(item.failed, item.total)})`);
  });

  console.log('');
  console.log('== Scene Template Version Distribution ==');
  Object.keys(byTemplateVersion).sort().forEach((ver) => {
    console.log(`${ver}: ${byTemplateVersion[ver]}`);
  });
}

main();
