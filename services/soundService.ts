class SoundService {
  private audioContext: AudioContext | null = null;

  private getContext() {
    if (!this.audioContext) {
      this.audioContext = new AudioContext();
    }
    return this.audioContext;
  }

  playNotificationSound() {
    const ctx = this.getContext();
    const playBeep = (startTime: number, frequency: number) => {
      const oscillator = ctx.createOscillator();
      const gainNode = ctx.createGain();
      oscillator.connect(gainNode);
      gainNode.connect(ctx.destination);
      oscillator.frequency.value = frequency;
      oscillator.type = 'square'; // 8-bit 风格
      gainNode.gain.setValueAtTime(0.3, startTime);
      gainNode.gain.exponentialRampToValueAtTime(0.01, startTime + 0.1);
      oscillator.start(startTime);
      oscillator.stop(startTime + 0.1);
    };
    const now = ctx.currentTime;
    playBeep(now, 880);        // A5
    playBeep(now + 0.15, 1108); // C#6
  }
}

export const soundService = new SoundService();