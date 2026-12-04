// Voz que procesa el servidor: grabar la respuesta para /stt y reproducir
// la voz del personaje que devuelve /tts.

const recordingTypes = ['audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/mp4'];

export class Recorder {
  constructor(onFinish) {
    this.onFinish = onFinish;
  }

  static supported() {
    return Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
  }

  get recording() {
    return this.media?.state === 'recording';
  }

  async start(maxSeconds = 120) {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false
    });
    const mimeType = recordingTypes.find(type=>MediaRecorder.isTypeSupported(type));
    const media = new MediaRecorder(stream,mimeType ? {mimeType} : {});
    const chunks = [];
    media.ondataavailable = event=>{ if (event.data.size) chunks.push(event.data); };
    media.onstop = ()=>{
      clearTimeout(this.timer);
      stream.getTracks().forEach(track=>track.stop());
      if (this.media !== media) return;
      this.media = null;
      this.onFinish(new Blob(chunks,{type:media.mimeType || mimeType || 'audio/webm'}));
    };
    this.media = media;
    media.start();
    // Corta solo las respuestas muy largas, para no superar el límite de la API.
    this.timer = setTimeout(()=>this.stop(),maxSeconds*1000);
  }

  stop() {
    if (this.recording) this.media.stop();
  }

  /** Corta la grabación y descarta el audio. */
  cancel() {
    const media = this.media;
    this.media = null;
    if (media?.state === 'recording') media.stop();
  }
}

export class SpeechPlayer {
  constructor(audio) {
    this.audio = audio;
    this.cached = null;
  }

  /**
   * Reproduce el audio que devuelve `load`. Guarda el último para que
   * «Escuchar pregunta» no vuelva a generarlo (y a cobrarlo).
   */
  async play(key,load,isCurrent) {
    let url = this.cached?.key === key ? this.cached.url : null;
    if (!url) {
      const blob = await load();
      if (!isCurrent()) return;
      if (this.cached) URL.revokeObjectURL(this.cached.url);
      url = URL.createObjectURL(blob);
      this.cached = {key,url};
    }
    if (!isCurrent()) return;
    this.audio.src = url;
    await this.audio.play();
  }

  stop() {
    this.audio.pause();
  }
}
