import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { get_env, loadAndSetSysLangTxt, loadBotConfig } from "../src/config";
import * as path from "path";

// 環境変数取得および設定ファイル読み込みの単体テスト
describe("config and env", () => {
    const originalEnv = process.env;

    beforeEach(() => {
        process.env = { ...originalEnv };
    });

    afterEach(() => {
        process.env = originalEnv;
    });

    it("should load bot config from environment variables", () => {
        process.env.DISCORD_EAR_TOKEN = "ear_token_abc";
        process.env.DISCORD_MOUTH_TOKEN = "mouth_token_xyz";
        const config = loadBotConfig();
        expect(config.tokenEar).toBe("ear_token_abc");
        expect(config.tokenMouth).toBe("mouth_token_xyz");
        expect(config.systemLang).toBe("ja");
    });

    it("should throw error when tokens are missing", () => {
        delete process.env.DISCORD_EAR_TOKEN;
        delete process.env.DISCORD_MOUTH_TOKEN;
        delete process.env.DISCORD_VOICE_TRANSFER_BOT_TOKEN_1;
        delete process.env.DISCORD_VOICE_TRANSFER_BOT_TOKEN_2;
        expect(() => loadBotConfig()).toThrow("Missing DISCORD_EAR_TOKEN");
    });

    it("should resolve environment variable starting with $", () => {
        process.env.TEST_TOKEN = "secret_token_123";
        expect(get_env("$TEST_TOKEN")).toBe("secret_token_123");
    });

    it("should return literal string when string does not start with $", () => {
        expect(get_env("literal_value")).toBe("literal_value");
    });

    it("should throw error if environment variable is not defined", () => {
        delete process.env.UNDEFINED_VAR;
        expect(() => get_env("$UNDEFINED_VAR")).toThrow("Env UNDEFINED_VAR doesn't exist!");
    });

    it("should correctly load and parse Japanese language file", () => {
        const langPath = path.resolve(__dirname, "../lang/ja.json5");
        const lang = loadAndSetSysLangTxt(langPath);
        expect(lang).not.toBeNull();
        expect(lang?.sys.cmd_connect_voice).toContain("connect");
        expect(lang?.sys.cmd_disconnect_voice).toContain("disconnect");
        expect(lang?.sys.Connect_Voice).toBe("聞き耳BOTを接続しました！");
    });
});
