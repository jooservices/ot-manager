/** Groups typed digits as hh:mm. */
export const maskTime = (raw: string): string => {
  const d = raw.replace(/\D/g, "").slice(0, 4);
  return d.length <= 2 ? d : `${d.slice(0, 2)}:${d.slice(2)}`;
};

/** Whether a text is a real time of day: hh:mm with the hour 00 to 23 and the minute 00 to 59. */
export const validTime = (text: string): boolean => /^([01]\d|2[0-3]):[0-5]\d$/.test(text);

/** Whether a text is a number a column of numbers accepts: digits with an optional decimal comma or point. */
export const validNumber = (text: string): boolean => /^\d+([.,]\d+)?$/.test(text.trim());
