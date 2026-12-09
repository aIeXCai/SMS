import { Lightbulb } from "lucide-react";

export default function HelpAlert() {
  return (
    <div className="ui-note" role="alert">
      <Lightbulb size={16} strokeWidth={2.2} className="mt-0.5 shrink-0" aria-hidden />
      <div>
        <strong>操作提示：</strong>输入分数后点击保存，留空表示删除该科目成绩。
      </div>
    </div>
  );
}
