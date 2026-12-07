import { Builder } from './builder.js';
import { createBotClient } from './bot/client.js';
import { registerCommands } from './bot/register.js';
import { routeInteractions } from './bot/router.js';
import { readBotEnvironment } from './env.js';

const { token, guildId, dataDirectory } = readBotEnvironment();
const builder = new Builder(dataDirectory);
const client = createBotClient();

registerCommands(client, guildId);
routeInteractions(client, builder);
await client.login(token);
