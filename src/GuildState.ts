import * as Discord from "discord.js";
import LiveStream from "./LiveStream";
import { isThisCommand } from "./Utils";
import { LangType, ServerSettingsType } from "./JsonType";

const Log4js = require("log4js");
Log4js.configure("log-config.json");
const logger = Log4js.getLogger("system");

export default class GuildState {
    clients: Discord.Client[];
    cmember: Discord.GuildMember;
    cmember2: Discord.GuildMember;
    guild: Discord.Guild;
    guild2: Discord.Guild;
    srvSetting: ServerSettingsType;
    langTxt: LangType;
    upperGames: { [key: string]: GuildState | null };
    textChannel: Discord.TextBasedChannel;
    channels: Discord.VoiceBasedChannel;
    channels2: Discord.VoiceBasedChannel;
    streams: LiveStream;
    prevDate: Date;

    constructor(
        clients: Discord.Client[],
        cmember: Discord.GuildMember,
        cmember2: Discord.GuildMember,
        upperGames: { [key: string]: GuildState | null },
        guild: Discord.Guild,
        guild2: Discord.Guild,
        tch: Discord.TextBasedChannel,
        ch: Discord.VoiceBasedChannel,
        ch2: Discord.VoiceBasedChannel,
        srvLangTxt: LangType,
        srvSetting: ServerSettingsType
    ) {
        this.clients = clients;
        this.cmember = cmember;
        this.cmember2 = cmember2;
        this.upperGames = upperGames;
        this.guild = guild;
        this.guild2 = guild2;
        this.loadLang(srvLangTxt);
        this.langTxt = srvLangTxt;
        this.srvSetting = srvSetting;
        this.textChannel = tch;
        this.channels = ch;
        this.channels2 = ch2;
        this.prevDate = new Date();
        this.streams = new LiveStream(ch, ch2, srvLangTxt);
    }

    loadLang(srvLangTxt: LangType) {
        this.langTxt = srvLangTxt;
    }

    destroy() {
        this.streams.destroy();
    }

    sendMessage(content: string) {
        if ("send" in this.textChannel && typeof this.textChannel.send === "function") {
            this.textChannel.send(content).catch((e) => logger.error("Failed to send message: ", e));
        }
    }

    err() {
        logger.error("An error has occurred.");
        console.trace();
        this.sendMessage("An error has occurred...");
    }

    // ボイスチャンネル接続指示のハンドリング
    async voiceChannelsLink() {
        const ret = await this.streams.connectVoice();
        if (ret) {
            this.sendMessage(this.langTxt.sys.Connect_Voice);
        } else {
            this.sendMessage(this.langTxt.sys.Connect_Voice_Err);
        }
    }

    // ボイスチャンネル切断指示のハンドリング
    voiceChannelsUnlink() {
        this.streams.unconnectVoice();
        this.sendMessage(this.langTxt.sys.Disconnect_Voice);
        this.destroy();
    }

    // アイドル状態の検知とタイムアウト切断
    checkIdle(): number {
        let memberCount = 0;

        const vch1 = this.cmember.voice.channel;
        if (vch1 != null) {
            memberCount += vch1.members.size;
        } else {
            this.voiceChannelsUnlink();
            return 1;
        }

        const vch2 = this.cmember2.voice.channel;
        if (vch2 != null) {
            if (vch1.id !== vch2.id) {
                memberCount += vch2.members.size;
            }
        } else {
            this.voiceChannelsUnlink();
            return 1;
        }

        if (memberCount > 2) {
            this.prevDate = new Date();
        } else {
            if (new Date().getTime() - this.prevDate.getTime() > 1000 * 20) {
                this.voiceChannelsUnlink();
                return 1;
            }
        }
        return 0;
    }

    // チャットコマンドの処理
    async command(message: Discord.Message) {
        if (isThisCommand(message.content, this.langTxt.sys.cmd_connect_voice) >= 0) {
            await this.voiceChannelsLink();
            return;
        }
        if (isThisCommand(message.content, this.langTxt.sys.cmd_disconnect_voice) >= 0) {
            this.voiceChannelsUnlink();
            return;
        }
    }
}
