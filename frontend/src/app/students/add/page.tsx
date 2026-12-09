"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Save, UserPlus } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { canWriteStudents } from "@/lib/permissions";
import StudentFormFields from "../components/StudentFormFields";

type StatsData = {
  status_choices: string[];
  grade_level_choices: string[];
  cohort_choices: string[];
  class_name_choices: string[];
};

export default function StudentAddPage() {
  const { user, token, loading } = useAuth();
  const router = useRouter();
  const canStudentWrite = canWriteStudents(user);

  const [statsChoices, setStatsChoices] = useState({
    status_choices: ['在读', '转学', '休学', '复学', '毕业'],
    grade_level_choices: [] as string[],
    cohort_choices: [] as string[],
    class_name_choices: [] as string[]
  });

  const [formData, setFormData] = useState<Record<string, string>>({
    student_id: "",
    name: "",
    gender: "",
    date_of_birth: "",
    status: "在读",
    id_card_number: "",
    student_enrollment_number: "",
    home_address: "",
    guardian_name: "",
    guardian_contact_phone: "",
    entry_date: "",
    graduation_date: "",
    section: "",
    cohort_year: "",
    cohort: "",
    grade_level: "",
    class_name: "",
  });

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  useEffect(() => {
    if (!token) return;
    const fetchStats = async () => {
      try {
        const data = await api.get<StatsData>('/students/stats/');
        setStatsChoices({
          status_choices: data.status_choices || ['在读', '转学', '休学', '复学', '毕业'],
          grade_level_choices: data.grade_level_choices || [],
          cohort_choices: data.cohort_choices || [],
          class_name_choices: data.class_name_choices || [],
        });
      } catch (err) {
        console.error("无法获取配置选项", err);
      }
    };
    fetchStats();
  }, [token]);

  useEffect(() => {
    if (!loading && user && !canStudentWrite) {
      router.replace("/students");
    }
  }, [loading, user, canStudentWrite, router]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData(prev => {
      const newData = { ...prev, [name]: value };
      if (name === 'section' || name === 'cohort_year') {
        const section = name === 'section' ? value : prev.section;
        const cohortYear = name === 'cohort_year' ? value : prev.cohort_year;
        if (section && cohortYear) {
          newData.cohort = `${section}${cohortYear}级`;
        }
      }
      return newData;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setIsSubmitting(true);
    setErrorMsg("");
    setSuccessMsg("");
    setFieldErrors({});

    try {
      const payload = { ...formData } as Record<string, unknown>;
      const dateFields = ['date_of_birth', 'entry_date', 'graduation_date'];
      dateFields.forEach(f => { if (!payload[f]) payload[f] = null; });
      const uniqueFields = ['id_card_number', 'student_enrollment_number'];
      uniqueFields.forEach(f => { if (!payload[f]) payload[f] = null; });

      if (payload.grade_level && payload.class_name && payload.cohort) {
        payload.current_class = {
          cohort: payload.cohort,
          grade_level: payload.grade_level,
          class_name: payload.class_name
        };
      }
      delete payload.section;
      delete payload.cohort_year;
      delete payload.class_name;

      await api.post('/students/', payload);
      setSuccessMsg("学生添加成功！");
      setTimeout(() => { router.push("/students"); }, 1500);
    } catch (err: unknown) {
      console.error(err);
      const msg = err instanceof Error ? err.message : "网络异常或服务器错误";
      setErrorMsg(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) return <div className="text-center py-5">加载中...</div>;
  if (!user) { router.push("/login"); return null; }
  if (!canStudentWrite) return null;

  return (
    <div className="ui-page">
      <PageHeader
        title="新增学生"
        icon={UserPlus}
        actions={[{ label: "返回列表", href: "/students", icon: ArrowLeft }]}
      />

      <div className="ui-page-form">
        {successMsg && (
          <div className="bg-green-50 border border-green-200 text-green-800 p-4 rounded mb-3" role="alert">
            <i className="fas fa-info-circle mr-2"></i>{successMsg}
            <button type="button" className="float-right bg-transparent border-none text-current opacity-50 hover:opacity-100 cursor-pointer text-lg leading-none" onClick={() => setSuccessMsg("")}>&times;</button>
          </div>
        )}
        {errorMsg && (
          <div className="bg-red-50 border border-red-200 text-red-800 p-4 rounded mb-3" role="alert">
            <i className="fas fa-info-circle mr-2"></i>{errorMsg}
            <button type="button" className="float-right bg-transparent border-none text-current opacity-50 hover:opacity-100 cursor-pointer text-lg leading-none" onClick={() => setErrorMsg("")}>&times;</button>
          </div>
        )}

        <div className="w-full">
          <div className="w-full min-w-0">
            <section className="ui-panel">
              <div className="ui-panel__head">
                <h2 className="ui-panel__title"><UserPlus size={16} aria-hidden="true" />学生信息</h2>
              </div>
              <div className="ui-panel__body">
                <form onSubmit={handleSubmit}>
                  <StudentFormFields
                    formData={formData}
                    fieldErrors={fieldErrors}
                    statsChoices={statsChoices}
                    onChange={handleChange}
                  />

                  <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-gray-200 pt-4">
                    <Link href="/students" className="ui-btn ui-btn--ghost">取消</Link>
                    <button type="submit" className="ui-btn ui-btn--primary min-w-28" disabled={isSubmitting}>
                      <Save size={16} aria-hidden="true" />
                      {isSubmitting ? "保存中..." : "保存记录"}
                    </button>
                  </div>
                </form>
              </div>
            </section>
          </div>
        </div>
      </div>

    </div>
  );
}
