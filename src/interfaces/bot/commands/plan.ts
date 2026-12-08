import { allowedMentions } from '../presenters/report-error.js';
import type { Subcommand } from '../types.js';
import { withFiles, withRecreate } from './options.js';
import { readFiles } from './read-files.js';

export const planCommand: Subcommand = {
  name: 'plan',
  build: (sub) => withRecreate(withFiles(sub.setName('plan').setDescription('Показать план применения без изменений на сервере'))),
  async execute({ interaction, builder }) {
    const plan = await builder.plan(interaction.guild, readFiles(interaction), interaction.options.getBoolean('recreate') ?? false);
    const stages = plan.stages.map((label, index) => `${index + 1}. ${label}`).join('\n');
    const content = `Этапы применения\n${stages}\nНовые привязки по ID: ${plan.migrations}.`;
    await interaction.editReply({ content, allowedMentions });
  },
};
