import { useEffect, useState } from 'react';
import { ChevronDown, Loader2, Newspaper } from 'lucide-react';
import { toast } from 'sonner';
import { buttonVariants } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { aiService, type BriefingScope } from '@/services/ai';
import { getApiErrorMessage } from '@/services/http-clients';

// "Tạo bản tin": the nightly briefing on demand, for one scope the server allows.
// Hidden for accounts with none.
export function NewBriefingButton({ onCreated }: { onCreated: (actionId: string) => void }) {
  const [scopes, setScopes] = useState<BriefingScope[]>([]);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    // Non-critical: without the list the button just stays away.
    aiService.listBriefingScopes().then(setScopes).catch(() => setScopes([]));
  }, []);

  const create = async (scope: BriefingScope) => {
    setCreating(true);
    try {
      const { action_id: actionId } = await aiService.createBriefing(scope.warehouse_id);
      toast.success(`Đã tạo bản tin: ${scope.name}`);
      onCreated(actionId);
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'Không tạo được bản tin. Vui lòng thử lại.'));
    } finally {
      setCreating(false);
    }
  };

  if (scopes.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {/* a plain button: ui/Button does not forward the ref the menu is positioned by (React 18) */}
        <button type="button" disabled={creating} aria-busy={creating} className={buttonVariants({ size: 'sm', className: 'h-8 cursor-pointer' })}>
          {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Newspaper className="h-3.5 w-3.5" aria-hidden="true" />}
          {creating ? 'Đang soạn bản tin…' : 'Tạo bản tin'}
          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="text-[12px] font-medium text-muted-foreground">Chọn phạm vi</DropdownMenuLabel>
        {scopes.map((scope) => (
          <DropdownMenuItem key={scope.warehouse_id ?? 'all'} onSelect={() => void create(scope)} className="text-[13px]">
            {scope.name}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
