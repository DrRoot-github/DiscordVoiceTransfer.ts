import { describe, it, expect } from "vitest";
import * as AudioMixer from "audio-mixer";
import prism from "prism-media";

// オーディオミキサーおよびOpusデコーダーの動作テスト
describe("Audio processing components", () => {
    it("should instantiate AudioMixer and accept input", () => {
        const mixer = new AudioMixer.Mixer({
            channels: 2,
            bitDepth: 16,
            sampleRate: 48000,
        });
        expect(mixer).toBeDefined();

        const input = new AudioMixer.Input({
            channels: 2,
            bitDepth: 16,
            sampleRate: 48000,
            volume: 80,
        });
        expect(input).toBeDefined();

        mixer.addInput(input);
        mixer.removeInput(input);
        input.destroy();
        mixer.destroy();
    });

    it("should instantiate prism-media Opus decoder", () => {
        const decoder = new prism.opus.Decoder({
            frameSize: 960,
            channels: 2,
            rate: 48000,
        });
        expect(decoder).toBeDefined();
        decoder.destroy();
    });
});
