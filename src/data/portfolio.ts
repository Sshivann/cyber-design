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

export interface PortfolioConfig {
  identity: {
    handle: string;
    role: string;
    tagline: string;
    location: string;
  };
  rooms: Record<RoomId, RoomMeta>;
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
