import { ApplyProgress, migrationStage } from '../../../core/types/apply-progress.js';
import type { ApplyStage } from '../../../core/types/apply-progress.js';
import { allowedMentions, reportError } from './report-error.js';
import type { CommandContext } from '../types.js';

const statusText = {
  done: '✅ Выполнено',
  skipped: '⚠️ Пропущено',
  manual: 'ℹ️ Настроить вручную',
  failed: '❌ Ошибка',
  pending: '⏭️ Не запущено',
  running: '⏳ Выполняется',
} as const;

export async function replyWithApplyReport(
  interaction: CommandContext['interaction'],
  success: string,
  run: (progress: ApplyProgress) => Promise<{ removed: number }>,
) {
  let lastUpdate = 0;
  const progress = new ApplyProgress(async (stages) => {
    const now = Date.now();
    if (now - lastUpdate < 1500) return;
    lastUpdate = now;
    const current = stages.find((stage) => stage.status === 'running');
    const done = stages.filter((stage) => stage.status === 'done').length;
    await interaction.editReply({
      content: `⏳ ${current?.label ?? 'Обработка YAML'}\nЗавершено этапов: ${done} из ${stages.length}.`, allowedMentions,
    }).catch(() => undefined);
  });
  let heading = success;
  let details = '';
  try {
    const { removed } = await run(progress);
    if (progress.stages.some((stage) => stage.status === 'skipped')) heading = 'Конфигурация применена с пропусками.';
    if (removed) details = `\nПересоздано каналов: ${removed}.`;
  } catch (error) {
    heading = 'Применение остановлено.';
    const resume = progress.stages.some(({ label, status }) => label === migrationStage && status === 'done')
      ? '\nПосле устранения причины повторите /builder restore.' : '';
    details = '\n\n' + reportError(error).slice(0, 800) + resume;
  }
  const lines = progress.stages.map(formatStage);
  await interaction.editReply({
    content: [heading, ...lines].join('\n').slice(0, 2000 - details.length) + details,
    allowedMentions,
  });
}

function formatStage({ label, status, detail }: ApplyStage) {
  return `${statusText[status]} · ${label}${detail ? ` — ${detail}` : ''}`;
}
