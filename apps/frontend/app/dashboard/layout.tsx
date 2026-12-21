"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import "./navigation.css";
import {
  LayoutDashboard,
  Building2,
  Settings,
  LogOut,
  UsersRound,
  ChevronsUpDown,
  Award,
  ChevronRight,
  ClipboardCheck,
  UserRoundCog,
  ClipboardList,
  Send,
  Inbox,
  LayoutTemplate,
  Cpu,
  FlaskConical,
  FolderTree,
  KeyRound,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import { DisplayPreferencesProvider } from "@/lib/display-prefs";
import {
  homePathForRole,
  isAdmin,
  isCollector,
  isCollectorAllowedPath,
} from "@/lib/roles";
import { cn } from "@/lib/utils";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  Avatar,
  AvatarFallback,
} from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { ThemeToggle } from "@/components/theme-toggle";
import {
  SidebarNotifyDot,
  useAdminPendingBadges,
} from "@/lib/admin-pending-badges";

const navItems = [
  { title: "数据看板", href: "/dashboard", icon: LayoutDashboard },
  { title: "客户管理", href: "/dashboard/customers", icon: Building2 },
  { title: "设备管理", href: "/dashboard/devices", icon: Cpu },
  { title: "检测项目", href: "/dashboard/assays", icon: FlaskConical },
  { title: "系统设置", href: "/dashboard/settings", icon: Settings },
];

const eqaAdminSubItems = [
  { title: "参评概览", href: "/dashboard/eqa", icon: ClipboardList },
  { title: "EQA科目树", href: "/dashboard/eqa/subjects", icon: FolderTree },
];

const userAdminSubItems = [
  { title: "用户审核", href: "/dashboard/users/review", icon: ClipboardCheck },
  { title: "密码重置", href: "/dashboard/users/password-resets", icon: KeyRound },
  { title: "用户列表", href: "/dashboard/users/manage", icon: UserRoundCog },
];

const surveyAdminSubItems = [
  { title: "模板管理", href: "/dashboard/surveys/templates", icon: LayoutTemplate },
  { title: "问卷发放", href: "/dashboard/surveys/campaigns", icon: Send },
  { title: "答卷审核", href: "/dashboard/surveys/review", icon: Inbox },
];

function AppSidebar() {
  const { state, setOpen, isMobile } = useSidebar();
  const compact = !isMobile && state === "collapsed";
  function toggleGroup(open: boolean, update: (next: boolean) => void) {
    if (compact) setOpen(true);
    update(compact || !open);
  }
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const router = useRouter();
  const admin = isAdmin(user);
  const homeHref = homePathForRole(user?.role);
  const usersSectionActive = pathname.startsWith("/dashboard/users");
  const surveysSectionActive = pathname.startsWith("/dashboard/surveys");
  const eqaSectionActive = pathname.startsWith("/dashboard/eqa");
  const [usersOpen, setUsersOpen] = useState(usersSectionActive);
  const [surveysOpen, setSurveysOpen] = useState(surveysSectionActive);
  const [eqaOpen, setEqaOpen] = useState(eqaSectionActive);
  const { showUsersDot, showPasswordResetsDot, showSurveysDot, surveysTotal } =
    useAdminPendingBadges(admin, pathname);

  useEffect(() => {
    if (usersSectionActive) {
      setUsersOpen(true);
    }
  }, [usersSectionActive]);

  useEffect(() => {
    if (surveysSectionActive) {
      setSurveysOpen(true);
    }
  }, [surveysSectionActive]);

  useEffect(() => {
    if (eqaSectionActive) {
      setEqaOpen(true);
    }
  }, [eqaSectionActive]);

  const handleLogout = () => {
    logout();
    router.push("/login");
  };

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="mindray-brand">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              asChild
              aria-label="Mindray 首页"
              className="gap-3 hover:bg-transparent group-data-[collapsible=icon]:p-0!"
            >
              <Link href={homeHref}>
                <div className="flex min-w-0 flex-col gap-1.5">
                  <Image src="/mindray.png" alt="Mindray" width={397} height={99} unoptimized
                    className="h-auto w-[108px] dark:brightness-150 group-data-[collapsible=icon]:w-8" />
                  <span className="text-xs tracking-wide text-muted-foreground group-data-[collapsible=icon]:hidden">迈瑞客户信息平台</span>
                </div>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent className="mindray-nav">
        <SidebarGroup>
          <SidebarGroupLabel>业务工作台</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {admin
                ? navItems.slice(0, 4).map((item) => {
                    const isActive =
                      item.href === "/dashboard"
                        ? pathname === "/dashboard"
                        : pathname.startsWith(item.href);
                    return (
                      <SidebarMenuItem key={item.href}>
                        <SidebarMenuButton
                          asChild
                          isActive={isActive}
                          tooltip={item.title}
                        >
                          <Link href={item.href}>
                            <item.icon />
                            <span>{item.title}</span>
                          </Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    );
                  })
                : null}

              {admin ? (
                <SidebarMenuItem>
                  <SidebarMenuButton
                    tooltip="室间质评"
                    isActive={eqaSectionActive}
                    aria-expanded={!compact && eqaOpen}
                    onClick={() => toggleGroup(eqaOpen, setEqaOpen)}
                  >
                    <Award />
                    <span>室间质评</span>
                    <ChevronRight
                      className={cn(
                        "ml-auto transition-transform duration-200",
                        eqaOpen && "rotate-90",
                      )}
                    />
                  </SidebarMenuButton>
                  {eqaOpen ? (
                    <SidebarMenuSub>
                      {eqaAdminSubItems.map((item) => (
                        <SidebarMenuSubItem key={item.href}>
                          <SidebarMenuSubButton
                            asChild
                            isActive={
                              item.href === "/dashboard/eqa"
                                ? pathname === "/dashboard/eqa"
                                : pathname.startsWith(item.href)
                            }
                          >
                            <Link href={item.href}>
                              <item.icon />
                              <span>{item.title}</span>
                            </Link>
                          </SidebarMenuSubButton>
                        </SidebarMenuSubItem>
                      ))}
                    </SidebarMenuSub>
                  ) : null}
                </SidebarMenuItem>
              ) : null}

              {admin ? (
                <SidebarMenuItem>
                  <SidebarMenuButton
                    tooltip="数据收集"
                    isActive={surveysSectionActive}
                    aria-expanded={!compact && surveysOpen}
                    onClick={() => toggleGroup(surveysOpen, setSurveysOpen)}
                  >
                    <ClipboardList />
                    <span>数据收集</span>
                    <ChevronRight
                      className={cn(
                        "ml-auto transition-transform duration-200",
                        surveysOpen && "rotate-90",
                      )}
                    />
                  </SidebarMenuButton>
                  <SidebarNotifyDot
                    show={showSurveysDot && (compact || !surveysOpen)}
                    className="pointer-events-none absolute top-1/2 -translate-y-1/2 right-10 ring-1 ring-background group-data-[collapsible=icon]:right-0 group-data-[collapsible=icon]:top-1"
                  />
                  {surveysOpen ? (
                    <SidebarMenuSub>
                      {surveyAdminSubItems.map((item) => {
                        const pendingCount =
                          item.href === "/dashboard/surveys/review"
                            ? surveysTotal
                            : 0;
                        return (
                          <SidebarMenuSubItem key={item.href}>
                            <SidebarMenuSubButton
                              asChild
                              isActive={pathname.startsWith(item.href)}
                            >
                              <Link href={item.href}>
                                <item.icon />
                                <span className="min-w-0 flex-1 truncate">
                                  {item.title}
                                </span>
                                {pendingCount > 0 ? (
                                  <span
                                    className="ml-auto rounded-full bg-sidebar-accent px-2 text-xs font-medium tabular-nums text-sidebar-accent-foreground"
                                    aria-label={`待审 ${pendingCount} 份`}
                                  >
                                    {pendingCount}
                                  </span>
                                ) : null}
                              </Link>
                            </SidebarMenuSubButton>
                          </SidebarMenuSubItem>
                        );
                      })}
                    </SidebarMenuSub>
                  ) : null}
                </SidebarMenuItem>
              ) : (
                <SidebarMenuItem>
                  <SidebarMenuButton
                    asChild
                    isActive={pathname.startsWith("/dashboard/surveys/tasks")}
                    tooltip="我的问卷"
                  >
                    <Link href="/dashboard/surveys/tasks">
                      <ClipboardList />
                      <span>我的问卷</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )}

            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel>系统管理</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {admin ? (
                <SidebarMenuItem>
                  <SidebarMenuButton
                    tooltip="用户管理"
                    isActive={usersSectionActive}
                    aria-expanded={!compact && usersOpen}
                    onClick={() => toggleGroup(usersOpen, setUsersOpen)}
                  >
                    <UsersRound />
                    <span>用户管理</span>
                    <ChevronRight
                      className={cn(
                        "ml-auto transition-transform duration-200",
                        usersOpen && "rotate-90",
                      )}
                    />
                  </SidebarMenuButton>
                  <SidebarNotifyDot
                    show={(showUsersDot || showPasswordResetsDot) && (compact || !usersOpen)}
                    className="pointer-events-none absolute top-1/2 -translate-y-1/2 right-10 ring-1 ring-background group-data-[collapsible=icon]:right-0 group-data-[collapsible=icon]:top-1"
                  />
                  {usersOpen ? (
                    <SidebarMenuSub>
                      {userAdminSubItems.map((item) => {
                        const showDot =
                          (item.href === "/dashboard/users/review" &&
                            showUsersDot) ||
                          (item.href === "/dashboard/users/password-resets" &&
                            showPasswordResetsDot);
                        return (
                          <SidebarMenuSubItem key={item.href}>
                            <SidebarMenuSubButton
                              asChild
                              isActive={pathname.startsWith(item.href)}
                            >
                              <Link href={item.href}>
                                <item.icon />
                                <span>{item.title}</span>
                              </Link>
                            </SidebarMenuSubButton>
                            <SidebarNotifyDot
                              show={showDot}
                              className="pointer-events-none absolute top-2.5 right-2"
                            />
                          </SidebarMenuSubItem>
                        );
                      })}
                    </SidebarMenuSub>
                  ) : null}
                </SidebarMenuItem>
              ) : null}

              {navItems.slice(4).map((item) => {
                const isActive = pathname.startsWith(item.href);
                return (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton
                      asChild
                      isActive={isActive}
                      tooltip={item.title}
                    >
                      <Link href={item.href}>
                        <item.icon />
                        <span>{item.title}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="mindray-account">
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton
                  size="lg"
                  aria-label="我的账户"
                  className="h-14 gap-2.5 rounded-xl border border-sidebar-border bg-background shadow-xs hover:bg-muted group-data-[collapsible=icon]:border-0"
                >
                  <Avatar className="size-8">
                    <AvatarFallback className="bg-sidebar-accent font-semibold text-sidebar-accent-foreground">
                      {user?.name?.charAt(0) || "U"}
                    </AvatarFallback>
                  </Avatar>
                  <div className="grid flex-1 text-left text-sm leading-tight">
                    <span className="truncate font-semibold">{user?.name}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {user?.email}
                    </span>
                  </div>
                  <ChevronsUpDown className="text-muted-foreground" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                className="w-[--radix-dropdown-menu-trigger-width] min-w-56"
                side="top"
                align="end"
                sideOffset={4}
              >
                <DropdownMenuLabel>我的账户</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handleLogout}>
                  <LogOut className="mr-2 h-4 w-4" />
                  退出登录
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}

function TopBar() {
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b bg-background px-4">
      <SidebarTrigger />
      <div className="ml-auto flex items-center gap-2">
        <span className="hidden text-sm text-muted-foreground sm:inline">
          迈瑞客户信息平台
        </span>
        <ThemeToggle />
      </div>
    </header>
  );
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!isLoading && !user) {
      router.replace("/login");
    }
  }, [user, isLoading, router]);

  useEffect(() => {
    if (!user || isLoading) return;
    if (isCollector(user) && !isCollectorAllowedPath(pathname)) {
      router.replace(homePathForRole(user.role));
    }
  }, [user, isLoading, pathname, router]);

  if (isLoading || !user) {
    return (
      <div className="flex h-svh items-center justify-center">
        <Skeleton className="h-8 w-8 rounded-full" />
      </div>
    );
  }

  if (isCollector(user) && !isCollectorAllowedPath(pathname)) {
    return (
      <div className="flex h-svh items-center justify-center">
        <Skeleton className="h-8 w-8 rounded-full" />
      </div>
    );
  }

  const withPreferences = isAdmin(user) && [
    "/dashboard", "/dashboard/settings", "/dashboard/surveys/campaigns",
  ].includes(pathname);
  return (
    <SidebarProvider className="h-svh overflow-hidden">
      <AppSidebar />
      <SidebarInset className="min-h-0 overflow-hidden bg-muted/30">
        <TopBar />
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {withPreferences ? (
            <DisplayPreferencesProvider key={`${user.id}:${pathname}`}>{children}</DisplayPreferencesProvider>
          ) : children}
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
