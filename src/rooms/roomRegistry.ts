import type { RoomId } from '../data/portfolio';
import { AkiraOverdriveRoom } from './AkiraOverdriveRoom';
import { CyberfixRigRoom } from './CyberfixRigRoom';
import { KatanaTypeRoom } from './KatanaTypeRoom';
import { NetrunnerSignalRoom } from './NetrunnerSignalRoom';
import { NeuralVortexRoom } from './NeuralVortexRoom';
import { NexusHubRoom } from './NexusHubRoom';
import type { CyberRoom } from './types';

export function createRoom(id: RoomId): CyberRoom {
  switch (id) {
    case 'nexus':
      return new NexusHubRoom();
    case 'akira':
      return new AkiraOverdriveRoom();
    case 'katana':
      return new KatanaTypeRoom();
    case 'vortex':
      return new NeuralVortexRoom();
    case 'cyberfix':
      return new CyberfixRigRoom();
    case 'signal':
      return new NetrunnerSignalRoom();
    default: {
      const exhaustive: never = id;
      throw new Error(`Unknown room id: ${String(exhaustive)}`);
    }
  }
}
