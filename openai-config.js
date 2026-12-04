import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

export function openAIConfig() {
  let local = {};
  try {
    local = parseEnv(readFileSync(new URL('./.env',import.meta.url),'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  return {
    key:(process.env.OPENAI_API_KEY ?? local.OPENAI_API_KEY)?.trim(),
    oralModel:process.env.OPENAI_MODEL || local.OPENAI_MODEL || 'gpt-4.1-mini',
    liveModel:process.env.OPENAI_REALTIME_MODEL || local.OPENAI_REALTIME_MODEL || 'gpt-realtime-2.1-mini'
  };
}
