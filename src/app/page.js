import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth.js";

const ROLE_HOME = {
  OWNER: "/owner",
  WARDEN: "/warden",
  TENANT: "/tenant",
};

export default async function RootPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value || null;
  const payload = await verifySessionToken(token);

  if (!payload) {
    redirect("/login");
  }

  redirect(ROLE_HOME[payload.role] || "/login");
}
