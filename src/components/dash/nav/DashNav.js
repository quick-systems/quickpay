"use client";

import BottomBar from "@/components/dash/nav/BottomBar";
import CreateMenu from "@/components/dash/nav/CreateMenu";
import NavDrawer from "@/components/dash/nav/NavDrawer";
import Sidebar, { Logo } from "@/components/dash/nav/Sidebar";
import { navGroups, OWN } from "@/components/dash/nav/items";

/**
 * The dashboard's navigation at every width: a sidebar from 1024px up, the same sidebar in a drawer behind the top
 * bar's menu button from 768px, and a bar at the bottom of a phone.
 */
export default function DashNav({ user, workspace = OWN, teams = [] }) {
  const parts = { user, workspace, teams, groups: navGroups(workspace) };
  return (
    <>
      <aside className="sticky top-0 z-30 hidden h-dvh w-60 shrink-0 border-r border-qp-line bg-qp-surface lg:block">
        <Sidebar {...parts} />
      </aside>
      <header className="sticky top-0 z-40 flex h-14 items-center justify-between gap-3 border-b border-qp-line bg-qp-bg px-4 sm:px-6 lg:hidden">
        <div className="flex items-center gap-2 md:-ml-2">
          <NavDrawer {...parts} />
          <Logo />
        </div>
        {workspace.own && <CreateMenu />}
      </header>
      <BottomBar {...parts} />
    </>
  );
}
