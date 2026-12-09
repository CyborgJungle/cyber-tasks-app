import type { Metadata } from "next";
import { ListTodo } from "lucide-react";
import { loadOpenTasks, requireUser } from "@/lib/data";
import { OpenTasksView } from "@/components/OpenTasksView";

export const metadata: Metadata = { title: "Open tasks" };
export const dynamic = "force-dynamic";

export default async function OpenTasksPage() {
  const user = await requireUser();
  const tasks = await loadOpenTasks(user.id!);

  return (
    <div>
      <header className="hidden h-16 items-center gap-2.5 border-b border-line px-6 lg:flex">
        <ListTodo size={19} className="text-ink-2" />
        <h1 className="text-[17px] font-semibold">Open tasks</h1>
      </header>
      <OpenTasksView initial={tasks} me={user.id!} />
    </div>
  );
}
