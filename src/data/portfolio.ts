export type RoomId = 'nexus' | 'akira' | 'katana' | 'vortex' | 'cyberfix' | 'signal';

export type ExhibitControlSpec =
  | {
      type: 'range';
      key: string;
      label: string;
      min: number;
      max: number;
      step: number;
      defaultValue: number;
    }
  | {
      type: 'toggle';
      key: string;
      label: string;
      defaultValue: boolean;
    }
  | {
      type: 'select';
      key: string;
      label: string;
      options: string[];
      defaultValue: string;
    };

export interface PortalDoorMeta {
  id: string;
  targetRoom: RoomId;
  sectorCode: string;
  label: string;
  subtitle: string;
  accent: string;
}

export interface SocialLink {
  label: string;
  handle: string;
  url: string;
}

export interface RoomMeta {
  id: RoomId;
  index: string;
  title: string;
  subtitle: string;
  accent: string;
  secondary: string;
  thesis: string;
  tags: string[];
  portals: PortalDoorMeta[];
  controls: ExhibitControlSpec[];
  bio?: string;
  capabilities?: string[];
}

export type CyberReelKind =
  | 'cyber-tunnel'
  | 'mecha-hud'
  | 'neural-matrix'
  | 'akira-pulse'
  | 'audio-wave';

export interface CyberBillboardConfig {
  id: string;
  title: string;
  subtitle: string;
  reel: CyberReelKind;
  accent: string;
  secondary: string;
  position: [number, number, number];
  screenCenterY: number;
  rotationY: number;
  width: number;
  height: number;
  /** Optional local `.mp4`/`.webm` clip path (e.g. `'/videos/akira.mp4'`). Falls back to procedural cyber reel if omitted or unavailable. */
  videoUrl?: string;
}

export interface PortfolioConfig {
  identity: {
    handle: string;
    role: string;
    tagline: string;
    location: string;
  };
  rooms: Record<RoomId, RoomMeta>;
  billboards: CyberBillboardConfig[];
  contact: {
    email: string;
    availability: string;
    socials: SocialLink[];
  };
}

export const PORTFOLIO_CONFIG: PortfolioConfig = {
  identity: {
    handle: 'GEN-02 // CYBER-LAB',
    role: 'CREATIVE GRAPHICS & INTERACTIVE DESIGN',
    tagline: 'REAL-TIME SHADERS, KINETIC STREET TYPE & PLAYABLE 3D SYSTEMS',
    location: 'SECTOR-00 // NIGHT GRID',
  },
  rooms: {
    nexus: {
      id: 'nexus',
      index: '00',
      title: 'SECTOR 00 // NEON NEXUS',
      subtitle: 'CENTRAL CYBER PLAZA',
      accent: '#ff2a55',
      secondary: '#00f0ff',
      thesis:
        'Rain-slicked octagonal relay hub linking five experimental WebGL2 districts. Step through any industrial-neon gate or use the sector strip to jack in.',
      tags: ['HUB', 'WEBGL2', 'PORTAL MATRIX'],
      portals: [
        {
          id: 'gate-akira',
          targetRoom: 'akira',
          sectorCode: '01',
          label: 'AKIRA OVERDRIVE',
          subtitle: 'GLSL PLASMA CONTAINMENT',
          accent: '#ff2a55',
        },
        {
          id: 'gate-katana',
          targetRoom: 'katana',
          sectorCode: '02',
          label: 'KATANA KINETIC TYPE',
          subtitle: 'HOLOGRAPHIC SIGNAGE',
          accent: '#00f0ff',
        },
        {
          id: 'gate-vortex',
          targetRoom: 'vortex',
          sectorCode: '03',
          label: 'NEURAL VORTEX',
          subtitle: 'GPU PARTICLE SWARM',
          accent: '#a855f7',
        },
        {
          id: 'gate-cyberfix',
          targetRoom: 'cyberfix',
          sectorCode: '04',
          label: 'CYBERFIX RIG',
          subtitle: 'HARDWARE TELEMETRY BAY',
          accent: '#10f5c4',
        },
        {
          id: 'gate-signal',
          targetRoom: 'signal',
          sectorCode: '05',
          label: 'NETRUNNER SIGNAL',
          subtitle: 'PROFILE & UPLINK',
          accent: '#ff7b54',
        },
      ],
      controls: [],
    },
    akira: {
      id: 'akira',
      index: '01',
      title: '01 // AKIRA OVERDRIVE',
      subtitle: 'CONTAINMENT CHAMBER',
      accent: '#ff2a55',
      secondary: '#00f0ff',
      thesis:
        'High-energy vertex-displaced plasma core suspended inside counter-rotating gyroscopic rings. Footsteps and jumps emit radial electromagnetic deck pulses.',
      tags: ['GLSL', 'VERTEX DISPLACEMENT', 'GYRO RIG'],
      portals: [],
      controls: [
        {
          type: 'range',
          key: 'overdrive',
          label: 'OVERDRIVE',
          min: 0.2,
          max: 2.5,
          step: 0.05,
          defaultValue: 1.0,
        },
        {
          type: 'range',
          key: 'glitchWarp',
          label: 'GLITCH WARP',
          min: 0,
          max: 1.5,
          step: 0.05,
          defaultValue: 0.35,
        },
        {
          type: 'select',
          key: 'palette',
          label: 'CORE PALETTE',
          options: ['CRIMSON-CYAN', 'SOLAR-AMBER', 'ACID-VIOLET'],
          defaultValue: 'CRIMSON-CYAN',
        },
      ],
    },
    katana: {
      id: 'katana',
      index: '02',
      title: '02 // KATANA KINETIC TYPE',
      subtitle: 'HOLOGRAPHIC MONOLITH CANYON',
      accent: '#00f0ff',
      secondary: '#fcee0a',
      thesis:
        'Towering street-signage canyon driven by procedural canvas typography banners, searchlight sweeps, and floor-pad strobe cadence modulation.',
      tags: ['KINETIC TYPE', 'CANVAS TEXTURES', 'MOTION'],
      portals: [],
      controls: [
        {
          type: 'range',
          key: 'scrollSpeed',
          label: 'RIBBON SPEED',
          min: -2.0,
          max: 2.0,
          step: 0.1,
          defaultValue: 0.8,
        },
        {
          type: 'toggle',
          key: 'glitchFlicker',
          label: 'GLITCH FLICKER',
          defaultValue: true,
        },
        {
          type: 'toggle',
          key: 'wireframe',
          label: 'BLUEPRINT WIREFRAME',
          defaultValue: false,
        },
      ],
    },
    vortex: {
      id: 'vortex',
      index: '03',
      title: '03 // NEURAL VORTEX',
      subtitle: 'DEEP NET DATA CHAMBER',
      accent: '#a855f7',
      secondary: '#ff2a85',
      thesis:
        'Server-monolith data vault feeding a GPU point-sprite vortex. Mascot motion and landings inject live radial shockwaves into the particle field.',
      tags: ['GPU PARTICLES', 'CURL FIELD', 'NETRUNNER'],
      portals: [],
      controls: [
        {
          type: 'select',
          key: 'swarmMode',
          label: 'SWARM MODE',
          options: ['ORBITAL', 'NET BURST'],
          defaultValue: 'ORBITAL',
        },
        {
          type: 'range',
          key: 'turbulence',
          label: 'TURBULENCE',
          min: 0.1,
          max: 2.0,
          step: 0.05,
          defaultValue: 0.75,
        },
      ],
    },
    cyberfix: {
      id: 'cyberfix',
      index: '04',
      title: '04 // CYBERFIX RIG',
      subtitle: 'DIAGNOSTIC WORKSHOP BAY',
      accent: '#10f5c4',
      secondary: '#ff2a55',
      thesis:
        'Underground cyber-garage turntable housing an exploded multi-part visor hardware rig surrounded by spring-damped industrial perimeter crates.',
      tags: ['3D HARDWARE', 'EXPLODED RIG', 'SPRING PHYSICS'],
      portals: [],
      controls: [
        {
          type: 'range',
          key: 'explodeAssembly',
          label: 'EXPLODE ASSEMBLY',
          min: 0,
          max: 1,
          step: 0.02,
          defaultValue: 0,
        },
        {
          type: 'toggle',
          key: 'wireframe',
          label: 'DIAGNOSTIC WIREFRAME',
          defaultValue: false,
        },
      ],
    },
    signal: {
      id: 'signal',
      index: '05',
      title: '05 // NETRUNNER SIGNAL',
      subtitle: 'BIO & UPLINK TERMINAL',
      accent: '#ff7b54',
      secondary: '#ff2a55',
      thesis:
        'Curved holographic CRT array and central uplink terminal exposing designer credentials, real-time graphics capabilities, and direct comms.',
      tags: ['BIO', 'CAPABILITIES', 'UPLINK'],
      portals: [],
      controls: [],
      bio: 'Creative technologist & 3D graphic director engineering interactive WebGL worlds, custom GLSL shaders, kinetic typography systems, and tactile cyber interfaces.',
      capabilities: [
        'THREE.JS // WEBGL2',
        'CUSTOM GLSL SHADERS',
        'KINETIC TYPOGRAPHY',
        'INTERACTIVE 3D SYSTEMS',
        'PROCEDURAL WEB AUDIO',
      ],
    },
  },
  billboards: [
    {
      id: 'bb-nexus-nw',
      title: 'NEO-SECTOR // LIVE',
      subtitle: 'HYPERWAY FEED 01',
      reel: 'cyber-tunnel',
      videoUrl: '/videos/cyber-city-drive.mp4',
      accent: '#00f0ff',
      secondary: '#ff2a55',
      position: [-15.5, 0, -15.5],
      screenCenterY: 6.4,
      rotationY: Math.PI * 0.25,
      width: 11.2,
      height: 6.3,
    },
    {
      id: 'bb-nexus-ne',
      title: 'OPTIC // GEN-02',
      subtitle: 'CYBERNETIC VISION',
      reel: 'mecha-hud',
      videoUrl: '/videos/cyber-mecha-optic.mp4',
      accent: '#ff2a55',
      secondary: '#fcee0a',
      position: [15.5, 0, -15.5],
      screenCenterY: 6.4,
      rotationY: -Math.PI * 0.25,
      width: 11.2,
      height: 6.3,
    },
    {
      id: 'bb-katana-crown',
      title: 'KATANA // BROADCAST',
      subtitle: 'STREAM 02.99 // 60FPS',
      reel: 'neural-matrix',
      videoUrl: '/videos/neural-data-rain.mp4',
      accent: '#00f0ff',
      secondary: '#fcee0a',
      position: [0, 0, -47.5],
      screenCenterY: 9.8,
      rotationY: 0,
      width: 18,
      height: 8.6,
    },
    {
      id: 'bb-katana-west',
      title: 'SUB-BASS // ARRAY',
      subtitle: 'SIGNAL PULSE',
      reel: 'audio-wave',
      videoUrl: '/videos/cyber-synth-pulse.mp4',
      accent: '#fcee0a',
      secondary: '#00f0ff',
      position: [-16, 0, -34],
      screenCenterY: 7.4,
      rotationY: Math.PI * 0.5,
      width: 10.8,
      height: 6.0,
    },
    {
      id: 'bb-katana-east',
      title: 'WARP // CORRIDOR',
      subtitle: 'VECTOR DRIVE',
      reel: 'cyber-tunnel',
      videoUrl: '/videos/cyber-city-drive.mp4',
      accent: '#ff2a55',
      secondary: '#00f0ff',
      position: [16, 0, -34],
      screenCenterY: 7.4,
      rotationY: -Math.PI * 0.5,
      width: 10.8,
      height: 6.0,
    },
    {
      id: 'bb-akira-west',
      title: 'AKIRA // OVERDRIVE',
      subtitle: 'CORE TELEMETRY',
      reel: 'akira-pulse',
      videoUrl: '/videos/akira-light-trails.mp4',
      accent: '#ff2a55',
      secondary: '#00f0ff',
      position: [-47.5, 0, 0],
      screenCenterY: 8.2,
      rotationY: Math.PI * 0.5,
      width: 15.2,
      height: 7.6,
    },
    {
      id: 'bb-vortex-east',
      title: 'NEURAL // SWARM',
      subtitle: 'DEEP NET STREAM',
      reel: 'neural-matrix',
      videoUrl: '/videos/neural-data-rain.mp4',
      accent: '#a855f7',
      secondary: '#ff2a85',
      position: [47.5, 0, 0],
      screenCenterY: 8.2,
      rotationY: -Math.PI * 0.5,
      width: 15.2,
      height: 7.6,
    },
    {
      id: 'bb-cyberfix-sw',
      title: 'CYBERFIX // DIAGNOSTIC',
      subtitle: 'HARDWARE FEED 04',
      reel: 'mecha-hud',
      videoUrl: '/videos/cyber-mecha-optic.mp4',
      accent: '#10f5c4',
      secondary: '#ff2a55',
      position: [-40.5, 0, 40.5],
      screenCenterY: 7.6,
      rotationY: Math.PI * 0.75,
      width: 13.4,
      height: 6.9,
    },
    {
      id: 'bb-signal-se',
      title: 'UPLINK // LIVE WAVE',
      subtitle: 'COMMS CHANNEL 05',
      reel: 'audio-wave',
      videoUrl: '/videos/cyber-synth-pulse.mp4',
      accent: '#ff7b54',
      secondary: '#00f0ff',
      position: [40.5, 0, 40.5],
      screenCenterY: 7.6,
      rotationY: -Math.PI * 0.75,
      width: 13.4,
      height: 6.9,
    },
    {
      id: 'bb-south-hero',
      title: 'NIGHT GRID // ON AIR',
      subtitle: 'GEN-02 DESIGN LAB',
      reel: 'akira-pulse',
      videoUrl: '/videos/akira-light-trails.mp4',
      accent: '#ff2a55',
      secondary: '#fcee0a',
      position: [0, 0, 44],
      screenCenterY: 8.0,
      rotationY: Math.PI,
      width: 16.4,
      height: 7.8,
    },
  ],
  contact: {
    email: 'signal@cyberlab.design',
    availability: 'AVAILABLE FOR CREATIVE TECH & INTERACTIVE 3D COMMISSIONS',
    socials: [
      { label: 'GITHUB', handle: '@cyberlab-gen02', url: 'https://github.com' },
      { label: 'X // SIGNAL', handle: '@cyberlab_02', url: 'https://x.com' },
      { label: 'ARENA // ARCHIVE', handle: 'cyber-lab-index', url: 'https://www.are.na' },
      { label: 'LINKEDIN', handle: 'gen02-cyberlab', url: 'https://www.linkedin.com' },
    ],
  },
};
