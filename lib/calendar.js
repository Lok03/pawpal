// Local wall-clock dates, like the other Desk Pet alarms.
const { randomUUID } = require('node:crypto');
const minute = 60000;
const pad = n => String(n).padStart(2, '0');
function dayKey(d) {
  return [d.getFullYear(), pad(d.getMonth()+1), pad(d.getDate())].join('-');
}
function at(item) {
  return new Date(item.day + 'T' + (item.time || '00:00')).getTime();
}

function change(items, action, input, now = Date.now()) {
  if (!input || typeof input !== 'object') throw Error('Missing calendar entry.');
  const old = items.find(i => i.id === input.id);
  if (!old && (input.id || action !== 'save')) throw Error('Entry no longer exists.');
  if (action === 'remove') return items.filter(i => i !== old);
  if (action === 'toggle') return items.map(i => i === old ? {...i, done:!i.done} : i);
  if (action !== 'save') throw Error('Unknown calendar action.');
  const {day, time, lead} = input;
  const title = String(input.title || '').trim();
  const notes = String(input.notes || '').trim();
  if (!title || title.length > 80 || notes.length > 4000) throw Error('Enter a title up to 80 characters and notes up to 4,000 characters.');
  if (!/^\d{4}-\d\d-\d\d$/.test(day) || (time !== '' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
      || ![0,5,10,15,30,60,1440].includes(lead)) throw Error('Check the date, time and reminder.');
  const stamp = at(input);
  const local = new Date(stamp);
  if (dayKey(local) !== day || (time && local.toTimeString().slice(0,5) !== time)) throw Error('Choose a valid local date and time.');
  const moved = !old || day !== old.day || time !== old.time;
  if (time && moved && stamp <= now) throw Error('Choose a future time or clear the time for a note.');
  const entry = { id:old?.id || randomUUID(), day, time, title, notes, lead:time ? lead : 0,
    done:old?.done || false, warned:!moved && old.lead === lead && old.warned, notified:!moved && old.notified };
  return [...items.filter(i => i !== old), entry].sort((a,b) => a.day.localeCompare(b.day) || a.time.localeCompare(b.time));
}

// Deliver one at a time. A missed warning becomes a single due alert after wake.
function nextAlert(items, now) {
  let warning;
  for (const i of items) {
    if (!i.time || i.done || i.notified) continue;
    const left = at(i) - now;
    if (left <= 0) {
      const prefix = left > -minute ? 'Now' : 'Missed ' + i.day + ' ' + i.time;
      return {item:i, flag:'notified', text:'📅 ' + prefix + ' · ' + i.title};
    }
    if (!warning && !i.warned && left <= i.lead*minute) {
      const mins = Math.ceil(left/minute);
      const eta = mins % 60 ? mins+' min' : mins/60+' hr';
      warning = {item:i, flag:'warned', text:'📅 In '+eta+' · '+i.title+' ('+i.time+')'};
    }
  }
  return warning;
}
function countdown(items, now) {
  return items.find(i => !i.done && i.time && !i.notified && i.lead && at(i)>now && at(i)-now<=Math.min(60,i.lead)*minute);
}
module.exports = {change, nextAlert, countdown, at};
