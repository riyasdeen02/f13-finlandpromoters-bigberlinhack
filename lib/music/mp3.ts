"use client";

/** Encode a recording as an MP3 file. The encoder is only loaded when someone asks for a download. */
export async function toMp3(audio: AudioBuffer): Promise<Blob> {
  const { Mp3Encoder } = await import("@breezystack/lamejs");
  const channels = Math.min(2, audio.numberOfChannels);
  const encoder = new Mp3Encoder(channels, audio.sampleRate, 160);
  const pcm = (c: number) => {
    const from = audio.getChannelData(c);
    const to = new Int16Array(from.length);
    for (let i = 0; i < from.length; i++) to[i] = Math.max(-1, Math.min(1, from[i])) * 32767;
    return to;
  };
  const left = pcm(0);
  const right = channels > 1 ? pcm(1) : undefined;
  const parts: BlobPart[] = [];
  for (let i = 0; i < left.length; i += 1152) {
    const chunk = right
      ? encoder.encodeBuffer(left.subarray(i, i + 1152), right.subarray(i, i + 1152))
      : encoder.encodeBuffer(left.subarray(i, i + 1152));
    if (chunk.length) parts.push(new Uint8Array(chunk));
  }
  const last = encoder.flush();
  if (last.length) parts.push(new Uint8Array(last));
  return new Blob(parts, { type: "audio/mpeg" });
}
