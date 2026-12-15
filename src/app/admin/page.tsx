import type { Metadata } from "next";
import { Workspace } from "./_components/workspace";

export const metadata: Metadata = { title: "スタッフ画面" };

// searchParams は await せず Promise のまま渡す（Cache Components では Suspense の内側で読む）
export default function AdminPage({ searchParams }: PageProps<"/admin">) {
  return <Workspace searchParams={searchParams} />;
}
