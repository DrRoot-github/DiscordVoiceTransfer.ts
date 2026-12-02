import * as Discord from "discord.js";
import {
    VoiceConnection,
    joinVoiceChannel,
    createAudioPlayer,
    createAudioResource,
    AudioPlayer,
    StreamType,
    EndBehaviorType,
    VoiceConnectionStatus,
} from "@discordjs/voice";
import { LangType } from "./JsonType";
import { Readable } from "stream";
import * as AudioMixer from "audio-mixer";
import prism from "prism-media";

const Log4js = require("log4js");
Log4js.configure("log-config.json");
const logger = Log4js.getLogger("system");

// 無音・ダミー波形生成ストリーム
class RealtimeWaveStream extends Readable {
    freq: number = 375;
    amp: number = 1024;
    bitDepth: number = 16;
    channels: number = 2;
    sampleRate: number = 48000;
    buf: Buffer = Buffer.alloc(0);
    base_numSamples: number = 0;
    interval_ms: number = 0;
    samplesGenerated: number = 0;
    next_time: number = 0;

    constructor(amp: number) {
        super({ objectMode: true });
        this.amp = amp;
        this.makeBuf(16384);
        this.reset();
    }

    reset() {
        this.next_time = Date.now() + this.interval_ms;
    }

    makeBuf(base_n: number) {
        const sampleSize = this.bitDepth / 8;
        const blockAlign = sampleSize * this.channels;
        const numSamples = (base_n / blockAlign) | 0;
        this.buf = Buffer.alloc(numSamples * blockAlign);

        this.base_numSamples = numSamples;
        this.interval_ms = (1000 * numSamples) / this.sampleRate;

        const t = (Math.PI * 2 * this.freq) / this.sampleRate;

        for (let i = 0; i < numSamples; i++) {
            for (let channel = 0; channel < this.channels; channel++) {
                const s = this.samplesGenerated + i;
                const val = Math.round(this.amp * Math.sin(t * s));
                const offset = (i * sampleSize * this.channels) + (channel * sampleSize);
                if (this.bitDepth === 16) {
                    this.buf.writeInt16LE(val, offset);
                } else if (this.bitDepth === 8) {
                    this.buf.writeInt8(val, offset);
                } else if (this.bitDepth === 32) {
                    this.buf.writeInt32LE(val, offset);
                }
            }
        }
    }

    _read(_size: number) {
        const buf = this.buf;
        const dif = Math.max(0, this.next_time - Date.now());
        setTimeout(() => {
            this.next_time += this.interval_ms;
            this.push(buf);
        }, dif);
    }
}

export default class LiveStream {
    channels: Discord.VoiceBasedChannel;
    channels2: Discord.VoiceBasedChannel;
    liveMixer: AudioMixer.Mixer | null = null;
    audioMixer: AudioMixer.Mixer | null = null;
    dummyInput1: AudioMixer.Input | null = null;
    conn1: VoiceConnection | null = null;
    conn2: VoiceConnection | null = null;
    player1: AudioPlayer | null = null;
    player2: AudioPlayer | null = null;

    constructor(ch: Discord.VoiceBasedChannel, ch2: Discord.VoiceBasedChannel, _srvLangTxt: LangType) {
        this.channels = ch;
        this.channels2 = ch2;
    }

    reset() {}

    destroy() {
        this.unconnectVoice();
    }

    // ボイスチャンネル接続および音声ストリーミングの開始
    async connectVoice(): Promise<boolean> {
        if (this.dummyInput1 != null) return false;
        if (this.liveMixer != null) return false;
        if (this.audioMixer != null) return false;
        if (this.conn1 != null) return false;
        if (this.conn2 != null) return false;

        try {
            // 送信先 (Bot 2) のボイスチャンネルに接続
            this.conn2 = joinVoiceChannel({
                channelId: this.channels2.id,
                guildId: this.channels2.guild.id,
                adapterCreator: this.channels2.guild.voiceAdapterCreator,
            });

            const mixer = new AudioMixer.Mixer({
                channels: 2,
                bitDepth: 16,
                sampleRate: 48000,
            });
            this.audioMixer = mixer;

            const resource2 = createAudioResource(mixer as unknown as Readable, {
                inputType: StreamType.Raw,
            });
            this.player2 = createAudioPlayer();
            this.player2.play(resource2);
            this.conn2.subscribe(this.player2);

            // 受信元 (Bot 1) のボイスチャンネルに接続
            this.conn1 = joinVoiceChannel({
                channelId: this.channels.id,
                guildId: this.channels.guild.id,
                adapterCreator: this.channels.guild.voiceAdapterCreator,
            });

            this.liveMixer = new AudioMixer.Mixer({
                channels: 2,
                bitDepth: 16,
                sampleRate: 48000,
            });

            const dummyInput1 = new AudioMixer.Input({
                channels: 2,
                bitDepth: 16,
                sampleRate: 48000,
                volume: 100,
            });
            this.dummyInput1 = dummyInput1;
            this.liveMixer.addInput(dummyInput1);

            const dummyStream1 = new RealtimeWaveStream(0);
            dummyStream1.pipe(dummyInput1);

            const resource1 = createAudioResource(this.liveMixer as unknown as Readable, {
                inputType: StreamType.Raw,
            });
            this.player1 = createAudioPlayer();
            this.player1.play(resource1);
            this.conn1.subscribe(this.player1);

            // Bot 1 で受信した音声をデコードして Mixer に流し、Bot 2 で転送再生
            this.conn1.receiver.speaking.on("start", (userId) => {
                if (this.audioMixer == null) return;

                const opusStream = this.conn1!.receiver.subscribe(userId, {
                    end: {
                        behavior: EndBehaviorType.AfterSilence,
                        duration: 100,
                    },
                });

                const decoder = new prism.opus.Decoder({
                    frameSize: 960,
                    channels: 2,
                    rate: 48000,
                });

                const standaloneInput = new AudioMixer.Input({
                    channels: 2,
                    bitDepth: 16,
                    sampleRate: 48000,
                    volume: 80,
                });

                this.audioMixer.addInput(standaloneInput);
                const pipeline = opusStream.pipe(decoder).pipe(standaloneInput);

                opusStream.on("end", () => {
                    if (this.audioMixer != null) {
                        try {
                            this.audioMixer.removeInput(standaloneInput);
                            standaloneInput.destroy();
                            decoder.destroy();
                            opusStream.destroy();
                            pipeline.destroy();
                        } catch (err) {
                            logger.error("Error cleaning up audio stream: ", err);
                        }
                    }
                });
            });

            logger.info("Voice channels joined successfully.");
            return true;
        } catch (e) {
            logger.error("Error connecting voice: ", e);
            console.trace();
            this.unconnectVoice();
            return false;
        }
    }

    // ボイスチャンネルからの切断およびリソース解放
    unconnectVoice() {
        if (this.dummyInput1 != null) {
            this.dummyInput1.end();
            this.dummyInput1.destroy();
            this.dummyInput1 = null;
        }
        if (this.audioMixer != null) {
            this.audioMixer.destroy();
            this.audioMixer = null;
        }
        if (this.liveMixer != null) {
            this.liveMixer.destroy();
            this.liveMixer = null;
        }
        if (this.player1 != null) {
            this.player1.stop();
            this.player1 = null;
        }
        if (this.player2 != null) {
            this.player2.stop();
            this.player2 = null;
        }
        if (this.conn1 != null) {
            this.conn1.destroy();
            this.conn1 = null;
        }
        if (this.conn2 != null) {
            this.conn2.destroy();
            this.conn2 = null;
        }
    }
}
