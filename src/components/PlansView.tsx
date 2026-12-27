import React, { useEffect, useState, useCallback } from 'react';
import {
  Check,
  Copy,
  CreditCard,
  Landmark,
  MessageCircle,
  Wallet,
  X,
} from 'lucide-react';
import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  where,
  type DocumentData,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { db, generateDocId, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  CARD_PROVIDERS,
  SUPPORT_ZALO,
  TOPUP_AMOUNTS,
  formatVnd,
  type PlanDefinition,
} from '../shared/catalog';
import type { OrderRecord } from '../types/app';

interface PlansViewProps {
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const STATUS_LABELS: Record<OrderRecord['status'], string> = {
  pending: 'Chờ Admin duyệt',
  approved: 'Đã kích hoạt / Đã cộng',
  rejected: 'Đã từ chối',
};

export const PlansView: React.FC<PlansViewProps> = ({ onNotify }) => {
  const { user, profile, isDemoMode, isAdmin, plans, paymentSettings, activePlanConfig } = useAuth();
  const [selectedPlan, setSelectedPlan] = useState<PlanDefinition | null>(null);
  const [topupOpen, setTopupOpen] = useState(false);

  const [paymentMethod, setPaymentMethod] = useState<'bank' | 'card'>('bank');
  const [topupAmount, setTopupAmount] = useState<number>(100000);
  const [cardProvider, setCardProvider] = useState<string>('Viettel');
  const [cardSerial, setCardSerial] = useState('');
  const [cardCode, setCardCode] = useState('');
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [hasMoreOrders, setHasMoreOrders] = useState(false);
  const [loadingMoreOrders, setLoadingMoreOrders] = useState(false);
  const orderCursorRef = React.useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [orderCodeDraft, setOrderCodeDraft] = useState('');

  const ORDERS_PAGE_SIZE = 15;
  const zaloPhone = (paymentSettings.supportZalo || SUPPORT_ZALO).replace(/\s+/g, '');
  const zaloHref = `https://zalo.me/${zaloPhone}`;

  const loadOrders = useCallback(async () => {
    if (!user || isDemoMode) {
      setOrders([]);
      setHasMoreOrders(false);
      return;
    }
    try {
      const snap = await getDocs(
        query(
          collection(db, 'orders'),
          where('userId', '==', user.uid),
          orderBy('createdAt', 'desc'),
          limit(ORDERS_PAGE_SIZE)
        )
      );
      const list = snap.docs.map((d) => ({ ...(d.data() as Omit<OrderRecord, 'id'>), id: d.id }));
      orderCursorRef.current = snap.docs[snap.docs.length - 1] || null;
      setHasMoreOrders(snap.docs.length === ORDERS_PAGE_SIZE);
      setOrders(list);
    } catch {
      try {
        const snap = await getDocs(
          query(collection(db, 'orders'), where('userId', '==', user.uid), limit(ORDERS_PAGE_SIZE))
        );
        const list = snap.docs
          .map((d) => ({ ...(d.data() as Omit<OrderRecord, 'id'>), id: d.id }))
          .sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
        orderCursorRef.current = null;
        setHasMoreOrders(false);
        setOrders(list);
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, 'orders');
      }
    }
  }, [user, isDemoMode]);

  const loadMoreOrders = useCallback(async () => {
    if (!user || !orderCursorRef.current || loadingMoreOrders) return;
    setLoadingMoreOrders(true);
    try {
      const snap = await getDocs(
        query(
          collection(db, 'orders'),
          where('userId', '==', user.uid),
          orderBy('createdAt', 'desc'),
          startAfter(orderCursorRef.current),
          limit(ORDERS_PAGE_SIZE)
        )
      );
      if (snap.empty) {
        setHasMoreOrders(false);
        return;
      }
      const nextList = snap.docs.map((d) => ({ ...(d.data() as Omit<OrderRecord, 'id'>), id: d.id }));
      orderCursorRef.current = snap.docs[snap.docs.length - 1];
      setHasMoreOrders(snap.docs.length === ORDERS_PAGE_SIZE);
      setOrders((prev) => [...prev, ...nextList]);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'orders');
    } finally {
      setLoadingMoreOrders(false);
    }
  }, [user, loadingMoreOrders]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const resetForm = () => {
    setOrderCodeDraft(`TA${Math.random().toString(36).slice(2, 8).toUpperCase()}`);
    setNote('');
    setCardSerial('');
    setCardCode('');
    setFormError(null);
  };

  const openCheckout = (plan: PlanDefinition) => {
    if (plan.id === 'free') return;
    if (isDemoMode || !user) {
      onNotify('Vui lòng đăng nhập bằng tài khoản Google để tạo đơn nâng cấp gói.', 'error');
      return;
    }
    resetForm();
    setPaymentMethod('bank');
    setTopupOpen(false);
    setSelectedPlan(plan);
  };

  const openTopup = (method: 'bank' | 'card') => {
    if (isDemoMode || !user) {
      onNotify('Vui lòng đăng nhập bằng tài khoản Google để nạp tiền qua ngân hàng hoặc thẻ cào.', 'error');
      return;
    }
    resetForm();
    setPaymentMethod(method);
    setSelectedPlan(null);
    setTopupOpen(true);
  };

  const closeModal = () => {
    setSelectedPlan(null);
    setTopupOpen(false);
    setFormError(null);
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const isTopup = topupOpen && !selectedPlan;
    const amountVnd = isTopup ? topupAmount : selectedPlan?.priceVnd || 0;
    if (amountVnd < 10000) {
      setFormError('Số tiền tối thiểu là 10.000đ.');
      return;
    }

    if (paymentMethod === 'card') {
      const cleanSerial = cardSerial.replace(/\s+/g, '');
      const cleanCode = cardCode.replace(/\s+/g, '');
      if (cleanSerial.length < 8 || cleanSerial.length > 24 || !/^[0-9]+$/.test(cleanSerial)) {
        setFormError('Số Seri thẻ cào không hợp lệ (chỉ gồm chữ số, 8–24 ký tự).');
        return;
      }
      if (cleanCode.length < 8 || cleanCode.length > 24 || !/^[0-9]+$/.test(cleanCode)) {
        setFormError('Mã thẻ cào không hợp lệ (chỉ gồm chữ số, 8–24 ký tự).');
        return;
      }
    }

    setSubmitting(true);
    setFormError(null);
    const id = generateDocId('ord');
    const safePlanId = isTopup
      ? 'topup'
      : selectedPlan?.id === 'free'
      ? 'plus'
      : selectedPlan?.id || 'plus';
    const planName = isTopup
      ? `Nạp ví ${formatVnd(amountVnd)}`
      : selectedPlan?.name.slice(0, 100) || 'Gói nâng cấp';

    try {
      const orderPayload: Record<string, unknown> = {
        id,
        orderCode: orderCodeDraft,
        userId: user.uid,
        userEmail: user.email || '',
        userName: (profile?.displayName || user.displayName || 'Người dùng').slice(0, 120),
        orderType: isTopup ? 'topup' : 'plan',
        paymentMethod,
        planId: safePlanId,
        planName,
        amountVnd,
        status: 'pending',
        note: note.trim().slice(0, 500),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (paymentMethod === 'card') {
        orderPayload.cardProvider = cardProvider;
        orderPayload.cardSerial = cardSerial.replace(/\s+/g, '').slice(0, 40);
        orderPayload.cardCode = cardCode.replace(/\s+/g, '').slice(0, 40);
      }

      await setDoc(doc(db, 'orders', id), orderPayload);
      closeModal();
      await loadOrders();
      onNotify(
        isTopup
          ? `Đã gửi yêu cầu nạp ${formatVnd(amountVnd)} (${paymentMethod === 'card' ? 'Thẻ cào' : 'Ngân hàng'}). Mã đơn: ${orderCodeDraft}.`
          : `Đã gửi yêu cầu nâng cấp gói ${planName}. Mã đơn: ${orderCodeDraft}.`,
        'success'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `orders/${id}`);
      setFormError('Không thể gửi yêu cầu thanh toán. Vui lòng thử lại.');
    } finally {
      setSubmitting(false);
    }
  };

  const copyText = (text: string, label: string) => {
    navigator.clipboard?.writeText(text).then(() => {
      onNotify(`Đã sao chép ${label}.`, 'success');
    });
  };

  const modalOpen = Boolean(selectedPlan) || topupOpen;
  const isTopupModal = topupOpen && !selectedPlan;
  const activeAmount = isTopupModal ? topupAmount : selectedPlan?.priceVnd || 0;

  return (
    <div className="space-y-8 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Gói cước, Nạp tiền & Hỗ trợ
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Nạp tiền linh hoạt qua chuyển khoản ngân hàng hoặc thẻ cào điện thoại. Hỗ trợ duyệt nhanh qua Zalo.
          </p>
        </div>
        <div className="text-xs text-slate-600 dark:text-slate-400">
          Gói hiện tại: <strong className="text-slate-900 dark:text-slate-100">{activePlanConfig.name}</strong>
          {isAdmin && ' · Toàn quyền Admin vô hạn'}
        </div>
      </div>

      {/* Wallet Top-Up & Zalo Support Bar */}
      <div className="grid lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-teal-50 dark:bg-teal-950/70 text-teal-700 dark:text-teal-400 flex items-center justify-center shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Số dư ví tài khoản</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {formatVnd(profile?.balanceVnd || 0)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openTopup('bank')}
              className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Landmark className="w-3.5 h-3.5" />
              Nạp Ngân hàng
            </button>
            <button
              type="button"
              onClick={() => openTopup('card')}
              className="px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <CreditCard className="w-3.5 h-3.5" />
              Nạp Thẻ cào
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-400 flex items-center justify-center shrink-0">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs text-slate-500 dark:text-slate-400">Hỗ trợ trực tiếp qua Zalo</p>
              <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {zaloPhone}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => copyText(zaloPhone, 'số Zalo hỗ trợ')}
              className="px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg inline-flex items-center gap-1 whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" />
              Sao chép
            </button>
            <a
              href={zaloHref}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3.5 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              Mở Zalo
            </a>
          </div>
        </div>
      </div>

      {/* Pricing Cards */}
      <div className="grid lg:grid-cols-3 gap-6 items-stretch">
        {plans.map((plan) => {
          const isCurrent = profile?.plan === plan.id && !isAdmin;
          const isPro = plan.id === 'pro' || plan.id === 'unlimited';
          return (
            <div
              key={plan.id}
              className={`bg-white dark:bg-slate-900 rounded-xl p-6 flex flex-col justify-between border transition-colors ${
                isPro ? 'border-teal-700 dark:border-teal-500' : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">{plan.name}</h2>
                  {isPro && (
                    <span className="text-xs font-semibold text-teal-700 dark:text-teal-400">Khuyên dùng</span>
                  )}
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-400 min-h-[40px]">{plan.tagline}</p>

                <div className="mt-5 pb-5 border-b border-slate-200 dark:border-slate-800 flex items-baseline gap-1.5">
                  <span className="text-3xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {formatVnd(plan.priceVnd)}
                  </span>
                  <span className="text-sm text-slate-500 dark:text-slate-400">{plan.billingPeriod}</span>
                </div>

                <ul className="mt-5 space-y-2.5 text-sm text-slate-700 dark:text-slate-300">
                  {plan.features.map((feat, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <Check className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-6 pt-2">
                {isAdmin ? (
                  <button
                    type="button"
                    disabled
                    className="w-full py-2.5 text-sm font-semibold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 rounded-lg cursor-default"
                  >
                    Tài khoản Admin đã có vô hạn
                  </button>
                ) : isCurrent ? (
                  <button
                    type="button"
                    disabled
                    className="w-full py-2.5 text-sm font-semibold text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 rounded-lg cursor-default"
                  >
                    Đang sử dụng
                  </button>
                ) : plan.priceVnd === 0 ? (
                  <button
                    type="button"
                    disabled
                    className="w-full py-2.5 text-sm font-medium text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 rounded-lg cursor-default"
                  >
                    Gói mặc định
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => openCheckout(plan)}
                    className={`w-full py-2.5 text-sm font-semibold rounded-lg transition-colors ${
                      isPro
                        ? 'bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white'
                        : 'bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900'
                    }`}
                  >
                    Chọn gói {plan.name}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* User Orders & Top-Up History */}
      {orders.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            Lịch sử nạp tiền & đăng ký gói
          </h2>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Mã đơn</th>
                  <th className="py-3 px-4">Loại / Gói</th>
                  <th className="py-3 px-4">Phương thức</th>
                  <th className="py-3 px-4 text-right">Số tiền</th>
                  <th className="py-3 px-4">Trạng thái</th>
                  <th className="py-3 px-4">Ghi chú</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {orders.map((ord) => (
                  <tr key={ord.id}>
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {ord.orderCode}
                    </td>
                    <td className="py-3 px-4 text-slate-800 dark:text-slate-200">{ord.planName}</td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                      {ord.paymentMethod === 'card'
                        ? `Thẻ cào ${ord.cardProvider || ''}`
                        : 'Chuyển khoản NH'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {formatVnd(ord.amountVnd)}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`text-xs font-semibold ${
                          ord.status === 'approved'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : ord.status === 'rejected'
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {STATUS_LABELS[ord.status]}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400 max-w-xs truncate">
                      {ord.note || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {hasMoreOrders && (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                disabled={loadingMoreOrders}
                onClick={loadMoreOrders}
                className="px-4 py-2 text-xs font-semibold text-teal-800 dark:text-teal-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-teal-50 dark:hover:bg-teal-950/50 disabled:opacity-60 rounded-lg transition-colors"
              >
                {loadingMoreOrders ? 'Đang tải thêm...' : 'Tải thêm đơn hàng'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Checkout / Top-Up Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitOrder}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl w-full max-w-md max-h-[92vh] overflow-y-auto shadow-xl"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                {paymentMethod === 'card' ? (
                  <CreditCard className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                ) : (
                  <Landmark className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                )}
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {isTopupModal
                    ? 'Nạp tiền vào ví'
                    : `Đăng ký gói ${selectedPlan?.name}`}
                </h3>
              </div>
              <button
                type="button"
                onClick={closeModal}
                className="p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Payment Method Tabs */}
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setPaymentMethod('bank');
                    setFormError(null);
                  }}
                  className={`py-2 text-xs font-semibold rounded-md inline-flex items-center justify-center gap-1.5 transition-colors ${
                    paymentMethod === 'bank'
                      ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Landmark className="w-3.5 h-3.5" />
                  Ngân hàng
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPaymentMethod('card');
                    setFormError(null);
                  }}
                  className={`py-2 text-xs font-semibold rounded-md inline-flex items-center justify-center gap-1.5 transition-colors ${
                    paymentMethod === 'card'
                      ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  Thẻ cào
                </button>
              </div>

              {/* Amount selector for Top-Up */}
              {isTopupModal && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Chọn mệnh giá nạp
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {TOPUP_AMOUNTS.map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setTopupAmount(amt)}
                        className={`py-2 text-xs font-mono font-semibold tabular-nums rounded-lg border transition-colors ${
                          topupAmount === amt
                            ? 'border-teal-700 dark:border-teal-400 bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-200'
                            : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        {formatVnd(amt)}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {paymentMethod === 'bank' ? (
                <>
                  <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-lg p-4 space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-slate-600 dark:text-slate-400">Ngân hàng</span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">{paymentSettings.bankName}</span>
                    </div>
                    <div className="flex justify-between items-center gap-2">
                      <span className="text-slate-600 dark:text-slate-400">Số tài khoản</span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {paymentSettings.accountNumber}
                        </span>
                        <button
                          type="button"
                          onClick={() => copyText(paymentSettings.accountNumber, 'số tài khoản')}
                          className="text-teal-700 dark:text-teal-400"
                          aria-label="Sao chép số tài khoản"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600 dark:text-slate-400">Chủ tài khoản</span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">{paymentSettings.accountHolder}</span>
                    </div>
                    <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-700">
                      <span className="text-slate-600 dark:text-slate-400">Số tiền</span>
                      <span className="font-mono font-bold text-teal-800 dark:text-teal-300 tabular-nums">
                        {formatVnd(activeAmount)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center gap-2">
                      <span className="text-slate-600 dark:text-slate-400">Nội dung CK</span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                          THANHAM {orderCodeDraft}
                        </span>
                        <button
                          type="button"
                          onClick={() => copyText(`THANHAM ${orderCodeDraft}`, 'nội dung chuyển khoản')}
                          className="text-teal-700 dark:text-teal-400"
                          aria-label="Sao chép nội dung"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {paymentSettings.instructions}
                  </p>
                </>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Nhà mạng thẻ cào trả trước
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {CARD_PROVIDERS.map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setCardProvider(p)}
                          className={`py-2 text-xs font-semibold rounded-lg border transition-colors ${
                            cardProvider === p
                              ? 'border-teal-700 dark:border-teal-400 bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-200'
                              : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Số Seri thẻ
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={cardSerial}
                      onChange={(e) => setCardSerial(e.target.value)}
                      maxLength={24}
                      placeholder="Nhập dãy số seri trên mặt sau thẻ..."
                      className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Mã thẻ cào (PIN)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={cardCode}
                      onChange={(e) => setCardCode(e.target.value)}
                      maxLength={24}
                      placeholder="Nhập mã thẻ sau lớp tráng bạc..."
                      className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>

                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    Lưu ý: Chỉ nhập thẻ cào điện thoại trả trước ({CARD_PROVIDERS.join(', ')}). Không nhập số thẻ ngân hàng hoặc mã CVV tại đây. Admin sẽ kiểm tra và duyệt cộng tiền thủ công.
                  </p>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Ghi chú / SĐT Zalo liên hệ (tùy chọn)
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={500}
                  placeholder="Ví dụ: SĐT Zalo của bạn để Admin duyệt nhanh..."
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div className="flex items-center justify-between text-xs bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900 rounded-lg px-3 py-2">
                <span className="text-sky-800 dark:text-sky-300">
                  Cần hỗ trợ nhanh? Zalo: <strong className="font-mono">{zaloPhone}</strong>
                </span>
                <a
                  href={zaloHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-sky-700 dark:text-sky-300 hover:underline"
                >
                  Nhắn Zalo
                </a>
              </div>

              {formError && (
                <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-lg px-3 py-2">
                  {formError}
                </p>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeModal}
                className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
              >
                Đóng
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg disabled:opacity-60"
              >
                {submitting
                  ? 'Đang gửi...'
                  : paymentMethod === 'card'
                  ? 'Gửi thẻ cào xác nhận'
                  : 'Tôi đã chuyển khoản · Gửi xác nhận'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
