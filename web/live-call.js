import { createInputMeter, openMicrophone, voiceError } from './microphone.js';

export class LiveCall {
  constructor(audio,{onState,onCaption,onLine,onError,onFeedbackState,onInterim,onTurnEnd}) {
    this.audio = audio;
    this.onState = onState;
    this.onCaption = onCaption;
    this.onLine = onLine;
    this.onError = onError;
    this.onFeedbackState = onFeedbackState;
    this.onInterim = onInterim;
    this.onTurnEnd = onTurnEnd;
    this.muted = false;
    this.holding = false;
  }

  async connect(payload,deviceId,{guidance = '',opening = '',guestInstructions = ''} = {}) {
    if (!this.context && window.AudioContext) {
      this.context = new AudioContext();
      this.context.resume().catch(()=>{});
    }
    this.closePeer();
    const controller = new AbortController();
    this.controller = controller;
    try {
      if (!this.stream) {
        const input = await openMicrophone(deviceId,controller.signal);
        if (controller.signal.aborted) {
          input.getTracks().forEach(track=>track.stop());
          return;
        }
        this.stream = input;
        this.inputMeter = createInputMeter(this.context,input);
      }
      this.setMicMuted(this.muted);
      const peer = new RTCPeerConnection();
      this.peer = peer;
      const events = peer.createDataChannel('oai-events');
      this.events = events;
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
      const inputTranscripts = new Map();
      events.onopen = ()=>{
        if (this.peer !== peer) return;
        clearTimeout(this.timeout);
        this.onState('El profe está preparando la primera pregunta.',false);
        if (guestInstructions) events.send(JSON.stringify({
          type:'session.update',session:{type:'realtime',instructions:guestInstructions}
        }));
        else if (guidance) events.send(JSON.stringify({
          type:'conversation.item.create',
          item:{type:'message',role:'system',content:[{type:'input_text',text:guidance}]}
        }));
        if (!opening || !this.sendText(opening)) this.requestResponse();
      };
      events.onmessage = event=>{
        if (this.peer !== peer) return;
        let message;
        try { message = JSON.parse(event.data); } catch { return; }
        switch (message.type) {
          case 'response.created':
            this.responding = true;
            caption = '';
            this.onCaption('');
            break;
          case 'response.done':
            this.responding = false;
            this.onTurnEnd?.();
            break;
          case 'output_audio_buffer.started':
            this.playing = true;
            this.onState('El profe está hablando. Podés interrumpir.',true);
            break;
          case 'input_audio_buffer.speech_started':
            this.studentSpeaking = true;
            this.onState('Te está escuchando…',false);
            break;
          case 'input_audio_buffer.speech_stopped':
            this.studentSpeaking = false;
            this.responding = true;
            this.onState('El profe está pensando…',false);
            break;
          case 'output_audio_buffer.stopped':
            this.playing = false;
            this.onState('Te toca. Podés hablar.',false);
            break;
          case 'output_audio_buffer.cleared':
            this.playing = false;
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
          case 'conversation.item.input_audio_transcription.delta': {
            const text = (inputTranscripts.get(message.item_id) ?? '') + message.delta;
            inputTranscripts.set(message.item_id,text);
            this.onInterim?.(text);
            break;
          }
          case 'conversation.item.input_audio_transcription.failed':
            inputTranscripts.delete(message.item_id);
            this.onInterim?.('');
            break;
          case 'conversation.item.input_audio_transcription.completed':
            inputTranscripts.delete(message.item_id);
            this.onLine('student',message.transcript);
            break;
          case 'error':
            this.fail('La sesión de voz devolvió un error.');
            break;
        }
        this.onFeedbackState?.();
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
      if (!controller.signal.aborted) this.fail(voiceError(error),error.name);
    }
  }

  get feedbackReady() {
    return this.events?.readyState === 'open' && !this.responding && !this.playing && !this.studentSpeaking;
  }

  requestResponse() {
    this.responding = true;
    this.events.send(JSON.stringify({type:'response.create'}));
  }

  sendText(text) {
    if (!this.feedbackReady) return false;
    this.events.send(JSON.stringify({type:'conversation.item.create',item:{type:'message',role:'user',content:[{type:'input_text',text}]}}));
    this.requestResponse();
    return true;
  }

  setMicMuted(muted) {
    this.muted = muted;
    this.stream?.getAudioTracks().forEach(track=>{ track.enabled = !muted; });
  }

  inputLevel() {
    return this.inputMeter?.level() ?? null;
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
    this.controller?.abort();
    const peer = this.peer;
    this.peer = this.events = null;
    this.responding = this.playing = this.studentSpeaking = false;
    peer?.close();
    this.source?.disconnect();
    this.source = this.analyser = this.samples = null;
    this.audio.srcObject = null;
  }

  close() {
    this.closePeer();
    this.stream?.getTracks().forEach(track=>track.stop());
    this.stream = null;
    this.inputMeter?.close();
    this.inputMeter = null;
    this.context?.close().catch(()=>{});
    this.context = null;
  }

  fail(message,errorName) {
    this.close();
    this.onError(message,errorName);
  }
}
