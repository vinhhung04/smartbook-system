// YYYYMMDD in Vietnam time, for document numbers (EXC-, PACK-, PR-…). toISOString() is UTC,
// which puts anything created before 07:00 local on the previous day.
function vnDateStamp(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" })
    .format(date)
    .replace(/-/g, "");
}

module.exports = { vnDateStamp };
