import { useCallback, useEffect, useLayoutEffect, useRef, type ComponentPropsWithoutRef } from "react";

type Control = number | "Enter" | " ";
type RepeatButtonProps = Omit<ComponentPropsWithoutRef<"button">, "type" | "onClick"> & {
  onPress: (shift: boolean, repeated: boolean) => void;
  repeatInterval?: number;
};

export function RepeatButton({ disabled, onPress, repeatInterval = 65, ...props }: RepeatButtonProps) {
  const hold = useRef<{ control: Control; timer: number } | null>(null);
  const action = useRef(onPress);

  const stop = useCallback(() => {
    if (hold.current) window.clearTimeout(hold.current.timer);
    hold.current = null;
  }, []);

  useLayoutEffect(() => { action.current = onPress; }, [onPress]);
  useLayoutEffect(() => { if (disabled) stop(); }, [disabled, stop]);
  useEffect(() => {
    window.addEventListener("blur", stop);
    return () => {
      window.removeEventListener("blur", stop);
      stop();
    };
  }, [stop]);

  function start(button: HTMLButtonElement, control: Control, shift: boolean) {
    if (button.disabled || hold.current) return;
    const repeat = () => {
      const active = hold.current;
      if (!active || button.disabled || !button.isConnected) {
        stop();
        return;
      }
      action.current(shift, true);
      if (hold.current === active) active.timer = window.setTimeout(repeat, repeatInterval);
    };
    hold.current = { control, timer: window.setTimeout(repeat, 260) };
    action.current(shift, false);
  }

  function release(control: Control) {
    if (hold.current?.control === control) stop();
  }

  return <button {...props} type="button" disabled={disabled}
    onPointerDown={event => {
      if (event.button !== 0 || !event.isPrimary || hold.current) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      start(event.currentTarget, event.pointerId, event.shiftKey);
    }}
    onPointerUp={event => release(event.pointerId)}
    onPointerCancel={event => release(event.pointerId)}
    onLostPointerCapture={event => release(event.pointerId)}
    onKeyDown={event => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      if (!event.repeat) start(event.currentTarget, event.key, event.shiftKey);
    }}
    onKeyUp={event => {
      if (event.key === "Enter" || event.key === " ") release(event.key);
    }}
    onBlur={stop}
    onClick={event => { if (event.detail === 0) onPress(event.shiftKey, false); }} />;
}
