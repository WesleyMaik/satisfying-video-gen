import { SkinRegistry, type Skin } from "./skin.js";

/**
 * Original elemental theme: fire burns leaf, leaf drinks water, water douses
 * fire. The default skin; no rights review needed.
 */
export const elementalNeonSkin: Skin = {
  id: "elemental-neon",
  name: "Elemental Neon",
  description: "Fire, leaf and water swarms converting each other in a neon arena.",
  tags: ["elements", "neon", "original"],
  palette: {
    background: "#05060f",
    arena: "#0b0e24",
    grid: "rgba(120,140,255,0.10)",
    text: "#f4f6ff",
    accent: "#8be9fd",
  },
  factions: [
    { id: "fire", label: "Fire", glyph: "🔥", color: "#ff7a18", glowColor: "rgba(255,122,24,0.55)" },
    { id: "leaf", label: "Leaf", glyph: "🍃", color: "#3ddc84", glowColor: "rgba(61,220,132,0.55)" },
    { id: "water", label: "Water", glyph: "💧", color: "#38b6ff", glowColor: "rgba(56,182,255,0.55)" },
  ],
  copy: {
    title: "WHO WINS?",
    subtitle: "fire burns leaf · leaf drinks water · water douses fire",
    winTemplate: "{winner} WINS",
    commentPrompt: "Pick your element before it ends",
  },
  audio: {
    id: "elemental-neon-audio",
    scaleRootHz: 392,
    scaleSemitones: [0, 2, 4, 7, 9],
    masterGain: 0.9,
    ambience: { chordSemitones: [-12, -5, 0, 4], gain: 0.014, waveform: "sine" },
    groove: { bpm: 140, kickGain: 0.26, hatGain: 0.06, bassGain: 0.2, quantize: true },
    reverbMix: 0.18,
    collisionGain: 0.1,
    sfx: {
      convert: { waveform: "sine", instrument: "bubble", baseHz: 392, decaySec: 0.2, gain: 0.5, pitchBend: 1 },
      eliminateFaction: { waveform: "sine", instrument: "drum", baseHz: 110, decaySec: 0.7, gain: 0.55, pitchBend: 1 },
      milestone: { waveform: "square", instrument: "coin", baseHz: 784, decaySec: 0.35, gain: 0.3, pitchBend: 1, brightness: 0.45 },
      victory: { waveform: "square", instrument: "coin", baseHz: 784, decaySec: 0.7, gain: 0.34, pitchBend: 1, brightness: 0.45 },
    },
  },
  requiresRightsReview: false,
};

/**
 * Classic rock-paper-scissors with a bright, marimba-like sound identity.
 */
export const classicRpsSkin: Skin = {
  id: "classic-rps",
  name: "Classic RPS",
  description: "Rock, paper and scissors swarm battle with a playful tone.",
  tags: ["rps", "classic", "original"],
  palette: {
    background: "#0a1030",
    arena: "#111a45",
    grid: "rgba(160,180,255,0.10)",
    text: "#ffffff",
    accent: "#ffd166",
  },
  factions: [
    { id: "rock", label: "Rock", glyph: "🪨", color: "#b8c0d8", glowColor: "rgba(184,192,216,0.5)" },
    { id: "paper", label: "Paper", glyph: "📄", color: "#f5f0e1", glowColor: "rgba(245,240,225,0.5)" },
    { id: "scissors", label: "Scissors", glyph: "✂️", color: "#ff5d8f", glowColor: "rgba(255,93,143,0.55)" },
  ],
  copy: {
    title: "PICK ONE",
    subtitle: "last one left wins",
    winTemplate: "{winner} WIN",
    commentPrompt: "Comment your pick",
  },
  audio: {
    id: "classic-rps-audio",
    scaleRootHz: 523.25,
    scaleSemitones: [0, 2, 4, 7, 9],
    masterGain: 0.85,
    ambience: { chordSemitones: [-12, -8, -5, 0], gain: 0.012, waveform: "triangle" },
    groove: { bpm: 128, kickGain: 0.3, hatGain: 0.06, bassGain: 0.24, quantize: true },
    reverbMix: 0.1,
    collisionGain: 0.12,
    sfx: {
      convert: { waveform: "triangle", instrument: "pluck", baseHz: 523.25, decaySec: 0.42, gain: 0.55, pitchBend: 1, brightness: 0.55 },
      eliminateFaction: { waveform: "sine", instrument: "drum", baseHz: 98, decaySec: 0.6, gain: 0.5, pitchBend: 1 },
      milestone: { waveform: "triangle", instrument: "pluck", baseHz: 1046.5, decaySec: 0.55, gain: 0.42, pitchBend: 1 },
      victory: { waveform: "triangle", instrument: "pluck", baseHz: 1046.5, decaySec: 0.9, gain: 0.45, pitchBend: 1 },
    },
  },
  requiresRightsReview: false,
};

/**
 * Funny world-leaders arena template. Factions ship as initials with flag
 * colors and empty asset slots: portrait cutouts are supplied per video by
 * the operator, with license metadata, instead of being bundled. Flagged
 * for rights and platform-policy review before publishing.
 */
export const worldLeadersSkin: Skin = {
  id: "world-leaders",
  name: "World Leaders Arena",
  description: "Satirical leaders showdown template; portraits are operator-supplied assets.",
  tags: ["leaders", "satire", "template"],
  palette: {
    background: "#070708",
    arena: "#141416",
    grid: "rgba(255,215,130,0.10)",
    text: "#fff8e7",
    accent: "#ffd166",
  },
  factions: [
    { id: "leader-a", label: "Leader A", glyph: "A", color: "#3a86ff", glowColor: "rgba(58,134,255,0.55)" },
    { id: "leader-b", label: "Leader B", glyph: "B", color: "#ef476f", glowColor: "rgba(239,71,111,0.55)" },
    { id: "leader-c", label: "Leader C", glyph: "C", color: "#06d6a0", glowColor: "rgba(6,214,160,0.55)" },
  ],
  copy: {
    title: "WHO WILL WIN?",
    subtitle: "comment your leader",
    winTemplate: "{winner} WINS",
    commentPrompt: "Wrong guesses only",
  },
  audio: {
    id: "world-leaders-audio",
    scaleRootHz: 329.63,
    scaleSemitones: [0, 2, 4, 5, 7, 9, 11],
    masterGain: 0.9,
    ambience: { chordSemitones: [-12, -5, 0, 7], gain: 0.01, waveform: "sawtooth" },
    groove: { bpm: 112, kickGain: 0.5, hatGain: 0.025, bassGain: 0.28, quantize: true },
    reverbMix: 0.18,
    collisionGain: 0.14,
    sfx: {
      convert: { waveform: "sawtooth", instrument: "brass", baseHz: 329.63, decaySec: 0.34, gain: 0.34, pitchBend: 1, brightness: 0.3 },
      eliminateFaction: { waveform: "sine", instrument: "drum", baseHz: 82, decaySec: 0.9, gain: 0.65, pitchBend: 1 },
      milestone: { waveform: "sawtooth", instrument: "brass", baseHz: 659.25, decaySec: 0.55, gain: 0.34, pitchBend: 1, brightness: 0.35 },
      victory: { waveform: "sawtooth", instrument: "brass", baseHz: 659.25, decaySec: 1.1, gain: 0.4, pitchBend: 1, brightness: 0.38 },
    },
  },
  requiresRightsReview: true,
};

/**
 * Meme-flavored arena template with original archetypes and a deliberately
 * silly square-wave sound identity. Swap glyphs, labels and assets per video
 * to chase a trend; flagged for review when third-party memes are used.
 */
export const memeArenaSkin: Skin = {
  id: "meme-arena",
  name: "Meme Arena",
  description: "Funny archetype battle template with retro blip audio.",
  tags: ["meme", "funny", "template"],
  palette: {
    background: "#12081f",
    arena: "#1d0f33",
    grid: "rgba(255,120,255,0.10)",
    text: "#fff0fb",
    accent: "#ff70d9",
  },
  factions: [
    { id: "cat", label: "Cat", glyph: "🐱", color: "#ffb703", glowColor: "rgba(255,183,3,0.55)" },
    { id: "frog", label: "Frog", glyph: "🐸", color: "#80ed99", glowColor: "rgba(128,237,153,0.55)" },
    { id: "banana", label: "Banana", glyph: "🍌", color: "#ffe45e", glowColor: "rgba(255,228,94,0.55)" },
  ],
  copy: {
    title: "MEME WAR",
    subtitle: "only one survives the timeline",
    winTemplate: "{winner} TAKES THE TIMELINE",
    commentPrompt: "Defend your meme",
  },
  audio: {
    id: "meme-arena-audio",
    scaleRootHz: 440,
    scaleSemitones: [0, 3, 5, 7, 10],
    masterGain: 0.8,
    ambience: { chordSemitones: [-12, -9, -5, 0], gain: 0.008, waveform: "square" },
    groove: { bpm: 140, kickGain: 0.38, hatGain: 0.08, bassGain: 0.24, quantize: true },
    reverbMix: 0.08,
    collisionGain: 0.12,
    sfx: {
      convert: { waveform: "square", instrument: "coin", baseHz: 440, decaySec: 0.24, gain: 0.3, pitchBend: 1, brightness: 0.45 },
      eliminateFaction: { waveform: "sine", instrument: "drum", baseHz: 90, decaySec: 0.65, gain: 0.55, pitchBend: 1 },
      milestone: { waveform: "square", instrument: "coin", baseHz: 880, decaySec: 0.35, gain: 0.3, pitchBend: 1 },
      victory: { waveform: "square", instrument: "coin", baseHz: 880, decaySec: 0.7, gain: 0.34, pitchBend: 1 },
    },
  },
  requiresRightsReview: true,
};

/**
 * Creates a registry preloaded with every built-in skin.
 */
export function createBuiltinSkinRegistry(): SkinRegistry {
  const registry = new SkinRegistry();
  for (const skin of [elementalNeonSkin, classicRpsSkin, worldLeadersSkin, memeArenaSkin]) {
    registry.register(skin);
  }
  return registry;
}
