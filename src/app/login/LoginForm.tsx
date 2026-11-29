"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

type LoginFormProps = {
  next: string;
};

const MESSAGES: Record<number, string> = {
  401: "Senha incorreta.",
  429: "Muitas tentativas. Espere um minuto.",
};

export function LoginForm({ next }: LoginFormProps) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (res.status === 204) {
        router.replace(next);
        router.refresh();
        return;
      }
      setError(MESSAGES[res.status] ?? "Não foi possível entrar. Tente de novo.");
    } catch {
      setError("Sem conexão com o servidor.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <label htmlFor="password" className="label-section font-mono text-[12px] text-muted">
        SENHA
      </label>
      <div className="flex h-[60px] items-center gap-3 border border-line-strong bg-ink px-4">
        <span className="font-mono text-[20px] font-bold text-lime" aria-hidden="true">
          &gt;
        </span>
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          autoFocus
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="senha"
          className="h-full min-w-0 flex-1 border-0 bg-transparent font-mono text-[16px] text-text outline-none"
        />
      </div>
      <button
        type="submit"
        disabled={isSubmitting}
        className="press min-h-[44px] bg-violet-600 font-mono text-[14px] font-bold text-white shadow-primary disabled:opacity-60"
      >
        {isSubmitting ? "ENTRANDO..." : "ENTRAR"}
      </button>
      <p role="alert" aria-live="polite" className="min-h-[20px] font-mono text-[13px] text-orange">
        {error}
      </p>
    </form>
  );
}
