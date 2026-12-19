import { readOAuthSession } from "../../lib/oauth-session";
import { createClient } from "../../lib/supabase-server";
import { redirect } from "next/navigation";
import { logout } from "../actions";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const oauthSession = await readOAuthSession();

  let user;
  let access;
  let error = null;

  if (oauthSession) {
    user = oauthSession.user;
    access = oauthSession.access;
  } else {
    const supabase = await createClient();
    const auth = await supabase.auth.getUser();

    if (auth.error || !auth.data.user) {
      redirect("/login");
    }

    user = auth.data.user;
    const result = await supabase.rpc("get_my_business_authorization");
    access = result.data;
    error = result.error;
  }

  if (
    error ||
    !access?.success ||
    access.user_id !== user.id ||
    access.business_access !== true
  ) {
    return (
      <main dir="rtl" className="p-10 text-center">
        <h1 className="text-2xl font-bold text-red-600">
          غير مصرح لك بالدخول إلى إدارة الأنشطة التجارية
        </h1>

        <form action={logout} className="mt-6">
          <button className="bg-red-700 text-white rounded-lg px-5 py-3" data-management-button-tone="neutral">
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
            لوحة إدارة الأنشطة التجارية
          </h1>

          <p className="text-green-700 font-bold">
            {access.general_manager
              ? "الصلاحية: المدير العام"
              : "مستخدم مصرح له"}
          </p>
        </div>

        <a
          href="https://management-portal-zeta.vercel.app/auth/start"
          className="rounded-lg bg-blue-700 px-4 py-3 text-white hover:bg-blue-600"
        >
          العودة إلى الإدارة المركزية
        </a>

        <form action={logout}>
          <button className="bg-red-700 text-white rounded-lg px-5 py-3" data-management-button-tone="neutral">
            تسجيل الخروج
          </button>
        </form>
      </header>

      {access.general_manager === true ? (
        <div className="grid gap-6 md:grid-cols-3">
          {[
            { name: "إدارة المحلات", description: "البرادة والخباز والعمال وتصاريح العمل", anchor: "#shops" },
            { name: "الإدارة المالية", description: "المستحقات الشهرية والمقبوضات وسداد الفواتير والرواتب", anchor: "" },
            { name: "التقارير", description: "ملخص المستحق والمستلم والمدفوع والمتبقي", anchor: "#summary" },
          ].map(section => (
            <a key={section.name} href={oauthSession ? "/dashboard/financial" + section.anchor : "/login"}
               className="block rounded-xl bg-white p-6 shadow transition hover:bg-blue-50">
              <h2 className="mb-4 text-xl font-bold text-blue-800">{section.name}</h2>
              <p className="text-slate-600">{section.description}</p>
              <p className="mt-5 text-sm font-semibold text-blue-700">{oauthSession ? "فتح القسم" : "الدخول الموحد مطلوب"}</p>
            </a>
          ))}
        </div>
      ) : (
        <section className="rounded-xl bg-white p-6 shadow">
          <p>الإدارة المالية متاحة للمدير العام عبر الدخول المركزي.</p>
        </section>
      )}
    </main>
  );
}
