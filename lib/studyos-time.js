function formatStudyTime(minutes, lang = 'ar') {
  const min = Math.max(0, Math.round(Number(minutes) || 0));
  if (min < 60) return lang === 'ar' ? `${min}د` : `${min} min`;
  const hours = (min / 60).toFixed(1).replace(/\.0$/, '');
  return lang === 'ar' ? `${hours}س` : `${hours}h`;
}

function timerState(startedAt, durationSeconds, now = Date.now()) {
  const endAt = startedAt + durationSeconds * 1000;
  return { endAt, remaining: Math.max(0, Math.ceil((endAt - now) / 1000)), expired: now >= endAt };
}

module.exports = { formatStudyTime, timerState };
