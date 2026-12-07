const framesPerPacket = 1280; // 80 ms de PCM mono a 16 kHz.

class LiveMic extends AudioWorkletProcessor {
  constructor() {
    super();
    this.packet = new ArrayBuffer(framesPerPacket * 2);
    this.pcm = new DataView(this.packet);
    this.frame = 0;
    this.phase = 0;
    this.sum = 0;
    this.count = 0;
    this.enabled = false;
    this.port.onmessage = ({data})=>{
      this.enabled = data === true;
      this.frame = this.phase = this.sum = this.count = 0;
    };
  }

  process(inputs) {
    const samples = inputs[0]?.[0];
    if (!samples || !this.enabled) return true;
    for (const sample of samples) {
      this.sum += sample;
      this.count++;
      this.phase += 16000;
      if (this.phase < sampleRate) continue;
      this.phase -= sampleRate;
      const average = Math.max(-1,Math.min(1,this.sum/this.count));
      this.pcm.setInt16(this.frame*2,average*(average < 0 ? 32768 : 32767),true);
      this.sum = this.count = 0;
      this.frame++;
      if (this.frame !== framesPerPacket) continue;
      this.port.postMessage(this.packet,[this.packet]);
      this.packet = new ArrayBuffer(framesPerPacket * 2);
      this.pcm = new DataView(this.packet);
      this.frame = 0;
    }
    return true;
  }
}

registerProcessor('live-mic',LiveMic);
