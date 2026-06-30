import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { resolveApiBaseUrl, resolveKeycloakConfig } from "./config";

const SRC_DIR = join(process.cwd(), "src");
const CONFIG_FILE = join(SRC_DIR, "config.ts");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const fullPath = join(dir, entry);
    if (statSync(fullPath).isDirectory()) {
      return walk(fullPath);
    }
    return [fullPath];
  });
}

describe("Frontend API base URL consistency", () => {
  it("prefers configured VITE_API_URL and falls back to localhost only when missing", () => {
    expect(
      resolveApiBaseUrl({ VITE_API_URL: "http://backend:3000" } as ImportMetaEnv)
    ).toBe("http://backend:3000");
    expect(resolveApiBaseUrl({} as ImportMetaEnv)).toBe("http://localhost:3000");
  });

  it("uses the professor Keycloak realm by default and allows env overrides", () => {
    expect(resolveKeycloakConfig({} as ImportMetaEnv)).toEqual({
      url: "http://192.168.64.139:8080",
      realm: "isep-01",
      clientId: "frontend",
    });
    expect(
      resolveKeycloakConfig({
        VITE_KEYCLOAK_URL: "http://keycloak:8080",
        VITE_KEYCLOAK_REALM: "local",
        VITE_KEYCLOAK_CLIENT_ID: "ludo-ui",
      } as ImportMetaEnv)
    ).toEqual({
      url: "http://keycloak:8080",
      realm: "local",
      clientId: "ludo-ui",
    });
  });

  it("does not hardcode localhost API URL outside config.ts", () => {
    const sourceFiles = walk(SRC_DIR).filter((filePath) => {
      const extension = extname(filePath);
      return (
        (extension === ".ts" || extension === ".tsx") &&
        !filePath.endsWith(".test.ts") &&
        !filePath.endsWith(".test.tsx") &&
        filePath !== CONFIG_FILE
      );
    });

    for (const filePath of sourceFiles) {
      const content = readFileSync(filePath, "utf8");
      expect(content).not.toMatch(/https?:\/\/localhost:3000/);
    }
  });

  it("uses API_BASE_URL for runtime fetch calls", () => {
    const sourceFiles = walk(SRC_DIR).filter((filePath) => {
      const extension = extname(filePath);
      return (
        extension === ".tsx" &&
        !filePath.endsWith(".test.tsx") &&
        !filePath.endsWith("RulesPage.tsx")
      );
    });

    for (const filePath of sourceFiles) {
      const content = readFileSync(filePath, "utf8");
      if (content.includes("fetch(")) {
        expect(content).toContain("API_BASE_URL");
      }
    }
  });
});
