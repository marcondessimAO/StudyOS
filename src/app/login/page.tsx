import type { Metadata } from "next";
import { safeNext } from "@/lib/access";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Entrar · StudyOS" };

type LoginPageProps = {
  searchParams: Promise<{ next?: string | string[] }>;
};

/** Login provisório (T08). O visual final, no estilo CommandBar, vem na T15. */
export default async function LoginPage({ searchParams }: LoginPageProps) {
  const { next } = await searchParams;
  const target = safeNext(Array.isArray(next) ? next[0] : next);
  return (
    <main className="mx-auto flex min-h-screen max-w-[420px] flex-col justify-center gap-6 px-4">
      <span className="font-mono text-[18px] font-extrabold">
        study<span className="text-violet-400">OS</span>
      </span>
      <LoginForm next={target} />
    </main>
  );
}
