import { AppShell } from "@/components/layout/AppShell.jsx";

export default function OwnerLayout({ children }) {
  return <AppShell expectedRole="OWNER">{children}</AppShell>;
}
