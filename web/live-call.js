/**
 * Cuando el profe empieza a hablar, el micrófono queda en silencio este
 * tiempo: un ruido mínimo ya no corta la respuesta. Después se lo puede
 * interrumpir hablando.
 */
export const listenGraceMs = 3000;

export class LiveCall {
  constructor(audio,{onState,onCaption,onLine,onError}) {
    this.audio = audio;
    this.onState = onState;
    this.onCaption = onCaption;
    this.onLine = onLine;
    this.onError = onError;
    this.muted = false;
    this.holding = false;
  }

  async connect(payload) {
    if (!this.context && window.AudioContext) {
      this.context = new AudioContext();
      this.context.resume().catch(()=>{});
    }
    this.closePeer();
    const controller = new AbortController();
    this.controller = controller;
    try {
      if (!this.stream) {
        const input = await navigator.mediaDevices.getUserMedia({
          audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false
        });
        if (controller.signal.aborted) {
          input.getTracks().forEach(track=>track.stop());
          return;
        }
        this.stream = input;
      }
      this.setMicMuted(this.muted);
      const peer = new RTCPeerConnection();
      this.peer = peer;
      const events = peer.createDataChannel('oai-events');
      peer.addTrack(this.stream.getAudioTracks()[0],this.stream);
      peer.ontrack = event=>{
        if (this.peer !== peer) return;
        this.audio.srcObject = event.streams[0] || new MediaStream([event.track]);
        if (this.context) {
          this.source = this.context.createMediaStreamSource(this.audio.srcObject);
          this.analyser = this.context.createAnalyser();
          this.analyser.fftSize = 256;
          this.samples = new Float32Array(this.analyser.fftSize);
          this.source.connect(this.analyser);
        }
        this.audio.play().catch(()=>{
          if (this.peer === peer) this.onState('Tocá «Activar audio» para escuchar.',false,true);
        });
      };
      peer.onconnectionstatechange = ()=>{
        if (this.peer !== peer) return;
        if (['failed','closed'].includes(peer.connectionState)) this.fail('Se cortó la llamada.');
      };
      let caption = '';
      events.onopen = ()=>{
        if (this.peer !== peer) return;
        clearTimeout(this.timeout);
        this.onState('El profe está preparando la primera pregunta.',false);
        events.send(JSON.stringify({type:'response.create'}));
      };
      events.onmessage = event=>{
        if (this.peer !== peer) return;
        let message;
        try { message = JSON.parse(event.data); } catch { return; }
        switch (message.type) {
          case 'response.created':
            caption = '';
            this.onCaption('');
            break;
          case 'output_audio_buffer.started':
            this.holdMic(()=>this.onState('El profe está hablando. Podés interrumpir.',true));
            this.onState('El profe está hablando.',true);
            break;
          case 'input_audio_buffer.speech_started':
            this.onState('Te está escuchando…',false);
            break;
          case 'input_audio_buffer.speech_stopped':
            this.onState('El profe está pensando…',false);
            break;
          case 'output_audio_buffer.stopped':
            this.releaseMic();
            this.onState('Te toca. Podés hablar.',false);
            break;
          case 'output_audio_buffer.cleared':
            this.releaseMic();
            this.onState('Te está escuchando…',false);
            break;
          case 'response.output_audio_transcript.delta':
            caption += message.delta;
            this.onCaption(caption);
            break;
          case 'response.output_audio_transcript.done':
            this.onCaption(message.transcript || caption);
            this.onLine('teacher',message.transcript);
            break;
          case 'conversation.item.input_audio_transcription.completed':
            this.onLine('student',message.transcript);
            break;
          case 'error':
            this.fail('La sesión de voz devolvió un error.');
            break;
        }
      };
      events.onclose = ()=>{ if (this.peer === peer) this.fail('Se cerró la llamada.'); };
      this.timeout = setTimeout(()=>this.fail('La llamada tardó demasiado en abrir.'),20000);
      await peer.setLocalDescription(await peer.createOffer());
      const response = await fetch('/ai/live',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...payload,sdp:peer.localDescription.sdp}),signal:controller.signal
      });
      if (!response.ok) {
        const body = await response.json().catch(()=>null);
        throw Error(body?.error || 'No pude conectar la voz en vivo.');
      }
      const sdp = await response.text();
      if (!controller.signal.aborted) await peer.setRemoteDescription({type:'answer',sdp});
    } catch (error) {
      if (!controller.signal.aborted) this.fail(error.name === 'NotAllowedError' ?
        'El navegador no dio permiso para usar el micrófono.' : error.message || 'No pude abrir la llamada.');
    }
  }

  setMicMuted(muted) {
    this.muted = muted;
    this.applyMic();
  }

  // El micrófono suena si no lo silenció el estudiante y no está en la pausa del profe.
  applyMic() {
    const enabled = !this.muted && !this.holding;
    this.stream?.getAudioTracks().forEach(track=>{ track.enabled = enabled; });
  }

  holdMic(onRelease) {
    clearTimeout(this.holdTimer);
    this.holding = true;
    this.applyMic();
    this.holdTimer = setTimeout(()=>{
      this.holding = false;
      this.applyMic();
      onRelease();
    },listenGraceMs);
  }

  releaseMic() {
    clearTimeout(this.holdTimer);
    this.holding = false;
    this.applyMic();
  }

  voiceLevel() {
    if (!this.samples || this.context?.state !== 'running') return null;
    this.analyser.getFloatTimeDomainData(this.samples);
    let energy = 0;
    for (const sample of this.samples) energy += sample * sample;
    return Math.min(1,Math.sqrt(energy/this.samples.length)*9);
  }

  closePeer() {
    clearTimeout(this.timeout);
    this.releaseMic();
    this.controller?.abort();
    const peer = this.peer;
    this.peer = null;
    peer?.close();
    this.source?.disconnect();
    this.source = this.analyser = this.samples = null;
    this.audio.srcObject = null;
  }

  close() {
    this.closePeer();
    this.stream?.getTracks().forEach(track=>track.stop());
    this.stream = null;
    this.context?.close().catch(()=>{});
    this.context = null;
  }

  fail(message) {
    this.close();
    this.onError(message);
  }
}
