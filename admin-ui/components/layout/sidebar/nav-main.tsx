"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChartPieIcon,
  FileTextIcon,
  GlobeIcon,
  MessagesSquareIcon,
  SettingsIcon,
  type LucideIcon
} from "lucide-react";

import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem
} from "@/components/ui/sidebar";

type NavItem = { title: string; href: string; icon: LucideIcon };

export const navItems: NavItem[] = [
  { title: "Overview", href: "/dashboard", icon: ChartPieIcon },
  { title: "Documents", href: "/dashboard/documents", icon: FileTextIcon },
  { title: "Website", href: "/dashboard/website", icon: GlobeIcon },
  { title: "Conversations", href: "/dashboard/conversations", icon: MessagesSquareIcon },
  { title: "Settings", href: "/dashboard/settings", icon: SettingsIcon }
];

export function NavMain() {
  const pathname = usePathname();

  return (
    <SidebarGroup>
      <SidebarGroupLabel>Assistant</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {navItems.map((item) => (
            <SidebarMenuItem key={item.href}>
              <SidebarMenuButton isActive={pathname === item.href} tooltip={item.title} asChild>
                <Link href={item.href}>
                  <item.icon />
                  <span>{item.title}</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}
