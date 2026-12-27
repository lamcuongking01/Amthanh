import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  collection,
  doc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  startAfter,
  updateDoc,
  writeBatch,
  type DocumentData,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  DEFAULT_PLANS,
  SUPPORT_ZALO,
  formatDuration,
  formatVnd,
  type PlanDefinition,
} from '../shared/catalog';
import type {
  ConversionRecord,
  OrderRecord,
  PaymentSettings,
  PlanTier,
  UserProfile,
} from '../types/app';

interface AdminViewProps {
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

type AdminSection = 'overview' | 'users' | 'orders' | 'config' | 'history';

const ADMIN_PAGE_SIZE = 25;

export const AdminView: React.FC<AdminViewProps> = ({ onNotify }) => {
  const { isAdmin, plans, paymentSettings, refreshCatalog } = useAuth();
  const [section, setSection] = useState<AdminSection>('overview');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [allConversions, setAllConversions] = useState<ConversionRecord[]>([]);
  const [conversionsLoaded, setConversionsLoaded] = useState(false);
  const [loading, setLoading] = useState(false);

  const [hasMoreUsers, setHasMoreUsers] = useState(false);
  const [hasMoreOrders, setHasMoreOrders] = useState(false);
  const [hasMoreConvs, setHasMoreConvs] = useState(false);
  const [loadingMore, setLoadingMore] = useState<'users' | 'orders' | 'convs' | null>(null);

  const userCursorRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const orderCursorRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const convCursorRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);

  const [userSearch, setUserSearch] = useState('');
  const [orderFilter, setOrderFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');

  const [editablePlans, setEditablePlans] = useState<PlanDefinition[]>(plans.length ? plans : DEFAULT_PLANS);
  const [editablePayment, setEditablePayment] = useState<PaymentSettings>(paymentSettings);
  const [savingConfig, setSavingConfig] = useState(false);

  const loadAdminData = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const [userSnap, orderSnap] = await Promise.all([
        getDocs(query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(ADMIN_PAGE_SIZE))),
        getDocs(query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(ADMIN_PAGE_SIZE))),
      ]);

      userCursorRef.current = userSnap.docs[userSnap.docs.length - 1] || null;
      orderCursorRef.current = orderSnap.docs[orderSnap.docs.length - 1] || null;
      setHasMoreUsers(userSnap.docs.length === ADMIN_PAGE_SIZE);
      setHasMoreOrders(orderSnap.docs.length === ADMIN_PAGE_SIZE);
      setUsers(userSnap.docs.map((d) => d.data() as UserProfile));
      setOrders(orderSnap.docs.map((d) => ({ ...(d.data() as Omit<OrderRecord, 'id'>), id: d.id })));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'admin_dashboard');
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  const loadConversionsPage = useCallback(async (reset = false) => {
    if (!isAdmin) return;
    if (!reset && (!convCursorRef.current || loadingMore === 'convs')) return;
    if (!reset) setLoadingMore('convs');
    try {
      const q = reset
        ? query(collection(db, 'conversions'), orderBy('createdAt', 'desc'), limit(ADMIN_PAGE_SIZE))
        : query(
            collection(db, 'conversions'),
            orderBy('createdAt', 'desc'),
            startAfter(convCursorRef.current!),
            limit(ADMIN_PAGE_SIZE)
          );
      const snap = await getDocs(q);
      const items = snap.docs.map((d) => ({ ...(d.data() as Omit<ConversionRecord, 'id'>), id: d.id }));
      convCursorRef.current = snap.docs[snap.docs.length - 1] || null;
      setHasMoreConvs(snap.docs.length === ADMIN_PAGE_SIZE);
      setAllConversions((prev) => (reset ? items : [...prev, ...items]));
      setConversionsLoaded(true);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'admin_conversions');
    } finally {
      if (!reset) setLoadingMore(null);
    }
  }, [isAdmin, loadingMore]);

  const loadMoreUsers = async () => {
    if (!isAdmin || !userCursorRef.current || loadingMore === 'users') return;
    setLoadingMore('users');
    try {
      const snap = await getDocs(
        query(
          collection(db, 'users'),
          orderBy('createdAt', 'desc'),
          startAfter(userCursorRef.current),
          limit(ADMIN_PAGE_SIZE)
        )
      );
      userCursorRef.current = snap.docs[snap.docs.length - 1] || null;
      setHasMoreUsers(snap.docs.length === ADMIN_PAGE_SIZE);
      setUsers((prev) => [...prev, ...snap.docs.map((d) => d.data() as UserProfile)]);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'admin_users');
    } finally {
      setLoadingMore(null);
    }
  };

  const loadMoreOrders = async () => {
    if (!isAdmin || !orderCursorRef.current || loadingMore === 'orders') return;
    setLoadingMore('orders');
    try {
      const snap = await getDocs(
        query(
          collection(db, 'orders'),
          orderBy('createdAt', 'desc'),
          startAfter(orderCursorRef.current),
          limit(ADMIN_PAGE_SIZE)
        )
      );
      orderCursorRef.current = snap.docs[snap.docs.length - 1] || null;
      setHasMoreOrders(snap.docs.length === ADMIN_PAGE_SIZE);
      setOrders((prev) => [
        ...prev,
        ...snap.docs.map((d) => ({ ...(d.data() as Omit<OrderRecord, 'id'>), id: d.id })),
      ]);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'admin_orders');
    } finally {
      setLoadingMore(null);
    }
  };

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  useEffect(() => {
    if (section === 'history' && !conversionsLoaded && isAdmin) {
      loadConversionsPage(true);
    }
  }, [section, conversionsLoaded, isAdmin, loadConversionsPage]);

  useEffect(() => {
    setEditablePlans(plans.length ? plans : DEFAULT_PLANS);
  }, [plans]);

  useEffect(() => {
    setEditablePayment(paymentSettings);
  }, [paymentSettings]);

  const stats = useMemo(() => {
    const totalWords = users.reduce((s, u) => s + (u.totalWords || 0), 0);
    const totalConvs = users.reduce((s, u) => s + (u.totalConversions || 0), 0);
    const pendingOrders = orders.filter((o) => o.status === 'pending').length;
    const revenue = orders
      .filter((o) => o.status === 'approved')
      .reduce((s, o) => s + (o.amountVnd || 0), 0);
    return {
      userCount: users.length,
      totalWords,
      totalConvs,
      pendingOrders,
      revenue,
    };
  }, [users, orders]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.email.toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q) ||
        u.plan.toLowerCase().includes(q)
    );
  }, [users, userSearch]);

  const filteredOrders = useMemo(() => {
    if (orderFilter === 'all') return orders;
    return orders.filter((o) => o.status === orderFilter);
  }, [orders, orderFilter]);

  if (!isAdmin) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center">
        <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">Không có quyền truy cập</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Khu vực này chỉ dành riêng cho tài khoản quản trị viên.
        </p>
      </div>
    );
  }

  const handleUpdateUser = async (
    target: UserProfile,
    patch: Partial<Pick<UserProfile, 'plan' | 'unlimitedOverride' | 'disabled'>>
  ) => {
    try {
      await updateDoc(doc(db, 'users', target.uid), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
      setUsers((prev) =>
        prev.map((u) => (u.uid === target.uid ? { ...u, ...patch } : u))
      );
      onNotify(`Đã cập nhật tài khoản ${target.email}.`, 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${target.uid}`);
      onNotify('Không thể cập nhật người dùng.', 'error');
    }
  };

  const handleApproveOrder = async (ord: OrderRecord) => {
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'orders', ord.id), {
        status: 'approved',
        note: ord.note || 'Đã xác nhận bởi Admin',
        updatedAt: serverTimestamp(),
      });

      if (ord.orderType === 'topup' || ord.planId === 'topup') {
        batch.update(doc(db, 'users', ord.userId), {
          balanceVnd: increment(ord.amountVnd),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        setOrders((prev) => prev.map((o) => (o.id === ord.id ? { ...o, status: 'approved' } : o)));
        setUsers((prev) =>
          prev.map((u) =>
            u.uid === ord.userId
              ? { ...u, balanceVnd: (u.balanceVnd || 0) + ord.amountVnd }
              : u
          )
        );
        onNotify(`Đã duyệt đơn nạp ${ord.orderCode} và cộng ${formatVnd(ord.amountVnd)} vào ví ${ord.userEmail}.`, 'success');
        return;
      }

      const upgradePlan: PlanTier = ord.planId === 'pro' ? 'pro' : ord.planId === 'unlimited' ? 'unlimited' : 'plus';
      batch.update(doc(db, 'users', ord.userId), {
        plan: upgradePlan,
        unlimitedOverride: upgradePlan === 'pro' || upgradePlan === 'unlimited',
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      setOrders((prev) => prev.map((o) => (o.id === ord.id ? { ...o, status: 'approved' } : o)));
      setUsers((prev) =>
        prev.map((u) =>
          u.uid === ord.userId
            ? {
                ...u,
                plan: upgradePlan,
                unlimitedOverride: upgradePlan === 'pro' || upgradePlan === 'unlimited',
              }
            : u
        )
      );
      onNotify(`Đã duyệt đơn ${ord.orderCode} và kích hoạt gói ${ord.planName} cho ${ord.userEmail}.`, 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${ord.id}`);
      onNotify('Không thể duyệt đơn hàng.', 'error');
    }
  };

  const handleRejectOrder = async (ord: OrderRecord) => {
    try {
      await updateDoc(doc(db, 'orders', ord.id), {
        status: 'rejected',
        note: ord.note || 'Từ chối bởi Admin',
        updatedAt: serverTimestamp(),
      });
      setOrders((prev) => prev.map((o) => (o.id === ord.id ? { ...o, status: 'rejected' } : o)));
      onNotify(`Đã từ chối đơn ${ord.orderCode}.`, 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${ord.id}`);
      onNotify('Không thể từ chối đơn hàng.', 'error');
    }
  };

  const handleDeleteConversion = async (conv: ConversionRecord) => {
    if (!window.confirm(`Xóa bản thu "${conv.title}" của ${conv.ownerEmail}?`)) return;
    try {
      const chunkSnap = await getDocs(query(collection(db, 'conversions', conv.id, 'chunks'), limit(450)));
      const batch = writeBatch(db);
      chunkSnap.docs.forEach((d) => batch.delete(d.ref));
      batch.delete(doc(db, 'conversions', conv.id));
      await batch.commit();
      setAllConversions((prev) => prev.filter((c) => c.id !== conv.id));
      onNotify('Đã xóa bản thu.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `conversions/${conv.id}`);
      onNotify('Không thể xóa bản thu.', 'error');
    }
  };

  const handleSaveConfig = async () => {
    setSavingConfig(true);
    try {
      const batch = writeBatch(db);
      for (const p of editablePlans) {
        batch.set(doc(db, 'plans', p.id), {
          id: p.id,
          name: p.name.trim().slice(0, 100),
          tagline: p.tagline.trim().slice(0, 200),
          priceVnd: Math.max(0, Number(p.priceVnd || 0)),
          billingPeriod: p.billingPeriod.trim().slice(0, 40),
          dailyLimit: Number(p.dailyLimit),
          maxWordsPerJob: Number(p.maxWordsPerJob),
          maxBitrate: Math.min(320, Math.max(64, Number(p.maxBitrate || 128))),
          unlimitedPlaylists: Boolean(p.unlimitedPlaylists),
          features: p.features.slice(0, 10),
          sortOrder: Number(p.sortOrder || 0),
          updatedAt: serverTimestamp(),
        });
      }

      batch.set(doc(db, 'settings', 'payment'), {
        bankName: editablePayment.bankName.trim().slice(0, 120) || 'Vietcombank',
        accountNumber: editablePayment.accountNumber.trim().slice(0, 64) || '0000000000',
        accountHolder: editablePayment.accountHolder.trim().slice(0, 120) || 'THANH AM STUDIO',
        instructions: editablePayment.instructions.trim().slice(0, 500),
        supportZalo: (editablePayment.supportZalo || SUPPORT_ZALO).trim().slice(0, 32),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      await refreshCatalog();
      onNotify('Đã lưu cấu hình gói cước và thông tin thanh toán.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'plans/settings');
      onNotify('Không thể lưu cấu hình.', 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const NAV_TABS: { id: AdminSection; label: string }[] = [
    { id: 'overview', label: 'Tổng quan' },
    { id: 'users', label: `Người dùng (${users.length})` },
    { id: 'orders', label: `Đơn hàng (${stats.pendingOrders} chờ)` },
    { id: 'config', label: 'Gói & Thanh toán' },
    { id: 'history', label: `Lịch sử hệ thống (${allConversions.length})` },
  ];

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Quản trị hệ thống</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Tài khoản Admin: <strong className="text-slate-900 dark:text-slate-100">lamcuongk11@gmail.com</strong> · Đặc quyền tạo vô hạn lượt và vô hạn từ.
          </p>
        </div>

        <button
          type="button"
          onClick={loadAdminData}
          disabled={loading}
          className="px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg"
        >
          {loading ? 'Đang tải...' : 'Làm mới dữ liệu'}
        </button>
      </div>

      {/* Section Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-lg w-fit">
        {NAV_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSection(t.id)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              section === t.id
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Overview */}
      {section === 'overview' && (
        <div className="space-y-6">
          <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Tổng người dùng</p>
              <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">{stats.userCount}</p>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Tổng lượt chuyển đổi</p>
              <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
                {stats.totalConvs.toLocaleString('vi-VN')}
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Tổng số từ đã xử lý</p>
              <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
                {stats.totalWords.toLocaleString('vi-VN')}
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Doanh thu đã duyệt</p>
              <p className="text-2xl font-bold text-teal-800 dark:text-teal-300 tabular-nums mt-1">
                {formatVnd(stats.revenue)}
              </p>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3">Đơn hàng cần duyệt gần đây</h2>
            {orders.filter((o) => o.status === 'pending').length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">Không có đơn hàng nào đang chờ xử lý.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {orders
                  .filter((o) => o.status === 'pending')
                  .slice(0, 5)
                  .map((ord) => (
                    <div key={ord.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="text-sm text-slate-700 dark:text-slate-300">
                        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 mr-2">{ord.orderCode}</span>
                        <span>{ord.userEmail}</span>
                        <span className="text-slate-400 dark:text-slate-600 mx-2">·</span>
                        <span className="font-medium text-teal-800 dark:text-teal-300">{ord.planName}</span>
                        <span className="text-slate-400 dark:text-slate-600 mx-2">·</span>
                        <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">{formatVnd(ord.amountVnd)}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleApproveOrder(ord)}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-md inline-flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Duyệt
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRejectOrder(ord)}
                          className="px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-md inline-flex items-center gap-1"
                        >
                          <X className="w-3.5 h-3.5" />
                          Từ chối
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Users Management */}
      {section === 'users' && (
        <div className="space-y-4">
          <div className="relative max-w-sm">
            <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Tìm theo email hoặc tên..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Người dùng</th>
                  <th className="py-3 px-4">Gói cước</th>
                  <th className="py-3 px-4 text-right">Số dư ví</th>
                  <th className="py-3 px-4 text-right">Số lượt</th>
                  <th className="py-3 px-4 text-right">Tổng từ</th>
                  <th className="py-3 px-4">Vô hạn</th>
                  <th className="py-3 px-4">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredUsers.map((u) => (
                  <tr key={u.uid}>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{u.displayName}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{u.email}</p>
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={u.plan}
                        onChange={(e) => handleUpdateUser(u, { plan: e.target.value as PlanTier })}
                        className="px-2.5 py-1 text-xs text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600"
                      >
                        <option value="free">Miễn phí</option>
                        <option value="plus">Tiêu chuẩn</option>
                        <option value="pro">Pro</option>
                        <option value="unlimited">Không giới hạn</option>
                      </select>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-teal-800 dark:text-teal-300 font-semibold">
                      {formatVnd(u.balanceVnd || 0)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {u.totalConversions || 0}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {(u.totalWords || 0).toLocaleString('vi-VN')}
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => handleUpdateUser(u, { unlimitedOverride: !u.unlimitedOverride })}
                        className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                          u.unlimitedOverride
                            ? 'bg-teal-50 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
                        }`}
                      >
                        {u.unlimitedOverride ? 'Đang bật' : 'Tắt'}
                      </button>
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        disabled={u.email === 'lamcuongk11@gmail.com'}
                        onClick={() => handleUpdateUser(u, { disabled: !u.disabled })}
                        className={`px-2.5 py-1 text-xs font-semibold rounded-md disabled:opacity-50 ${
                          u.disabled
                            ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-400'
                            : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {u.disabled ? 'Đang khóa' : 'Hoạt động'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {hasMoreUsers && (
            <div className="flex justify-center">
              <button
                type="button"
                disabled={loadingMore === 'users'}
                onClick={loadMoreUsers}
                className="px-4 py-2 text-xs font-semibold text-teal-800 dark:text-teal-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-teal-50 dark:hover:bg-teal-950/50 disabled:opacity-60 rounded-lg transition-colors"
              >
                {loadingMore === 'users' ? 'Đang tải thêm...' : 'Tải thêm người dùng'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Orders Management */}
      {section === 'orders' && (
        <div className="space-y-4">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg w-fit">
            {(['all', 'pending', 'approved', 'rejected'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setOrderFilter(status)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  orderFilter === status
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {status === 'all'
                  ? 'Tất cả'
                  : status === 'pending'
                  ? 'Chờ duyệt'
                  : status === 'approved'
                  ? 'Đã duyệt'
                  : 'Đã từ chối'}
              </button>
            ))}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Mã đơn</th>
                  <th className="py-3 px-4">Khách hàng</th>
                  <th className="py-3 px-4">Loại / Phương thức</th>
                  <th className="py-3 px-4 text-right">Số tiền</th>
                  <th className="py-3 px-4">Trạng thái</th>
                  <th className="py-3 px-4">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredOrders.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                      Không có đơn hàng nào.
                    </td>
                  </tr>
                ) : (
                  filteredOrders.map((ord) => (
                    <tr key={ord.id}>
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">{ord.orderCode}</td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900 dark:text-slate-100">{ord.userName}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{ord.userEmail}</p>
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <p className="font-semibold text-slate-800 dark:text-slate-200">{ord.planName}</p>
                        {ord.paymentMethod === 'card' ? (
                          <p className="font-mono text-[11px] text-amber-700 dark:text-amber-300 mt-0.5">
                            Thẻ {ord.cardProvider} · Seri: {ord.cardSerial} · Mã: {ord.cardCode}
                          </p>
                        ) : (
                          <p className="text-slate-500 dark:text-slate-400 mt-0.5">Chuyển khoản ngân hàng</p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {formatVnd(ord.amountVnd)}
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold">
                        {ord.status === 'approved' ? (
                          <span className="text-emerald-700 dark:text-emerald-400">Đã duyệt</span>
                        ) : ord.status === 'rejected' ? (
                          <span className="text-rose-700 dark:text-rose-400">Đã từ chối</span>
                        ) : (
                          <span className="text-amber-700 dark:text-amber-400">Chờ duyệt</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        {ord.status === 'pending' && (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleApproveOrder(ord)}
                              className="px-2.5 py-1 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-md"
                            >
                              Duyệt & Kích hoạt
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRejectOrder(ord)}
                              className="px-2.5 py-1 text-xs font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-md"
                            >
                              Từ chối
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {hasMoreOrders && (
            <div className="flex justify-center">
              <button
                type="button"
                disabled={loadingMore === 'orders'}
                onClick={loadMoreOrders}
                className="px-4 py-2 text-xs font-semibold text-teal-800 dark:text-teal-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-teal-50 dark:hover:bg-teal-950/50 disabled:opacity-60 rounded-lg transition-colors"
              >
                {loadingMore === 'orders' ? 'Đang tải thêm...' : 'Tải thêm đơn hàng'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Plans & Payment Config */}
      {section === 'config' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Thông tin tài khoản nhận thanh toán</h2>
            <div className="grid sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Ngân hàng</label>
                <input
                  type="text"
                  value={editablePayment.bankName}
                  onChange={(e) => setEditablePayment({ ...editablePayment, bankName: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Số tài khoản</label>
                <input
                  type="text"
                  value={editablePayment.accountNumber}
                  onChange={(e) => setEditablePayment({ ...editablePayment, accountNumber: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Chủ tài khoản</label>
                <input
                  type="text"
                  value={editablePayment.accountHolder}
                  onChange={(e) => setEditablePayment({ ...editablePayment, accountHolder: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Số Zalo hỗ trợ</label>
                <input
                  type="text"
                  value={editablePayment.supportZalo ?? SUPPORT_ZALO}
                  onChange={(e) => setEditablePayment({ ...editablePayment, supportZalo: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Hướng dẫn thanh toán</label>
                <input
                  type="text"
                  value={editablePayment.instructions}
                  onChange={(e) => setEditablePayment({ ...editablePayment, instructions: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Cấu hình giới hạn & Giá gói cước</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">Đặt giá trị -1 cho ô Số lượt hoặc Số từ để mở không giới hạn.</p>

            <div className="space-y-4">
              {editablePlans.map((plan, idx) => (
                <div
                  key={plan.id}
                  className="grid sm:grid-cols-5 gap-3 pb-4 border-b border-slate-100 dark:border-slate-800 last:border-0 last:pb-0"
                >
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Tên gói</label>
                    <input
                      type="text"
                      value={plan.name}
                      onChange={(e) => {
                        const copy = [...editablePlans];
                        copy[idx] = { ...copy[idx], name: e.target.value };
                        setEditablePlans(copy);
                      }}
                      className="w-full px-2.5 py-1.5 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Giá (VNĐ)</label>
                    <input
                      type="number"
                      value={plan.priceVnd}
                      onChange={(e) => {
                        const copy = [...editablePlans];
                        copy[idx] = { ...copy[idx], priceVnd: Number(e.target.value) };
                        setEditablePlans(copy);
                      }}
                      className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Lượt/ngày (-1 = vô hạn)</label>
                    <input
                      type="number"
                      value={plan.dailyLimit}
                      onChange={(e) => {
                        const copy = [...editablePlans];
                        copy[idx] = { ...copy[idx], dailyLimit: Number(e.target.value) };
                        setEditablePlans(copy);
                      }}
                      className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Từ/lượt (-1 = vô hạn)</label>
                    <input
                      type="number"
                      value={plan.maxWordsPerJob}
                      onChange={(e) => {
                        const copy = [...editablePlans];
                        copy[idx] = { ...copy[idx], maxWordsPerJob: Number(e.target.value) };
                        setEditablePlans(copy);
                      }}
                      className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Bitrate MP3 tối đa</label>
                    <select
                      value={plan.maxBitrate}
                      onChange={(e) => {
                        const copy = [...editablePlans];
                        copy[idx] = { ...copy[idx], maxBitrate: Number(e.target.value) };
                        setEditablePlans(copy);
                      }}
                      className="w-full px-2.5 py-1.5 text-sm font-mono text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800"
                    >
                      <option value={128}>128 kbps</option>
                      <option value={192}>192 kbps</option>
                      <option value={256}>256 kbps</option>
                      <option value={320}>320 kbps</option>
                    </select>
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                disabled={savingConfig}
                onClick={handleSaveConfig}
                className="px-5 py-2.5 bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-semibold rounded-lg inline-flex items-center gap-2 disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                {savingConfig ? 'Đang lưu...' : 'Lưu toàn bộ cấu hình'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Global Conversion History */}
      {section === 'history' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Tiêu đề</th>
                <th className="py-3 px-4">Tài khoản</th>
                <th className="py-3 px-4">Giọng đọc</th>
                <th className="py-3 px-4 text-right">Số từ</th>
                <th className="py-3 px-4 text-right">Thời lượng</th>
                <th className="py-3 px-4">Xóa</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {allConversions.map((conv) => (
                <tr key={conv.id}>
                  <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100 max-w-xs truncate">
                    {conv.title}
                    {conv.isEncrypted && (
                      <span className="ml-2 text-[10px] font-medium text-teal-700 dark:text-teal-400">
                        · Đã mã hóa
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400">{conv.ownerEmail}</td>
                  <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300">{conv.voiceLabel}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {conv.wordCount.toLocaleString('vi-VN')}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {formatDuration(conv.durationSec)}
                  </td>
                  <td className="py-3 px-4">
                    <button
                      type="button"
                      onClick={() => handleDeleteConversion(conv)}
                      className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-md"
                      aria-label={`Xóa ${conv.title}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {hasMoreConvs && (
            <div className="p-3 border-t border-slate-100 dark:border-slate-800 flex justify-center">
              <button
                type="button"
                disabled={loadingMore === 'convs'}
                onClick={() => loadConversionsPage(false)}
                className="px-4 py-2 text-xs font-semibold text-teal-800 dark:text-teal-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-teal-50 dark:hover:bg-teal-950/50 disabled:opacity-60 rounded-lg transition-colors"
              >
                {loadingMore === 'convs' ? 'Đang tải thêm...' : 'Tải thêm lịch sử'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
