export function splitTravelSchedule(value) {
  const match = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(String(value || "").trim());
  if (!match) return null;
  const [, date, hour = "", minute = "", second = "00"] = match;
  if (!hour) return { date, time: null };
  if (Number(hour) > 23 || Number(minute) > 59 || Number(second) > 59) return null;
  return { date, time: `${hour}:${minute}:${second}` };
}
