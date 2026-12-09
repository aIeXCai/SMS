"use client";

import { useEffect, useState } from "react";
import { useRouter, useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Save, UserRoundPen } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { canWriteStudents } from "@/lib/permissions";
import StudentFormFields from "../../components/StudentFormFields";

type StudentDetail = {
  student_id: string;
  name: string;
  gender: string;
  date_of_birth: string;
  status: string;
  id_card_number: string;
  student_enrollment_number: string;
  home_address: string;
  guardian_name: string;
  guardian_contact_phone: string;
  entry_date: string;
  graduation_date: string;
  cohort?: string;
  current_class?: { grade_level: string; class_name: string; cohort?: string };
};

type StatsData = {
  status_choices: string[];
  grade_level_choices: string[];
  cohort_choices: string[];
  class_name_choices: string[];
};

export default function StudentEditPage() {
  const { user, token, loading } = useAuth();
  const router = useRouter();
  const canStudentWrite = canWriteStudents(user);
  const params = useParams();
  const studentId = params.id as string;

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

  const [isInitializing, setIsInitializing] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  useEffect(() => {
    if (!token || !studentId) return;
    const initData = async () => {
      setIsInitializing(true);
      setErrorMsg("");
      try {
        const statsData = await api.get<StatsData>('/students/stats/');
        setStatsChoices({
          status_choices: statsData.status_choices || ['在读', '转学', '休学', '复学', '毕业'],
          grade_level_choices: statsData.grade_level_choices || [],
          cohort_choices: statsData.cohort_choices || [],
          class_name_choices: statsData.class_name_choices || [],
        });

        const data = await api.get<StudentDetail>(`/students/${studentId}/`);
        const cohortStr = data.cohort || data.current_class?.cohort || "";
        let section = "";
        let cohortYear = "";
        if (cohortStr) {
          if (cohortStr.startsWith("初中")) { section = "初中"; cohortYear = cohortStr.replace("初中", "").replace("级", ""); }
          else if (cohortStr.startsWith("高中")) { section = "高中"; cohortYear = cohortStr.replace("高中", "").replace("级", ""); }
        }
        setFormData({
          student_id: data.student_id || "",
          name: data.name || "",
          gender: data.gender || "",
          date_of_birth: data.date_of_birth || "",
          status: data.status || "在读",
          id_card_number: data.id_card_number || "",
          student_enrollment_number: data.student_enrollment_number || "",
          home_address: data.home_address || "",
          guardian_name: data.guardian_name || "",
          guardian_contact_phone: data.guardian_contact_phone || "",
          entry_date: data.entry_date || "",
          graduation_date: data.graduation_date || "",
          section,
          cohort_year: cohortYear,
          cohort: cohortStr,
          grade_level: data.current_class?.grade_level || "",
          class_name: data.current_class?.class_name || "",
        });
      } catch (err: unknown) {
        console.error(err);
        setErrorMsg("网络异常或服务器错误，或该学生可能不存在。");
      } finally {
        setIsInitializing(false);
      }
    };
    initData();
  }, [token, studentId]);

  useEffect(() => {
    if (!loading && user && !canStudentWrite) {
      router.replace("/students");
    }
  }, [loading, user, canStudentWrite, router]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => {
      const newData = { ...prev, [name]: value };
      if (name === 'section' || name === 'cohort_year') {
        const section = name === 'section' ? value : prev.section;
        const cohortYr = name === 'cohort_year' ? value : prev.cohort_year;
        if (section && cohortYr) { newData.cohort = `${section}${cohortYr}级`; }
      }
      return newData;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !studentId) return;
    setIsSubmitting(true);
    setErrorMsg("");
    setSuccessMsg("");
    setFieldErrors({});

    try {
      const payload = { ...formData } as Record<string, unknown>;
      ['date_of_birth', 'entry_date', 'graduation_date'].forEach(f => { if (!payload[f]) payload[f] = null; });
      ['id_card_number', 'student_enrollment_number'].forEach(f => { if (!payload[f]) payload[f] = null; });

      if (payload.grade_level && payload.class_name) {
        payload.current_class = { cohort: payload.cohort, grade_level: payload.grade_level, class_name: payload.class_name };
      }
      delete payload.section;
      delete payload.cohort_year;
      delete payload.class_name;

      await api.put(`/students/${studentId}/`, payload);
      setSuccessMsg("学生信息更新成功！");
      setTimeout(() => { router.push("/students"); }, 1500);
    } catch (err: unknown) {
      console.error(err);
      if (err && typeof err === 'object' && 'fieldErrors' in err) {
        setFieldErrors((err as { fieldErrors: Record<string, string[]> }).fieldErrors);
      }
      const msg = err instanceof Error ? err.message : "网络异常或服务器错误";
      setErrorMsg(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading || isInitializing) return <div className="text-center py-5">加载中...</div>;
  if (!user) { router.push("/login"); return null; }
  if (!canStudentWrite) return null;

  return (
    <div className="ui-page">
      <PageHeader
        title="编辑学生信息"
        icon={UserRoundPen}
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
                <h2 className="ui-panel__title"><UserRoundPen size={16} aria-hidden="true" />学生信息</h2>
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
                      {isSubmitting ? "保存中..." : "保存修改"}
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
