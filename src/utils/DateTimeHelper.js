function getTodayDateString() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function timeToMinutes(time) {
  const [hours, minutes] = String(time).split(':').map(Number);
  return (hours * 60) + minutes;
}

function addMinutesToTime(time, minutesToAdd) {
  const totalMinutes = timeToMinutes(time) + minutesToAdd;
  const clampedMinutes = Math.max(0, Math.min(totalMinutes, (23 * 60) + 59));
  const safeHours = Math.floor(clampedMinutes / 60);
  const safeMinutes = clampedMinutes % 60;
  return `${String(safeHours).padStart(2, '0')}:${String(safeMinutes).padStart(2, '0')}`;
}

function getMinutesBetweenTimes(startTime, endTime) {
  return Math.max(0, timeToMinutes(endTime) - timeToMinutes(startTime));
}

function isTimeWithinInterval(time, startTime, endTime) {
  const value = timeToMinutes(time);
  return value >= timeToMinutes(startTime) && value < timeToMinutes(endTime);
}

function isTimeWithinWindow(time, windowStart, windowEnd) {
  const value = timeToMinutes(time);
  return value >= timeToMinutes(windowStart) && value <= timeToMinutes(windowEnd);
}

module.exports = {
  addMinutesToTime,
  getMinutesBetweenTimes,
  getTodayDateString,
  isTimeWithinInterval,
  isTimeWithinWindow,
  timeToMinutes,
};
