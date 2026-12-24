import type { Theme } from "@/lib/theme";

const ICON = "size-5";

function Sun() {
  return (
    <svg viewBox="0 0 24 24" className={ICON} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  );
}

function Moon() {
  return (
    <svg viewBox="0 0 24 24" className={ICON} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" aria-hidden="true">
      <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
    </svg>
  );
}

const OPTIONS = [
  { value: "light", label: "Tema terang", Icon: Sun },
  { value: "dark", label: "Tema gelap", Icon: Moon },
] as const;

/** Two icon buttons, the current theme pressed. Colours follow the surrounding text. */
export function ThemeToggle({ theme, onChange }: { theme: Theme; onChange: (theme: Theme) => void }) {
  return (
    <div role="group" aria-label="Tema tampilan" className="flex shrink-0 border border-current/40 p-0.5">
      {OPTIONS.map(({ value, label, Icon }) => (
        <button
          key={value}
          type="button"
          aria-label={label}
          aria-pressed={theme === value}
          title={label}
          onClick={() => onChange(value)}
          className={`grid size-10 place-items-center transition-opacity max-[399.98px]:size-9 ${
            theme === value ? "bg-current/20 opacity-100" : "opacity-70 hover:opacity-100"
          }`}
        >
          <Icon />
        </button>
      ))}
    </div>
  );
}
