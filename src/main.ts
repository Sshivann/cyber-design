import './styles/main.css';
import { WorldEngine } from './engine/worldEngine';
import { InspectDrawer } from './ui/drawer';
import { HudController } from './ui/hud';
import { PreloaderController } from './ui/preloader';
import { TouchControls } from './ui/touchControls';

interface AppHandle {
  dispose(): void;
}

async function bootstrap(): Promise<AppHandle> {
  const preloader = new PreloaderController();
  const mountEl = document.getElementById('webgl-mount');
  const hudRoot = document.getElementById('hud-root');

  if (!mountEl) {
    preloader.setStatus('ERR // MISSING #webgl-mount');
    throw new Error('Missing #webgl-mount container');
  }

  const engine = new WorldEngine(mountEl);
  const hud = new HudController(engine, hudRoot);
  const drawer = new InspectDrawer(engine, hudRoot);
  const touch = new TouchControls(engine, hudRoot);

  const disposeAll = () => {
    touch.dispose();
    drawer.dispose();
    hud.dispose();
    engine.dispose();
    preloader.dispose();
  };

  window.addEventListener('beforeunload', disposeAll, { once: true });

  try {
    preloader.setStatus('COMPILING SHADERS // SECTOR-00');
    await engine.init();
    preloader.setStatus('NEON NEXUS READY // JACKING IN');
    await preloader.dismiss();
  } catch (err) {
    preloader.setStatus('WEBGL2 LINK FAILED // RELOAD');
    throw err;
  }

  return {
    dispose: () => {
      window.removeEventListener('beforeunload', disposeAll);
      disposeAll();
    },
  };
}

let activeApp: AppHandle | null = null;

void bootstrap()
  .then((handle) => {
    activeApp = handle;
  })
  .catch((err) => {
    console.error('[cyber-portfolio] failed to initialize:', err);
  });

const hot = (
  import.meta as ImportMeta & {
    hot?: { dispose(cb: () => void): void };
  }
).hot;
if (hot) {
  hot.dispose(() => {
    activeApp?.dispose();
    activeApp = null;
  });
}
