import { redirect } from "next/navigation";
import { getSessionFromCookie } from "@/server/auth/cookies";
import { getVerifiedAuthContext } from "@/server/auth/guard";

export default async function HomePage() {
  const auth = await getVerifiedAuthContext();
  if (auth) {
    redirect("/dashboard");
  }
  const staleSession = await getSessionFromCookie();
  if (staleSession) {
    redirect("/login?reason=expired");
  }
  redirect("/login");
}
