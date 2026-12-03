import { Link, useMatch } from "@tanstack/react-router";

import { cn } from "@/lib/utils";

export function LogoLink({
  size = "md",
  onNavigate,
  scrollsOnHome = true,
  className,
}: {
  size?: "sm" | "md";
  onNavigate?: () => void;
  scrollsOnHome?: boolean;
  className?: string;
}) {
  const isHome = useMatch({ from: "/_app/cards", shouldThrow: false });

  return (
    <Link
      to="/cards"
      className={cn("font-heading flex shrink-0 items-center gap-2 font-bold", className)}
      onClick={(e) => {
        onNavigate?.();
        if (isHome && scrollsOnHome) {
          e.preventDefault();
          globalThis.scrollTo({ top: 0, behavior: "smooth" });
        }
      }}
    >
      <img src="/logo-color.svg" alt="OpenRift" className={size === "md" ? "size-8" : "size-6"} />
      <span className={cn(size === "md" && "text-xl")}>OpenRift</span>
    </Link>
  );
}
