import Link from "next/link";
import { redirect } from "next/navigation";
import {
  AlertTriangle,
  AppWindow,
  ArrowUpRight,
  BarChart3,
  Globe,
  Image as ImageIcon,
  IndianRupee,
  Megaphone,
  PackageCheck,
  PackageX,
  ShoppingBag,
  Sparkles,
  Ticket,
  TrendingUp,
  Truck,
  UserPlus,
  Users,
  Zap,
} from "lucide-react";
import { BACK_OFFICE_ROLES, getSession } from "@/lib/auth";
import { AdminDeliveryCard } from "@/components/admin-delivery-card";
import {
  getCatalogOverview,
  getCustomerSegments,
  getDashboardStats,
  getInventoryAlerts,
  getRecentOrders,
  getRevenueTrend,
  getTopProducts,
} from "@/lib/services/analytics";
import { getDeliveryChargeConfig } from "@/lib/services/delivery";
import { formatDateTimeIST, formatINR } from "@/lib/utils";
import { StatusPill } from "@/components/ui/primitives";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const session = await getSession();
  if (!session || !BACK_OFFICE_ROLES.includes(session.role)) redirect("/admin/login");

  const [stats, trend, topProducts, alerts, recentOrders, segments, catalogOverview, deliveryConfig] = await Promise.all([
    getDashboardStats(),
    getRevenueTrend(7),
    getTopProducts(6),
    getInventoryAlerts(6),
    getRecentOrders(6),
    getCustomerSegments(),
    getCatalogOverview(6),
    getDeliveryChargeConfig(),
  ]);

  const cards = [
    { label: "Today's Revenue", value: formatINR(stats.todayRevenue), Icon: IndianRupee, tone: "bg-emerald-50 text-emerald-800 border-emerald-200" },
    { label: "Today's Orders", value: stats.todayOrders, Icon: ShoppingBag, tone: "bg-blue-50 text-blue-800 border-blue-200" },
    { label: "Pending Preparation", value: stats.pendingOrders, Icon: PackageCheck, tone: "bg-amber-50 text-amber-800 border-amber-200" },
    { label: "Completed Deliveries", value: stats.completedOrders, Icon: PackageCheck, tone: "bg-teal-50 text-teal-800 border-teal-200" },
    { label: "Low Stock Alert", value: stats.lowStockItems, Icon: AlertTriangle, tone: "bg-rose-50 text-rose-800 border-rose-200" },
  ];

  const maxRevenue = Math.max(1, ...trend.map((point) => point.revenue));

  return (
    <div className="grid gap-6">
      {/* Executive Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="h-3 w-3 rounded-full bg-emerald-500 animate-pulse" />
            <h1 className="text-xl font-black tracking-tight text-slate-900">KK Nagar Operations Hub</h1>
          </div>
          <p className="text-xs text-muted mt-1">
            No.1128, New No.51, 75th Street, 12th Sector, K.K. Nagar, Chennai - 600078 · 25 km Delivery SLA · Lifetime revenue {formatINR(stats.lifetimeRevenue)}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/admin/banners"
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 flex items-center gap-1.5 hover:bg-slate-100 transition"
          >
            <ImageIcon size={14} className="text-brand-600" /> Banners Manager
          </Link>
          <Link
            href="/admin/apps"
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 flex items-center gap-1.5 hover:bg-slate-100 transition"
          >
            <AppWindow size={14} className="text-brand-600" /> App Integrations
          </Link>
          <Link href="/admin/orders" className="btn btn-primary btn-sm font-bold">
            Live Orders Queue →
          </Link>
        </div>
      </header>

      {/* 5-card Key Executive Grid */}
      <section aria-label="Key metrics" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {cards.map(({ label, value, Icon, tone }) => (
          <div key={label} className={`card p-4 border shadow-xs ${tone}`}>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600">{label}</span>
              <Icon className="h-4 w-4" aria-hidden />
            </div>
            <p className="text-2xl font-black tracking-tight text-slate-900">{value}</p>
          </div>
        ))}
      </section>

      {/* Delivery Charge & Radius Quick Control */}
      <AdminDeliveryCard initialConfig={deliveryConfig} />

      {/* Weekly Revenue Trend & Top Products */}
      <div className="grid gap-6 xl:grid-cols-3">
        <section className="card p-5 xl:col-span-2">
          <h2 className="mb-4 text-base font-extrabold text-slate-900">Weekly Revenue Trend (KK Nagar Hub)</h2>
          {trend.length === 0 ? (
            <p className="text-sm text-muted">No orders in this window yet.</p>
          ) : (
            <div className="flex h-44 items-end gap-3 pt-4">
              {trend.map((point) => (
                <div key={point.day} className="flex flex-1 flex-col items-center gap-2">
                  <div
                    className="w-full rounded-t-xl bg-emerald-600 hover:bg-emerald-500 transition-colors"
                    style={{ height: `${Math.max(8, (point.revenue / maxRevenue) * 100)}%` }}
                    title={`${formatINR(point.revenue)} · ${point.orders} orders`}
                  />
                  <span className="text-[10px] font-bold text-muted">{point.day.slice(5)}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card p-5">
          <h2 className="mb-4 text-base font-extrabold text-slate-900">Most Shopped Cut Veggies</h2>
          <ul className="grid gap-3">
            {topProducts.map((product) => (
              <li key={product.name} className="flex items-center gap-3">
                <span className="text-xl" aria-hidden>
                  {product.emoji}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-slate-900 truncate">{product.name}</p>
                  <p className="text-[11px] text-muted">{product.units} units sold</p>
                </div>
                <p className="text-xs font-extrabold text-emerald-800">{formatINR(product.revenue)}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* Recent Orders & Inventory Alerts */}
      <div className="grid gap-6 xl:grid-cols-3">
        <section className="card p-5 xl:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-extrabold text-slate-900">Recent Customer Orders</h2>
            <Link href="/admin/orders" className="text-xs font-bold text-emerald-700 hover:underline">
              View all orders →
            </Link>
          </div>
          {recentOrders.length === 0 ? (
            <p className="text-sm text-muted">No orders yet today.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-line text-left font-bold text-slate-500 uppercase">
                    <th className="pb-2">Order #</th>
                    <th className="pb-2">Customer</th>
                    <th className="pb-2">Time</th>
                    <th className="pb-2">Status</th>
                    <th className="pb-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {recentOrders.map((order) => (
                    <tr key={order.id} className="border-t border-line/60 hover:bg-slate-50">
                      <td className="py-2.5 font-bold text-emerald-800">
                        <Link href={`/admin/orders`}>
                          {order.orderNumber}
                        </Link>
                      </td>
                      <td className="py-2.5 text-slate-700 font-medium">{order.customerName}</td>
                      <td className="py-2.5 text-muted">{formatDateTimeIST(order.createdAt)}</td>
                      <td className="py-2.5">
                        <StatusPill status={order.orderStatus} />
                      </td>
                      <td className="py-2.5 text-right font-black text-slate-900">{formatINR(order.grandTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="card p-5">
          <h2 className="mb-4 text-base font-extrabold text-slate-900">Inventory & Prep Alerts</h2>
          {alerts.length === 0 ? (
            <p className="text-sm text-muted">All cut veggie stock levels are optimal.</p>
          ) : (
            <ul className="grid gap-3">
              {alerts.map((alert) => (
                <li key={alert.variantId} className="flex items-center gap-3">
                  <span className="text-xl" aria-hidden>
                    {alert.emoji}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate">{alert.productName}</p>
                    <p className="text-[10px] text-muted">{alert.variantName}</p>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                      alert.availableStock === 0 ? "bg-rose-100 text-rose-800" : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {alert.availableStock} left
                  </span>
                </li>
              ))}
            </ul>
          )}
          <Link href="/admin/catalog?tab=inventory" className="btn btn-outline mt-4 w-full py-2 text-xs font-bold">
            Manage Inventory Stock
          </Link>
        </section>
      </div>


      {/* Catalog & Weight Pricing Overview */}
      <section className="card p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">
              Catalog &amp; Weight Pricing Overview ({catalogOverview.activeProducts} Active Products)
            </h2>
            <p className="text-xs text-muted">
              Latest saved images &amp; gram packs (100g, 250g, 500g, 1kg) synced straight from PostgreSQL
            </p>
          </div>
          <Link href="/admin/catalog" className="btn btn-outline btn-sm text-xs font-bold">
            Edit Catalog &amp; Prices →
          </Link>
        </div>
        {catalogOverview.recentProducts.length === 0 ? (
          <p className="text-sm text-muted">No catalog updates found.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {catalogOverview.recentProducts.map((item) => (
              <div
                key={item.id}
                className="flex items-start gap-3 rounded-xl border border-slate-200 bg-surface p-3"
              >
                <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white flex items-center justify-center">
                  {item.imageUrl ? (
                    <img src={item.imageUrl} alt={item.name} className="h-full w-full object-cover" />
                  ) : (
                    <ImageIcon className="h-5 w-5 text-slate-300" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-extrabold text-slate-900">{item.name}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {item.variants.map((v, idx) => (
                      <span
                        key={idx}
                        className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-900"
                      >
                        {v.variantName}: {formatINR(v.price)}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Customer Segments */}
      <section className="card p-5">
        <h2 className="mb-3 text-base font-extrabold text-slate-900">Customer Segments</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-surface p-4">
            <p className="text-xs font-semibold text-muted uppercase">Total Customers</p>
            <p className="text-2xl font-bold text-slate-900">{segments.total}</p>
          </div>
          <div className="rounded-xl bg-surface p-4">
            <p className="text-xs font-semibold text-muted uppercase">Gold Tier</p>
            <p className="text-2xl font-bold text-slate-900">{segments.gold}</p>
          </div>
          <div className="rounded-xl bg-surface p-4">
            <p className="text-xs font-semibold text-muted uppercase">Platinum Tier</p>
            <p className="text-2xl font-bold text-slate-900">{segments.platinum}</p>
          </div>
        </div>
      </section>
    </div>
  );
}
