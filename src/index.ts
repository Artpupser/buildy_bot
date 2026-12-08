import { createBotClient } from './bot/client.js';
import { configureBot } from './bot/dependencies.js';
import { readBotEnvironment } from './env.js';

const environment = readBotEnvironment();
configureBot(environment);
await createBotClient().login(environment.token);
