// Recorridos de La Mesa en el navegador: npm run test:web.
// La API arranca en el perfil Demo, sin clave de OpenAI y sin el servicio
// local, así que los tests no salen a internet aunque el .env tenga claves.
import { defineConfig, devices } from '@playwright/test';

const port = 4199;

export default defineConfig({
  testDir: 'e2e',
  timeout: 30_000,
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: 'off',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run start --workspace api',
    url: `http://127.0.0.1:${port}/ai/status`,
    env: {
      PORT: String(port),
      PROFILE: 'demo',
      OPENAI_API_KEY: '',
      GEMINI_API_KEY: '',
      // Un puerto cerrado: el servicio local nunca responde.
      AI_SERVICE_URL: 'http://127.0.0.1:9',
    },
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
