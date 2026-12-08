import { CHAPTER_LEN, CHAPTERS, type ChapterId } from "./timeline";

/**
 * The score, synthesized live so it can follow the scroll: a chord under each chapter,
 * wind for speed, a swell and an impact at every chapter boundary, and the sounds of the
 * things you meet (keys, keystrokes, chimes, motors, captures, a shutter).
 */
const CHORDS: Record<ChapterId, number[]> = {
    music: [48, 55, 59, 62, 64, 67],
    code: [45, 52, 55, 59, 60, 64],
    school: [41, 48, 52, 57, 59, 64],
    club: [43, 50, 55, 57, 59, 64],
    robot: [38, 50, 53, 57, 60, 64],
    billion: [40, 52, 55, 59, 62, 66],
    ctf: [33, 40, 45, 48, 52, 55],
    home: [48, 55, 60, 64, 67, 72],
};
/** How open the pad's filter is per chapter: dark for the CTF, bright for home. */
const BRIGHTNESS: Record<ChapterId, number> = { music: 0.6, code: 0.35, school: 0.5, club: 0.6, robot: 0.45, billion: 0.55, ctf: 0.15, home: 0.9 };
const PENTATONIC = [72, 74, 76, 79, 81, 84, 86];
const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);
const STORE = "flight-sound";

export interface SoundFrame {
    d: number;
    p: number;
    speed: number;
    lift: number;
    open: number;
    stretch: number;
    motor: number;
}

export function createSound() {
    let ctx: AudioContext | null = null;
    let on = false;
    let lastChapter = -1;
    // Everything below is built on first enable.
    let master!: GainNode;
    let verb!: ConvolverNode;
    let windGain!: GainNode;
    let windFilter!: BiquadFilterNode;
    let padGain!: GainNode;
    let padFilter!: BiquadFilterNode;
    let pad!: OscillatorNode[];
    let swellGain!: GainNode;
    let swellFilter!: BiquadFilterNode;
    let motorGain!: GainNode;
    let motorOsc!: OscillatorNode;
    let motorFilter!: BiquadFilterNode;

    const impulse = (seconds: number, decay: number) => {
        const rate = ctx!.sampleRate;
        const buf = ctx!.createBuffer(2, rate * seconds, rate);
        for (let ch = 0; ch < 2; ch++) {
            const d = buf.getChannelData(ch);
            for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, decay);
        }
        return buf;
    };
    const noise = () => {
        const buf = ctx!.createBuffer(1, ctx!.sampleRate * 2, ctx!.sampleRate);
        const d = buf.getChannelData(0);
        let b = 0;
        for (let i = 0; i < d.length; i++) {
            b = 0.97 * b + 0.03 * (Math.random() * 2 - 1);
            d[i] = b * 6;
        }
        const src = ctx!.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        return src;
    };
    const send = (node: AudioNode, wet = true) => {
        node.connect(master);
        if (wet) node.connect(verb);
    };

    function build() {
        ctx = new AudioContext();
        master = ctx.createGain();
        master.gain.value = 0;
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -16;
        comp.ratio.value = 3;
        comp.attack.value = 0.01;
        master.connect(comp).connect(ctx.destination);
        verb = ctx.createConvolver();
        verb.buffer = impulse(5, 2.4);
        const wet = ctx.createGain();
        wet.gain.value = 0.5;
        verb.connect(wet).connect(comp);

        const wind = noise();
        windFilter = ctx.createBiquadFilter();
        windFilter.type = "bandpass";
        windFilter.Q.value = 0.6;
        windGain = ctx.createGain();
        windGain.gain.value = 0;
        wind.connect(windFilter).connect(windGain).connect(master);
        wind.start();

        padFilter = ctx.createBiquadFilter();
        padFilter.type = "lowpass";
        padFilter.Q.value = 0.7;
        padGain = ctx.createGain();
        padGain.gain.value = 0;
        padFilter.connect(padGain);
        send(padGain);
        // Each voice is a detuned pair, retuned together when the chapter changes.
        pad = CHORDS.music.flatMap((m, i) =>
            [-6, 6].map((detune) => {
                const o = ctx!.createOscillator();
                o.type = i < 2 ? "triangle" : "sawtooth";
                o.frequency.value = hz(m);
                o.detune.value = detune;
                const g = ctx!.createGain();
                g.gain.value = i < 2 ? 0.07 : 0.03;
                o.connect(g).connect(padFilter);
                o.start();
                return o;
            }),
        );

        const swell = noise();
        swellFilter = ctx.createBiquadFilter();
        swellFilter.type = "bandpass";
        swellFilter.Q.value = 4;
        swellGain = ctx.createGain();
        swellGain.gain.value = 0;
        swell.connect(swellFilter).connect(swellGain);
        send(swellGain);
        swell.start();

        motorOsc = ctx.createOscillator();
        motorOsc.type = "sawtooth";
        motorFilter = ctx.createBiquadFilter();
        motorFilter.type = "bandpass";
        motorFilter.Q.value = 3;
        motorGain = ctx.createGain();
        motorGain.gain.value = 0;
        motorOsc.connect(motorFilter).connect(motorGain);
        send(motorGain, false);
        motorOsc.start();
    }

    /** A struck string: a few slightly sharp partials, each dying faster than the one below. */
    function pluck(midi: number, velocity: number, decay = 2.8) {
        if (!ctx || !on) return;
        const now = ctx.currentTime;
        const f = hz(midi);
        const out = ctx.createGain();
        out.gain.setValueAtTime(0, now);
        out.gain.linearRampToValueAtTime(0.2 * velocity, now + 0.004);
        out.gain.exponentialRampToValueAtTime(0.0008, now + decay);
        const tone = ctx.createBiquadFilter();
        tone.type = "lowpass";
        tone.frequency.setValueAtTime(Math.min(9000, f * 9), now);
        tone.frequency.exponentialRampToValueAtTime(Math.max(300, f * 2), now + 1.2);
        for (const [r, a] of [[1, 1], [2.003, 0.45], [3.01, 0.2], [4.02, 0.12], [5.04, 0.05]]) {
            const o = ctx.createOscillator();
            o.frequency.value = f * r;
            const g = ctx.createGain();
            g.gain.setValueAtTime(a, now);
            g.gain.exponentialRampToValueAtTime(0.001, now + decay / r);
            o.connect(g).connect(tone);
            o.start(now);
            o.stop(now + decay + 0.1);
        }
        tone.connect(out);
        send(out);
    }

    /** A bell: a sine and an inharmonic partial, the kind of ring a glass gives. */
    function bell(midi: number, level = 0.12) {
        if (!ctx || !on) return;
        const now = ctx.currentTime;
        for (const [r, a, len] of [[1, 1, 3], [2.76, 0.4, 1.2], [5.4, 0.15, 0.5]]) {
            const o = ctx.createOscillator();
            o.frequency.value = hz(midi) * r;
            const g = ctx.createGain();
            g.gain.setValueAtTime(0, now);
            g.gain.linearRampToValueAtTime(level * a, now + 0.005);
            g.gain.exponentialRampToValueAtTime(0.0005, now + len);
            o.connect(g);
            send(g);
            o.start(now);
            o.stop(now + len + 0.1);
        }
    }

    /** A low hit for crossing into a new chapter: a falling sine with a breath of noise. */
    function impact() {
        if (!ctx || !on) return;
        const now = ctx.currentTime;
        const o = ctx.createOscillator();
        o.frequency.setValueAtTime(90, now);
        o.frequency.exponentialRampToValueAtTime(36, now + 0.9);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.5, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 1.6);
        o.connect(g);
        send(g);
        o.start(now);
        o.stop(now + 1.7);
    }

    function click(freq: number, level: number, length = 0.03) {
        if (!ctx || !on) return;
        const now = ctx.currentTime;
        const o = ctx.createOscillator();
        o.type = "square";
        o.frequency.value = freq;
        const hp = ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = 1200;
        const g = ctx.createGain();
        g.gain.setValueAtTime(level, now);
        g.gain.exponentialRampToValueAtTime(0.0001, now + length);
        o.connect(hp).connect(g).connect(master);
        o.start(now);
        o.stop(now + length + 0.02);
    }

    return {
        get on() {
            return on;
        },
        /** Whether the visitor turned sound on last time. Never starts audio by itself. */
        remembered() {
            try {
                return localStorage.getItem(STORE) === "on";
            } catch {
                return false;
            }
        },
        async set(next: boolean) {
            if (!ctx) build();
            on = next;
            if (on) await ctx!.resume();
            master.gain.setTargetAtTime(on ? 0.85 : 0, ctx!.currentTime, 0.25);
            try {
                localStorage.setItem(STORE, on ? "on" : "off");
            } catch {}
            return on;
        },
        suspend(hidden: boolean) {
            if (!ctx) return;
            if (hidden) void ctx.suspend();
            else if (on) void ctx.resume();
        },
        key: (midi: number, velocity: number) => pluck(midi, velocity),
        tick: () => click(1800 + Math.random() * 700, 0.02),
        join: (i: number) => bell(PENTATONIC[i % PENTATONIC.length], 0.1),
        capture(i: number) {
            if (!ctx || !on) return;
            [0, 4, 7, 12].forEach((step, k) => setTimeout(() => click(hz(76 + i * 2 + step), 0.05, 0.09), k * 70));
            bell(88 + i * 2, 0.05);
        },
        shutter() {
            click(3200, 0.08, 0.02);
            setTimeout(() => click(2400, 0.07, 0.03), 90);
        },
        update(f: SoundFrame) {
            if (!ctx || !on) return;
            const now = ctx.currentTime;
            const chapter = Math.min(CHAPTERS.length - 1, Math.floor(f.d / CHAPTER_LEN));
            const id = CHAPTERS[chapter];
            const into = f.d - chapter * CHAPTER_LEN;
            if (lastChapter >= 0 && chapter > lastChapter && f.lift > 0.5) impact();
            if (chapter !== lastChapter) {
                pad.forEach((o, k) => o.frequency.setTargetAtTime(hz(CHORDS[id][k >> 1]), now, 0.9));
                lastChapter = chapter;
            }
            const s = Math.min(1, f.speed / 14);
            windGain.gain.setTargetAtTime(0.015 + s * 0.2 * f.lift, now, 0.08);
            windFilter.frequency.setTargetAtTime(280 + s * 1800, now, 0.08);
            padGain.gain.setTargetAtTime(0.14 * f.open, now, 0.5);
            padFilter.frequency.setTargetAtTime(220 + BRIGHTNESS[id] * 2200 * (0.6 + f.lift * 0.4) + s * 500, now, 0.4);
            // The swell builds over the last stretch of each chapter, and over the keys' stretch into the road.
            const toNext = chapter < CHAPTERS.length - 1 ? Math.max(0, (into - (CHAPTER_LEN - 12)) / 12) : 0;
            const build = Math.max(Math.sin(f.stretch * Math.PI), toNext * toNext);
            swellGain.gain.setTargetAtTime(build * 0.35, now, 0.06);
            swellFilter.frequency.setTargetAtTime(300 + build * 4500, now, 0.06);
            const m = Math.min(1, f.motor / 1.5);
            motorGain.gain.setTargetAtTime(m * 0.06, now, 0.05);
            motorOsc.frequency.setTargetAtTime(70 + m * 90, now, 0.05);
            motorFilter.frequency.setTargetAtTime(500 + m * 900, now, 0.05);
        },
    };
}
export type Sound = ReturnType<typeof createSound>;
