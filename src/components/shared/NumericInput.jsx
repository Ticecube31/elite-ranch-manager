import React, { useState, useRef } from 'react';
import { Keyboard, X } from 'lucide-react';
import NumericKeypad from '@/components/sorting/NumericKeypad';
import { cn } from '@/lib/utils';

/**
 * A tag-number field that opens the large on-screen keypad instead of the phone keyboard.
 * "Use Keyboard" switches to the phone keyboard for tags with letters.
 */
export default function NumericInput({ value, onChange, placeholder, className, label = 'Tag Number', onClose }) {
  const [showKeypad, setShowKeypad] = useState(false);
  const [showQwerty, setShowQwerty] = useState(false);
  const inputRef = useRef(null);
  const text = value ?? '';

  const handleKeypadInput = (digit) => {
    onChange({ target: { value: text + digit } });
  };

  const handleBackspace = () => {
    onChange({ target: { value: text.slice(0, -1) } });
  };

  const hideKeypad = () => {
    setShowKeypad(false);
    setShowQwerty(false);
    if (inputRef.current) inputRef.current.blur();
  };

  // Closing (X or a tap outside) keeps what was typed; it no longer leaves the screen.
  const handleClose = () => {
    hideKeypad();
    if (onClose) onClose();
  };

  return (
    <div className="relative">
      <input
        ref={inputRef}
        type="text"
        inputMode="none"
        autoComplete="off"
        value={text}
        onChange={onChange}
        onFocus={() => setShowKeypad(true)}
        onClick={() => setShowKeypad(true)}
        placeholder={placeholder}
        readOnly
        className={cn(
          'flex w-full h-14 mt-1 px-4 rounded-xl border border-input bg-card text-base font-semibold text-foreground shadow-sm cursor-pointer placeholder:font-normal placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring',
          className
        )}
      />

      {/* Numeric Keypad Modal */}
      {showKeypad && (
        <div className="fixed inset-0 z-[60] flex flex-col justify-end bg-black/40" onClick={handleClose}>
          <div
            className="w-full max-w-lg mx-auto bg-card rounded-t-3xl shadow-2xl p-4 pb-[calc(1rem+var(--bottom-inset))] space-y-3 max-h-[85vh] overflow-y-auto"
            onClick={e => e.stopPropagation()}
          >
            {/* Close button */}
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close keypad"
                className="w-9 h-9 rounded-full bg-muted flex items-center justify-center text-muted-foreground hover:bg-muted transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {/* Input display */}
            <div className="text-center bg-muted rounded-2xl p-4 border border-border">
              <p className="text-xs text-muted-foreground font-semibold mb-1">{label}</p>
              <p className="font-heading font-black text-3xl text-foreground">{text || '—'}</p>
            </div>

            {/* Keypad */}
            {!showQwerty && (
              <>
                <NumericKeypad
                  value={text}
                  onInput={handleKeypadInput}
                  onBackspace={handleBackspace}
                  onSubmit={hideKeypad}
                  disabled={false}
                />

                {/* Toggle to QWERTY */}
                <button
                  type="button"
                  onClick={() => setShowQwerty(true)}
                  className="w-full h-10 rounded-xl border-2 border-border text-muted-foreground font-semibold text-sm hover:bg-muted transition-colors flex items-center justify-center gap-2"
                >
                  <Keyboard className="w-4 h-4" /> Use Keyboard
                </button>
              </>
            )}

            {/* QWERTY fallback */}
            {showQwerty && (
              <>
                <input
                  type="text"
                  value={text}
                  onChange={onChange}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); hideKeypad(); } }}
                  placeholder={placeholder}
                  autoFocus
                  autoComplete="off"
                  className="w-full h-12 px-3 text-base text-foreground bg-background border-2 border-primary rounded-xl focus:outline-none focus:ring-2 focus:ring-ring"
                />
                <button
                  type="button"
                  onClick={() => setShowQwerty(false)}
                  className="w-full h-10 rounded-xl border-2 border-border text-muted-foreground font-semibold text-sm hover:bg-muted transition-colors"
                >
                  Back to Numeric
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
