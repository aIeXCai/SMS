"use client";

import type { ChangeEvent, ReactNode } from "react";

interface Props {
  formData: Record<string, string>;
  fieldErrors: Record<string, string[]>;
  statsChoices: {
    status_choices: string[];
    grade_level_choices: string[];
    cohort_choices: string[];
    class_name_choices: string[];
  };
  onChange: (event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => void;
}

export default function StudentFormFields({ formData, fieldErrors, statsChoices, onChange }: Props) {
  const cohortYears = Array.from(new Set(statsChoices.cohort_choices.flatMap((cohort) => {
    const parts = /^(初中|高中)?(\d{4})级?$/.exec(cohort);
    return parts && (!formData.section || !parts[1] || parts[1] === formData.section) ? [parts[2]] : [];
  }))).sort();
  function control(id: string, className: string, required = false) {
    return {
      id, name: id, value: formData[id] ?? "", onChange, required,
      className: `${className} min-w-0${fieldErrors[id]?.length ? " !border-red-600" : ""}`,
      "aria-invalid": fieldErrors[id]?.length ? true : undefined,
      "aria-describedby": fieldErrors[id]?.length ? `${id}-error` : undefined,
    };
  }

  function field(id: string, label: string, element: ReactNode, required = false, wide = false) {
    const errors = fieldErrors[id];
    return (
      <div className={`ui-field${wide ? " sm:col-span-2" : ""}`}>
        <label className={`ui-label m-0 leading-5${required ? " after:ml-1 after:text-red-600 after:content-['*']" : ""}`} htmlFor={id}>
          {label}
        </label>
        {element}
        {!!errors?.length && <ul id={`${id}-error`} className="m-0 list-none p-0 text-sm text-red-700">
          {errors.map((message, index) => <li key={index}>{message}</li>)}
        </ul>}
      </div>
    );
  }

  function input(id: string, label: string, type = "text", required = false) {
    return field(id, label, <input type={type} {...control(id, "ui-input", required)} />, required);
  }

  function select(id: string, label: string, choices: readonly string[], placeholder?: string, required = false) {
    return field(id, label, (
      <select {...control(id, "ui-select", required)}>
        {placeholder && <option value="">{placeholder}</option>}
        {id === "grade_level" && formData[id] && !choices.includes(formData[id]) &&
          <option value={formData[id]}>{formData[id]}（原记录）</option>}
        {choices.map((choice) => <option key={choice} value={choice}>{choice}</option>)}
      </select>
    ), required);
  }

  return (
    <div className="grid min-w-0 grid-cols-1 items-start gap-x-5 gap-y-4 sm:grid-cols-2">
      {input("student_id", "学号", "text", true)}
      {input("name", "姓名", "text", true)}
      {select("gender", "性别", ["男", "女"], "未填写")}
      {input("date_of_birth", "出生日期", "date")}
      {select("status", "在校状态", statsChoices.status_choices)}
      {input("id_card_number", "身份证号码")}
      {input("student_enrollment_number", "学籍号")}
      {input("guardian_name", "监护人姓名")}
      {input("guardian_contact_phone", "监护人联系电话")}
      {input("entry_date", "入学日期", "date")}
      {input("graduation_date", "毕业日期", "date")}
      {field("home_address", "家庭地址", <textarea rows={2} {...control("home_address", "ui-input !h-auto resize-y py-2")} />, false, true)}
      {select("section", "学段", ["初中", "高中"], "请选择学段", true)}
      {field("cohort_year", "入学年份", (
        <select {...control("cohort_year", "ui-select", true)}>
          <option value="">请选择入学年份</option>
          {formData.cohort_year && !cohortYears.includes(formData.cohort_year) &&
            <option value={formData.cohort_year}>{formData.cohort_year}级（原记录）</option>}
          {cohortYears.map((year) => (
            <option key={year} value={year}>{year}级</option>
          ))}
        </select>
      ), true)}
      {select("grade_level", "当前年级", statsChoices.grade_level_choices, "请选择年级", true)}
      {select("class_name", "班级名称", statsChoices.class_name_choices, "请选择班级", true)}
    </div>
  );
}
