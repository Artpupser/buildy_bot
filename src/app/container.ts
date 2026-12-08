import 'reflect-metadata';
import { container } from 'tsyringe';
import { Builder } from '../modules/builder/builder.service.js';
import type { BotEnvironment } from './env.js';

export const botDependencies = container.createChildContainer();
export const commandGuild = Symbol('Discord command guild');

export function configureBot(environment: BotEnvironment) {
  botDependencies.registerInstance(Builder, new Builder(environment.dataDirectory));
  botDependencies.registerInstance<{ guildId?: string }>(commandGuild, { guildId: environment.guildId });
}
