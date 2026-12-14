import './styles/main.css';
import { Game } from './Game';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
new Game(canvas);
