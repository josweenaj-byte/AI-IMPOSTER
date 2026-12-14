const crypto = require('crypto');

// Neutral SVG artwork generator for out-of-the-box testing before the host uploads real event images.
// Filenames/IDs are completely opaque hashes so there is zero pattern or leak in URLs.

function makeSvgCard({ palette, style, seed }) {
  const [bg1, bg2, accent1, accent2, ink] = palette;
  if (style === 'geometric') {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600">
      <defs>
        <linearGradient id="g${seed}" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${bg1}"/>
          <stop offset="100%" stop-color="${bg2}"/>
        </linearGradient>
      </defs>
      <rect width="800" height="600" fill="url(#g${seed})"/>
      <circle cx="400" cy="290" r="170" fill="${accent1}" opacity="0.85"/>
      <polygon points="400,90 610,470 190,470" fill="none" stroke="${accent2}" stroke-width="14"/>
      <rect x="270" y="210" width="260" height="180" rx="22" fill="${ink}" opacity="0.22" stroke="${accent1}" stroke-width="4"/>
      <circle cx="400" cy="290" r="54" fill="${accent2}"/>
    </svg>`;
  }
  if (style === 'organic') {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600">
      <defs>
        <radialGradient id="r${seed}" cx="45%" cy="40%" r="65%">
          <stop offset="0%" stop-color="${accent1}"/>
          <stop offset="55%" stop-color="${bg1}"/>
          <stop offset="100%" stop-color="${bg2}"/>
        </radialGradient>
      </defs>
      <rect width="800" height="600" fill="url(#r${seed})"/>
      <path d="M0,430 Q200,320 400,410 T800,370 L800,600 L0,600 Z" fill="${accent2}" opacity="0.75"/>
      <path d="M0,490 Q240,420 460,500 T800,460 L800,600 L0,600 Z" fill="${ink}" opacity="0.65"/>
      <circle cx="580" cy="160" r="68" fill="${accent2}" opacity="0.9"/>
    </svg>`;
  }
  if (style === 'cyber') {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600">
      <rect width="800" height="600" fill="${bg2}"/>
      <g stroke="${accent1}" stroke-opacity="0.22" stroke-width="2">
        <line x1="0" y1="120" x2="800" y2="120"/><line x1="0" y1="240" x2="800" y2="240"/>
        <line x1="0" y1="360" x2="800" y2="360"/><line x1="0" y1="480" x2="800" y2="480"/>
        <line x1="160" y1="0" x2="160" y2="600"/><line x1="320" y1="0" x2="320" y2="600"/>
        <line x1="480" y1="0" x2="480" y2="600"/><line x1="640" y1="0" x2="640" y2="600"/>
      </g>
      <rect x="190" y="130" width="420" height="340" rx="36" fill="${bg1}" stroke="${accent2}" stroke-width="6"/>
      <circle cx="330" cy="280" r="46" fill="${accent1}"/>
      <circle cx="470" cy="280" r="46" fill="${accent2}"/>
      <path d="M300,385 Q400,435 500,385" fill="none" stroke="${ink}" stroke-width="10" stroke-linecap="round"/>
    </svg>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600">
    <rect width="800" height="600" fill="${bg1}"/>
    <circle cx="250" cy="230" r="140" fill="${accent1}" opacity="0.7"/>
    <circle cx="520" cy="340" r="170" fill="${accent2}" opacity="0.65"/>
    <path d="M120,480 C250,150 530,150 680,480" fill="none" stroke="${ink}" stroke-width="16" stroke-linecap="round"/>
  </svg>`;
}

const DEMO_ASSETS = new Map();

function registerDemoSvg(spec) {
  const id = `asset-${crypto.createHash('sha256').update(JSON.stringify(spec)).digest('hex').slice(0, 12)}`;
  DEMO_ASSETS.set(id, makeSvgCard(spec));
  return `/api/demo-asset/${id}.svg`;
}

function createSeedQuestions() {
  const r1 = [
    {
      id: 'q-r1-1',
      round: 1,
      type: 'binary',
      title: 'Sample Visual 01 — Crimson Horizon',
      prompt: 'Is this artwork AI-Generated or Human-Made?',
      imageUrl: registerDemoSvg({ palette: ['#1a1025', '#42163b', '#ff2e63', '#ffb800', '#ffffff'], style: 'organic', seed: 101 }),
      correctAnswer: 'AI',
      explanation: 'Demo Sample: Replace with your real event artwork in Admin -> Question Bank.',
    },
    {
      id: 'q-r1-2',
      round: 1,
      type: 'binary',
      title: 'Sample Visual 02 — Cyan Prism',
      prompt: 'Is this artwork AI-Generated or Human-Made?',
      imageUrl: registerDemoSvg({ palette: ['#0a192f', '#112240', '#00f0ff', '#64ffda', '#e6f1ff'], style: 'geometric', seed: 102 }),
      correctAnswer: 'HUMAN',
      explanation: 'Demo Sample: Replace with your real event artwork in Admin -> Question Bank.',
    },
    {
      id: 'q-r1-3',
      round: 1,
      type: 'binary',
      title: 'Sample Visual 03 — Signal Core',
      prompt: 'Is this artwork AI-Generated or Human-Made?',
      imageUrl: registerDemoSvg({ palette: ['#121629', '#232946', '#eebbc3', '#b8c1ec', '#fffffe'], style: 'cyber', seed: 103 }),
      correctAnswer: 'HUMAN',
      explanation: 'Demo Sample: Replace with your real event artwork in Admin -> Question Bank.',
    },
    {
      id: 'q-r1-4',
      round: 1,
      type: 'binary',
      title: 'Sample Visual 04 — Solar Arc',
      prompt: 'Is this artwork AI-Generated or Human-Made?',
      imageUrl: registerDemoSvg({ palette: ['#1f1300', '#3d2200', '#ff8800', '#ff2e63', '#fff3b0'], style: 'abstract', seed: 104 }),
      correctAnswer: 'AI',
      explanation: 'Demo Sample: Replace with your real event artwork in Admin -> Question Bank.',
    },
  ];

  const r2 = [
    {
      id: 'q-r2-1',
      round: 2,
      type: 'pick_ai',
      title: '2-Pic Duel 01',
      prompt: 'One image is real human art, one is an AI Imposter. Spot the AI!',
      images: [
        { id: 'r2-1-a', url: registerDemoSvg({ palette: ['#0f2027', '#203a43', '#00f0ff', '#f8b500', '#ffffff'], style: 'geometric', seed: 201 }), isAi: false },
        { id: 'r2-1-b', url: registerDemoSvg({ palette: ['#200122', '#6f0000', '#ff2e63', '#00f0ff', '#ffffff'], style: 'cyber', seed: 202 }), isAi: true },
      ],
      explanation: 'Demo Sample: Slots A & B are automatically shuffled each time.',
    },
    {
      id: 'q-r2-2',
      round: 2,
      type: 'pick_ai',
      title: '2-Pic Duel 02',
      prompt: 'Spot the AI-generated imposter between these two visuals!',
      images: [
        { id: 'r2-2-a', url: registerDemoSvg({ palette: ['#134e5e', '#71b280', '#ffb800', '#00f0ff', '#ffffff'], style: 'organic', seed: 203 }), isAi: true },
        { id: 'r2-2-b', url: registerDemoSvg({ palette: ['#1e130c', '#9a8478', '#f5af19', '#f12711', '#ffffff'], style: 'abstract', seed: 204 }), isAi: false },
      ],
      explanation: 'Demo Sample: Slots A & B are automatically shuffled each time.',
    },
    {
      id: 'q-r2-3',
      round: 2,
      type: 'pick_ai',
      title: '2-Pic Duel 03',
      prompt: 'Which of these two creations is artificial?',
      images: [
        { id: 'r2-3-a', url: registerDemoSvg({ palette: ['#0b0c10', '#1f2833', '#66fcf1', '#45a29e', '#c5c6c7'], style: 'cyber', seed: 205 }), isAi: false },
        { id: 'r2-3-b', url: registerDemoSvg({ palette: ['#2b1055', '#7597de', '#ff2e63', '#ffb800', '#ffffff'], style: 'geometric', seed: 206 }), isAi: true },
      ],
      explanation: 'Demo Sample: Slots A & B are automatically shuffled each time.',
    },
  ];

  const r3 = [
    {
      id: 'q-r3-1',
      round: 3,
      type: 'pick_ai',
      title: '4-Pic Grid 01',
      prompt: 'Three are genuine human art. One is the AI IMPOSTER. Find it!',
      images: [
        { id: 'r3-1-a', url: registerDemoSvg({ palette: ['#0f0c29', '#302b63', '#00f0ff', '#ff2e63', '#ffffff'], style: 'geometric', seed: 301 }), isAi: false },
        { id: 'r3-1-b', url: registerDemoSvg({ palette: ['#1f4037', '#99f2c8', '#ffb800', '#0b0c10', '#ffffff'], style: 'organic', seed: 302 }), isAi: false },
        { id: 'r3-1-c', url: registerDemoSvg({ palette: ['#373b44', '#4286f4', '#ff2e63', '#00f0ff', '#ffffff'], style: 'cyber', seed: 303 }), isAi: true },
        { id: 'r3-1-d', url: registerDemoSvg({ palette: ['#4b134f', '#c94b4b', '#ffb800', '#ffffff', '#121212'], style: 'abstract', seed: 304 }), isAi: false },
      ],
      explanation: 'Demo Sample: 4-image positions A, B, C, D are randomized on activation.',
    },
    {
      id: 'q-r3-2',
      round: 3,
      type: 'pick_ai',
      title: '4-Pic Grid 02',
      prompt: 'Identify the single AI-generated image in the 4-panel lineup!',
      images: [
        { id: 'r3-2-a', url: registerDemoSvg({ palette: ['#16222a', '#3a6073', '#00f0ff', '#ffb800', '#ffffff'], style: 'abstract', seed: 305 }), isAi: true },
        { id: 'r3-2-b', url: registerDemoSvg({ palette: ['#2c3e50', '#fd746c', '#00f0ff', '#ffffff', '#121212'], style: 'organic', seed: 306 }), isAi: false },
        { id: 'r3-2-c', url: registerDemoSvg({ palette: ['#141e30', '#243b55', '#64ffda', '#ff2e63', '#ffffff'], style: 'geometric', seed: 307 }), isAi: false },
        { id: 'r3-2-d', url: registerDemoSvg({ palette: ['#23074d', '#cc5333', '#ffb800', '#00f0ff', '#ffffff'], style: 'cyber', seed: 308 }), isAi: false },
      ],
      explanation: 'Demo Sample: 4-image positions A, B, C, D are randomized on activation.',
    },
  ];

  const r4 = [
    {
      id: 'q-r4-1',
      round: 4,
      type: 'binary',
      title: 'Finale Visual 01',
      prompt: 'FINALE BLITZ (30s): AI Imposter or Human Art?',
      imageUrl: registerDemoSvg({ palette: ['#090d16', '#1b263b', '#ff2e63', '#00f0ff', '#ffffff'], style: 'cyber', seed: 401 }),
      correctAnswer: 'AI',
      explanation: 'Demo Finale Sample: Replace with your Finale image in Admin -> Question Bank.',
    },
    {
      id: 'q-r4-2',
      round: 4,
      type: 'binary',
      title: 'Finale Visual 02',
      prompt: 'FINALE BLITZ (30s): AI Imposter or Human Art?',
      imageUrl: registerDemoSvg({ palette: ['#101820', '#2a3d45', '#ffb800', '#00f0ff', '#ffffff'], style: 'organic', seed: 402 }),
      correctAnswer: 'HUMAN',
      explanation: 'Demo Finale Sample: Replace with your Finale image in Admin -> Question Bank.',
    },
    {
      id: 'q-r4-3',
      round: 4,
      type: 'binary',
      title: 'Finale Visual 03',
      prompt: 'FINALE BLITZ (30s): AI Imposter or Human Art?',
      imageUrl: registerDemoSvg({ palette: ['#1a0b2e', '#3c1642', '#00f0ff', '#ff2e63', '#ffffff'], style: 'geometric', seed: 403 }),
      correctAnswer: 'HUMAN',
      explanation: 'Demo Finale Sample: Replace with your Finale image in Admin -> Question Bank.',
    },
  ];

  return [...r1, ...r2, ...r3, ...r4];
}

// Pre-populate DEMO_ASSETS immediately on module load
const initialSeed = createSeedQuestions();

module.exports = {
  DEMO_ASSETS,
  createSeedQuestions: () => JSON.parse(JSON.stringify(initialSeed)),
};
