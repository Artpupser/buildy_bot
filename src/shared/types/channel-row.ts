import type {
  APIGuildForumDefaultReactionEmoji, APIGuildForumTag, SortOrderType, ForumLayoutType,
  ThreadAutoArchiveDuration, VideoQualityMode,
} from 'discord.js';

export interface Overwrite {
  id: string;
  type: 0 | 1;
  allow: string;
  deny: string;
}

export interface ChannelRow {
  id: string;
  name: string;
  type: number;
  position: number;
  parent_id?: string | null;
  topic?: string | null;
  nsfw?: boolean;
  rate_limit_per_user?: number;
  bitrate?: number;
  user_limit?: number;
  rtc_region?: string | null;
  video_quality_mode?: VideoQualityMode;
  default_auto_archive_duration?: ThreadAutoArchiveDuration;
  default_thread_rate_limit_per_user?: number;
  available_tags?: APIGuildForumTag[];
  default_reaction_emoji?: APIGuildForumDefaultReactionEmoji | null;
  default_sort_order?: SortOrderType | null;
  default_forum_layout?: ForumLayoutType;
  flags?: number;
  permission_overwrites?: Overwrite[];
}
