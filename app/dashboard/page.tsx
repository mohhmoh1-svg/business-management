import { createClient } from "../../lib/supabase-server";
import { redirect } from "next/navigation";
import { logout } from "../actions";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const supabase = await createClient();

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    redirect("/login");
  }

  const { data: access, error } = await supabase.rpc(
    "get_my_business_authorization"
  );

  if (
    error ||
    !access?.success ||
    access.user_id !== user.id ||
    access.business_access !== true
  ) {
    return (
      <main dir="rtl" className="p-10 text-center">
        <h1 className="text-2xl font-bold text-red-600">
          غير مصرح لك بالدخول إلى نظام الأعمال
        </h1>

        <form action={logout} className="mt-6">
          <button className="bg-red-700 text-white rounded-lg px-5 py-3">
            تسجيل الخروج
          </button>
        </form>
      </main>
    );
  }

  return (
    <main
      dir="rtl"
      className="min-h-screen bg-slate-100 p-8 text-slate-900"
    >
      <header className="flex flex-wrap justify-between items-center gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-bold mb-3">
            لوحة إدارة الأعمال
          </h1>

          <p className="text-green-700 font-bold">
            {access.general_manager
              ? "الصلاحية: المدير العام"
              : "مستخدم مصرح له"}
          </p>
        </div>

        <a
          href="https://management-portal-zeta.vercel.app/dashboard"
          className="rounded-lg bg-blue-700 px-4 py-3 text-white hover:bg-blue-600"
        >
          العودة إلى الإدارة المركزية
        </a>

        <form action={logout}>
          <button className="bg-red-700 text-white rounded-lg px-5 py-3">
            تسجيل الخروج
          </button>
        </form>
      </header>

      <div className="grid gap-6 md:grid-cols-3">

        <section className="bg-white rounded-xl shadow p-6">
          <h2 className="text-xl font-bold mb-4">
            إدارة المحلات
          </h2>

          <p className="text-green-700">
            {access.all_shops_access
              ? "صلاحية شاملة للمحلات"
              : "المحلات المخصصة فقط"}
          </p>

          <p className="text-slate-500 mt-3">
            قيد التجهيز
          </p>
        </section>

        <section className="bg-white rounded-xl shadow p-6">
          <h2 className="text-xl font-bold mb-4">
            الإدارة المالية
          </h2>
          <p className="text-slate-500">قيد التجهيز</p>
        </section>

        <section className="bg-white rounded-xl shadow p-6">
          <h2 className="text-xl font-bold mb-4">
            التقارير
          </h2>
          <p className="text-slate-500">قيد التجهيز</p>
        </section>

      </div>
    </main>
  );
}
