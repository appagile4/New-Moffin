"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  Activity,
  Bell,
  ChevronLeft,
  ChevronRight,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  ShieldCheck,
  Store,
  Ticket,
  UserCircle,
  Users,
  X,
} from "lucide-react";
import { MofinnLogo } from "@/components/landing/MofinnLogo";
import {
  setSupportStaffToken,
  supportRequest,
} from "@/lib/supportClient";
import { supportSocket } from "@/lib/supportSocket";
import type {
  SupportNotificationRecord,
  SupportPresenceStatus,
  SupportStaffRecord,
} from "@/types/support";

interface SupportAuthContextValue {
  staff: SupportStaffRecord | null;
  permissions: Set<string>;
  loading: boolean;
  socketStatus: "connecting" | "connected" | "disconnected";
  hasPermission: (key: string) => boolean;
  hasAnyPermission: (...keys: string[]) => boolean;
  refreshProfile: () => Promise<void>;
}

const SupportAuthContext = createContext<SupportAuthContextValue>({
  staff: null,
  permissions: new Set(),
  loading: true,
  socketStatus: "disconnected",
  hasPermission: () => false,
  hasAnyPermission: () => false,
  refreshProfile: async () => {},
});

export const useSupportAuth = () => useContext(SupportAuthContext);

export function SupportShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();

  const [staff, setStaff] = useState<SupportStaffRecord | null>(null);
  const [permissions, setPermissions] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [socketStatus, setSocketStatus] = useState<
    "connecting" | "connected" | "disconnected"
  >("disconnected");

  const [notifications, setNotifications] = useState<SupportNotificationRecord[]>(
    []
  );
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifOpen, setNotifOpen] = useState(false);

  const loadMe = useCallback(async () => {
    try {
      const data = await supportRequest<{
        staff: SupportStaffRecord;
        permissions: string[];
      }>("/support/auth/me", { actor: "support_staff" });
      setStaff(data.staff);
      setPermissions(new Set(data.permissions));
      setLoading(false);
    } catch {
      setSupportStaffToken(null);
      router.replace("/support-login");
    }
  }, [router]);

  const loadNotifications = useCallback(async () => {
    try {
      const data = await supportRequest<{
        notifications: SupportNotificationRecord[];
        unreadCount: number;
      }>("/support/notifications?limit=15", { actor: "support_staff" });
      setNotifications(data.notifications);
      setUnreadCount(data.unreadCount);
    } catch {
      // ignore non-critical notif error
    }
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      if (!active) return;
      await Promise.all([loadMe(), loadNotifications()]);
    };
    void init();
    return () => {
      active = false;
    };
  }, [loadMe, loadNotifications]);

  useEffect(() => {
    if (!staff?.id) return;
    const unsub = supportSocket.subscribe({
      actor: "support_staff",
      onStatus: setSocketStatus,
      onEvent: (event, payload) => {
        if (event === "support_staff:permissions_updated") {
          void loadMe();
        } else if (event === "support_staff:status_updated") {
          const p = (payload ?? {}) as { status?: string };
          if (p.status && p.status !== "ACTIVE") {
            setSupportStaffToken(null);
            supportSocket.disconnect();
            router.replace("/support-login");
          }
        } else if (event === "support_notification:new") {
          void loadNotifications();
        }
      },
    });
    return unsub;
  }, [staff?.id, loadMe, loadNotifications, router]);

  const hasPermission = useCallback(
    (key: string) => permissions.has(key),
    [permissions]
  );

  const hasAnyPermission = useCallback(
    (...keys: string[]) => keys.some((k) => permissions.has(k)),
    [permissions]
  );

  const handlePresenceChange = async (next: SupportPresenceStatus) => {
    try {
      await supportRequest("/support/auth/presence", {
        actor: "support_staff",
        method: "PATCH",
        body: { availabilityStatus: next },
      });
      setStaff((prev) => (prev ? { ...prev, availabilityStatus: next } : prev));
    } catch {
      // ignore
    }
  };

  const handleLogout = async () => {
    try {
      await supportRequest("/support/auth/logout", {
        actor: "support_staff",
        method: "POST",
      });
    } catch {
      // ignore
    }
    setSupportStaffToken(null);
    supportSocket.disconnect();
    router.replace("/support-login");
  };

  const handleMarkAllRead = async () => {
    try {
      await supportRequest("/support/notifications/read-all", {
        actor: "support_staff",
        method: "PATCH",
      });
      setUnreadCount(0);
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch {
      // ignore
    }
  };

  const navItems = useMemo(() => {
    const items = [
      {
        label: "Overview",
        href: "/support-dashboard",
        icon: LayoutDashboard,
        visible: true,
      },
      {
        label: "Tickets",
        href: "/support-dashboard/tickets",
        icon: Ticket,
        visible:
          hasAnyPermission(
            "tickets.view_all",
            "tickets.manage_assigned",
            "customer.view_complaints",
            "vendor.view_complaints"
          ) || true,
      },
      {
        label: "Live Chat",
        href: "/support-dashboard/live-chat",
        icon: MessageSquare,
        visible: hasAnyPermission(
          "customer.live_chat",
          "vendor.communicate",
          "tickets.view_all",
          "tickets.manage_assigned"
        ),
      },
      {
        label: "Customers",
        href: "/support-dashboard/customers",
        icon: Users,
        visible: hasPermission("customer.view_profile"),
      },
      {
        label: "Vendors",
        href: "/support-dashboard/vendors",
        icon: Store,
        visible: hasAnyPermission("vendor.view_profile", "vendor.view_complaints"),
      },
      {
        label: "Financial Ops",
        href: "/support-dashboard/financial-disputes",
        icon: Landmark,
        visible: hasAnyPermission(
          "financial.view_requests",
          "vendor.view_transactions"
        ),
      },
      {
        label: "Activity Logs",
        href: "/support-dashboard/activity-logs",
        icon: Activity,
        visible: hasAnyPermission(
          "admin.view_audit_logs",
          "vendor.view_activity_logs",
          "financial.view_approval_history",
          "financial.view_transfers"
        ),
      },
      {
        label: "Notifications",
        href: "/support-dashboard/notifications",
        icon: Bell,
        visible: true,
      },
      {
        label: "Profile & Security",
        href: "/support-dashboard/profile",
        icon: UserCircle,
        visible: true,
      },
    ];
    return items.filter((item) => item.visible);
  }, [hasAnyPermission, hasPermission]);

  const currentNav =
    navItems.find((n) =>
      n.href === "/support-dashboard"
        ? pathname === "/support-dashboard"
        : pathname.startsWith(n.href)
    ) ?? navItems[0];

  if (loading || !staff) {
    return (
      <div className="mofinn-panel-theme flex min-h-screen items-center justify-center bg-white p-6">
        <div className="rounded-2xl border border-[#132243]/10 bg-white px-6 py-5 text-center shadow-sm">
          <div className="mx-auto mb-3 h-6 w-6 animate-spin rounded-full border-2 border-[#2477FB] border-t-transparent" />
          <p className="text-xs font-medium text-slate-600">
            Verifying Support Staff RBAC session...
          </p>
        </div>
      </div>
    );
  }

  const renderSidebar = (mobile = false) => (
    <div className="flex h-full flex-col justify-between p-3.5">
      <div>
        <div className="flex items-center justify-between px-2 pb-4 border-b border-[#132243]/10">
          <Link href="/support-dashboard" className="flex items-center gap-2.5">
            {collapsed && !mobile ? (
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-[#2477FB] to-[#132243] text-xs font-bold text-white">
                MS
              </span>
            ) : (
              <div>
                <MofinnLogo light={false} />
                <p className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-[#2477FB]">
                  Support Desk
                </p>
              </div>
            )}
          </Link>
          {mobile ? (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-[#76AFF7]/15"
            >
              <X className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              className="rounded-lg p-1 text-slate-500 hover:bg-[#76AFF7]/15"
              title="Toggle sidebar"
            >
              {collapsed ? (
                <ChevronRight className="h-4 w-4" />
              ) : (
                <ChevronLeft className="h-4 w-4" />
              )}
            </button>
          )}
        </div>

        <nav className="mt-4 space-y-1">
          {navItems.map((item) => {
            const active =
              item.href === "/support-dashboard"
                ? pathname === "/support-dashboard"
                : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => mobile && setMobileOpen(false)}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-xs font-semibold transition ${
                  active
                    ? "bg-[#132243] text-white shadow-2xs border-l-2 border-l-[#1CDEF7]"
                    : "text-slate-600 hover:bg-[#76AFF7]/12 hover:text-[#132243]"
                } ${collapsed && !mobile ? "justify-center px-2" : ""}`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? "text-[#1CDEF7]" : ""}`} />
                {(!collapsed || mobile) && (
                  <span className="truncate">{item.label}</span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="space-y-2 border-t border-[#132243]/10 pt-3">
        {(!collapsed || mobile) && (
          <div className="rounded-xl border border-[#76AFF7]/35 bg-[#76AFF7]/10 p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-xs font-bold text-[#132243]">
                {staff.name}
              </p>
              <span className="font-mono text-[10px] font-semibold text-[#2477FB]">
                {staff.staffCode}
              </span>
            </div>
            <p className="truncate text-[11px] text-slate-600">
              {staff.role?.name || "Support Specialist"}
            </p>
            <p className="mt-1 flex items-center gap-1 text-[10px] text-slate-600">
              <ShieldCheck className="h-3 w-3 text-[#2477FB]" />
              {permissions.size} active permissions
            </p>
          </div>
        )}
        <button
          type="button"
          onClick={() => void handleLogout()}
          className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 ${
            collapsed && !mobile ? "justify-center px-2" : ""
          }`}
        >
          <LogOut className="h-4 w-4 shrink-0" />
          {(!collapsed || mobile) && <span>Sign Out</span>}
        </button>
      </div>
    </div>
  );

  return (
    <SupportAuthContext.Provider
      value={{
        staff,
        permissions,
        loading,
        socketStatus,
        hasPermission,
        hasAnyPermission,
        refreshProfile: loadMe,
      }}
    >
      <div className="mofinn-panel-theme min-h-screen flex bg-white">
        <aside
          className={`hidden lg:block shrink-0 p-3 pr-0 transition-all ${
            collapsed ? "w-[82px]" : "w-[248px]"
          }`}
        >
          <div className="glass-panel sticky top-3 h-[calc(100vh-1.5rem)] overflow-y-auto rounded-2xl">
            {renderSidebar(false)}
          </div>
        </aside>

        {mobileOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-[#132243]/40 backdrop-blur-xs"
              onClick={() => setMobileOpen(false)}
            />
            <div className="glass-panel-elevated relative z-10 m-3 w-[min(82vw,270px)] overflow-y-auto rounded-2xl bg-white">
              {renderSidebar(true)}
            </div>
          </div>
        )}

        <div className="flex-1 min-w-0 flex flex-col p-3 lg:p-4">
          <header className="glass-panel mb-4 flex items-center justify-between gap-3 rounded-2xl px-4 py-3 lg:px-5">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#132243]/15 bg-white text-[#132243] lg:hidden"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div>
                <h1 className="text-sm font-bold text-[#132243] sm:text-base">
                  {currentNav?.label || "Support Workspace"}
                </h1>
                <p className="hidden text-[11px] text-slate-500 sm:block">
                  {staff.department?.name || "Support Operations"} • Real-time RBAC Control
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              {/* Presence selector */}
              <select
                value={staff.availabilityStatus}
                onChange={(e) =>
                  void handlePresenceChange(e.target.value as SupportPresenceStatus)
                }
                aria-label="Availability Status"
                className="rounded-xl border border-[#132243]/15 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#132243]"
              >
                <option value="ONLINE">Online</option>
                <option value="BUSY">Busy</option>
                <option value="AWAY">Away</option>
                <option value="OFFLINE">Offline</option>
              </select>

              {/* Socket Live Status */}
              <span
                className={`hidden sm:inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                  socketStatus === "connected"
                    ? "border-[#1CDEF7]/50 bg-[#1CDEF7]/12 text-[#132243]"
                    : "border-amber-600/20 bg-amber-50 text-amber-800"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    socketStatus === "connected" ? "bg-[#1CDEF7]" : "bg-amber-500"
                  }`}
                />
                {socketStatus === "connected" ? "Live" : "Syncing"}
              </span>

              {/* Notification Popover */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNotifOpen((o) => !o)}
                  className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#132243]/15 bg-white text-[#132243] hover:bg-[#76AFF7]/12"
                >
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#2477FB] px-1 text-[10px] font-bold text-white">
                      {unreadCount > 9 ? "9+" : unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 z-40 mt-2 w-80 rounded-2xl border border-[#132243]/12 bg-white p-3 shadow-xl">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                      <span className="text-xs font-bold text-[#132243]">
                        Alerts ({unreadCount})
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleMarkAllRead()}
                        className="text-[11px] font-semibold text-[#2477FB] hover:underline"
                      >
                        Mark all read
                      </button>
                    </div>
                    <div className="mt-2 max-h-72 space-y-1.5 overflow-y-auto">
                      {notifications.length === 0 ? (
                        <p className="py-6 text-center text-xs text-slate-400">
                          No recent alerts.
                        </p>
                      ) : (
                        notifications.map((n) => (
                          <Link
                            key={n.id}
                            href={
                              n.conversationId
                                ? `/support-dashboard/live-chat?conversationId=${n.conversationId}`
                                : n.ticketId
                                  ? `/support-dashboard/tickets/${n.ticketId}`
                                  : "/support-dashboard/notifications"
                            }
                            onClick={() => setNotifOpen(false)}
                            className={`block rounded-xl p-2.5 text-xs transition hover:bg-[#76AFF7]/10 ${
                              n.isRead ? "opacity-75" : "bg-[#76AFF7]/14"
                            }`}
                          >
                            <p className="font-semibold text-[#132243]">{n.title}</p>
                            <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-600">
                              {n.message}
                            </p>
                          </Link>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </header>

          <main className="flex-1 min-w-0">{children}</main>
        </div>
      </div>
    </SupportAuthContext.Provider>
  );
}
