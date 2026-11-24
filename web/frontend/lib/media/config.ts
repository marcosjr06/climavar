// Every limit for in-browser media preparation lives here, so they can be
// changed in one place. Nothing here is sent anywhere or stored.

/** Only the first N seconds of a video are sampled. */
export const VIDEO_WINDOW_SECONDS = 60;
/** Candidate frames sampled per second of video. */
export const VIDEO_SAMPLES_PER_SECOND = 2;
/** Mean absolute 32x32 greyscale difference (0..1) above which a new shot starts. */
export const SCENE_CHANGE_THRESHOLD = 0.25;
/** Size of the greyscale thumbnail used for scene-change comparison. */
export const SCENE_THUMB_SIZE = 32;
/** Frames within this Hamming distance of a kept frame are dropped as duplicates. */
export const DEDUPE_HAMMING_DISTANCE = 8;
/** Hard cap on frames sent for one video. */
export const MAX_VIDEO_FRAMES = 12;

/** Long edge, in pixels, of every image or frame sent for analysis. */
export const MAX_LONG_EDGE = 1024;
/** JPEG quality for video frames. */
export const JPEG_QUALITY = 0.85;

/** RMS window length for the speech gate. */
export const AUDIO_WINDOW_MS = 100;
/** RMS (0..1 of full scale) a window must exceed to count as speech. */
export const SPEECH_RMS_THRESHOLD = 0.02;
/** Seconds of audio sent, starting at the first speech. */
export const AUDIO_SEGMENT_SECONDS = 15;
/** Lead-in kept before the first speech window, in seconds. */
export const AUDIO_LEAD_IN_SECONDS = 0.2;
/** Sample rate of the encoded segment (mono 16-bit WAV). */
export const AUDIO_SAMPLE_RATE = 16000;

/** Files bigger than this are not decoded in the browser (memory safety). */
export const MAX_DECODE_BYTES = 300 * 1024 * 1024;
