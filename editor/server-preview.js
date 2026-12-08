import { element } from './form-controls.js';
import { addIcon } from './icons.js';
import { assetPreview, postMediaPreview, renderDiscordPreview, webhookAvatar } from './discord-preview.js';
import { previewRows, previewTree } from './preview-tree.js';
import { groupedRows } from './reorder.js';

const isImage = (value) => typeof value === 'string' && /^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value);

export function renderServerPreview(config, roleResolver, state) {
  const view = element('div', 'server-preview');
  if (isImage(config.guild?.banner)) {
    const banner = element('img', 'server-preview-banner');
    banner.src = config.guild.banner;
    banner.alt = 'Баннер сервера';
    view.append(banner);
  }
  const profile = element('header', 'server-preview-profile');
  const icon = config.guild?.icon;
  if (isImage(icon)) {
    const avatar = element('img', 'server-preview-avatar');
    avatar.src = icon;
    avatar.alt = '';
    profile.append(avatar);
  }
  const identity = element('div');
  identity.append(element('h3', '', config.guild?.name || 'Сервер Discord'));
  if (config.guild?.description) identity.append(element('p', '', config.guild.description));
  profile.append(identity);
  view.append(profile);

  const channels = config.channels ?? {};
  const rows = previewRows(channels, { channels: true, roleResolver });
  if (!rows.some((row) => row.key === state.selected)) {
    state.selected = rows.find((row) => Object.keys(channels[row.key]?.static ?? {}).length)?.key
      ?? rows.find((row) => !row.category)?.key ?? rows[0]?.key;
  }
  const layout = element('div', 'server-preview-layout');
  const sidebar = element('aside', 'server-preview-sidebar');
  const detail = element('section', 'server-preview-channel');
  sidebar.append(element('h4', '', 'Каналы и категории'));
  const tree = previewTree(rows, {
    selected: state.selected, collapsed: state.collapsed, tree: true,
    label: 'Каналы в полном предпросмотре', empty: 'Каналов пока нет',
    onSelect(key) {
      state.selected = key;
      for (const item of tree.querySelectorAll('[data-preview-key]')) {
        if (item.dataset.previewKey === key) item.setAttribute('aria-current', 'true');
        else item.removeAttribute('aria-current');
      }
      showChannel();
    },
  });
  sidebar.append(tree);
  layout.append(sidebar, detail, renderRoles(config, roleResolver));
  view.append(layout);
  showChannel();
  return view;

  function showChannel() {
    const row = rows.find((item) => item.key === state.selected);
    const channel = row && channels[row.key];
    detail.replaceChildren();
    if (!channel) {
      detail.append(element('p', 'field-hint', 'Добавьте канал, чтобы увидеть его содержимое.'));
      return;
    }
    detail.append(addIcon(element('h4', 'server-preview-channel-title', row.label), row.icon));
    if (typeof channel.topic === 'string' && channel.topic.trim()) {
      const topic = element('div', 'server-preview-topic');
      renderDiscordPreview(topic, channel.topic, [], config.emojis);
      detail.append(topic);
    }
    if (row.category) {
      const children = groupedRows(rows).get(row.key);
      detail.append(element('p', 'field-hint', children.length ? 'Выберите канал в этой категории.' : 'В категории пока нет каналов.'));
      return;
    }
    const posts = Object.values(channel.static ?? {}).filter((post) => post && typeof post === 'object');
    if (!posts.length) detail.append(element('p', 'field-hint', 'В конфигурации для этого канала нет публикаций.'));
    const library = config['static-media'];
    for (const post of posts) {
      const card = element('article', 'discord-message server-preview-post');
      const header = element('div', 'discord-message-header');
      header.append(webhookAvatar(config.webhooks?.[post.webhook]?.avatar, addIcon(element('span', 'discord-avatar'), 'server')),
        element('span', '', config.webhooks?.[post.webhook]?.name ?? 'Публикации'));
      const output = element('div', 'discord-output');
      renderDiscordPreview(output, typeof post.content?.text === 'string' ? post.content.text : '', postMediaPreview(post, library), config.emojis, post['image-placement']);
      if (post.content?.markdown) {
        if (!output.querySelector('.discord-media')) output.replaceChildren();
        output.prepend(element('p', 'field-hint', `Markdown-вложение: ${post.content.markdown}`));
      }
      card.append(header, output);
      detail.append(card);
    }
    const libraryChannel = config['system-channels']?.['static-media'];
    if (libraryChannel === state.selected || (typeof libraryChannel === 'string' && libraryChannel === '@' + channel.tag)) {
      const attachments = Object.values(library ?? {}).map(assetPreview).filter(Boolean);
      if (attachments.length) {
        const media = element('div');
        renderDiscordPreview(media, '', attachments);
        detail.append(element('h4', '', 'Медиатека'), media);
      }
    }
  }
}

function renderRoles(config, roleResolver) {
  const section = element('aside', 'server-preview-sidebar');
  const rows = previewRows(config.roles ?? {}, { channels: false, roleResolver });
  section.append(element('h4', '', 'Роли'));
  const list = element('ul', 'server-preview-roles');
  for (const row of groupedRows(rows, true).get(null)) {
    const item = element('li', '', row.label);
    if (row.color) item.style.color = row.color;
    list.append(item);
  }
  section.append(rows.length ? list : element('p', 'field-hint', 'Ролей пока нет.'));
  return section;
}
