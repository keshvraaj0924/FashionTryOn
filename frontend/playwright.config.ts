import { defineConfig } from "@playwright/test";
export default defineConfig({
  use: {
    baseURL: "http://127.0.0.1:3100",
    launchOptions: {
      args: [
        "--use-fake-device-for-media-stream",
        "--use-fake-ui-for-media-stream",
      ],
    },
  },
  webServer: [
    {
      command:
        (process.platform === "win32"
          ? ".venv\\Scripts\\python.exe"
          : "python") + " -m uvicorn main:app --no-access-log",
      cwd: "../backend",
      port: 8000,
      env: { ADMIN_TOKEN: "test-local-only", STUDIO_DB: ":memory:" },
    },
    { command: "npm start -- -p 3100 -H 127.0.0.1", port: 3100 },
  ],
});

