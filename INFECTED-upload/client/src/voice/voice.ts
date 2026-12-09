// Proximity voice chat: a WebRTC mesh between players in the same room who switched voice on.
// The server only relays offers/answers/ICE candidates. Each remote voice runs through an HRTF panner
// placed at that player's position, so you hear people only when they're near (and from the right side).
// Exceptions: lobby, results and emergency meetings are full-volume for everyone; zombies hear their
// teammates anywhere (team radio). Escaped players only hear each other.
import { audio } from '../audio/audio';
import { net } from '../game/netState';
import { useGame } from '../store/useGame';
import { getSocket } from '../multiplayer/socket';

export const VOICE_RANGE = 20; // metres
const ICE: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }];
type Signal = { sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit };

interface Peer {
  pc: RTCPeerConnection; pending: RTCIceCandidateInit[];
  el?: HTMLAudioElement; src?: MediaStreamAudioSourceNode; gain?: GainNode; panner?: PannerNode; analyser?: AnalyserNode;
}

class Voice {
  on = false;
  pttDown = false;
  private stream: MediaStream | null = null;
  private peers = new Map<string, Peer>();
  private members: string[] = [];
  private out: GainNode | null = null;
  private localAnalyser: AnalyserNode | null = null;
  private raf = 0;
  private buf = new Float32Array(512);
  private lastSpeaking = '';

  async enable(): Promise<string | null> {
    if (this.on) return null;
    if (!navigator.mediaDevices?.getUserMedia) return 'Voice needs a secure page (https or localhost)';
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch { return 'Microphone access was blocked — allow it in the browser address bar'; }
    audio.init();
    const c = audio.ctx; if (!c) return 'Audio is not available in this browser';
    this.out = c.createGain(); this.out.connect(c.destination);
    this.setVolume(useGame.getState().settings.voiceVolume);
    this.localAnalyser = c.createAnalyser(); this.localAnalyser.fftSize = 512;
    c.createMediaStreamSource(this.stream).connect(this.localAnalyser);
    this.on = true;
    this.applyMic();
    useGame.getState().set({ voiceOn: true });
    getSocket().emit('voiceJoin');
    this.setMembers(this.members);
    // a timer (not requestAnimationFrame) so voice keeps updating while the tab is in the background
    this.raf = window.setInterval(() => this.update(), 50);
    return null;
  }

  disable() {
    if (!this.on) return;
    this.on = false;
    getSocket().emit('voiceLeave');
    for (const id of [...this.peers.keys()]) this.close(id);
    this.stream?.getTracks().forEach((t) => t.stop()); this.stream = null;
    this.out?.disconnect(); this.out = null;
    clearInterval(this.raf);
    useGame.getState().set({ voiceOn: false, voiceSpeaking: [] });
    this.lastSpeaking = '';
  }

  setVolume(v: number) { if (this.out) this.out.gain.value = v; }
  /** Mic is live when voice is on and (open-mic mode, or push-to-talk key held). */
  applyMic() {
    const ptt = useGame.getState().settings.voiceMode === 'ptt';
    this.stream?.getAudioTracks().forEach((t) => { t.enabled = this.on && (!ptt || this.pttDown); });
  }
  setPtt(down: boolean) { if (this.pttDown !== down) { this.pttDown = down; this.applyMic(); } }

  setMembers(ids: string[]) {
    this.members = ids;
    if (!this.on) return;
    const me = useGame.getState().playerId;
    for (const id of [...this.peers.keys()]) if (!ids.includes(id)) this.close(id);
    // the player with the smaller id always makes the offer, so two peers never call each other at once
    for (const id of ids) if (id !== me && !this.peers.has(id) && me < id) void this.call(id);
  }

  private send(to: string, data: Signal) { getSocket().emit('rtc', { to, data }); }

  private makePeer(id: string): Peer {
    const pc = new RTCPeerConnection({ iceServers: ICE });
    const p: Peer = { pc, pending: [] };
    this.peers.set(id, p);
    this.stream?.getTracks().forEach((t) => pc.addTrack(t, this.stream!));
    pc.onicecandidate = (e) => { if (e.candidate) this.send(id, { candidate: e.candidate.toJSON() }); };
    pc.ontrack = (e) => this.attach(id, e.streams[0] ?? new MediaStream([e.track]));
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') {
        this.close(id);
        const me = useGame.getState().playerId;
        if (this.on && me < id && this.members.includes(id)) setTimeout(() => { if (!this.peers.has(id)) void this.call(id); }, 1500);
      }
    };
    return p;
  }

  private async call(id: string) {
    const p = this.makePeer(id);
    const offer = await p.pc.createOffer();
    await p.pc.setLocalDescription(offer);
    this.send(id, { sdp: p.pc.localDescription!.toJSON() });
  }

  async onSignal(from: string, data: Signal) {
    if (!this.on || !data || !this.members.includes(from)) return;
    try {
      let p = this.peers.get(from);
      if (data.sdp?.type === 'offer') {
        if (p) this.close(from);
        p = this.makePeer(from);
        await p.pc.setRemoteDescription(data.sdp);
        await this.flush(p);
        const ans = await p.pc.createAnswer();
        await p.pc.setLocalDescription(ans);
        this.send(from, { sdp: p.pc.localDescription!.toJSON() });
      } else if (data.sdp?.type === 'answer' && p) {
        await p.pc.setRemoteDescription(data.sdp);
        await this.flush(p);
      } else if (data.candidate && p) {
        if (p.pc.remoteDescription) await p.pc.addIceCandidate(data.candidate);
        else p.pending.push(data.candidate);
      }
    } catch (e) { console.warn('voice signal error', e); }
  }
  private async flush(p: Peer) { for (const c of p.pending.splice(0)) await p.pc.addIceCandidate(c).catch(() => {}); }

  private attach(id: string, stream: MediaStream) {
    const p = this.peers.get(id); const c = audio.ctx;
    if (!p || !c || !this.out || p.src) return;
    // Chrome only feeds remote WebRTC audio into WebAudio if the stream is also attached to a (muted) element
    p.el = new Audio(); p.el.srcObject = stream; p.el.muted = true; void p.el.play().catch(() => {});
    p.src = c.createMediaStreamSource(stream);
    p.analyser = c.createAnalyser(); p.analyser.fftSize = 512;
    p.gain = c.createGain();
    p.panner = c.createPanner();
    Object.assign(p.panner, { panningModel: 'HRTF', distanceModel: 'linear', refDistance: 1.5, maxDistance: VOICE_RANGE, rolloffFactor: 1 });
    p.src.connect(p.analyser);
    p.src.connect(p.gain).connect(p.panner).connect(this.out);
  }

  private close(id: string) {
    const p = this.peers.get(id); if (!p) return;
    this.peers.delete(id);
    p.pc.close(); p.src?.disconnect(); p.gain?.disconnect(); p.panner?.disconnect();
    if (p.el) { p.el.srcObject = null; }
  }

  private level(a: AnalyserNode | null | undefined) {
    if (!a) return 0;
    a.getFloatTimeDomainData(this.buf);
    let s = 0; for (let i = 0; i < this.buf.length; i++) s += this.buf[i] * this.buf[i];
    return Math.sqrt(s / this.buf.length);
  }

  /** Every frame: place each voice in the world and decide who can hear whom. */
  private update() {
    const g = useGame.getState();
    if (!g.room) { this.disable(); return; }
    const c = audio.ctx; if (!c) return;
    const snap = g.snap;
    const inMatch = g.screen === 'game' && !!snap && snap.phase !== 'results' && !g.result;
    const meeting = !!snap?.meeting;
    const me = net.players.get(g.playerId);
    const myRole = snap?.self?.role;
    const l = c.listener;
    const lx = l.positionX?.value ?? 0, ly = l.positionY?.value ?? 0, lz = l.positionZ?.value ?? 0;
    const speaking: string[] = [];
    const mine = this.level(this.localAnalyser);
    if (mine > 0.02 && this.stream?.getAudioTracks()[0]?.enabled) speaking.push(g.playerId);
    for (const [id, p] of this.peers) {
      if (!p.gain || !p.panner) continue;
      const rp = net.players.get(id);
      let gain = 1, flat = !inMatch || meeting;
      if (inMatch && !meeting) {
        if (!rp) gain = 0;
        else if (!!rp.escaped !== !!me?.escaped) gain = 0; // escaped players chat among themselves
        else if (me?.escaped) flat = true;
        else if (myRole === 'zombie' && rp.role === 'zombie') flat = true; // zombie team radio
      }
      const [x, y, z] = flat || !rp ? [lx, ly, lz] : [rp.x, 1.6, rp.z];
      p.panner.positionX.value = x; p.panner.positionY.value = y; p.panner.positionZ.value = z;
      p.gain.gain.value = gain;
      const audible = gain > 0 && (flat || !rp || Math.hypot(rp.x - lx, rp.z - lz) < VOICE_RANGE);
      if (audible && this.level(p.analyser) > 0.02) speaking.push(id);
    }
    const key = speaking.join(',');
    if (key !== this.lastSpeaking) { this.lastSpeaking = key; g.set({ voiceSpeaking: speaking }); }
  }
}

export const voice = new Voice();

// push-to-talk: hold V anywhere (lobby or match), except while typing in a text field
const typing = (e: KeyboardEvent) => e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
window.addEventListener('keydown', (e) => { if (e.code === 'KeyV' && !typing(e)) voice.setPtt(true); });
window.addEventListener('keyup', (e) => { if (e.code === 'KeyV') voice.setPtt(false); });
window.addEventListener('blur', () => voice.setPtt(false));
