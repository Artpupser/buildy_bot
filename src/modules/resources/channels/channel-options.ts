import { isDeepStrictEqual } from 'node:util';
import { ChannelFlags, GuildFeature } from 'discord.js';
import type { APIGuild, APIGuildForumTag } from 'discord.js';
import type { ChannelRow } from '../../../shared/types/channel-row.js';
import type { ChannelConfig } from '../../configuration/schemas/config.schema.js';
import type { Ledger } from '../../state/state.service.js';
import { emojiFields } from '../emojis/emoji.resource.js';
import {
  boostBitrateLimits, forumChannelTypes, slowmodeChannelTypes, stageBitrateLimit, supportsChannelType,
  threadSlowmodeChannelTypes, voiceChannelTypes, webhookChannelTypes,
} from './channel-types.js';

export function availableBitrate(type: ChannelConfig['type'], guild: Pick<APIGuild, 'features' | 'premium_tier'>) {
  if (type === 'stage') return stageBitrateLimit;
  return guild.features.includes(GuildFeature.VIPRegions)
    ? boostBitrateLimits[3] : boostBitrateLimits[guild.premium_tier] ?? boostBitrateLimits[0];
}

function forumTags(tags: NonNullable<ChannelConfig['post-tags']>, current: ChannelRow | undefined, ledger: Ledger) {
  const claimed = new Set<string>();
  const live = current?.available_tags ?? [];
  const explicitIds = new Set(tags.flatMap((tag) => tag.id ? [tag.id] : []));
  return tags.map((tag) => {
    const existing = live.find((item) => item.id === tag.id) ??
      live.find((item) => item.name === tag.name && !claimed.has(item.id) && !explicitIds.has(item.id));
    if (existing) claimed.add(existing.id);
    return {
      ...(existing && { id: existing.id }),
      name: tag.name, moderated: tag.moderated ?? existing?.moderated ?? false,
      emoji_id: tag.emoji === undefined ? existing?.emoji_id ?? null : null,
      emoji_name: tag.emoji === undefined ? existing?.emoji_name ?? null : null,
      ...emojiFields(tag.emoji, ledger),
    };
  });
}

export function channelOptions(entry: ChannelConfig, current: ChannelRow | undefined, ledger: Ledger, limit: number) {
  const tagFlag = ChannelFlags.RequireTag;
  const flags = current?.flags ?? 0;
  const options = {
    nsfw: entry.nsfw,
    rate_limit_per_user: entry.slowmode,
    bitrate: entry.bitrate !== undefined && entry.bitrate <= limit ? entry.bitrate : undefined,
    user_limit: entry['user-limit'],
    rtc_region: entry['voice-region'],
    video_quality_mode: entry['video-quality'],
    default_auto_archive_duration: entry['auto-archive'],
    default_thread_rate_limit_per_user: entry['thread-slowmode'],
    available_tags: entry['post-tags'] && forumTags(entry['post-tags'], current, ledger),
    default_reaction_emoji: entry['post-reaction'] === null ? null : entry['post-reaction'] === undefined ? undefined : emojiFields(entry['post-reaction'], ledger),
    default_sort_order: entry['post-sort'],
    default_forum_layout: entry['post-layout'],
    flags: entry['require-post-tag'] === undefined ? undefined : entry['require-post-tag'] ? flags | tagFlag : flags & ~tagFlag,
  };
  const existing: Partial<Record<keyof typeof options, unknown>> = {
    ...current,
    nsfw: current?.nsfw ?? false,
    rate_limit_per_user: current?.rate_limit_per_user ?? 0,
    user_limit: current?.user_limit ?? 0,
    rtc_region: current?.rtc_region ?? null,
    video_quality_mode: current?.video_quality_mode ?? 1,
    default_thread_rate_limit_per_user: current?.default_thread_rate_limit_per_user ?? 0,
    available_tags: current?.available_tags ?? [],
    default_reaction_emoji: current?.default_reaction_emoji ?? null,
    default_sort_order: current?.default_sort_order ?? null,
    default_forum_layout: current?.default_forum_layout ?? 0,
    flags,
  };
  const changes = Object.fromEntries((Object.keys(options) as (keyof typeof options)[])
    .filter((key) => options[key] !== undefined && !isDeepStrictEqual(options[key], existing[key]))
    .map((key) => [key, options[key]]));
  return { options, changes };
}

export function exportChannelOptions(row: ChannelRow, type: ChannelConfig['type'],
  emoji: (id?: string | null, name?: string | null) => string | undefined): Partial<ChannelConfig> {
  const forum = supportsChannelType(forumChannelTypes, type);
  const voice = supportsChannelType(voiceChannelTypes, type);
  const tag = ({ id, name, moderated, emoji_id, emoji_name }: APIGuildForumTag) => ({
    id, name, moderated, emoji: emoji(emoji_id, emoji_name),
  });
  const reaction = row.default_reaction_emoji;
  return {
    nsfw: row.nsfw,
    slowmode: supportsChannelType(slowmodeChannelTypes, type) ? row.rate_limit_per_user : undefined,
    bitrate: voice ? row.bitrate : undefined,
    'user-limit': voice ? row.user_limit : undefined,
    'voice-region': voice ? row.rtc_region : undefined,
    'video-quality': voice ? row.video_quality_mode : undefined,
    'auto-archive': supportsChannelType(webhookChannelTypes, type) ? row.default_auto_archive_duration : undefined,
    'thread-slowmode': supportsChannelType(threadSlowmodeChannelTypes, type) ? row.default_thread_rate_limit_per_user : undefined,
    'post-tags': forum ? row.available_tags?.map(tag) : undefined,
    'require-post-tag': forum && row.flags !== undefined ? Boolean(row.flags & ChannelFlags.RequireTag) : undefined,
    'post-reaction': forum && reaction ? emoji(reaction.emoji_id, reaction.emoji_name) : undefined,
    'post-sort': forum ? row.default_sort_order : undefined,
    'post-layout': type === 'forum' ? row.default_forum_layout : undefined,
  };
}
