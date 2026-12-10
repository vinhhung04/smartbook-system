// Books marked "Ngừng nhập" (books.purchasing_stopped_at) stay lendable but cannot be ordered again.

function purchasingStopMessage(titles) {
  return titles.length ? `Sách đã ngừng nhập: ${titles.join(", ")}` : null;
}

/** The message to refuse with when any of these variants belongs to a stopped book, else null. */
async function purchasingStopError(db, variantIds) {
  const ids = [...new Set((variantIds || []).filter(Boolean))];
  if (ids.length === 0) return null;
  const rows = await db.book_variants.findMany({
    where: { id: { in: ids }, books: { purchasing_stopped_at: { not: null } } },
    select: { books: { select: { title: true } } },
  });
  return purchasingStopMessage([...new Set(rows.map((row) => row.books.title))]);
}

module.exports = { purchasingStopError, purchasingStopMessage };
