import { getAppSession } from "@/modules/core/auth/auth-options";
import { redirect } from "next/navigation";
import { QuejaDetailClient } from "@/components/quejas/QuejaDetailClient";

export default async function QuejaDetailPage() {
  const session = await getAppSession();
  if (!session) redirect("/login");
  return <QuejaDetailClient />;
}
