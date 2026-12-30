// Checks how typed reminders are understood. Run with: npm run test-time
const assert = require('assert');
const { parseTime } = require('../lib/parse-time');

const now = new Date(2026, 11, 28, 9, 30);
const check = (typed, day, hour, minute, text, daily) => {
  const r = parseTime(typed, now);
  assert.ok(r, typed);
  assert.deepStrictEqual([r.at, r.text, !!r.daily], [new Date(2026, 11, day, hour, minute).getTime(), text, daily], typed);
};
check('10m tea', 28, 9, 40, 'tea', false);
check('9:00 call', 28, 21, 0, 'call', false); // already past, so this evening
check('明天下午3点 开会', 29, 15, 0, '开会', false);
check('every day 9:00 vitamins', 29, 9, 0, 'vitamins', true); // stays in the morning
check('daily at 3pm walk', 28, 15, 0, 'walk', true);
check('每天 17:00 接放学', 28, 17, 0, '接放学', true);
assert.strictEqual(parseTime('every day 10m x', now), null);
console.log('time test passed');
