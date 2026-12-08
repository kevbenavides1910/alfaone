import { getAppSession } from "@/modules/core/auth/auth-options";
import { redirect } from "next/navigation";
import { QuejasPageClient } from "@/components/quejas/QuejasPageClient";

export default async function QuejasPage() {
  const session = await getAppSession();
  if (!session) redirect("/login");
  return <QuejasPageClient />;
}
