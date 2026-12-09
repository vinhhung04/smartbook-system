import { Camera, Download, ShieldCheck, Smartphone } from 'lucide-react';
import { usePageMeta } from '@/lib/page-meta';
import { QRCode } from '@/components/ui/qr-code';

// Update these with each mobile release; the URL always serves the newest uploaded APK.
const APK_URL = 'https://github.com/vinhhung04/smartbook-system/releases/latest/download/smartbook.apk';
const RELEASE = { version: '1.0.0', updated: '09/12/2026', size: '123 MB', minAndroid: 'Android 7.0 trở lên' };

const SCREENS = [
  { src: '/app-screens/customer-home.webp', alt: 'Trang Khám phá: tìm sách, chụp bìa sách và sách gợi ý cho bạn' },
  { src: '/app-screens/customer-my-books.webp', alt: 'Sách của tôi: sách đang mượn và đặt trước' },
  { src: '/app-screens/customer-wallet.webp', alt: 'Ví và phí: khoản phạt và lịch sử thanh toán' },
  { src: '/app-screens/staff-home.webp', alt: 'Màn hình nhân viên kho: tổng quan công việc' },
  { src: '/app-screens/staff-tasks.webp', alt: 'Danh sách nhiệm vụ của nhân viên kho' },
];

const FEATURES = [
  'Tìm sách theo tên, tác giả, hoặc chụp ảnh bìa sách để tìm',
  'Trợ lý AI gợi ý sách theo mô tả của bạn',
  'Đặt trước, theo dõi sách đang mượn và hạn trả',
  'Xem và thanh toán phí phạt, nhận thông báo',
  'Nhân viên: quét mã vạch, lấy hàng, cất hàng, kiểm kê ngay trên điện thoại',
];

const STEPS = [
  { title: 'Tải tệp APK', body: 'Bấm “Tải về” trên điện thoại Android, hoặc quét mã QR bằng camera điện thoại.' },
  { title: 'Cho phép cài đặt', body: 'Mở tệp vừa tải. Nếu Android hỏi, bật “Cho phép từ nguồn này” cho trình duyệt rồi quay lại.' },
  { title: 'Mở SmartBook', body: 'Bấm “Cài đặt”, sau đó mở ứng dụng và đăng nhập bằng tài khoản bạn đọc trên website.' },
];

const INFO: Array<[string, string]> = [
  ['Phiên bản', RELEASE.version],
  ['Cập nhật', RELEASE.updated],
  ['Dung lượng', RELEASE.size],
  ['Yêu cầu', RELEASE.minAndroid],
  ['Quyền truy cập', 'Camera (quét mã, chụp bìa sách)'],
  ['Nhà phát triển', 'SmartBook'],
];

function DownloadButton({ className = '' }: { className?: string }) {
  return (
    <a
      href={APK_URL}
      className={`inline-flex h-12 items-center justify-center gap-2 rounded-full bg-indigo-700 px-8 text-[15px] font-semibold text-white transition-colors hover:bg-indigo-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 dark:bg-indigo-500 dark:hover:bg-indigo-400 ${className}`}
    >
      <Download className="h-5 w-5" aria-hidden="true" /> Tải về
    </a>
  );
}

export function PublicMobileAppPage() {
  usePageMeta({ title: 'Tải ứng dụng SmartBook', description: 'Tải ứng dụng SmartBook cho Android: tìm sách, đặt trước, theo dõi sách đang mượn và thanh toán phí ngay trên điện thoại.' });

  return (
    <div className="mx-auto max-w-5xl px-4 pt-10 sm:px-6 sm:pt-14 lg:px-8">
      <section aria-labelledby="ten-ung-dung" className="flex flex-col gap-8 md:flex-row md:items-start md:justify-between">
        <div className="flex gap-5 sm:gap-6">
          <img src="/app-screens/icon.webp" alt="" width={112} height={112} className="h-20 w-20 shrink-0 rounded-[22%] shadow-md ring-1 ring-black/5 sm:h-28 sm:w-28" />
          <div className="min-w-0">
            <h1 id="ten-ung-dung" className="font-serif text-[30px] font-semibold leading-tight tracking-tight sm:text-[40px]">SmartBook</h1>
            <p className="mt-1 text-[15px] font-medium text-indigo-700 dark:text-indigo-300">Thư viện SmartBook</p>
            <p className="mt-1 text-[13px] text-muted-foreground">Sách &amp; Giáo dục · Miễn phí</p>
          </div>
        </div>
        <div className="hidden shrink-0 items-center gap-4 rounded-2xl border border-border bg-card p-4 md:flex">
          <div className="rounded-lg bg-white p-1"><QRCode value={APK_URL} size={112} /></div>
          <p className="max-w-[10rem] text-[13px] leading-snug text-muted-foreground">Quét mã bằng camera điện thoại Android để tải ứng dụng.</p>
        </div>
      </section>

      <dl className="mt-8 grid grid-cols-3 divide-x divide-border rounded-2xl border border-border bg-card py-4 text-center sm:max-w-xl">
        {[['Phiên bản', RELEASE.version], ['Dung lượng', RELEASE.size], ['Giá', 'Miễn phí']].map(([label, value]) => (
          <div key={label} className="px-2">
            <dt className="text-[12px] text-muted-foreground">{label}</dt>
            <dd className="mt-0.5 text-[15px] font-semibold">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
        <DownloadButton className="w-full sm:w-auto" />
        <p className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
          <Smartphone className="h-4 w-4 shrink-0" aria-hidden="true" /> Dành cho {RELEASE.minAndroid}. Bản cho iPhone chưa phát hành.
        </p>
      </div>

      <section aria-label="Ảnh màn hình" className="mt-10">
        <ul className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-3 sm:mx-0 sm:px-0">
          {SCREENS.map((screen) => (
            <li key={screen.src} className="shrink-0 snap-start">
              <img src={screen.src} alt={screen.alt} width={540} height={1169} loading="lazy" className="h-[420px] w-auto rounded-2xl border border-border bg-muted object-cover sm:h-[480px]" />
            </li>
          ))}
        </ul>
      </section>

      <div className="mt-10 grid gap-10 md:grid-cols-[1.4fr_1fr]">
        <section aria-labelledby="gioi-thieu">
          <h2 id="gioi-thieu" className="font-serif text-[22px] font-semibold tracking-tight">Giới thiệu ứng dụng</h2>
          <p className="mt-3 text-[15px] leading-relaxed text-foreground/85">
            Mang thư viện SmartBook theo bên mình: tìm sách và xem chi nhánh nào còn sách, đặt trước rồi nhận sách tại quầy bằng mã nhận sách. Dùng chung tài khoản với website.
          </p>
          <ul className="mt-4 space-y-2.5">
            {FEATURES.map((item) => (
              <li key={item} className="flex gap-2.5 text-[14px] text-foreground/85">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-600 dark:bg-indigo-300" aria-hidden="true" /> {item}
              </li>
            ))}
          </ul>

          <h2 className="mt-10 font-serif text-[22px] font-semibold tracking-tight">Cách cài đặt</h2>
          <ol className="mt-4 space-y-4">
            {STEPS.map((step, index) => (
              <li key={step.title} className="flex gap-3.5">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[13px] font-semibold text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200">{index + 1}</span>
                <div>
                  <p className="text-[15px] font-semibold">{step.title}</p>
                  <p className="mt-0.5 text-[14px] text-foreground/80">{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <aside aria-labelledby="thong-tin" className="h-fit rounded-2xl border border-border bg-card p-6">
          <h2 id="thong-tin" className="font-serif text-[20px] font-semibold tracking-tight">Thông tin</h2>
          <dl className="mt-3 divide-y divide-border">
            {INFO.map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4 py-2.5 text-[14px]">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="text-right font-medium">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 flex gap-2 text-[13px] text-muted-foreground">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
            Tệp APK do SmartBook ký và phát hành. Chỉ tải từ trang này.
          </p>
          <p className="mt-2 flex gap-2 text-[13px] text-muted-foreground">
            <Camera className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            Ứng dụng chỉ xin quyền camera khi bạn quét mã hoặc chụp bìa sách.
          </p>
        </aside>
      </div>
    </div>
  );
}
