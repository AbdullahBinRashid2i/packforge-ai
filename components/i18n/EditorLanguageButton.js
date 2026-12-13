"use client";

// Shows the floating language button only on pages without the site
// header (the editor), so every screen has a way to change language.
import { usePathname } from "next/navigation";
import { FloatingLanguageSwitcher } from "./LanguageSwitcher";

export default function EditorLanguageButton() {
  const pathname = usePathname() || "";
  if (!pathname.startsWith("/editor")) return null;
  return <FloatingLanguageSwitcher />;
}
