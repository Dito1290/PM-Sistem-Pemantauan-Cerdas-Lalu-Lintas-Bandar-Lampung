import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";

type FrameProps = { id: string; label: string; hint?: string; error?: string; children: ReactNode };

function FieldFrame({ id, label, hint, error, children }: FrameProps) {
  return (
    <div>
      <label htmlFor={id} className="mb-2 block font-medium">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="mt-2 text-small font-medium">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-2 text-small text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

const describedBy = (id: string, error?: string, hint?: string) =>
  error ? `${id}-error` : hint ? `${id}-hint` : undefined;

type TextFieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hint?: string;
  error?: string;
  /** An icon drawn inside the field's left edge. */
  leading?: ReactNode;
  /** A small button drawn inside the field's right edge, e.g. show password. */
  trailing?: ReactNode;
};

export function TextField({ label, hint, error, className = "", leading, trailing, ...input }: TextFieldProps) {
  const id = useId();
  const field = (
    <input
      id={id}
      className={`field-input ${leading ? "pl-12" : ""} ${trailing ? "pr-14" : ""} ${className}`}
      aria-invalid={error ? true : undefined}
      aria-describedby={describedBy(id, error, hint)}
      {...input}
    />
  );
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error}>
      {leading || trailing ? (
        <div className="relative">
          {field}
          {leading ? <div className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-muted">{leading}</div> : null}
          {trailing ? <div className="absolute inset-y-0 right-1 flex items-center">{trailing}</div> : null}
        </div>
      ) : (
        field
      )}
    </FieldFrame>
  );
}

type SelectFieldProps = SelectHTMLAttributes<HTMLSelectElement> & { label: string; hint?: string; error?: string };

export function SelectField({ label, hint, error, children, ...select }: SelectFieldProps) {
  const id = useId();
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error}>
      <select
        id={id}
        className="field-input"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, error, hint)}
        {...select}
      >
        {children}
      </select>
    </FieldFrame>
  );
}
