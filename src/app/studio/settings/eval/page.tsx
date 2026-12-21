import { ArrowLeft } from 'lucide-react';
import { ModelEvalPanel } from '@/components/studio/model-eval-panel';
import { WorkbenchHeader } from '@/components/studio/workbench';
import { ButtonLink } from '@/components/ui/button-link';

export default function ModelEvalPage() {
  return (
    <div>
      <WorkbenchHeader
        index="08"
        title="模型评测"
        description="用固定的中文任务跑一轮本地基线，记录首 token、速度与自动检查结果；完整输出保留给人工判断。"
        actions={
          <ButtonLink href="/studio/settings" variant="outline" size="sm">
            <ArrowLeft size={13} strokeWidth={1.7} />
            返回设置
          </ButtonLink>
        }
      />
      <div className="mx-auto max-w-6xl">
        <ModelEvalPanel />
      </div>
    </div>
  );
}
