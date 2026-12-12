// Records a short clip on the writer's own device. Nothing is uploaded.
//
// Where the browser can encode video directly (WebCodecs), each frame is
// drawn, encoded and packed into an MP4 as fast as the device allows, which
// is usually quicker than real time. Elsewhere the frames are played out in
// real time and captured with MediaRecorder, which gives MP4 on Safari and
// WebM on some other browsers.
import { Muxer, ArrayBufferTarget } from 'mp4-muxer';

async function h264Config(width, height, fps) {
  if (!('VideoEncoder' in window)) return null;
  for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']) {
    const config = { codec, width, height, bitrate: 9_000_000, framerate: fps };
    try {
      if ((await VideoEncoder.isConfigSupported(config)).supported) return config;
    } catch {}
  }
  return null;
}

// draw(i, seconds) paints frame i into `canvas`; onProgress gets 0..1.
// `audio`, if given, is a track from music.js.
export async function recordVideo({ canvas, fps = 30, seconds = 6, draw, audio, onProgress = () => {} }) {
  const { width, height } = canvas;
  const frames = Math.round(fps * seconds);
  const config = await h264Config(width, height, fps);

  if (config) {
    const muxer = new Muxer({
      target: new ArrayBufferTarget(),
      video: { codec: 'avc', width, height, frameRate: fps },
      audio: audio ? { codec: 'aac', numberOfChannels: audio.numberOfChannels, sampleRate: audio.sampleRate } : undefined,
      fastStart: 'in-memory',
      firstTimestampBehavior: 'offset',
    });
    // The music is already encoded; its frames go into the file as they are.
    if (audio) {
      const us = audio.frameSeconds * 1e6;
      const decoderConfig = { codec: 'mp4a.40.2', sampleRate: audio.sampleRate, numberOfChannels: audio.numberOfChannels, description: audio.description };
      audio.frames.forEach((data, i) => {
        if (i * audio.frameSeconds >= seconds) return;
        muxer.addAudioChunkRaw(data, 'key', Math.round(i * us), Math.round(us), i === 0 ? { decoderConfig } : undefined);
      });
    }
    let failed;
    const encoder = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => (failed = e) });
    encoder.configure(config);
    for (let i = 0; i < frames; i++) {
      if (failed) throw failed;
      draw(i, i / fps);
      const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
      encoder.encode(frame, { keyFrame: i % fps === 0 });
      frame.close();
      // Keep the page responsive and the encoder's queue short.
      if (encoder.encodeQueueSize > 4 || i % 6 === 0) await new Promise((r) => setTimeout(r, 0));
      onProgress((i + 1) / frames);
    }
    await encoder.flush();
    encoder.close();
    if (failed) throw failed;
    muxer.finalize();
    return { blob: new Blob([muxer.target.buffer], { type: 'video/mp4' }), ext: 'mp4' };
  }

  if (!canvas.captureStream || !('MediaRecorder' in window)) throw new Error('no-video');
  const type = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
  if (!type) throw new Error('no-video');
  const stream = canvas.captureStream(fps);
  // Play the music into the recording as it goes.
  let sound;
  if (audio) {
    try {
      const ctx = new AudioContext();
      const buffer = await ctx.decodeAudioData(audio.bytes.slice().buffer);
      const dest = ctx.createMediaStreamDestination();
      const node = ctx.createBufferSource();
      node.buffer = buffer;
      node.connect(dest);
      dest.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
      sound = { ctx, node };
    } catch {}
  }
  const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 9_000_000 });
  const chunks = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise((r) => (recorder.onstop = r));
  draw(0, 0);
  recorder.start();
  sound?.node.start();
  const start = performance.now();
  await new Promise((resolve) => {
    const tick = () => {
      const t = (performance.now() - start) / 1000;
      if (t >= seconds) return resolve();
      draw(Math.floor(t * fps), t);
      onProgress(t / seconds);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  recorder.stop();
  await done;
  sound?.ctx.close();
  stream.getTracks().forEach((tr) => tr.stop());
  const mime = type.split(';')[0];
  return { blob: new Blob(chunks, { type: mime }), ext: mime === 'video/mp4' ? 'mp4' : 'webm' };
}
