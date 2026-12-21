"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./ui";
import { useTheme } from "./prefs";

export function Header() {
  const path = usePathname();
  const [theme, toggle] = useTheme();
  const birds = path === "/" || path.startsWith("/bird");
  return (
    <>
    <a href="#main" className="skip-link">Skip to content</a>
    <header className="glass sticky top-0 z-30 border-b hairline" style={{ paddingTop: "env(safe-area-inset-top)" }}>
      <div className="mx-auto max-w-[1180px] safe-x h-[60px] flex items-center gap-2">
        <Link href="/" className="tap title text-[19px] mr-auto inline-flex items-center" style={{ letterSpacing: "-0.01em" }}>
          Betts’ Birds
        </Link>
        <nav className="flex items-center gap-1 text-[14px] font-medium">
          <Tab href="/" active={birds}>Birds</Tab>
          <Tab href="/live" active={path.startsWith("/live")}>Live</Tab>
          <Tab href="/stats" active={path.startsWith("/stats")}>Stats</Tab>
        </nav>
        <button type="button" onClick={toggle} aria-label={theme === "dark" ? "Light mode" : "Dark mode"} className="btn !px-0 w-10 justify-center ml-1">
          {theme === "dark" ? <Icon.sun /> : <Icon.moon />}
        </button>
      </div>
    </header>
    </>
  );
}

function Tab({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="pressable tap px-3 h-9 inline-flex items-center justify-center rounded-[9px]"
      style={{ background: active ? "var(--accent-soft)" : "transparent", color: active ? "var(--accent)" : "var(--muted)" }}
      aria-current={active ? "page" : undefined}
    >
      {children}
    </Link>
  );
}
