"use client";
import { useEffect } from "react";
export function useDialogFocus(open: boolean | string) {
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
    const elements = () => [
      ...(dialog()?.querySelectorAll<HTMLElement>(
        'button:not(:disabled),a[href],input,select,[tabindex="0"]',
      ) || []),
    ];
    const timer = setTimeout(() => {
      const autofocus = dialog()?.querySelector<HTMLElement>("[autofocus]");
      (autofocus || elements()[0])?.focus();
    }, 0);
    function trap(event: KeyboardEvent) {
      if (event.key !== "Tab") return;
      const list = elements();
      if (!list.length) return;
      const first = list[0],
        last = list[list.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", trap);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("keydown", trap);
      document.body.style.overflow = oldOverflow;
      previous?.focus();
    };
  }, [open]);
}
