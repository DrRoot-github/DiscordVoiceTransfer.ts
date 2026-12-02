import * as fs from "fs";
import * as dotenv from "dotenv";
import { isValid, JsonRuntimeType, validate } from "ts-json-validator";
import { LangTypeFormat, LangType, ServerSettingsFormat, ServerSettingsType } from "./JsonType";

dotenv.config();

const JSON5 = require("json5");
const Log4js = require("log4js");
Log4js.configure("log-config.json");
const logger = Log4js.getLogger("system");

// アプリケーション設定の型定義
export interface BotConfig {
    tokenEar: string;
    tokenMouth: string;
    systemLang: string;
    autoVoiceLink: boolean;
}

// 環境変数からの設定読み込み
export function loadBotConfig(): BotConfig {
    const tokenEar = process.env.DISCORD_EAR_TOKEN || process.env.DISCORD_VOICE_TRANSFER_BOT_TOKEN_1;
    const tokenMouth = process.env.DISCORD_MOUTH_TOKEN || process.env.DISCORD_VOICE_TRANSFER_BOT_TOKEN_2;

    if (!tokenEar) {
        throw new Error("Missing DISCORD_EAR_TOKEN environment variable.");
    }
    if (!tokenMouth) {
        throw new Error("Missing DISCORD_MOUTH_TOKEN environment variable.");
    }

    return {
        tokenEar,
        tokenMouth,
        systemLang: process.env.SYSTEM_LANG || "ja",
        autoVoiceLink: process.env.AUTO_VOICE_LINK !== "false",
    };
}

// デフォルトの日本語言語設定フォールバック
export function getDefaultSysLangTxt(): LangType {
    return {
        sys: {
            cmd_connect_voice: ["connect", "接続"],
            cmd_disconnect_voice: ["disconnect", "切断"],
            Connect_Voice: "耳Botと口Botを接続しました！",
            Connect_Voice_Err: "ボイスチャンネルの接続に失敗しました",
            Unconnect_Voice_Err: "ボイスチャンネルに接続してからコマンドを実行してください",
            Disconnect_Voice: "ボイスチャンネルから切断しました",
        },
    };
}

// 環境変数および設定文字列の展開
export function get_env(str: string): string {
    let res = "";
    if (str.startsWith("$")) {
        const envKey = str.substring(1);
        if (!(envKey in process.env)) throw new Error("Env " + envKey + " doesn't exist!");
        const e = process.env[envKey];
        if (e == null) throw new Error("Env " + envKey + " doesn't exist!");
        res = e;
    } else {
        res = str;
    }
    return res;
}

// 言語設定ファイルの読み込みと検証
export function loadAndSetSysLangTxt(path: string): LangType | null {
    const data = fs.readFileSync(path, "utf-8");
    const json5 = JSON5.parse(data);
    try {
        const ret = validate(LangTypeFormat, json5);
        return ret ?? null;
    } catch (e) {
        logger.error(e);
        return null;
    }
}

// JSONランタイム型の詳細検証とエラー出力
export function isValidJsonRuntimeType(runtimeType: JsonRuntimeType, obj: any): boolean {
    switch (runtimeType) {
        case "null":
            if (obj === null) return true;
            break;
        case "boolean":
        case "number":
        case "string":
            if (typeof obj === runtimeType) return true;
            break;
        default:
            switch (runtimeType.base) {
                case "literal":
                    if (obj === runtimeType.value) return true;
                    break;
                case "optional":
                    if (obj === undefined) return true;
                    if (isValid(runtimeType.element, obj)) return true;
                    break;
                case "union":
                    if (runtimeType.elements.some((t) => isValid(t, obj))) return true;
                    break;
                case "array":
                    if (obj instanceof Array && obj.every((e) => isValid(runtimeType.element, e))) return true;
                    break;
                case "tuple":
                    const res =
                        obj instanceof Array &&
                        runtimeType.elements.length === obj.length &&
                        runtimeType.elements.every((typ, i) => isValid(typ, obj[i]));
                    if (res) return true;
                    break;
                case "object":
                    if (obj === null || typeof obj !== "object") {
                    } else if (
                        Object.entries(runtimeType.keyValues).every(([key, typ]) => isValidJsonRuntimeType(typ, obj[key]))
                    ) {
                        return true;
                    }
                    break;
            }
    }
    logger.error("runtimeType :", runtimeType);
    logger.error("obj type    :", typeof obj);
    logger.error("obj         :", obj);
    throw new Error("Json Type parse error!!");
}

// サーバ設定ファイルの読み込みとマージ
export function loadAndSetServerSetting(default_path: string, server_setting_files?: any): ServerSettingsType {
    const files: string[] = [default_path];
    if (server_setting_files instanceof Array) {
        for (const f of server_setting_files) {
            if (typeof f !== "string") continue;
            files.push(f);
        }
    }
    let resTmp: any = {};
    for (const path of files) {
        const rawFile = fs.readFileSync(path, "utf-8");
        const jsonObj = JSON5.parse(rawFile);
        Object.assign(resTmp, jsonObj);
        resTmp = validate(ServerSettingsFormat, resTmp);
        if (resTmp == null) {
            isValidJsonRuntimeType(ServerSettingsFormat.runtimeType, resTmp);
            throw new Error("ServerSetting is Wrong! File : " + path);
        }
    }
    const res = validate(ServerSettingsFormat, resTmp);
    if (res == null) throw new Error("ServerSetting is Wrong!");
    res.token1 = get_env(res.token1);
    res.token2 = get_env(res.token2);
    res.environment_heroku = get_env(res.environment_heroku);
    res.http.addr = get_env(res.http.addr);
    res.http.ip = get_env(res.http.ip);
    if (res.environment_heroku === "true") {
        res.http.http_port = get_env("$PORT");
    } else {
        res.http.http_port = get_env(res.http.http_port);
    }
    return res;
}
