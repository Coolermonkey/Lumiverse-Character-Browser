import { resolve, join } from 'node:path';
import { homedir } from 'node:os';
export const env = { dataDir: resolve(process.env.CARD_PULLS_DATA_DIR || join(process.env.LOCALAPPDATA || join(homedir(), '.local', 'share'), 'CardPullsHelper')) };
