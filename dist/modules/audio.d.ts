export interface SoundOptions {
    volume?: number;
    loop?: boolean;
    rate?: number;
}
export interface Sound {
    readonly source: AudioBufferSourceNode;
    readonly gain: GainNode;
    stop(): void;
}
export declare class AudioEngine {
    volume: number;
    private ctx;
    private master;
    private buffers;
    /** Call from a click or key event to unlock audio on browsers that need it. */
    resume(): void;
    /** Play a short generated tone. Good for pickups and UI sounds with no asset files. */
    tone(freq?: number, duration?: number, type?: OscillatorType, volume?: number, slideTo?: number): void;
    /** Load and decode a sound file. The result is cached per URL. */
    load(url: string): Promise<AudioBuffer>;
    /** Play a decoded sound buffer. */
    play(buffer: AudioBuffer, opts?: SoundOptions): Sound;
    /** Load (once) and play a sound file by URL. */
    playUrl(url: string, opts?: SoundOptions): Promise<Sound>;
    close(): void;
    private ensure;
}
export declare function createAudio(): AudioEngine;
