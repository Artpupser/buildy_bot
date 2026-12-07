import { builderCommand } from './builder/index.js';

export const commands = new Map([builderCommand].map((command) => [command.definition.name, command]));
