import './styles/main.css';
import { WorldEngine } from './engine/worldEngine';
import { InspectDrawer } from './ui/drawer';
import { HudController } from './ui/hud';
import { PreloaderController } from './ui/preloader';
import { TouchControls } from './ui/touchControls';

interface AppHandle {
  dispose(): void;
}

function bootstrap(): AppHandle {
  const preloader = new PreloaderController();
  const mountEl = document.getElementById('webgl-mount');
  const hudRoot = document.getElementById('hud-root');

  if (!mountEl) {
    preloader.setStatus('ERR // MISSING #webgl-mount');
    console.error('[cyber-portfolio] missing #webgl-mount container');
    return {
      dispose: () => {
        preloader.dispose();
      },
    };
  }

  const engine = new WorldEngine(mountEl, { mode: 'open-world' });
  const hud = new HudController(engine, hudRoot);
  const drawer = new InspectDrawer(engine, hudRoot);
  const touch = new TouchControls(engine, hudRoot);

  let uiAndEngineDisposed = false;
  let allDisposed = false;

  const disposeUiAndEngine = () => {
    if (uiAndEngineDisposed) {
      return;
    }
    uiAndEngineDisposed = true;
    touch.dispose();
    drawer.dispose();
    hud.dispose();
    engine.dispose();
  };

  const disposeAll = () => {
    if (allDisposed) {
      return;
    }
    allDisposed = true;
    window.removeEventListener('beforeunload', disposeAll);
    disposeUiAndEngine();
    preloader.dispose();
  };

  window.addEventListener('beforeunload', disposeAll, { once: true });

  void (async () => {
    try {
      preloader.setStatus('COMPILING SHADERS // SECTOR-00');
      await engine.init();
      if (allDisposed) {
        return;
      }
      preloader.setStatus('NEON NEXUS READY // JACKING IN');
      await preloader.dismiss();
    } catch (err) {
      disposeUiAndEngine();
      preloader.setStatus('WEBGL2 LINK FAILED // RELOAD');
      console.error('[cyber-portfolio] failed to initialize:', err);
    }
  })();

  return {
    dispose: disposeAll,
  };
}

let activeApp: AppHandle | null = bootstrap();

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
