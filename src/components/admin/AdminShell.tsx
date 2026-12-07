"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Globe,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  Store,
  Users,
  X,
  Headset,
} from "lucide-react";
import { DashboardSkeleton } from "@/components/ui/Skeleton";
import {
  connectAdminSocket,
  disconnectAdminSocket,
  getAdminSocketStatus,
  subscribeAdminSocketStatus,
} from "@/lib/socketClient";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { hydrateSessionThunk, logoutThunk } from "@/store/slices/authSlice";

const NAV_ITEMS = [
  { href: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admin/vendors", label: "Vendors & KYC", icon: Store },
  { href: "/admin/users", label: "Clients", icon: Users },
  { href: "/admin/orders", label: "Orders & FCFS", icon: ArrowLeftRight },
  { href: "/admin/categories", label: "Tier Matrix", icon: Layers },
  { href: "/admin/payments", label: "Payments & Payouts", icon: CreditCard },
  { href: "/admin/notifications", label: "Notifications", icon: Bell },
  { href: "/admin/reports", label: "Profits & Audit", icon: BarChart3 },
  { href: "/admin/support", label: "Support Center", icon: Headset },
  { href: "/admin/website", label: "Handle Website", icon: Globe },
  { href: "/admin/settings", label: "Settings", icon: Settings },
];

export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const dispatch = useAppDispatch();
  const { admin, isAuthenticated, initialized, loading } = useAppSelector(
    (state) => state.auth
  );

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const socketStatus = useSyncExternalStore(
    subscribeAdminSocketStatus,
    getAdminSocketStatus,
    () => "disconnected" as const
  );

  useEffect(() => {
    if (!initialized && !loading) {
      void dispatch(hydrateSessionThunk());
    }
  }, [dispatch, initialized, loading]);

  useEffect(() => {
    if (initialized && isAuthenticated && admin?.role === "super_admin") {
      connectAdminSocket();
      return () => {
        disconnectAdminSocket();
      };
    }
    disconnectAdminSocket();
  }, [initialized, isAuthenticated, admin?.role]);

  useEffect(() => {
    if (initialized && (!isAuthenticated || admin?.role !== "super_admin")) {
      router.replace("/admin");
    }
  }, [initialized, isAuthenticated, admin, router]);

  const handleLogout = async () => {
    disconnectAdminSocket();
    await dispatch(logoutThunk());
    router.replace("/admin");
  };

  if (!initialized || !isAuthenticated || admin?.role !== "super_admin") {
    return (
      <div className="mofinn-panel-theme min-h-screen p-6 lg:p-10">
        <div className="mx-auto max-w-7xl space-y-6">
          <div className="glass-panel rounded-2xl px-6 py-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 rounded-xl bg-[#2477FB]/12 flex items-center justify-center">
                <ShieldCheck className="h-5 w-5 text-[#2477FB]" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[#132243]">
                  Mofinn SuperAdmin Console
                </p>
                <p className="text-xs text-slate-500">
                  Verifying authenticated Supabase session...
                </p>
              </div>
            </div>
          </div>
          <DashboardSkeleton />
        </div>
      </div>
    );
  }

  const currentNav =
    NAV_ITEMS.find((item) => pathname?.startsWith(item.href)) || NAV_ITEMS[0];

  const SidebarContent = (isMobile = false) => (
    <div className="flex h-full flex-col justify-between p-3">
      <div className="space-y-4">
        <div className="flex items-center justify-between px-2 py-1.5">
          <Link
            href="/admin/dashboard"
            className="flex items-center gap-2.5 overflow-hidden"
            onClick={() => isMobile && setMobileOpen(false)}
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#2477FB] to-[#132243] text-white shadow-sm">
              <ShieldCheck className="h-4 w-4 text-[#1CDEF7]" />
            </div>
            {(!collapsed || isMobile) && (
              <div className="min-w-0">
                <p className="truncate text-sm font-bold tracking-tight text-[#132243]">
                  Mofinn Core
                </p>
                <p className="truncate text-[11px] font-medium text-[#2477FB]">
                  SuperAdmin Plane
                </p>
              </div>
            )}
          </Link>

          {!isMobile ? (
            <button
              type="button"
              onClick={() => setCollapsed((prev) => !prev)}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="hidden lg:inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-[#76AFF7]/15 hover:text-[#132243] smooth-transition"
            >
              {collapsed ? (
                <ChevronRight className="h-4 w-4" />
              ) : (
                <ChevronLeft className="h-4 w-4" />
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-[#76AFF7]/15"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <nav className="space-y-1" aria-label="SuperAdmin sections">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname?.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => isMobile && setMobileOpen(false)}
                title={collapsed && !isMobile ? item.label : undefined}
                className={`smooth-transition flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium ${
                  active
                    ? "bg-[#132243] text-white shadow-sm border-l-2 border-l-[#1CDEF7]"
                    : "text-slate-600 hover:bg-[#76AFF7]/12 hover:text-[#132243]"
                } ${collapsed && !isMobile ? "justify-center px-2" : ""}`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? "text-[#1CDEF7]" : ""}`} />
                {(!collapsed || isMobile) && (
                  <span className="truncate">{item.label}</span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="space-y-2 border-t border-[#132243]/10 pt-3">
        {(!collapsed || isMobile) && (
          <div className="glass-subtle rounded-xl px-3 py-2.5">
            <p className="truncate text-xs font-semibold text-[#132243]">
              {admin.name}
            </p>
            <p className="truncate text-[11px] text-slate-500">{admin.email}</p>
            <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-[#2477FB]/12 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#2477FB]">
              {admin.role}
            </span>
          </div>
        )}
        <button
          type="button"
          onClick={() => void handleLogout()}
          title={collapsed && !isMobile ? "Sign Out" : undefined}
          className={`smooth-transition flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-rose-700 hover:bg-rose-500/10 ${
            collapsed && !isMobile ? "justify-center px-2" : ""
          }`}
        >
          <LogOut className="h-4 w-4 shrink-0" />
          {(!collapsed || isMobile) && <span>Sign Out</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="mofinn-panel-theme min-h-screen flex">
      {/* Desktop Collapsible Glass Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 p-3 pr-0 smooth-transition ${
          collapsed ? "w-[88px]" : "w-[264px]"
        }`}
      >
        <div className="glass-panel sticky top-3 h-[calc(100vh-1.5rem)] overflow-y-auto rounded-2xl">
          {SidebarContent(false)}
        </div>
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#132243]/40 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <div className="glass-panel-elevated relative z-10 m-3 max-h-[calc(100vh-1.5rem)] w-[min(84vw,288px)] overflow-y-auto rounded-2xl">
            {SidebarContent(true)}
          </div>
        </div>
      )}

      {/* Main Content Workspace */}
      <div className="flex-1 min-w-0 flex flex-col p-3 lg:p-4">
        <header className="glass-panel mb-4 flex items-center justify-between rounded-2xl px-4 py-3 lg:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#132243]/10 bg-white text-[#132243] lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div>
              <h1 className="text-base font-bold tracking-tight text-[#132243] sm:text-lg">
                {currentNav.label}
              </h1>
              <p className="text-xs text-slate-500 hidden sm:block">
                PostgreSQL + Prisma + Supabase Auth Verified Control Plane
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div
              className={`hidden sm:flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium ${
                socketStatus === "connected"
                  ? "border-[#1CDEF7]/50 bg-[#1CDEF7]/12 text-[#132243]"
                  : socketStatus === "connecting"
                    ? "border-amber-600/20 bg-amber-500/10 text-amber-800"
                    : "border-slate-500/20 bg-slate-500/10 text-slate-600"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  socketStatus === "connected"
                    ? "bg-[#1CDEF7] animate-pulse"
                    : socketStatus === "connecting"
                      ? "bg-amber-500 animate-pulse"
                      : "bg-slate-400"
                }`}
              />
              {socketStatus === "connected"
                ? "Live Socket Active"
                : socketStatus === "connecting"
                  ? "Connecting Live..."
                  : "Session Active"}
            </div>
            <Link
              href="/admin/settings"
              className="glass-subtle smooth-transition flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-semibold text-[#132243] hover:bg-[#76AFF7]/18"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#2477FB] text-[11px] font-bold text-white">
                {admin.name?.slice(0, 1).toUpperCase() || "S"}
              </span>
              <span className="hidden md:inline">{admin.name}</span>
            </Link>
          </div>
        </header>

        <main className="flex-1 min-w-0">{children}</main>
      </div>
    </div>
  );
}
