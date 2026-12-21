// What the Exam Sessions and Backlog Management pages share when they save an exam: status words, dates and errors.

// The pages show Active / Scheduled / Completed / Draft; the server stores draft / open / closed.
export const toServerStatus = (status) => (status === "Draft" ? "draft" : status === "Completed" ? "closed" : "open");
export const dayStart = (d) => new Date(`${d}T00:00:00`).toISOString();
export const dayEnd = (d) => new Date(`${d}T23:59:59`).toISOString();
// A stored form date as the day on this computer's calendar (the reverse of dayStart / dayEnd). Cutting the text of the
// UTC time instead would show the day before, and every edit would move the opening date one day back.
export const localDay = (value) => {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
export const describe = (err) => {
  const list = err.cause?.response?.data?.error?.errors;
  return list?.length ? list.map((e) => `${e.field}: ${e.message}`).join(" | ") : err.message;
};
export const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
export const STATUS_OPTIONS = ["Active", "Scheduled", "Completed", "Draft"];
