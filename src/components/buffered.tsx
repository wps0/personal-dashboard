import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type InputHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import {useLatest} from '../hooks';

/**
 * Whether the stored `value` is what the typed `text` was made into: trimmed,
 * or a default for an empty title.
 */
export function madeFrom(text: string, value: string): boolean {
  const typed = text.trim();
  return !typed || value === typed;
}

/**
 * Keeps keystrokes local and writes to the store after a short pause (and on
 * blur/unmount), so typing re-renders only this field instead of the whole view.
 */
function useBuffered(
  value: string,
  onCommit: (v: string) => void,
  delay: number,
) {
  const [text, setText] = useState(value);
  const [focused, setFocused] = useState(false);
  const pending = useRef<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const commitRef = useLatest(onCommit);

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    if (pending.current !== null) {
      const v = pending.current;
      pending.current = null;
      commitRef.current(v);
    }
  }, [commitRef]);

  // Accept outside changes (import, other views) when we have nothing pending.
  // While typing pauses, the text stays as typed until the field is left.
  useEffect(() => {
    if (pending.current === null)
      setText(t => (focused && madeFrom(t, value) ? t : value));
  }, [value, focused]);
  useEffect(() => flush, [flush]);
  // The page is closing: hand over what's typed before autosave (which listens
  // to the same events) saves.
  useEffect(() => {
    const options = {capture: true};
    document.addEventListener('visibilitychange', flush, options);
    window.addEventListener('pagehide', flush, options);
    return () => {
      document.removeEventListener('visibilitychange', flush, options);
      window.removeEventListener('pagehide', flush, options);
    };
  }, [flush]);

  const change = (v: string) => {
    setText(v);
    pending.current = v;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, delay);
  };
  const focus = () => setFocused(true);
  const blur = () => {
    flush();
    setFocused(false);
  };
  return {text, change, focus, blur};
}

type TextareaProps = Omit<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  'value' | 'onChange'
> & {
  value: string;
  onCommit(v: string): void;
  delay?: number;
};

export function BufferedTextarea({
  value,
  onCommit,
  delay = 400,
  onFocus,
  onBlur,
  ...rest
}: TextareaProps) {
  const {text, change, focus, blur} = useBuffered(value, onCommit, delay);
  return (
    <textarea
      {...rest}
      value={text}
      onChange={e => change(e.target.value)}
      onFocus={e => {
        focus();
        onFocus?.(e);
      }}
      onBlur={e => {
        blur();
        onBlur?.(e);
      }}
    />
  );
}

type InputProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'value' | 'onChange'
> & {
  value: string;
  onCommit(v: string): void;
  delay?: number;
};

export function BufferedInput({
  value,
  onCommit,
  delay = 400,
  onFocus,
  onBlur,
  onKeyDown,
  ...rest
}: InputProps) {
  const {text, change, focus, blur} = useBuffered(value, onCommit, delay);
  return (
    <input
      {...rest}
      value={text}
      onChange={e => change(e.target.value)}
      onFocus={e => {
        focus();
        onFocus?.(e);
      }}
      onBlur={e => {
        blur();
        onBlur?.(e);
      }}
      onKeyDown={e => {
        if (e.key === 'Enter') e.currentTarget.blur();
        onKeyDown?.(e);
      }}
    />
  );
}
