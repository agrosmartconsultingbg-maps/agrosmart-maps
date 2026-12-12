import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

export function PasswordResetForm({ busy, onSubmit }: { busy: boolean; onSubmit: (password: string) => void }) {
  const [visible, setVisible] = useState(false);
  const toggleLabel = visible ? "Скрий паролата" : "Покажи паролата";
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(String(new FormData(event.currentTarget).get("password") ?? ""));
        event.currentTarget.reset();
        setVisible(false);
      }}
    >
      <input
        className="mx-input min-w-0 flex-1"
        name="password"
        type={visible ? "text" : "password"}
        autoComplete="new-password"
        placeholder="Нова парола"
        required
        minLength={6}
      />
      <button
        className="mx-btn mx-btn-quiet mx-btn-icon"
        type="button"
        aria-label={toggleLabel}
        aria-pressed={visible}
        title={toggleLabel}
        onClick={() => setVisible((current) => !current)}
      >
        {visible ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
      </button>
      <button className="mx-btn mx-btn-primary" disabled={busy}>Смени</button>
    </form>
  );
}
