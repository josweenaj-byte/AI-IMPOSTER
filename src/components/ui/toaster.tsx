"use client";

import { Toaster as Sonner } from "sonner";

/**
 * Sonner, dressed as the system: an ink tile with light Geist, no shadow, pink for errors' icon,
 * blue for success. Mounted once in the root layout; call `toast()` from "sonner" anywhere.
 */
export function Toaster() {
  return (
    <Sonner
      position="top-center"
      offset={16}
      mobileOffset={12}
      gap={8}
      visibleToasts={3}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            "flex w-full items-start gap-3 rounded-tile bg-ink px-4 py-3.5 text-white font-sans md:w-[22rem]",
          content: "flex min-w-0 flex-1 flex-col gap-1",
          title: "text-[0.9375rem] font-normal leading-snug tracking-[-0.01em]",
          description: "text-[0.875rem] font-light leading-snug text-white/70",
          icon: "mt-px shrink-0 [&_svg]:size-[18px]",
          success: "[&_[data-icon]]:text-blue-50",
          error: "[&_[data-icon]]:text-pink",
          info: "[&_[data-icon]]:text-white",
          warning: "[&_[data-icon]]:text-pink-soft",
          actionButton:
            "ml-auto shrink-0 self-center rounded-full bg-white px-3 py-1.5 text-[0.8125rem] font-semibold text-ink active:scale-[0.97] transition-transform",
          cancelButton:
            "shrink-0 self-center rounded-full bg-white/10 px-3 py-1.5 text-[0.8125rem] font-medium text-white",
          closeButton: "text-white/70",
        },
      }}
    />
  );
}
