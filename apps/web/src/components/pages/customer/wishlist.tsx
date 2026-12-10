import { useEffect, useState, useCallback } from 'react';
import { NavLink } from 'react-router';
import { motion } from 'motion/react';
import { Trash2 } from 'lucide-react';
import { Bell, BellOff } from 'lucide'; // icon data (not components) — MorphIcon needs this, not lucide-react
import { MorphIcon } from 'morphicons/react';
import { customerBorrowService } from '@/services/customer-borrow';
import { publicCatalogService } from '@/services/public-catalog';
import { getApiErrorMessage } from '@/services/api';
import { EmptyState } from '@/components/ui/empty-state';
import { cn } from '@/components/ui/utils';
import { toast } from 'sonner';
import { CustomerPageHeader } from './_shared/customer-page-header';
import { BookCoverPlaceholder } from './_shared/book-cover-placeholder';
import { visualEnhancementTokens } from './_shared/visual-enhancement-tokens';

interface WishlistItem {
  id: string;
  book_id: string;
  created_at: string;
  book_title?: string;
  book_author?: string;
  book_quantity?: number;
}

export function CustomerWishlistPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<WishlistItem[]>([]);
  const [alerts, setAlerts] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const [wishResp, alertResp] = await Promise.allSettled([
        customerBorrowService.getMyWishlist(),
        customerBorrowService.getMyAvailabilityAlerts(),
      ]);
      if (wishResp.status === 'fulfilled') {
        const rows: WishlistItem[] = Array.isArray(wishResp.value?.data) ? wishResp.value.data : [];
        // The wishlist API stores only book_id: title, author and stock come from the public catalog.
        const books = await Promise.allSettled(rows.map((row) => publicCatalogService.getBook(row.book_id)));
        setItems(rows.map((row, i) => {
          const book = books[i];
          if (book.status !== 'fulfilled') return row;
          return {
            ...row,
            book_title: book.value.title,
            book_author: book.value.authors?.join(', ') || book.value.author || undefined,
            book_quantity: book.value.available_quantity,
          };
        }));
      } else {
        setError(getApiErrorMessage(wishResp.reason, 'Không tải được danh sách yêu thích'));
      }
      if (alertResp.status === 'fulfilled') {
        const alertList = Array.isArray(alertResp.value?.data) ? alertResp.value.data : [];
        setAlerts(new Set(alertList.filter((a: any) => a.status === 'ACTIVE' && !a.warehouse_id).map((a: any) => a.book_id)));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const handleRemove = async (bookId: string) => {
    try {
      await customerBorrowService.removeFromWishlist(bookId);
      setItems((prev) => prev.filter((i) => i.book_id !== bookId));
      toast.success('Đã xóa khỏi danh sách yêu thích');
    } catch { toast.error('Không thể xóa'); }
  };

  const toggleAlert = async (bookId: string) => {
    try {
      if (alerts.has(bookId)) {
        await customerBorrowService.unsubscribeAvailabilityAlert(bookId);
        setAlerts((prev) => { const n = new Set(prev); n.delete(bookId); return n; });
        toast.success('Đã tắt thông báo');
      } else {
        await customerBorrowService.subscribeAvailabilityAlert(bookId);
        setAlerts((prev) => new Set(prev).add(bookId));
        toast.success('Sẽ thông báo khi sách có hàng');
      }
    } catch (err) { toast.error(getApiErrorMessage(err, 'Thao tác thất bại')); }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6 lg:p-8">
      <CustomerPageHeader
        title="Sách yêu thích"
        subtitle={loading ? 'Đang tải...' : `${items.length} sách trong danh sách của bạn`}
      />

      {loading ? (
        <div className="space-y-3" aria-busy="true">
          {[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-xl border bg-card" />)}
        </div>
      ) : error ? (
        <EmptyState
          variant="error"
          title="Không tải được danh sách yêu thích"
          description={error}
          action={<button onClick={() => void load()} className="font-medium text-primary hover:underline">Thử lại</button>}
        />
      ) : items.length === 0 ? (
        <EmptyState
          variant="no-data"
          className={visualEnhancementTokens.emptyFrame}
          title="Chưa có sách yêu thích"
          description="Thêm sách vào danh sách từ danh mục để theo dõi và được báo khi sách có hàng."
          action={<NavLink to="/customer/books" className={visualEnhancementTokens.primaryAction}>Xem danh mục sách</NavLink>}
        />
      ) : (
        <ul className="space-y-3">
          {items.map((item, i) => {
            const title = item.book_title || 'Sách chưa xác định';
            const inStock = Number(item.book_quantity ?? 0) > 0;
            const watching = alerts.has(item.book_id);
            return (
              <motion.li
                key={item.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(i, 8) * 0.04 }}
                className="flex items-center gap-3 rounded-xl border border-border bg-card p-3.5 transition-shadow hover:shadow-md sm:gap-4 sm:p-4"
              >
                <div className="w-12 shrink-0 sm:w-14">
                  <BookCoverPlaceholder title={title} />
                </div>
                <div className="min-w-0 flex-1">
                  <NavLink to={`/customer/books/${item.book_id}`} className="block truncate text-[14px] font-bold text-foreground hover:text-primary dark:hover:text-primary" title={title}>
                    {title}
                  </NavLink>
                  <p className="truncate text-[12px] text-muted-foreground">{item.book_author || 'Không rõ tác giả'}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px]">
                    <span className={cn('font-semibold', inStock ? 'text-primary dark:text-primary' : 'text-red-600 dark:text-red-400')}>
                      {inStock ? 'Còn sách' : 'Hết sách'}
                    </span>
                    <span className="text-muted-foreground">Thêm {new Date(item.created_at).toLocaleDateString('vi-VN')}</span>
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    onClick={() => void toggleAlert(item.book_id)}
                    aria-pressed={watching}
                    aria-label={watching ? `Tắt báo khi có hàng: ${title}` : `Báo khi có hàng: ${title}`}
                    title={watching ? 'Đang bật báo khi có hàng — bấm để tắt' : 'Báo cho tôi khi sách có hàng'}
                    className={cn(
                      'inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-medium transition-colors',
                      watching
                        ? 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 dark:border-amber-500/20 dark:bg-amber-950/30 dark:text-amber-400'
                        : 'border-border bg-card text-muted-foreground hover:bg-muted',
                    )}
                  >
                    <MorphIcon icon={watching ? Bell : BellOff} className="h-4 w-4" />
                    <span className="hidden sm:inline">{watching ? 'Đang theo dõi' : 'Báo khi có hàng'}</span>
                  </button>
                  <button
                    onClick={() => void handleRemove(item.book_id)}
                    aria-label={`Xóa khỏi yêu thích: ${title}`}
                    title="Xóa khỏi yêu thích"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-600 transition-colors hover:bg-red-100 dark:border-red-500/20 dark:bg-red-950/30 dark:text-red-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </motion.li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
