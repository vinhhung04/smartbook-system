import { useCallback, useEffect, useState } from 'react';
import { Alert } from 'react-native';

import * as engagementApi from '../api/customerEngagement';
import { ApiError } from '../api/client';
import { useSubmitLock } from '../lib/submitLock';

/**
 * Wishlist + "báo khi có sách" state of one book for the signed-in reader. Toggles wait
 * for the server (no optimistic flip), so the heart/bell always shows what is stored.
 */
export function useBookEngagement(bookId: string | undefined) {
  const [saved, setSaved] = useState<boolean | null>(null);
  const [alertActive, setAlertActive] = useState<boolean | null>(null);
  /** branches with an ACTIVE per-branch alert; null until loaded */
  const [branchAlerts, setBranchAlerts] = useState<Set<string> | null>(null);
  const [busy, setBusy] = useState<'wishlist' | 'alert' | `branch:${string}` | null>(null);
  const lock = useSubmitLock();

  const load = useCallback(async () => {
    if (!bookId) return;
    const [wishlist, alerts] = await Promise.allSettled([engagementApi.getMyWishlist(), engagementApi.getMyAvailabilityAlerts()]);
    setSaved(wishlist.status === 'fulfilled' ? wishlist.value.data.some((entry) => entry.book_id === bookId) : null);
    const mine = alerts.status === 'fulfilled' ? alerts.value.data.filter((alert) => alert.book_id === bookId && alert.status === 'ACTIVE') : null;
    setAlertActive(mine ? mine.some((alert) => !alert.warehouse_id) : null);
    setBranchAlerts(mine ? new Set(mine.flatMap((alert) => (alert.warehouse_id ? [alert.warehouse_id] : []))) : null);
  }, [bookId]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleWishlist = useCallback(async () => {
    if (!bookId || saved === null) return;
    await lock.run(async () => {
      setBusy('wishlist');
      try {
        if (saved) await engagementApi.removeFromWishlist(bookId);
        else await engagementApi.addToWishlist(bookId);
        setSaved(!saved);
      } catch (err) {
        Alert.alert('Chưa cập nhật được', err instanceof ApiError ? err.message : 'Vui lòng thử lại.');
        await load();
      } finally {
        setBusy(null);
      }
    });
  }, [bookId, saved, lock, load]);

  const toggleAlert = useCallback(async () => {
    if (!bookId || alertActive === null) return;
    await lock.run(async () => {
      setBusy('alert');
      try {
        if (alertActive) {
          await engagementApi.unsubscribeAvailabilityAlert(bookId);
          setAlertActive(false);
        } else {
          await engagementApi.subscribeAvailabilityAlert(bookId);
          setAlertActive(true);
          Alert.alert('Đã đăng ký', 'Thư viện sẽ gửi thông báo cho bạn khi sách có lại ở chi nhánh.');
        }
      } catch (err) {
        // 409: the book is already back in stock — the screen reloads and offers reserving.
        Alert.alert(err instanceof ApiError && err.status === 409 ? 'Sách đã có sẵn' : 'Chưa đăng ký được', err instanceof ApiError ? err.message : 'Vui lòng thử lại.');
        await load();
      } finally {
        setBusy(null);
      }
    });
  }, [bookId, alertActive, lock, load]);

  const toggleBranchAlert = useCallback(async (warehouseId: string, branchName: string) => {
    if (!bookId || branchAlerts === null) return;
    const on = branchAlerts.has(warehouseId);
    await lock.run(async () => {
      setBusy(`branch:${warehouseId}`);
      try {
        if (on) await engagementApi.unsubscribeAvailabilityAlert(bookId, warehouseId);
        else await engagementApi.subscribeAvailabilityAlert(bookId, warehouseId);
        setBranchAlerts((current) => {
          const next = new Set(current ?? []);
          if (on) next.delete(warehouseId);
          else next.add(warehouseId);
          return next;
        });
        if (!on) Alert.alert('Đã đăng ký', `Thư viện sẽ gửi thông báo cho bạn khi ${branchName} có sách.`);
      } catch (err) {
        Alert.alert(err instanceof ApiError && err.status === 409 ? 'Chi nhánh đã có sách' : 'Chưa đăng ký được', err instanceof ApiError ? err.message : 'Vui lòng thử lại.');
        await load();
      } finally {
        setBusy(null);
      }
    });
  }, [bookId, branchAlerts, lock, load]);

  return { saved, alertActive, branchAlerts, busy, toggleWishlist, toggleAlert, toggleBranchAlert, reload: load };
}
