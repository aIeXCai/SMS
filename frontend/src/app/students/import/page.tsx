"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, FileSpreadsheet } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { canWriteStudents } from "@/lib/permissions";
import WorkbookImport from "@/components/WorkbookImport";
import PageHeader from "@/components/ui/PageHeader";

export default function StudentImportPage() {
  const { user } = useAuth();
  const router = useRouter();
  const canStudentWrite = canWriteStudents(user);

  useEffect(() => {
    if (user && !canStudentWrite) {
      router.push("/students");
    }
  }, [user, canStudentWrite, router]);

  if (!user) {
    return (
      <div className="ui-page">
        <h2>请先登录</h2>
        <p>您需要登录后才能访问此页面。</p>
      </div>
    );
  }

  if (!canStudentWrite) {
    return (
      <div className="ui-page">
        <h2>无权限访问</h2>
        <p>当前角色仅可查看学生信息，不能进行导入操作。</p>
      </div>
    );
  }

  return (
    <div className="ui-page">
      <PageHeader title="批量导入学生" icon={FileSpreadsheet}
        actions={[{ label: "返回列表", href: "/students", icon: ArrowLeft }]} />
      <WorkbookImport kind="students" embedded onClose={() => router.push("/students")} onSuccess={() => {}} />
    </div>
  );
}
