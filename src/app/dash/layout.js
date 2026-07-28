import { requireUser } from "@/lib/session";
import DashHeader from "@/components/dash/DashHeader";

export default async function DashLayout({ children }) {
  const user = await requireUser();

  return (
    <div className="min-h-screen">
      <DashHeader user={{ name: user.name, email: user.email, image: user.image }} />
      <main className="mx-auto w-full max-w-5xl px-6 py-10">{children}</main>
    </div>
  );
}
