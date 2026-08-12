import Link from "next/link";
import { IconSparkle } from "@/components/ui/icons";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="relative z-10 flex min-h-dvh flex-col">
      <header className="flex items-center justify-between px-5 py-5 sm:px-8">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-xl bg-linear-to-br from-iris to-iris-deep text-white shadow-[0_10px_25px_-12px_rgba(123,108,255,1)]">
            <IconSparkle className="size-4.5" />
          </span>
          <span className="text-[15px] font-semibold tracking-tight">
            Lumen Studio
          </span>
        </Link>
      </header>

      <main className="flex flex-1 items-center justify-center px-5 pb-16 pt-4 sm:px-8">
        <div className="w-full max-w-[26rem]">{children}</div>
      </main>
    </div>
  );
}
