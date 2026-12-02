import { useEffect, useId, useRef, type ReactNode } from "react";

type DialogProps = {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
};

/** The native <dialog>: focus trap, Escape and backdrop come from the browser. */
export function Dialog({ open, title, onClose, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog ref={ref} className="app-dialog" aria-labelledby={titleId} onClose={onClose}>
      {open ? (
        <div className="p-6 lg:p-8">
          <h2 id={titleId} className="text-lead tracking-[-0.03em]">
            {title}
          </h2>
          <div className="mt-6">{children}</div>
        </div>
      ) : null}
    </dialog>
  );
}
