import { redirect } from "next/navigation";

/** The Deadlines page became Open tasks; keep old links and home-screen shortcuts working. */
export default function DeadlinesPage() {
  redirect("/tasks");
}
