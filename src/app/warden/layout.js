import { AppShell } from "@/components/layout/AppShell.jsx";

export default function WardenLayout({ children }) {
  return <AppShell expectedRole="WARDEN">{children}</AppShell>;
}
