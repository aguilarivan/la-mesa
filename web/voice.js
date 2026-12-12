// Voz que procesa el servidor: grabar la respuesta para /stt y reproducir
// la voz del personaje que devuelve /tts.

const recordingTypes = ['audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/mp4'];
// Después de hablar, este silencio termina la grabación.
const SILENCE_MS = 2000;

/**
 * Llama a `onSilence` cuando, después de al menos 0,4 s de voz, hay SILENCE_MS
 * de silencio. El umbral sigue al ruido de fondo, para que un ventilador no
 * cuente como voz. Devuelve la función que deja de escuchar.
 */
function watchSilence(stream,onSilence) {
  if (!window.AudioContext) return ()=>{};
  const context = new AudioContext();
  context.resume().catch(()=>{});
  const analyser = context.createAnalyser();
  analyser.fftSize = 1024;
  context.createMediaStreamSource(stream).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  let floor = 1, voiced = 0, lastVoice = 0;
  const timer = setInterval(()=>{
    analyser.getFloatTimeDomainData(samples);
    let energy = 0;
    for (const sample of samples) energy += sample*sample;
    const level = Math.sqrt(energy/samples.length);
    // El piso baja enseguida en las pausas entre palabras y sube despacio.
    floor = Math.min(level,floor*1.02);
    const now = performance.now();
    if (level > Math.max(.01,floor*3)) {
      voiced++;
      lastVoice = now;
    } else if (voiced >= 4 && now-lastVoice > SILENCE_MS) {
      clearInterval(timer);
      onSilence();
    }
  },100);
  return ()=>{
    clearInterval(timer);
    context.close().catch(()=>{});
  };
}

export class Recorder {
  constructor(onFinish) {
    this.onFinish = onFinish;
    this.request = 0;
  }

  static supported() {
    return Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
  }

  get recording() {
    return this.media?.state === 'recording';
  }

  /** Con `untilSilence`, una pausa después de hablar termina la grabación. */
  async start(maxSeconds = 120,{untilSilence = true} = {}) {
    const request = ++this.request;
    let stream, stopWatching;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false
      });
      if (request !== this.request) {
        stream.getTracks().forEach(track=>track.stop());
        return false;
      }
      const mimeType = recordingTypes.find(type=>MediaRecorder.isTypeSupported(type));
      const media = new MediaRecorder(stream,mimeType ? {mimeType} : {});
      const chunks = [];
      stopWatching = untilSilence ? watchSilence(stream,()=>{ if (this.media === media) this.stop(); }) : ()=>{};
      media.ondataavailable = event=>{ if (event.data.size) chunks.push(event.data); };
      media.onstop = ()=>{
        clearTimeout(timer);
        stopWatching();
        stream.getTracks().forEach(track=>track.stop());
        if (this.media !== media) return;
        this.media = null;
        this.onFinish(new Blob(chunks,{type:media.mimeType || mimeType || 'audio/webm'}));
      };
      media.start();
      this.media = media;
      // Corta solo las respuestas muy largas, para no superar el límite de la API.
      const timer = setTimeout(()=>{ if (this.media === media) this.stop(); },maxSeconds*1000);
      return true;
    } catch (error) {
      stopWatching?.();
      stream?.getTracks().forEach(track=>track.stop());
      if (request !== this.request) return false;
      throw error;
    }
  }

  stop() {
    if (this.recording) this.media.stop();
  }

  /** Corta la grabación y descarta el audio. */
  cancel() {
    this.request++;
    const media = this.media;
    this.media = null;
    if (media?.state === 'recording') media.stop();
  }
}

/** Se cumple cuando el audio termina o cuando alguien lo detiene. */
function finished(audio) {
  return new Promise(resolve=>{
    const done = event=>{
      // Al llegar al final también se dispara «pause»: se espera a «ended».
      if (event.type === 'pause' && audio.ended) return;
      for (const name of ['ended','pause','error']) audio.removeEventListener(name,done);
      resolve();
    };
    for (const name of ['ended','pause','error']) audio.addEventListener(name,done);
  });
}

export class SpeechPlayer {
  constructor(audio) {
    this.audio = audio;
    // El audio de lo último que se leyó, para que «Escuchar de nuevo» no
    // vuelva a generarlo (y a cobrarlo).
    this.cache = new Map();
    this.loading = new Map();
    // La parte que se está leyendo.
    this.position = 0;
  }

  /**
   * Lee las partes en orden. Cada parte es {key, load}, y `load` devuelve su
   * audio. Mientras suena una parte, ya se pide la siguiente: así la voz
   * empieza con la primera frase, sin esperar a que se genere todo el texto.
   */
  async play(parts,isCurrent) {
    for (const [key,url] of this.cache) {
      if (!parts.some(part=>part.key === key)) {
        URL.revokeObjectURL(url);
        this.cache.delete(key);
      }
    }
    for (let i = 0; i < parts.length; i++) {
      this.position = i;
      const url = await this.url(parts[i]);
      if (!isCurrent()) return;
      if (parts[i+1]) this.url(parts[i+1]).catch(()=>{});
      this.audio.src = url;
      const end = finished(this.audio);
      await this.audio.play();
      await end;
      if (!isCurrent()) return;
    }
  }

  url({key,load}) {
    if (this.cache.has(key)) return Promise.resolve(this.cache.get(key));
    if (!this.loading.has(key)) {
      const request = load().then(blob=>{
        const url = URL.createObjectURL(blob);
        this.cache.set(key,url);
        return url;
      }).finally(()=>this.loading.delete(key));
      this.loading.set(key,request);
    }
    return this.loading.get(key);
  }

  stop() {
    this.audio.pause();
  }
}
