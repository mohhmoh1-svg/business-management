"use client";

import { useState, useEffect } from "react";
import { supabase } from "../../lib/supabase";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [centralLogin, setCentralLogin] = useState(false);

  useEffect(() => {
    const url = new URL(window.location.href);
    setCentralLogin(
      (process.env.NODE_ENV === "development" && url.origin === "http://localhost:3004") ||
      (process.env.NODE_ENV === "production" && url.origin === "https://business-management-livid.vercel.app")
    );
    const status = url.searchParams.get("logout");

    if (status === "global-completed") {
      setMessage("تم تسجيل الخروج.");
    }

    if (status === "global-incomplete") {
      setMessage(
        "تعذر تأكيد تسجيل الخروج العام. قد تبقى جلسات أخرى نشطة."
      );
    }

    if (status) {
      url.searchParams.delete("logout");

      window.history.replaceState(
        window.history.state,
        "",
        url.pathname + url.search + url.hash
      );
    }
  }, []);

  async function login(e: React.FormEvent) {
    e.preventDefault();

    setLoading(true);
    setMessage("");

    try {
      const { data, error } =
        await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

      if (error || !data.user) {
        setMessage(
          "تعذر تسجيل الدخول. تحقق من بياناتك."
        );
        return;
      }

      const {
        data: access,
        error: accessError,
      } = await supabase.rpc(
        "get_my_business_authorization"
      );

      if (
        accessError ||
        !access?.success ||
        access.user_id !== data.user.id ||
        access.business_access !== true
      ) {
        await supabase.auth.signOut({
          scope: "local",
        });

        setMessage(
          "غير مصرح لك بالدخول إلى إدارة الأنشطة التجارية."
        );

        return;
      }

      window.location.replace("/dashboard");

    } catch {
      await supabase.auth
        .signOut({ scope: "local" })
        .catch(() => {});

      setMessage(
        "تعذر التحقق من صلاحية الدخول."
      );

    } finally {
      setLoading(false);
    }
  }

  return (
    <main
      dir="rtl"
      className="min-h-screen flex items-center justify-center bg-slate-100 p-4"
    >
      <form
        onSubmit={login}
        className="w-full max-w-md rounded-2xl bg-white p-8 shadow-lg text-slate-900"
      >
        <h1 className="text-2xl font-bold text-center mb-2">
          إدارة الأنشطة التجارية
        </h1>

        <p className="text-center text-slate-500 mb-8">
          تسجيل الدخول
        </p>

        <label className="block mb-2">
          البريد الإلكتروني
        </label>

        <input
          type="email"
          dir="ltr"
          autoComplete="username"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full border rounded-lg p-3 mb-4"
        />

        <label className="block mb-2">
          كلمة المرور
        </label>

        <input
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="w-full border rounded-lg p-3 mb-6"
        />

        <button
          type="submit"
          disabled={loading}
          className="w-full bg-blue-700 text-white rounded-lg p-3 font-bold disabled:opacity-50" data-management-button-tone="success"
        >
          {loading
            ? "جارٍ تسجيل الدخول..."
            : "تسجيل الدخول"}
        </button>

        {centralLogin && (
          <a
            href="/auth/start"
            className="mt-4 block w-full rounded-lg bg-green-700 p-3 text-center font-bold text-white"
          >
            الدخول عبر الإدارة المركزية
          </a>
        )}

        {message && (
          <p
            role="status"
            className="mt-4 text-center text-red-600"
          >
            {message}
          </p>
        )}
      </form>
    </main>
  );
}