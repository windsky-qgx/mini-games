import './styles/base.css';
import './styles/controls.css';
import './styles/home.css';
import './styles/maps.css';
import './styles/game.css';
import './styles/result.css';
import './styles/overlays.css';
import './styles/animations.css';
import { App } from './ui/app';

const root = document.querySelector<HTMLElement>('#app');
const modalRoot = document.querySelector<HTMLElement>('#modal-root');
const liveEl = document.querySelector<HTMLElement>('#sr-live');

if (root && modalRoot && liveEl) {
  new App(root, modalRoot, liveEl);
}
