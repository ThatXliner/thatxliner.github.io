/**
 * One piano voice, shared by every keyboard on the page: a sine stack shaped like a
 * struck string. `strike` starts a note and hands back the damper that ends it.
 */
let context: AudioContext | undefined;
let output: AudioNode | undefined;

/** Starts a note `semitones` above middle C. Call the returned function to lift the key. */
export function strike(semitones: number): () => void {
    if (!context) {
        context = new AudioContext();
        const compressor = context.createDynamicsCompressor();
        compressor.connect(context.destination);
        output = compressor;
    }
    const ctx = context;
    void ctx.resume();
    const now = ctx.currentTime;
    const frequency = 261.625565 * Math.pow(2, semitones / 12);
    // The envelope is the string decaying. The damper is separate, so
    // releasing a key can never make the level jump and click.
    const envelope = ctx.createGain();
    const damper = ctx.createGain();
    envelope.connect(damper);
    damper.connect(output!);
    envelope.gain.setValueAtTime(0, now);
    envelope.gain.linearRampToValueAtTime(0.17, now + 0.008);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + 2.6);
    [1, 2, 3, 4].forEach((partial, i) => {
        const oscillator = ctx.createOscillator();
        const gain = ctx.createGain();
        oscillator.type = "sine";
        oscillator.frequency.value = frequency * partial;
        gain.gain.value = [1, 0.3, 0.12, 0.04][i];
        oscillator.connect(gain);
        gain.connect(envelope);
        oscillator.start(now);
        oscillator.stop(now + 2.7);
        oscillator.onended = () => {
            oscillator.disconnect();
            gain.disconnect();
            if (i === 3) {
                envelope.disconnect();
                damper.disconnect();
            }
        };
    });
    return () => damper.gain.setTargetAtTime(0, ctx.currentTime, 0.09);
}

/** Touch can grant audio only on release, so a lifted finger nudges the context awake. */
export const wake = () => void context?.resume();

/** Lets the audio hardware go when the page that played it goes away. */
export function close() {
    void context?.close();
    context = undefined;
}
