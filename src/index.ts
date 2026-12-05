import {
  AttachmentBuilder, Client, DiscordAPIError, Events, GatewayIntentBits, InteractionContextType,
  MessageFlags, PermissionFlagsBits, SlashCommandBuilder,
} from 'discord.js';
import type { Attachment, ChatInputCommandInteraction, GuildMember, SlashCommandSubcommandBuilder } from 'discord.js';
import { Builder } from './builder.js';
import { fileLimit } from './config.js';
import { discordDownload } from './files.js';

const token = process.env.DISCORD_TOKEN?.trim();
if (!token) throw new Error('Задайте DISCORD_TOKEN в .env.');
const guildId = process.env.DISCORD_GUILD_ID?.trim();
if (guildId && !/^\d{17,20}$/.test(guildId)) throw new Error('DISCORD_GUILD_ID должен быть ID сервера.');
const memberIntent = process.env.DISCORD_MEMBER_INTENT === 'true';
const builder = new Builder(process.env.BUILDER_DATA_DIR ?? './data', memberIntent);
const intents = [GatewayIntentBits.Guilds];
if (memberIntent) intents.push(GatewayIntentBits.GuildMembers);
const client = new Client({ intents });
const markdownOptions = ['md1', 'md2', 'md3', 'md4', 'md5'];

function withFiles(command: SlashCommandSubcommandBuilder) {
  command.addAttachmentOption((option) => option.setName('yaml').setDescription('Конфигурация .yml или .yaml до 8 МБ').setRequired(true));
  for (const name of markdownOptions) {
    command.addAttachmentOption((option) => option.setName(name).setDescription('Файл .md, указанный в YAML по имени'));
  }
  return command;
}

function withRecreate(command: SlashCommandSubcommandBuilder) {
  return command.addBooleanOption((option) => option.setName('recreate').setDescription('Разрешить удалить старые каналы с сообщениями при пересоздании'));
}

const slash = new SlashCommandBuilder()
  .setName('builder').setDescription('Управление конфигурацией сервера')
  .setContexts(InteractionContextType.Guild)
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addSubcommand((command) => withRecreate(withFiles(command.setName('apply').setDescription('Применить YAML к серверу'))))
  .addSubcommand((command) => withFiles(command.setName('validate').setDescription('Проверить YAML и ссылки на файлы')))
  .addSubcommand((command) => withRecreate(command.setName('restore').setDescription('Повторно применить сохранённый YAML и восстановить контент')))
  .addSubcommand((command) => command.setName('export').setDescription('Получить конфигурацию сервера в YAML')
    .addBooleanOption((option) => option.setName('saved').setDescription('Вернуть сохранённый YAML вместо текущего состояния Discord'))
    .addBooleanOption((option) => option.setName('media').setDescription('Включить файлы и изображения в экспорт текущего состояния')));

async function readFiles(interaction: ChatInputCommandInteraction) {
  const attachment = interaction.options.getAttachment('yaml', true);
  if (!/\.ya?ml$/i.test(attachment.name)) throw new Error('Укажите файл .yml или .yaml.');
  const markdownFiles = markdownOptions.map((option) => interaction.options.getAttachment(option))
    .filter((file): file is Attachment => file !== null);
  const attachments = [attachment, ...markdownFiles];
  if (new Set(markdownFiles.map((item) => item.name)).size !== markdownFiles.length) {
    throw new Error('Имена прикреплённых Markdown-файлов должны различаться.');
  }
  if (markdownFiles.some((item) => !/\.md$/i.test(item.name))) throw new Error('Markdown-вложения должны иметь расширение .md.');
  if (attachments.reduce((size, item) => size + item.size, 0) > fileLimit) {
    throw new Error('Суммарный размер YAML и Markdown не должен превышать 8 МБ.');
  }
  const bytes = await Promise.all(attachments.map((item) => discordDownload(item.url, item.size)));
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const source = decoder.decode(bytes[0]);
  const markdown = new Map(markdownFiles.map((item, index) => [item.name, decoder.decode(bytes[index + 1])]));
  return { source, markdown };
}

function reportError(error: unknown) {
  if (error instanceof DiscordAPIError) return `Discord отклонил запрос (${error.code}): ${error.message}`;
  if (error instanceof Error) return error.message;
  return 'Неизвестная ошибка.';
}

const allowedMentions = { parse: [] as never[] };
async function handleCommand(interaction: ChatInputCommandInteraction) {
  if (interaction.commandName !== 'builder') return;
  if (!interaction.inCachedGuild() || !interaction.memberPermissions.has(PermissionFlagsBits.Administrator)) {
    await interaction.reply({ content: 'Команда доступна администратору сервера.', flags: MessageFlags.Ephemeral });
    return;
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const command = interaction.options.getSubcommand();
  try {
    switch (command) {
      case 'validate':
      case 'apply': {
        const { source, markdown } = await readFiles(interaction);
        const config = builder.validate(source, markdown);
        if (command === 'validate') {
          await interaction.editReply('YAML и ссылки на файлы прошли проверку.');
          break;
        }
        const removed = await builder.apply(interaction.guild, config, interaction.options.getBoolean('recreate') ?? false);
        await interaction.editReply(removed ? `Конфигурация применена. Пересоздано каналов: ${removed}.` : 'Конфигурация применена.');
        break;
      }
      case 'restore': {
        await builder.restore(interaction.guild, interaction.options.getBoolean('recreate') ?? false);
        await interaction.editReply('Сохранённая конфигурация применена повторно.');
        break;
      }
      case 'export': {
        const saved = interaction.options.getBoolean('saved') ?? false;
        const media = interaction.options.getBoolean('media') ?? true;
        const buffer = await builder.export(interaction.guild, saved, media);
        await interaction.editReply({ files: [new AttachmentBuilder(buffer, { name: `builder-${interaction.guildId}.yml` })] });
        break;
      }
    }
  } catch (error) {
    const partial = ['apply', 'restore'].includes(command) ? '\nЕсли Discord успел применить часть изменений, повторите /builder restore.' : '';
    await interaction.editReply({ content: reportError(error).slice(0, 1700) + partial, allowedMentions });
  }
}

client.once(Events.ClientReady, async (ready) => {
  try {
    const definition = slash.toJSON();
    if (guildId) {
      const { contexts: _contexts, integration_types: _types, ...guildDefinition } = definition;
      await (await ready.guilds.fetch(guildId)).commands.create(guildDefinition);
    } else {
      await ready.application.commands.create(definition);
    }
    console.info(`Builder подключён как ${ready.user.tag}.`);
  } catch (error) {
    console.error('Регистрация slash-команд завершилась ошибкой.', reportError(error));
    process.exitCode = 1;
    await client.destroy();
  }
});
client.on(Events.InteractionCreate, (interaction) => {
  if (interaction.isChatInputCommand()) void handleCommand(interaction).catch((error: unknown) => console.error(reportError(error)));
});
client.on(Events.Error, (error) => console.error(error.name, error.message));
if (memberIntent) {
  const assign = (member: GuildMember) => void builder.autoAssign(member).catch((error: unknown) => console.error(reportError(error)));
  client.on(Events.GuildMemberAdd, assign);
  client.on(Events.GuildMemberUpdate, (before, after) => {
    if (before.pending && !after.pending) assign(after);
  });
}
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void client.destroy());
}

await client.login(token);
