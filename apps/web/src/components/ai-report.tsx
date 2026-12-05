import { useState } from 'react';
import { Download } from 'lucide-react';
import { toast } from 'sonner';
import { ChatMarkdown } from '@/components/ai-experience/chat-markdown';
import { Button } from '@/components/ui/button';

// A confirmed AI report draft: readable on screen and downloadable. It exists only
// in the action's payload/result, so the PDF is built in the browser.
export function ReportDocument({ title, markdown }: { title: string; markdown: string }) {
  const [exporting, setExporting] = useState(false);
  const download = async () => {
    setExporting(true);
    try {
      // loaded on demand: jsPDF is too heavy for the chat bundle
      const { exportMarkdownPdf } = await import('@/lib/export-utils');
      await exportMarkdownPdf(markdown, title, title.replace(/[\\/:*?"<>|]+/g, '-'));
    } catch {
      toast.error('Không tạo được file PDF. Vui lòng thử lại.');
    } finally {
      setExporting(false);
    }
  };
  return (
    <section aria-label="Nội dung báo cáo" className="mt-2 w-full space-y-2">
      <div tabIndex={0} className="max-h-96 overflow-y-auto rounded-xl border border-border bg-muted/40 p-3 text-foreground focus-visible:outline-2 focus-visible:outline-ring">
        <ChatMarkdown text={markdown} />
      </div>
      <Button type="button" variant="outline" size="sm" onClick={() => void download()} loading={exporting} loadingLabel="Đang tạo PDF…" className="text-[13px]">
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        Tải báo cáo (PDF)
      </Button>
    </section>
  );
}
