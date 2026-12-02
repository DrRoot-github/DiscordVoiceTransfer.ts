import { describe, it, expect } from "vitest";
import { isThisCommand } from "../src/Utils";

// コマンド判定関数の単体テスト
describe("isThisCommand", () => {
    const connectCommands = ["connect", "join"];
    const disconnectCommands = ["disconnect", "leave"];

    it("should match command following mention or prefix", () => {
        expect(isThisCommand("@bot connect", connectCommands)).toBe(0);
        expect(isThisCommand("!bot join voice", connectCommands)).toBe(1);
    });

    it("should return -1 when command is not in the list", () => {
        expect(isThisCommand("@bot unknown", connectCommands)).toBe(-1);
        expect(isThisCommand("@bot disconnect", connectCommands)).toBe(-1);
    });

    it("should return -1 when input has no whitespace", () => {
        expect(isThisCommand("connect", connectCommands)).toBe(-1);
    });

    it("should match disconnect command list", () => {
        expect(isThisCommand("<@123456> disconnect", disconnectCommands)).toBe(0);
        expect(isThisCommand("<@123456> leave", disconnectCommands)).toBe(1);
    });
});
