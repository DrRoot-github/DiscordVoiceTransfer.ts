import * as Discord from "discord.js";
import * as fs from "fs";
import { LangType, ServerSettingsType } from "./JsonType";
import GuildState from "./GuildState";
import { isThisCommand } from "./Utils";
import {
    loadBotConfig,
    loadAndSetSysLangTxt,
    getDefaultSysLangTxt,
} from "./config";

const Log4js = require("log4js");
Log4js.configure("log-config.json");
const logger = Log4js.getLogger("system");

// チャンネルへの安全なテキスト送信
function sendChannelMessage(channel: Discord.Channel, content: string) {
    if ("send" in channel && typeof (channel as any).send === "function") {
        (channel as any).send(content).catch((e: any) => logger.error("Failed to send message: ", e));
    }
}

// メインエントリポイント
export async function main() {
    const config = loadBotConfig();
    const langPath = "./lang/" + config.systemLang + ".json5";
    const sysLangTxt: LangType = fs.existsSync(langPath)
        ? loadAndSetSysLangTxt(langPath) ?? getDefaultSysLangTxt()
        : getDefaultSysLangTxt();

    // 擬似ServerSettings (GuildStateの後方互換用)
    const serverSetting: ServerSettingsType = {
        system_lang: config.systemLang,
        token1: config.tokenEar,
        token2: config.tokenMouth,
        auto_voice_link: config.autoVoiceLink,
        environment_heroku: "false",
        http: { addr: "127.0.0.1", ip: "127.0.0.1", http_port: "0" },
    };

    // Discordクライアントの初期化 (Gateway Intents)
    const clientOptions: Discord.ClientOptions = {
        intents: [
            Discord.GatewayIntentBits.Guilds,
            Discord.GatewayIntentBits.GuildMessages,
            Discord.GatewayIntentBits.MessageContent,
            Discord.GatewayIntentBits.GuildVoiceStates,
        ],
    };

    const earClient = new Discord.Client(clientOptions);
    const mouthClient = new Discord.Client(clientOptions);
    const clients = [earClient, mouthClient];
    const Guilds: { [guildId: string]: GuildState | null } = {};

    earClient.on("ready", () => {
        logger.info("耳Bot Login: ", earClient.user ? earClient.user.username : "");
    });
    mouthClient.on("ready", () => {
        logger.info("口Bot Login: ", mouthClient.user ? mouthClient.user.username : "");
    });

    // メッセージ受信ハンドラ
    async function on_message(isEar: boolean, message: Discord.Message) {
        if (!earClient.user || !mouthClient.user) return;
        if (message.author.id === earClient.user.id || message.author.id === mouthClient.user.id) return;

        // 疎通確認コマンド
        if (message.content.startsWith("^ping-ear") || message.content.startsWith("^ping1")) {
            if (isEar) sendChannelMessage(message.channel, "pong ear! (耳Bot正常)");
            return;
        }
        if (message.content.startsWith("^ping-mouth") || message.content.startsWith("^ping2")) {
            if (!isEar) sendChannelMessage(message.channel, "pong mouth! (口Bot正常)");
            return;
        }
        if (message.content.startsWith("^ping")) {
            sendChannelMessage(message.channel, "pong! (転送Bot稼働中)");
            return;
        }

        // コマンドは耳Bot側でのみ処理
        if (!isEar) return;
        if (!message.guild) return;

        const guildId = message.guild.id;

        // メンションまたはロール指定の確認
        let roleCheck = false;
        for (const [, role] of message.mentions.roles) {
            if (role != null) {
                roleCheck = roleCheck || role.name === earClient.user.username;
            }
        }
        const isMentioned = message.mentions.users.has(earClient.user.id) || roleCheck;

        if (isMentioned) {
            const guildEar = message.guild;
            const memberEar = await guildEar.members.fetch(message.author.id);

            if (memberEar.voice.channel == null && isThisCommand(message.content, sysLangTxt.sys.cmd_disconnect_voice) < 0) {
                sendChannelMessage(message.channel, sysLangTxt.sys.Unconnect_Voice_Err);
                return;
            }

            if (Guilds[guildId] != null) {
                await Guilds[guildId]!.command(message);
                return;
            }

            const guildMouth = mouthClient.guilds.cache.get(guildId);
            if (guildMouth != null) {
                const memberMouth = await guildMouth.members.fetch(message.author.id);
                const cmemberEar = await guildEar.members.fetch(earClient.user.id);
                const cmemberMouth = await guildMouth.members.fetch(mouthClient.user.id);
                const voiceChannelEar = memberEar.voice.channel;
                const voiceChannelMouth = memberMouth.voice.channel;
                const textChannel = message.channel;

                if (voiceChannelEar != null && voiceChannelMouth != null && textChannel.isTextBased()) {
                    Guilds[guildId] = new GuildState(
                        clients,
                        cmemberEar,
                        cmemberMouth,
                        Guilds,
                        guildEar,
                        guildMouth,
                        textChannel,
                        voiceChannelEar,
                        voiceChannelMouth,
                        sysLangTxt,
                        serverSetting
                    );
                    await Guilds[guildId]!.command(message);
                } else {
                    sendChannelMessage(message.channel, sysLangTxt.sys.Connect_Voice_Err);
                }
            }
        }
    }

    // 定期的なアイドル状態ギルドのクリーンアップ
    function release_guilds() {
        setInterval(() => {
            for (const key in Guilds) {
                if (Guilds[key] != null) {
                    const result = Guilds[key]!.checkIdle();
                    if (result === 1) Guilds[key] = null;
                }
            }
        }, 1000 * 10);
    }

    earClient.on("messageCreate", async (message) => await on_message(true, message));
    mouthClient.on("messageCreate", async (message) => await on_message(false, message));
    earClient.on("ready", async () => release_guilds());

    await earClient.login(config.tokenEar);
    await mouthClient.login(config.tokenMouth);
}

// 直接スクリプトとして実行された場合に起動
if (require.main === module) {
    main().catch((e) => {
        logger.error("Failed to start application: ", e);
        process.exit(1);
    });
}
