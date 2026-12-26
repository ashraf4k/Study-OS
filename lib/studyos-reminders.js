(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.StudyOSReminders = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const parseTime = value => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : null;
  const localDay = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const localWeekday = date => (date.getDay() + 1) % 7; // Saturday is day zero in StudyOS.

  function dueToday(now, time, sentDay, graceMinutes = 5) {
    const parsed = parseTime(time);
    if (!parsed) return null;
    const [hour, minute] = parsed.split(':').map(Number);
    const scheduled = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute, 0, 0);
    const elapsed = now.getTime() - scheduled.getTime();
    const day = localDay(now);
    return elapsed >= 0 && elapsed < Math.max(1, graceMinutes) * 60_000 && day !== sentDay ? day : null;
  }

  function dueSlot(now, slot, sentDay, graceMinutes = 5) {
    if (!slot || !Number.isInteger(Number(slot.day)) || localWeekday(now) !== Number(slot.day)) return null;
    return dueToday(now, slot.time, sentDay, graceMinutes);
  }

  const encouragement = {
    ar: ['خطوة صغيرة اليوم بتقربك من هدفك.', 'ابدأ بعشر دقائق؛ الاستمرار أهم من الكمال.', 'كل مراجعة تثبّت معلومة وتخفف ضغط بكرة.', 'ركز في المهمة الحالية، والباقي خطوة خطوة.', 'إنجاز بسيط اليوم أحسن من خطة كبيرة مؤجلة.'],
    en: ['A small step today moves you closer to your goal.', 'Start with ten minutes; consistency beats perfection.', 'Every review strengthens what you learned.', 'Focus on the task in front of you, one step at a time.', 'A little progress today is better than a perfect plan tomorrow.']
  };
  function motivationFor(day, lang = 'ar') {
    const date = new Date(`${day}T12:00:00`);
    const cycle = Math.floor((date.getTime() / 86_400_000) / 3);
    const list = encouragement[lang === 'en' ? 'en' : 'ar'];
    return list[((cycle % list.length) + list.length) % list.length];
  }

  return { parseTime, localDay, localWeekday, dueToday, dueSlot, motivationFor };
});
