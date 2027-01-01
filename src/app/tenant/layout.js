import { AppShell } from "@/components/layout/AppShell.jsx";

export default function TenantLayout({ children }) {
  return <AppShell expectedRole="TENANT">{children}</AppShell>;
}
