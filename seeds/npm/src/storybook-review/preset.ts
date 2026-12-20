import type { InlineConfig, Plugin } from "vite";
import { createMiddleware } from "./server.ts";
import { endpoint } from "./protocol.ts";
import { fileURLToPath } from "node:url";
import { reviewDirectory } from "./inbox.ts";

type Options = { configDir: string; configType: "DEVELOPMENT" | "PRODUCTION" };

export const previewAnnotations = (entries: string[] | undefined, { configType }: Options) =>
  configType === "DEVELOPMENT"
    ? [...(entries ?? []), fileURLToPath(new URL("preview.js", import.meta.url))]
    : (entries ?? []);

export const viteFinal = (config: InlineConfig, { configDir, configType }: Options): InlineConfig => {
  if (configType !== "DEVELOPMENT") {
    return config;
  }
  const review: Plugin = {
    apply: "serve",
    configureServer(server) {
      const directory = reviewDirectory(configDir);
      server.middlewares.use(endpoint, createMiddleware(directory));
    },
    name: "bonsai-storybook-review",
  };
  return { ...config, plugins: [...(config.plugins ?? []), review] };
};
