import React, { useEffect, useRef, useState } from 'react';
import { CloudOff, AlertTriangle, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { useOfflineStatus } from '@/lib/offline/useOfflineStatus';
import { retryFailed, discardFailed } from '@/lib/offline/store';

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/**
 * A strip under the header that says when there is no signal, when changes made without signal
 * are being sent, and when the server refused one (with a sheet to try again or discard).
 */
export default function OfflineStatusBar() {
  const status = useOfflineStatus();
  const [reviewOpen, setReviewOpen] = useState(false);
  const hadPending = useRef(false);
  const failedCount = status.failed.length;

  // Say so once everything made without signal has reached the server.
  useEffect(() => {
    if (status.pending > 0) {
      hadPending.current = true;
      return;
    }
    if (hadPending.current && status.online && !status.syncing) {
      hadPending.current = false;
      if (failedCount === 0) toast.success('All changes synced');
    }
  }, [status.pending, status.online, status.syncing, failedCount]);

  useEffect(() => {
    if (failedCount === 0) setReviewOpen(false);
  }, [failedCount]);

  let bar = null;
  if (failedCount > 0) {
    bar = (
      <button
        type="button"
        onClick={() => setReviewOpen(true)}
        className="w-full flex items-center justify-center gap-2 px-4 py-1.5 text-xs font-semibold bg-destructive text-destructive-foreground"
      >
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        {count(failedCount, 'change', 'changes')} not saved
        <span className="underline underline-offset-2">Review</span>
      </button>
    );
  } else if (!status.online) {
    bar = (
      <div role="status" className="flex items-center justify-center gap-2 px-4 py-1.5 text-xs font-semibold bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-100">
        <CloudOff className="w-3.5 h-3.5 shrink-0" />
        <span>No signal · saving on this phone</span>
        {status.pending > 0 && <span className="opacity-80">· {status.pending} to send</span>}
      </div>
    );
  } else if (status.pending > 0 || status.syncing) {
    bar = (
      <div role="status" className="flex items-center justify-center gap-2 px-4 py-1.5 text-xs font-semibold bg-primary/10 text-primary">
        <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" />
        Sending {count(Math.max(status.pending, 1), 'change', 'changes')}…
      </div>
    );
  } else if (status.ready && !status.hasCopy && status.downloading) {
    bar = (
      <div role="status" className="flex items-center justify-center gap-2 px-4 py-1.5 text-xs font-semibold bg-muted text-muted-foreground">
        <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" />
        Saving the herd to this phone…
      </div>
    );
  }

  const handleDiscard = async () => {
    if (!window.confirm(`Discard ${count(failedCount, 'change', 'changes')}? They are only on this phone and will be lost.`)) return;
    await discardFailed();
    toast('Changes discarded');
  };

  return (
    <>
      {bar}
      <Sheet open={reviewOpen} onOpenChange={setReviewOpen}>
        <SheetContent side="bottom" className="rounded-t-3xl max-h-[85vh] overflow-y-auto">
          <SheetHeader className="text-left">
            <SheetTitle>Changes not saved</SheetTitle>
            <SheetDescription>
              The server turned these down, so they are only on this phone. Try again, or discard them.
            </SheetDescription>
          </SheetHeader>
          <ul className="mt-4 space-y-2">
            {status.failed.map((item) => (
              <li key={item.seq} className="rounded-xl border border-border bg-card p-3">
                <p className="text-sm font-semibold text-foreground">{item.action}: {item.what}</p>
                {item.error && <p className="text-xs text-muted-foreground mt-1 break-words">{item.error}</p>}
              </li>
            ))}
          </ul>
          <div className="mt-5 flex gap-3">
            <Button variant="outline" className="flex-1 h-12 font-semibold" onClick={handleDiscard}>
              Discard
            </Button>
            <Button className="flex-1 h-12 font-semibold" onClick={() => retryFailed()}>
              Try again
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
