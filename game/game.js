'use strict';
/* Midnight Fishing Midnight Fishing — original fishing game.
Core rules (species table, cast/bite/reel timing, rarity rolls, upgrades,
save (de)serialisation) are environment-free so they can run
under Node; the browser game boots only when a DOM exists.
No network requests, no external libraries. */

// ---------- deterministic RNG (mulberry32) ----------
function mulberry32(seed) {
let a = seed >>> 0;
return function () {
a = (a + 0x6D2B79F5) >>> 0;
let t = a;
t = Math.imul(t ^ (t >>> 15), t | 1);
t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
}

// ---------- catalogue ----------
// Four depth zones; each zone holds one species of every rarity, so a
// rarity roll always has a legal catch at any unlocked depth.
const RARITIES = {
common: { label: 'Common', color: '#9fd8ff', windowMs: 1150},
rare: { label: 'Rare', color: '#6ef2c8', windowMs: 980},
epic: { label: 'Epic', color: '#c99aff', windowMs: 820},
legend: { label: 'Legendary', color: '#ffd76a', windowMs: 680},
};
const RARITY_ORDER = ['common', 'rare', 'epic', 'legend'];
// Chance a hooked fish tears free while reeling in (rod upgrades lower it).
const LOSE_BASE = { common: 0.04, rare: 0.10, epic: 0.18, legend: 0.25};

const SPECIES = [
// depth 0 · Moonlit Shallows
{ id: 'silver', name: 'Silver Minnow', rarity: 'common', depth: 0, value: 15, kg: [0.2, 0.9], color: '#bfe9ff', len: 34},
{ id: 'moonsquid', name: 'Moon Squid', rarity: 'rare', depth: 0, value: 65, kg: [0.8, 2.4], color: '#8ef7e2', len: 46},
{ id: 'pearlkoi', name: 'Pearl Koi', rarity: 'epic', depth: 0, value: 200, kg: [1.5, 4.0], color: '#ffb7d9', len: 54},
{ id: 'starwhale', name: 'Star Whale Calf', rarity: 'legend', depth: 0, value: 650, kg: [8, 20], color: '#ffe9a3', len: 86},
{ id: 'moonjelly', name: 'Moon Jelly', rarity: 'common', depth: 0, value: 20, kg: [0.3, 1.1], color: '#c9f2ff', len: 40},
{ id: 'amberpuffer', name: 'Amber Puffer', rarity: 'rare', depth: 0, value: 85, kg: [0.6, 1.8], color: '#ffcf8a', len: 42},
// depth 1 · Glowing Deep
{ id: 'lantern', name: 'Lanternfish', rarity: 'common', depth: 1, value: 45, kg: [0.6, 1.8], color: '#ffd98a', len: 40},
{ id: 'ribbon', name: 'Ribbon Eel', rarity: 'rare', depth: 1, value: 150, kg: [1.2, 3.6], color: '#7ee8fa', len: 66},
{ id: 'crystal', name: 'Crystal Bream', rarity: 'epic', depth: 1, value: 425, kg: [2.0, 5.5], color: '#d7c4ff', len: 56},
{ id: 'auroray', name: 'Aurora Ray', rarity: 'legend', depth: 1, value: 1300, kg: [6, 15], color: '#9affc4', len: 92},
{ id: 'amethystsquid', name: 'Amethyst Squid', rarity: 'rare', depth: 1, value: 180, kg: [1.5, 4.0], color: '#c9a0ff', len: 58},
{ id: 'manta', name: 'Star Manta', rarity: 'epic', depth: 1, value: 500, kg: [4, 9], color: '#8fd8ff', len: 78},
// depth 2 · Shadow Trench
{ id: 'ghostocto', name: 'Ghost Octopus', rarity: 'common', depth: 2, value: 105, kg: [1.5, 4.5], color: '#7aa8ff', len: 52},
{ id: 'ghostshark', name: 'Ghost Shark', rarity: 'rare', depth: 2, value: 350, kg: [5, 14], color: '#a8c8e8', len: 84},
{ id: 'gemdragon', name: 'Gem Sea Dragon', rarity: 'epic', depth: 2, value: 950, kg: [3, 8], color: '#ff9ad5', len: 70},
{ id: 'nightmare', name: 'Nightmare Angler', rarity: 'legend', depth: 2, value: 2750, kg: [10, 26], color: '#ff8a7a', len: 96},
{ id: 'thundereel', name: 'Thunder Eel', rarity: 'rare', depth: 2, value: 400, kg: [3, 8], color: '#fff07a', len: 74},
{ id: 'bloodocto', name: 'Bloodmoon Octopus', rarity: 'epic', depth: 2, value: 1075, kg: [4, 10], color: '#ff6a8a', len: 60},
// depth 3 · Lightless Abyss
{ id: 'voidscale', name: 'Voidscale Fish', rarity: 'common', depth: 3, value: 240, kg: [2, 6], color: '#b49aff', len: 58},
{ id: 'timesturgeon', name: 'Time Sturgeon', rarity: 'rare', depth: 3, value: 800, kg: [9, 22], color: '#ffe2a8', len: 98},
{ id: 'galaxyjelly', name: 'Galaxy Jelly', rarity: 'epic', depth: 3, value: 2125, kg: [4, 11], color: '#a3f7ff', len: 76},
{ id: 'abyssdragon', name: 'Abyss Dragonfish', rarity: 'legend', depth: 3, value: 6000, kg: [15, 40], color: '#ffd76a', len: 110},
{ id: 'obsidianangler', name: 'Obsidian Angler', rarity: 'rare', depth: 3, value: 900, kg: [8, 18], color: '#8aa0ff', len: 68},
{ id: 'voidwhale', name: 'Void Whale', rarity: 'epic', depth: 3, value: 2375, kg: [12, 28], color: '#b28cff', len: 94},
];
const SPECIES_BY_ID = {};
for (const s of SPECIES) SPECIES_BY_ID[s.id] = s;

// ---------- upgrades: three tracks, three purchasable tiers each ----------
const UPGRADES = {
rod: {
label: 'Rod',
tiers: [
{ name: 'Bamboo Rod', windowBonusMs: 0},
{ name: 'Carbon Rod', windowBonusMs: 200},
{ name: 'Abyss Alloy Rod', windowBonusMs: 420},
{ name: 'Starlight Rod', windowBonusMs: 700},
],
costs: [90, 320, 850],
},
bait: {
label: 'Bait',
tiers: [
{ name: 'Breadcrumbs', waitFactor: 1.0, rareBonus: 0},
{ name: 'Glowing Shrimp', waitFactor: 0.8, rareBonus: 0.04},
{ name: 'Fluor Krill', waitFactor: 0.62, rareBonus: 0.09},
{ name: 'Stardust Bait', waitFactor: 0.45, rareBonus: 0.15},
],
costs: [75, 270, 720],
},
depth: {
label: 'Depth',
tiers: [
{ name: 'Moonlit Shallows', metres: 10},
{ name: 'Glowing Deep', metres: 60},
{ name: 'Shadow Trench', metres: 200},
{ name: 'Lightless Abyss', metres: 800},
],
costs: [120, 420, 1050],
},
};
const TRACKS = ['rod', 'bait', 'depth'];
const MAX_LEVEL = 3;

// ---------- state ----------
function createState() {
return {
coins: 0,
levels: { rod: 0, bait: 0, depth: 0},
zone: null, // chosen fishing zone (null = deepest unlocked)
collection: {}, // speciesId -> times caught
stats: { casts: 0, caught: 0, escaped: 0, early: 0, earned: 0, bestValue: 0, missed: 0},
miss: false, // this cast draws no bite at all
phase: 'idle', // idle | waiting | biting | caught
castAt: 0, biteAt: 0, biteDeadline: 0,
fish: null, // the fish on the line / just caught
};
}

function zoneOf(state) {
const z = state.zone;
return Number.isInteger(z) && z >= 0 && z <= state.levels.depth ? z : state.levels.depth;
}

function unlockedSpecies(state) {
const zone = zoneOf(state);
return SPECIES.filter((s) => s.depth <= zone);
}

// Rarity weights; better bait shifts mass from common towards the top end.
function rarityWeights(state) {
const b = UPGRADES.bait.tiers[state.levels.bait].rareBonus;
return {
common: 62 - b * 100,
rare: 26 + b * 55,
epic: 9 + b * 32,
legend: 3 + b * 13,
};
}

function rollFish(state, rng) {
rng = rng || Math.random;
const weights = rarityWeights(state);
let total = 0;
for (const r of RARITY_ORDER) total += weights[r];
let roll = rng() * total;
let rarity = 'common';
for (const r of RARITY_ORDER) {
roll -= weights[r];
if (roll < 0) { rarity = r; break;}
}
// Among unlocked species of that rarity, deeper zones bite more often.
const pool = unlockedSpecies(state).filter((s) => s.rarity === rarity);
let poolTotal = 0;
for (const s of pool) poolTotal += 1 + s.depth;
let pick = rng() * poolTotal;
let species = pool[pool.length - 1];
for (const s of pool) {
pick -= 1 + s.depth;
if (pick < 0) { species = s; break;}
}
const kg = species.kg[0] + rng() * (species.kg[1] - species.kg[0]);
const sizeFactor = 0.85 + ((kg - species.kg[0]) / (species.kg[1] - species.kg[0])) * 0.6;
return {
speciesId: species.id,
name: species.name,
rarity: species.rarity,
depth: species.depth,
color: species.color,
len: species.len,
kg: Math.round(kg * 10) / 10,
value: Math.max(1, Math.round(species.value * sizeFactor)),
};
}

const SINK_MS = 800; // hook sinking time after a cast
const APPROACH_MS = 1800; // how long the biting fish is visible, swimming in

function waitMs(state, rng) {
rng = rng || Math.random;
const factor = UPGRADES.bait.tiers[state.levels.bait].waitFactor;
return 2600 + Math.round(rng() * 3000 * factor); // never shorter than sink + approach
}

function biteWindowMs(state, fish) {
return RARITIES[fish.rarity].windowMs +
UPGRADES.rod.tiers[state.levels.rod].windowBonusMs;
}

// ---------- core loop: cast -> wait -> bite window -> reel ----------
// All functions take an explicit clock (ms) so Node tests drive time.
function cast(state, now, rng) {
if (state.phase!== 'idle') return null;
state.fish = rollFish(state, rng);
state.miss = (rng || Math.random)() < Math.max(0.03, 0.14 - 0.03 * state.levels.bait);
state.castAt = now;
state.biteAt = now + waitMs(state, rng);
state.biteDeadline = state.biteAt + biteWindowMs(state, state.fish);
state.phase = 'waiting';
state.stats.casts++;
return state.fish;
}

// Advance time; returns 'bite' | 'escaped' | null for the UI/sound layer.
function update(state, now) {
if (state.phase === 'waiting' && now >= state.biteAt) {
if (state.miss) {
state.phase = 'idle';
state.fish = null;
state.miss = false;
state.stats.missed++;
return 'nothing';
}
state.phase = 'biting';
if (now > state.biteDeadline) return escape(state);
return 'bite';
}
if (state.phase === 'biting' && now > state.biteDeadline) return escape(state);
return null;
}

function escape(state) {
state.phase = 'idle';
state.fish = null;
state.stats.escaped++;
return 'escaped';
}

// Click / space. Returns 'caught' | 'early' | 'dismissed' | null.
function reel(state, now, rng) {
if (state.phase === 'caught') {
state.phase = 'idle';
state.fish = null;
return 'dismissed';
}
if (state.phase === 'waiting') {
// Yanked too soon: the fish spooks and is gone.
state.phase = 'idle';
state.fish = null;
state.stats.early++;
return 'early';
}
if (state.phase!== 'biting') return null;
if (now > state.biteDeadline) { escape(state); return 'escaped';}
const fish = state.fish;
const loseP = Math.max(0.02, LOSE_BASE[fish.rarity] - 0.04 * state.levels.rod);
if ((rng || Math.random)() < loseP) {
state.phase = 'idle';
state.fish = null;
state.stats.escaped++;
return 'lost';
}
state.coins += fish.value; // sold on the spot
state.stats.caught++;
state.stats.earned += fish.value;
if (fish.value > state.stats.bestValue) state.stats.bestValue = fish.value;
state.collection[fish.speciesId] = (state.collection[fish.speciesId] || 0) + 1;
state.phase = 'caught';
return 'caught';
}

// ---------- shop ----------
function nextCost(state, track) {
const lv = state.levels[track];
return lv >= MAX_LEVEL? null: UPGRADES[track].costs[lv];
}

function buyUpgrade(state, track) {
if (!UPGRADES[track]) return false;
const cost = nextCost(state, track);
if (cost === null || state.coins < cost) return false;
state.coins -= cost;
state.levels[track]++;
if (track === 'depth') state.zone = null;
return true;
}

function collectionProgress(state) {
let found = 0;
let caught = 0;
for (const s of SPECIES) {
const n = state.collection[s.id] || 0;
if (n > 0) found++;
caught += n;
}
return { found, total: SPECIES.length, caught};
}

// ---------- save file (localStorage payload, validated on load) ----------
function serialize(state) {
return JSON.stringify({
v: 1,
coins: state.coins,
levels: state.levels,
zone: state.zone,
collection: state.collection,
stats: state.stats,
});
}

function deserialize(text) {
const state = createState();
let data;
try { data = JSON.parse(text);} catch (e) { return state;}
if (!data || typeof data!== 'object') return state;
const nonNegInt = (v, cap) =>
Number.isFinite(v)? Math.min(cap, Math.max(0, Math.floor(v))): 0;
state.coins = nonNegInt(data.coins, 1e9);
if (Number.isInteger(data.zone)) state.zone = nonNegInt(data.zone, MAX_LEVEL);
if (data.levels && typeof data.levels === 'object') {
for (const t of TRACKS) state.levels[t] = nonNegInt(data.levels[t], MAX_LEVEL);
}
if (data.collection && typeof data.collection === 'object') {
for (const id of Object.keys(data.collection)) {
if (SPECIES_BY_ID[id]) {
const n = nonNegInt(data.collection[id], 1e6);
if (n > 0) state.collection[id] = n;
}
}
}
if (data.stats && typeof data.stats === 'object') {
for (const k of Object.keys(state.stats)) {
state.stats[k] = nonNegInt(data.stats[k], 1e9);
}
}
return state;
}

if (typeof module!== 'undefined' && module.exports) {
module.exports = {
mulberry32, RARITIES, RARITY_ORDER, SPECIES, SPECIES_BY_ID,
UPGRADES, TRACKS, MAX_LEVEL, createState, unlockedSpecies,
rarityWeights, rollFish, waitMs, biteWindowMs,
cast, update, reel, nextCost, buyUpgrade, collectionProgress,
serialize, deserialize,
};
}

// ================= browser game =================
if (typeof document!== 'undefined') {
const $ = (id) => document.getElementById(id);
const canvas = $('sea');
const ctx = canvas.getContext('2d');
if (!ctx.roundRect) {
CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h);};
}
const W = canvas.width;
const H = canvas.height;
const SURFACE = 168; // waterline y
const SAVE_KEY = 'midnight-fishing-save-v1';

const params = new URLSearchParams(location.search);
const shot = params.get('shot'); //?shot=1..4 deterministic promo states

let state = createState();
if (!shot) {
try {
const saved = localStorage.getItem(SAVE_KEY);
if (saved) state = deserialize(saved);
} catch (e) { /* private mode: play unsaved */}
}
let soundOn = true;
let toast = 'Click the sea to cast → click again the moment "!" appears';
let toastUntil = 0;
let showDex = false;
let caughtAt = 0;
let bobberX = 640;
let hookOff = 0; // per-cast random hook depth offset (px)
let approachDir = -1; // which side the target fish swims in from
// Hook sinks below the surface; deeper upgrade = deeper hook layer.
const HOOK_DEPTHS = [78, 148, 228, 312]; // px below the waterline

function save() {
if (shot) return;
try { localStorage.setItem(SAVE_KEY, serialize(state));} catch (e) { /* ignore */}
}

// ----- WebAudio blips (created lazily on first gesture) -----
let audio = null;
function tone(freq, dur, type, gain, delay, slideTo) {
if (!soundOn) return;
try {
if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
if (audio.state === 'suspended') audio.resume();
const t0 = audio.currentTime + (delay || 0);
const osc = audio.createOscillator();
const g = audio.createGain();
osc.type = type || 'sine';
osc.frequency.setValueAtTime(freq, t0);
if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
g.gain.setValueAtTime(gain || 0.12, t0);
g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
osc.connect(g).connect(audio.destination);
osc.start(t0);
osc.stop(t0 + dur + 0.02);
} catch (e) { /* no audio: stay silent */}
}
const sfx = {
cast() { tone(700, 0.35, 'sine', 0.07, 0, 180); tone(320, 0.18, 'triangle', 0.1, 0.32, 140);},
bite() { tone(1320, 0.12, 'square', 0.06); tone(1760, 0.16, 'square', 0.06, 0.1);},
caught(rarity) {
const base = { common: 523, rare: 587, epic: 659, legend: 784}[rarity] || 523;
[0, 4, 7, 12].forEach((semi, i) =>
tone(base * Math.pow(2, semi / 12), 0.28, 'triangle', 0.13, i * 0.09));
if (rarity === 'legend') tone(base * 2, 0.6, 'sine', 0.12, 0.4);
},
fail() { tone(220, 0.35, 'sawtooth', 0.05, 0, 110);},
buy() { tone(988, 0.12, 'square', 0.07); tone(1319, 0.22, 'square', 0.07, 0.09);},
};

// ----- ambient glowing school + plankton (pure decoration) -----
const decoRng = mulberry32(20261213);
const school = [];
for (let i = 0; i < 30; i++) {
const sp = SPECIES[Math.floor(decoRng() * SPECIES.length)];
school.push({
x: decoRng() * W, y: SURFACE + 40 + decoRng() * (H - SURFACE - 90),
dir: decoRng() < 0.5? 1: -1, speed: 0.25 + decoRng() * 0.7,
len: 16 + decoRng() * 30, color: sp.color, id: sp.id, phase: decoRng() * 6.28,
bob: 4 + decoRng() * 10,
});
}
const plankton = [];
for (let i = 0; i < 110; i++) {
plankton.push({ x: decoRng() * W, y: SURFACE + decoRng() * (H - SURFACE),
r: 0.8 + decoRng() * 1.8, phase: decoRng() * 6.28});
}
const stars = [];
for (let i = 0; i < 130; i++) {
stars.push({ x: decoRng() * W, y: decoRng() * (SURFACE - 26),
r: 0.6 + decoRng() * 1.4, phase: decoRng() * 6.28});
}
const bubbles = [];

const SHAPE_OF = { moonsquid: 'squid', pearlkoi: 'koi', starwhale: 'whale', lantern: 'lantern',
ribbon: 'eel', crystal: 'bream', auroray: 'ray', ghostocto: 'octo', ghostshark: 'shark',
gemdragon: 'dragon', nightmare: 'angler', timesturgeon: 'shark', galaxyjelly: 'jelly',
abyssdragon: 'dragon', moonjelly: 'jelly', amberpuffer: 'puffer', amethystsquid: 'squid',
manta: 'ray', thundereel: 'eel', bloodocto: 'octo', obsidianangler: 'angler', voidwhale: 'whale'};

function drawFish(x, y, len, color, dir, wiggle, alpha, id) {
const shape = SHAPE_OF[id] || 'fish';
const L = len;
const sw = Math.sin(wiggle);
ctx.save();
ctx.translate(x, y);
ctx.scale(dir, 1);
ctx.globalAlpha = alpha == null? 1: alpha;
ctx.shadowColor = color;
ctx.shadowBlur = 16;
ctx.fillStyle = color;
ctx.strokeStyle = color;
ctx.lineCap = 'round';
ctx.lineJoin = 'round';
const ell = (cx, cy, rx, ry) => { ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, 6.29); ctx.fill();};
const tri = (a, b, c, d, e, f) => { ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.lineTo(e, f); ctx.closePath(); ctx.fill();};
let ex = L * 0.3, ey = -L * 0.06, er = Math.max(1.6, L * 0.045), stripe = false;
if (shape === 'squid' || shape === 'octo') {
const oct = shape === 'octo';
const n = oct? 6: 5;
ctx.lineWidth = Math.max(1.5, L * 0.035);
for (let i = 0; i < n; i++) {
const k = i - (n - 1) / 2;
const ph = sw * (i % 2? 1: -1);
ctx.beginPath();
ctx.moveTo(-L * 0.2, k * L * 0.05);
ctx.quadraticCurveTo(-L * 0.42, k * L * 0.1 + ph * L * 0.06, -L * (oct? 0.55: 0.68), k * L * 0.13 + ph * L * 0.1);
ctx.stroke();
}
if (oct) { ell(L * 0.05, -L * 0.02, L * 0.36, L * 0.3); ex = L * 0.2; ey = -L * 0.08; er = L * 0.06;}
else {
tri(-L * 0.3, 0, -L * 0.5, -L * 0.2, -L * 0.5, L * 0.2);
ell(-L * 0.02, 0, L * 0.4, L * 0.17);
ell(L * 0.34, 0, L * 0.17, L * 0.14);
ex = L * 0.36; ey = -L * 0.03;
}
} else if (shape === 'jelly') {
ctx.beginPath();
ctx.ellipse(0, -L * 0.08, L * 0.42, L * 0.34 * (1 + 0.08 * sw), 0, Math.PI, 0);
ctx.fill();
ctx.lineWidth = Math.max(1.4, L * 0.025);
for (let i = 0; i < 5; i++) {
const tx = -L * 0.3 + i * L * 0.15;
ctx.beginPath();
ctx.moveTo(tx, -L * 0.06);
ctx.bezierCurveTo(tx + sw * L * 0.06, L * 0.1, tx - sw * L * 0.06, L * 0.25, tx + sw * L * 0.05, L * 0.4);
ctx.stroke();
}
er = 0;
} else if (shape === 'ray') {
const flap = sw * L * 0.08;
ctx.beginPath();
ctx.moveTo(L * 0.5, 0);
ctx.quadraticCurveTo(L * 0.05, -L * 0.8 - flap, -L * 0.3, -L * 0.04);
ctx.lineTo(-L * 0.3, L * 0.04);
ctx.quadraticCurveTo(L * 0.05, L * 0.8 + flap, L * 0.5, 0);
ctx.fill();
ctx.lineWidth = Math.max(1.5, L * 0.03);
ctx.beginPath();
ctx.moveTo(-L * 0.3, 0);
ctx.quadraticCurveTo(-L * 0.55, sw * L * 0.08, -L * 0.78, sw * L * 0.14);
ctx.stroke();
ex = L * 0.33; ey = -L * 0.05;
} else if (shape === 'eel' || shape === 'dragon') {
const dr = shape === 'dragon';
const th = L * (dr? 0.15: 0.1);
const pts = [];
for (let i = 0; i <= 12; i++) pts.push([L * 0.5 - i * L / 12, Math.sin(wiggle + i * 0.55) * L * (dr? 0.08: 0.07) * (0.4 + i / 12)]);
ctx.lineWidth = th;
ctx.beginPath();
pts.forEach((q, i) => { if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]);});
ctx.stroke();
if (dr) for (let i = 1; i < 12; i += 2) {
const q = pts[i];
tri(q[0] - L * 0.03, q[1] - th / 2, q[0] + L * 0.03, q[1] - th / 2, q[0], q[1] - th / 2 - L * 0.09);
}
ex = pts[0][0] - L * 0.04; ey = pts[0][1] - th * 0.15; er = Math.max(1.6, th * 0.28);
} else if (shape === 'whale') {
const t = sw * L * 0.08;
ell(0, 0, L * 0.42, L * 0.27);
ctx.lineWidth = L * 0.1;
ctx.beginPath(); ctx.moveTo(-L * 0.3, 0); ctx.lineTo(-L * 0.5, t * 0.5); ctx.stroke();
tri(-L * 0.48, t * 0.5, -L * 0.74, -L * 0.22 + t, -L * 0.64, t * 0.6);
tri(-L * 0.48, t * 0.5, -L * 0.74, L * 0.22 + t, -L * 0.64, t * 0.6);
tri(0, L * 0.12, -L * 0.18, L * 0.34, L * 0.14, L * 0.2);
stripe = true; ex = L * 0.28; ey = -L * 0.07;
} else if (shape === 'shark') {
const t = sw * L * 0.1;
tri(-L * 0.4, 0, -L * 0.76, -L * 0.34 + t, -L * 0.6, 0);
tri(-L * 0.4, 0, -L * 0.66, L * 0.2 + t, -L * 0.55, 0);
ell(0, 0, L * 0.5, L * 0.15);
tri(L * 0.12, -L * 0.12, -L * 0.12, -L * 0.12, -L * 0.06, -L * 0.36);
tri(L * 0.04, L * 0.1, -L * 0.12, L * 0.28, L * 0.0, L * 0.12);
stripe = true; ex = L * 0.34; ey = -L * 0.04;
} else if (shape === 'puffer') {
const t = sw * L * 0.1;
tri(-L * 0.36, 0, -L * 0.6, -L * 0.16 + t, -L * 0.6, L * 0.16 + t);
ell(0, 0, L * 0.4, L * 0.34);
ctx.lineWidth = Math.max(1, L * 0.02);
for (let i = 0; i < 12; i++) {
const a = i * Math.PI / 6;
const px = Math.cos(a) * L * 0.4, py = Math.sin(a) * L * 0.34;
ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px * 1.2, py * 1.2); ctx.stroke();
}
stripe = true; ex = L * 0.22; ey = -L * 0.08; er = Math.max(1.8, L * 0.06);
} else if (shape === 'angler') {
const t = sw * L * 0.08;
tri(-L * 0.3, 0, -L * 0.62, -L * 0.22 + t, -L * 0.62, L * 0.22 + t);
ell(0, 0, L * 0.4, L * 0.3);
ctx.lineWidth = Math.max(1.5, L * 0.03);
const lx = L * 0.58 + sw * 2, ly = -L * 0.42;
ctx.beginPath(); ctx.moveTo(L * 0.18, -L * 0.26); ctx.quadraticCurveTo(L * 0.4, -L * 0.6, lx, ly); ctx.stroke();
ctx.fillStyle = '#fff3b0'; ctx.shadowColor = '#ffe680'; ctx.shadowBlur = 22;
ctx.beginPath(); ctx.arc(lx, ly, Math.max(3, L * 0.05), 0, 6.29); ctx.fill();
ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 16;
ex = L * 0.22; ey = -L * 0.1; er = Math.max(2, L * 0.06);
} else {
const koi = shape === 'koi';
const hy = shape === 'bream'? 0.34: 0.24;
const tail = sw * L * 0.16;
const tl = koi? 0.9: 0.72;
const tw = koi? 0.4: 0.3;
tri(-L * 0.42, 0, -L * tl, -L * tw + tail, -L * tl, L * tw + tail);
ell(0, 0, L * 0.5, L * hy);
tri(L * 0.2, -L * hy * 0.85, -L * 0.2, -L * hy * 0.85, -L * 0.02, -L * (hy + (koi? 0.3: 0.17)));
tri(0, L * hy * 0.8, -L * 0.18, L * (hy + 0.14), L * 0.12, L * hy * 0.85);
stripe = true;
}
ctx.shadowBlur = 0;
if (stripe) {
ctx.fillStyle = 'rgba(255,255,255,.85)'; // belly light stripe
ell(L * 0.05, L * 0.07, L * 0.34, L * 0.09);
}
if (shape === 'koi') {
ctx.fillStyle = 'rgba(255,110,130,.8)';
ell(-L * 0.12, -L * 0.06, L * 0.1, L * 0.06);
ell(L * 0.1, -L * 0.02, L * 0.07, L * 0.05);
} else if (shape === 'lantern') {
ctx.fillStyle = '#fffbe0';
for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.arc(-L * 0.25 + i * L * 0.1, L * 0.13, Math.max(1, L * 0.02), 0, 6.29); ctx.fill();}
} else if (shape === 'angler') {
ctx.strokeStyle = '#0a1226'; ctx.lineWidth = 2;
ctx.beginPath(); ctx.moveTo(L * 0.4, L * 0.02); ctx.lineTo(L * 0.1, L * 0.12); ctx.stroke();
ctx.fillStyle = '#ffffff';
for (let i = 0; i < 3; i++) {
const px = L * 0.36 - i * L * 0.08, py = L * 0.04 + i * L * 0.03;
tri(px, py, px - L * 0.025, py + L * 0.07, px - L * 0.05, py + L * 0.015);
}
}
if (er > 0) {
ctx.fillStyle = '#0a1226'; // eye
ctx.beginPath();
ctx.arc(ex, ey, er, 0, 6.29);
ctx.fill();
}
ctx.restore();
}

const DEPTH_TINTS = [
['#123a63', '#0a2444', '#051630'],
['#0d2f57', '#071e3d', '#030f24'],
['#0a2447', '#051630', '#020a1a'],
['#071a38', '#030f24', '#010612'],
];

function draw(now) {
const t = now / 1000;
// sky
const sky = ctx.createLinearGradient(0, 0, 0, SURFACE);
sky.addColorStop(0, '#060a24');
sky.addColorStop(1, '#16264d');
ctx.fillStyle = sky;
ctx.fillRect(0, 0, W, SURFACE);
for (const s of stars) {
ctx.globalAlpha = 0.35 + 0.6 * Math.abs(Math.sin(t * 0.9 + s.phase));
ctx.fillStyle = '#dfeaff';
ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 6.29); ctx.fill();
}
ctx.globalAlpha = 1;
// moon + halo
const moon = ctx.createRadialGradient(822, 62, 8, 822, 62, 120);
moon.addColorStop(0, 'rgba(255,244,200,.5)');
moon.addColorStop(1, 'rgba(255,244,200,0)');
ctx.fillStyle = moon;
ctx.fillRect(680, 0, 280, SURFACE);
ctx.fillStyle = '#fdf3cf';
ctx.shadowColor = '#ffeeb0';
ctx.shadowBlur = 34;
ctx.beginPath(); ctx.arc(822, 62, 30, 0, 6.29); ctx.fill();
ctx.shadowBlur = 0;
ctx.fillStyle = 'rgba(210,190,140,.5)';
ctx.beginPath(); ctx.arc(810, 54, 6, 0, 6.29); ctx.fill();
ctx.beginPath(); ctx.arc(834, 74, 4.5, 0, 6.29); ctx.fill();

// sea
const tint = DEPTH_TINTS[zoneOf(state)];
const sea = ctx.createLinearGradient(0, SURFACE, 0, H);
sea.addColorStop(0, tint[0]);
sea.addColorStop(0.55, tint[1]);
sea.addColorStop(1, tint[2]);
ctx.fillStyle = sea;
ctx.fillRect(0, SURFACE, W, H - SURFACE);
// moonlight column on the water
const col = ctx.createLinearGradient(760, 0, 884, 0);
col.addColorStop(0, 'rgba(255,240,190,0)');
col.addColorStop(0.5, 'rgba(255,240,190,.13)');
col.addColorStop(1, 'rgba(255,240,190,0)');
ctx.fillStyle = col;
ctx.fillRect(760, SURFACE, 124, H - SURFACE);
// surface waves
ctx.strokeStyle = 'rgba(160,210,255,.55)';
ctx.lineWidth = 2;
ctx.beginPath();
for (let x = 0; x <= W; x += 8) {
const y = SURFACE + Math.sin(x * 0.03 + t * 1.7) * 2.4;
if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
}
ctx.stroke();

// plankton sparkle
for (const p of plankton) {
ctx.globalAlpha = 0.15 + 0.5 * Math.abs(Math.sin(t * 1.3 + p.phase));
ctx.fillStyle = '#aee6ff';
ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.29); ctx.fill();
}
ctx.globalAlpha = 1;

// glowing school
for (const f of school) {
if (!shot) {
f.x += f.dir * f.speed;
if (f.x > W + 60) f.x = -60;
if (f.x < -60) f.x = W + 60;
}
const y = f.y + Math.sin(t * 1.4 + f.phase) * f.bob;
drawFish(f.x, y, f.len, f.color, f.dir, t * 6 + f.phase, 0.75, f.id);
}

// bubbles from the bobber while waiting / biting
if (!shot && (state.phase === 'waiting' || state.phase === 'biting') &&
Math.random() < 0.25) {
bubbles.push({ x: bobberX + (Math.random() - 0.5) * 30,
y: SURFACE + HOOK_DEPTHS[zoneOf(state)] + Math.random() * 40,
r: 1.5 + Math.random() * 3});
}
for (let i = bubbles.length - 1; i >= 0; i--) {
const b = bubbles[i];
if (!shot) b.y -= 0.9;
if (b.y < SURFACE + 4) { bubbles.splice(i, 1); continue;}
ctx.strokeStyle = 'rgba(190,230,255,.7)';
ctx.lineWidth = 1;
ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 6.29); ctx.stroke();
}

drawBoat(t);
if (state.phase === 'waiting' || state.phase === 'biting') drawLine(t, now);
if (state.phase === 'caught' && state.fish) drawCatch(t, now);
if (showDex) drawDex();
drawToast(now);
}

function drawBoat(t) {
const bob = Math.sin(t * 1.5) * 3;
const bx = 196;
const by = SURFACE - 6 + bob;
ctx.save();
// lantern glow
const glow = ctx.createRadialGradient(bx + 66, by - 46, 4, bx + 66, by - 46, 95);
glow.addColorStop(0, 'rgba(255,196,92,.55)');
glow.addColorStop(1, 'rgba(255,196,92,0)');
ctx.fillStyle = glow;
ctx.fillRect(bx - 40, by - 150, 220, 190);
// hull
ctx.fillStyle = '#3a2a1e';
ctx.beginPath();
ctx.moveTo(bx - 92, by - 16);
ctx.lineTo(bx + 96, by - 16);
ctx.lineTo(bx + 68, by + 18);
ctx.lineTo(bx - 58, by + 18);
ctx.closePath();
ctx.fill();
ctx.fillStyle = '#57402c';
ctx.fillRect(bx - 92, by - 22, 188, 8);
// fisherman silhouette: legs, coat, head, hat
ctx.fillStyle = '#141c33';
ctx.fillRect(bx - 26, by - 52, 30, 32); // coat
ctx.beginPath(); ctx.arc(bx - 11, by - 64, 11, 0, 6.29); ctx.fill(); // head
ctx.fillRect(bx - 28, by - 76, 34, 5); // hat brim
ctx.fillRect(bx - 20, by - 88, 18, 13); // hat top
ctx.strokeStyle = '#141c33';
ctx.lineWidth = 7;
ctx.lineCap = 'round';
ctx.beginPath(); ctx.moveTo(bx + 2, by - 46); ctx.lineTo(bx + 34, by - 34); ctx.stroke(); // arm
// lantern on a post
ctx.strokeStyle = '#2a1f16';
ctx.lineWidth = 4;
ctx.beginPath(); ctx.moveTo(bx + 66, by - 18); ctx.lineTo(bx + 66, by - 58); ctx.stroke();
ctx.fillStyle = '#ffcf7d';
ctx.shadowColor = '#ffb84d';
ctx.shadowBlur = 26;
ctx.beginPath(); ctx.arc(bx + 66, by - 46, 9, 0, 6.29); ctx.fill();
ctx.shadowBlur = 0;
// rod (bends harder while a fish bites)
const bend = state.phase === 'biting'? 26: state.phase === 'waiting'? 8: 0;
ctx.strokeStyle = '#6b4a2c';
ctx.lineWidth = 3.5;
ctx.beginPath();
ctx.moveTo(bx + 30, by - 36);
ctx.quadraticCurveTo(bx + 120, by - 108 + bend * 0.4, bx + 196, by - 96 + bend);
ctx.stroke();
ctx.restore();
return { tipX: bx + 196, tipY: by - 96 + bend};
}

function rodTip(t) {
const bob = Math.sin(t * 1.5) * 3;
const bend = state.phase === 'biting'? 26: state.phase === 'waiting'? 8: 0;
return { x: 196 + 196, y: SURFACE - 6 + bob - 96 + bend};
}

function drawLine(t, now) {
const tip = rodTip(t);
const biting = state.phase === 'biting';
const dip = biting? 13 + Math.sin(t * 26) * 3: Math.sin(t * 2.2) * 2.5;
const by = SURFACE + 4 + dip;
ctx.strokeStyle = 'rgba(230,242,255,.75)';
ctx.lineWidth = 1.4;
ctx.beginPath();
ctx.moveTo(tip.x, tip.y);
ctx.quadraticCurveTo((tip.x + bobberX) / 2, Math.max(tip.y, by) + 26, bobberX, by);
ctx.stroke();
// ripples
for (let i = 0; i < 3; i++) {
const r = 12 + ((t * 22 + i * 15) % 42);
ctx.strokeStyle = 'rgba(170,220,255,' + (0.5 - r / 110) + ')';
ctx.lineWidth = 1.6;
ctx.beginPath();
ctx.ellipse(bobberX, SURFACE + 5, r, r * 0.26, 0, 0, 6.29);
ctx.stroke();
}
// The hook hangs deep below the bobber on a leader line; the target
// fish swims through its layer towards the bait and only bites when
// its mouth actually reaches the hook (progress 1 == biteAt).
const hookX = bobberX;
const sink = Math.min(1, Math.max(0, (now - state.castAt) / SINK_MS));
const sinkE = 1 - Math.pow(1 - sink, 3); // hook sinks after the cast
const hookY = SURFACE + 12 + (HOOK_DEPTHS[zoneOf(state)] + hookOff - 12) * sinkE + dip;
const rem = state.biteAt - now;
// The fish only shows up late: after the hook has sunk, swimming in from the dark.
if (state.fish && (biting || (!state.miss && rem <= APPROACH_MS))) {
const len = state.fish.len;
const contactCx = hookX - approachDir * len * 0.5; // mouth == hook
let cx = contactCx;
let cy = hookY;
let alpha = 0.95;
if (!biting) {
const p = Math.min(1, Math.max(0, 1 - rem / APPROACH_MS));
const ease = 0.6 * p + 0.4 * p * p * (3 - 2 * p); // steady swim, slows near the bait
const startCx = approachDir > 0? -len: W + len; // enters from off-screen
cx = startCx + (contactCx - startCx) * ease;
cy = hookY + (1 - ease) * 30 + Math.sin(t * 3.2 + len) * 7 * (1 - p);
}
drawFish(cx, cy, len, state.fish.color, approachDir,
biting ? t * 16 : t * 8, alpha, state.fish.speciesId);
}
// leader line from bobber down to the hook
ctx.strokeStyle = 'rgba(230,242,255,.55)';
ctx.lineWidth = 1.2;
ctx.beginPath();
ctx.moveTo(bobberX, by + 6);
ctx.lineTo(hookX, hookY - 14);
ctx.stroke();
// hook + glowing bait at the exact mouth-contact point
ctx.strokeStyle = '#dfe9f5';
ctx.lineWidth = 2.6;
ctx.lineCap = 'round';
ctx.beginPath();
ctx.moveTo(hookX, hookY - 14);
ctx.lineTo(hookX, hookY + 3);
ctx.quadraticCurveTo(hookX, hookY + 13, hookX - 10, hookY + 9);
ctx.stroke();
ctx.fillStyle = '#ffd76a';
ctx.shadowColor = '#ffb84d';
ctx.shadowBlur = 14;
ctx.beginPath(); ctx.arc(hookX, hookY, 4.5, 0, 6.29); ctx.fill();
ctx.shadowBlur = 0;
// bobber
ctx.fillStyle = '#ff5a5a';
ctx.shadowColor = '#ff5a5a';
ctx.shadowBlur = biting? 20: 8;
ctx.beginPath(); ctx.arc(bobberX, by, 7, Math.PI, 0); ctx.fill();
ctx.fillStyle = '#f4f8ff';
ctx.beginPath(); ctx.arc(bobberX, by, 7, 0, Math.PI); ctx.fill();
ctx.shadowBlur = 0;
if (biting) {
// shrinking ring = remaining bite window; big "!" above the bobber
const total = state.biteDeadline - state.biteAt;
const left = Math.max(0, state.biteDeadline - now);
const frac = total > 0? left / total: 0;
ctx.strokeStyle = frac > 0.35? '#6ef2c8': '#ff6a6a';
ctx.lineWidth = 5;
ctx.beginPath();
ctx.arc(bobberX, by - 58, 26, -Math.PI / 2, -Math.PI / 2 + frac * 6.29);
ctx.stroke();
ctx.fillStyle = '#ffe066';
ctx.font = 'bold 44px "Segoe UI", sans-serif';
ctx.textAlign = 'center';
ctx.shadowColor = '#ffb84d';
ctx.shadowBlur = 18;
ctx.fillText('!', bobberX, by - 42);
ctx.shadowBlur = 0;
}
}

function drawCatch(t, now) {
const fish = state.fish;
const rarity = RARITIES[fish.rarity];
const age = shot? 900: now - caughtAt;
const pop = Math.min(1, age / 320);
const scale = 0.6 + 0.4 * pop + Math.sin(t * 3) * 0.02;
const cx = W / 2 + 90;
const cy = 330;
ctx.save();
ctx.fillStyle = 'rgba(4,10,26,.55)';
ctx.fillRect(0, SURFACE, W, H - SURFACE);
const halo = ctx.createRadialGradient(cx, cy, 10, cx, cy, 240);
halo.addColorStop(0, rarity.color + '55');
halo.addColorStop(1, rarity.color + '00');
ctx.fillStyle = halo;
ctx.fillRect(cx - 260, cy - 260, 520, 520);
drawFish(cx, cy + 18, fish.len * 2.1 * scale, fish.color, 1, t * 7, 1, fish.speciesId);
ctx.textAlign = 'center';
ctx.fillStyle = rarity.color;
ctx.font = 'bold 21px "Segoe UI", "Microsoft YaHei", sans-serif';
ctx.fillText('★ ' + rarity.label + ' ★', cx, cy - 130);
ctx.fillStyle = '#ffffff';
ctx.font = 'bold 46px "Segoe UI", "Microsoft YaHei", sans-serif';
ctx.shadowColor = rarity.color;
ctx.shadowBlur = 22;
ctx.fillText(fish.name, cx, cy - 86);
ctx.shadowBlur = 0;
ctx.font = '24px "Segoe UI", "Microsoft YaHei", sans-serif';
ctx.fillStyle = '#ffe9a3';
ctx.fillText(fish.kg.toFixed(1) + ' kg · sold +' + fish.value + ' coins', cx, cy + 132);
ctx.font = '17px "Segoe UI", "Microsoft YaHei", sans-serif';
ctx.fillStyle = '#bcd2f5';
ctx.fillText('Click or press Space to cast again', cx, cy + 164);
ctx.restore();
}

function drawDex() {
const x0 = 40;
const y0 = 184;
const w = 880;
const h = 356;
ctx.save();
ctx.fillStyle = 'rgba(6,14,34,.93)';
ctx.strokeStyle = '#3d5a8f';
ctx.lineWidth = 2;
ctx.beginPath();
ctx.roundRect(x0, y0, w, h, 14);
ctx.fill();
ctx.stroke();
const prog = collectionProgress(state);
ctx.fillStyle = '#ffd98a';
ctx.font = 'bold 24px "Segoe UI", "Microsoft YaHei", sans-serif';
ctx.textAlign = 'left';
ctx.fillText('Deep-Sea Dex ' + prog.found + ' / ' + prog.total, x0 + 22, y0 + 40);
ctx.font = '15px "Segoe UI", "Microsoft YaHei", sans-serif';
ctx.fillStyle = '#93a8d0';
ctx.fillText('Total caught ' + prog.caught + ' · press B to close', x0 + 250, y0 + 40);
SPECIES.forEach((s, i) => {
const col = i % 6;
const row = Math.floor(i / 6);
const cx = x0 + 78 + col * 144;
const cy = y0 + 86 + row * 72;
const n = state.collection[s.id] || 0;
const locked = s.depth > state.levels.depth;
if (n > 0) {
drawFish(cx, cy, 54, s.color, 1, 2.2, 1, s.id);
ctx.fillStyle = '#eaf2ff';
ctx.font = 'bold 16px "Segoe UI", "Microsoft YaHei", sans-serif';
ctx.textAlign = 'center';
ctx.fillText(s.name, cx, cy + 30);
ctx.fillStyle = RARITIES[s.rarity].color;
ctx.font = '13px "Segoe UI", "Microsoft YaHei", sans-serif';
ctx.fillText(RARITIES[s.rarity].label + ' · ×' + n, cx, cy + 48);
} else {
drawFish(cx, cy, 54, '#22355c', 1, 2.2, 0.9, s.id);
ctx.fillStyle = '#5f76a8';
ctx.font = 'bold 17px "Segoe UI", sans-serif';
ctx.textAlign = 'center';
ctx.fillText('???', cx, cy + 30);
ctx.font = '13px "Segoe UI", "Microsoft YaHei", sans-serif';
ctx.fillText(locked? UPGRADES.depth.tiers[s.depth].name: 'Not caught yet', cx, cy + 48);
}
});
ctx.restore();
}

function drawToast(now) {
if (!toast || (toastUntil && now > toastUntil &&!shot)) return;
ctx.save();
ctx.font = '19px "Segoe UI", "Microsoft YaHei", sans-serif';
const w = ctx.measureText(toast).width + 44;
ctx.fillStyle = 'rgba(6,14,34,.82)';
ctx.strokeStyle = '#3d5a8f';
ctx.beginPath();
ctx.roundRect((W - w) / 2, H - 56, w, 40, 20);
ctx.fill();
ctx.stroke();
ctx.fillStyle = '#eaf2ff';
ctx.textAlign = 'center';
ctx.fillText(toast, W / 2, H - 29);
ctx.restore();
}

function setToast(text, ms) {
toast = text;
toastUntil = ms? performance.now() + ms: 0;
}

// ----- HUD + shop buttons -----
function refreshHud() {
$('h-coins').textContent = state.coins;
const zn = zoneOf(state);
$('h-depth').textContent = UPGRADES.depth.tiers[zn].name +
' ' + UPGRADES.depth.tiers[zn].metres + 'm';
const zb = $('btn-zone');
zb.textContent = 'Zone: ' + UPGRADES.depth.tiers[zn].name;
zb.style.display = state.levels.depth === 0 ? 'none' : '';
zb.disabled = state.phase === 'waiting' || state.phase === 'biting';
$('h-caught').textContent = state.stats.caught;
const prog = collectionProgress(state);
$('h-dex').textContent = prog.found + ' / ' + prog.total;
$('h-best').textContent = state.stats.bestValue || '–';
for (const track of TRACKS) {
const btn = $('buy-' + track);
const lv = state.levels[track];
const cost = nextCost(state, track);
const cur = UPGRADES[track].tiers[lv].name;
if (cost === null) {
btn.textContent = UPGRADES[track].label + ' · ' + cur + ' (MAX)';
btn.disabled = true;
} else {
btn.textContent = UPGRADES[track].label + ' ' + cur + ' → ' +
UPGRADES[track].tiers[lv + 1].name + ' · ' + cost + ' coins';
btn.disabled = state.coins < cost;
}
}
$('btn-action').textContent =
state.phase === 'idle'? 'Cast (Space)':
state.phase === 'waiting'? 'Waiting for a bite…':
state.phase === 'biting'? 'Reel! (Space)': 'Continue (Space)';
}

// ----- actions -----
function act() {
const now = performance.now();
if (state.phase === 'caught') reel(state, now); // dismiss result, then cast right away
if (state.phase === 'waiting' && now - state.castAt < 400) return; // ignore accidental double-click
if (state.phase === 'idle') {
bobberX = 560 + Math.random() * 300;
hookOff = (Math.random() - 0.5) * 70;
approachDir = -1; // the fish always swims in from the right edge
cast(state, now, Math.random);
sfx.cast();
setToast('Watch the bobber… click the instant "!" appears!');
} else {
const result = reel(state, now);
if (result === 'caught') {
caughtAt = now;
sfx.caught(state.fish.rarity);
setToast('');
save();
} else if (result === 'lost') {
sfx.fail();
setToast('It tore free! Rarer fish fight harder — upgrade your rod to hold them', 3000);
save();
} else if (result === 'early') {
sfx.fail();
setToast('Too early! You scared it off — wait for the "!"', 2600);
save();
} else if (result === 'escaped') {
sfx.fail();
setToast('Too slow — it slipped the hook… a better rod widens the window', 2800);
save();
} else if (result === 'dismissed') {
setToast('Click the sea or press Space to cast');
}
}
refreshHud();
}

canvas.addEventListener('pointerdown', act);
$('btn-action').addEventListener('click', act);
for (const track of TRACKS) {
$('buy-' + track).addEventListener('click', () => {
if (buyUpgrade(state, track)) {
sfx.buy();
setToast(UPGRADES[track].label + ' upgraded to "' +
UPGRADES[track].tiers[state.levels[track]].name + '"!', 2600);
save();
}
refreshHud();
});
}
$('btn-dex').addEventListener('click', () => { showDex =!showDex;});
$('btn-sound').addEventListener('click', (e) => {
soundOn =!soundOn;
e.target.textContent = 'Sound: ' + (soundOn? 'On': 'Off');
});
let resetTimer = 0;
$('btn-reset').addEventListener('click', (e) => {
if (!resetTimer) {
e.target.textContent = 'Click again to confirm reset';
resetTimer = setTimeout(() => { resetTimer = 0; e.target.textContent = 'Reset save';}, 3000);
return;
}
clearTimeout(resetTimer); resetTimer = 0; e.target.textContent = 'Reset save';
state = createState();
save();
setToast('Save cleared — back to the Moonlit Shallows', 2600);
refreshHud();
});
$('btn-zone').addEventListener('click', () => {
if (state.phase === 'waiting' || state.phase === 'biting') return;
state.zone = (zoneOf(state) + 1) % (state.levels.depth + 1);
setToast('Now fishing: "' + UPGRADES.depth.tiers[state.zone].name + '"', 2200);
save();
refreshHud();
});
document.addEventListener('keydown', (e) => {
if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) act();}
else if (e.key === 'b' || e.key === 'B') showDex =!showDex;
else if (e.key === '1') $('buy-rod').click();
else if (e.key === '2') $('buy-bait').click();
else if (e.key === '3') $('buy-depth').click();
else if (e.key === 'z' || e.key === 'Z') $('btn-zone').click();
});

// ----- deterministic promo states for screenshots (?shot=1..4) -----
if (shot) {
const rng = mulberry32(987654);
state.coins = 1215;
state.levels = { rod: 1, bait: 1, depth: 1};
state.collection = { silver: 14, moonsquid: 5, pearlkoi: 2, lantern: 9,
ribbon: 3, crystal: 1};
state.stats = { casts: 41, caught: 34, escaped: 5, early: 2,
earned: 2965, bestValue: 530};
if (shot === '1') {
setToast('Click the sea to cast → click again the moment "!" appears');
} else if (shot === '2') {
bobberX = 668;
cast(state, 0, rng);
state.fish = { speciesId: 'crystal', name: 'Crystal Bream', rarity: 'epic',
depth: 1, color: '#d7c4ff', len: 56, kg: 4.2, value: 530};
state.biteAt = 1000;
state.biteDeadline = 1000 + biteWindowMs(state, state.fish);
state.phase = 'biting';
setToast('Bite! Click before the ring vanishes!');
} else if (shot === '3') {
state.fish = { speciesId: 'auroray', name: 'Aurora Ray', rarity: 'legend',
depth: 1, color: '#9affc4', len: 92, kg: 11.6, value: 1595};
state.phase = 'caught';
state.collection.auroray = 1;
state.stats.bestValue = 1595;
setToast('');
} else if (shot === '4') {
state.coins = 1855;
showDex = true;
setToast('Sell fish, upgrade rod / bait / depth, collect all 24 glowing species');
}
}

let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
if (document.hidden) { hiddenAt = performance.now(); return;}
if (hiddenAt && (state.phase === 'waiting' || state.phase === 'biting')) {
const d = performance.now() - hiddenAt;
state.castAt += d; state.biteAt += d; state.biteDeadline += d;
}
hiddenAt = 0;
});

refreshHud();
function frame(now) {
if (!shot) {
const event = update(state, now);
if (event === 'bite') { sfx.bite(); setToast('Bite! Reel now!'); refreshHud();}
if (event === 'nothing') { sfx.fail(); setToast('Nothing took the bait… cast again', 2400); save(); refreshHud();}
if (event === 'escaped') {
sfx.fail();
setToast('It slipped the hook… a better rod widens the window', 2800);
save();
refreshHud();
}
}
draw(shot ? (shot === '2' ? 1450 : 4200) : now);
requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
}
