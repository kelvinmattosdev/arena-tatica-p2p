import type { Weapon } from '../../packages/game-core/index';

export type TouchAction = 'attack' | 'aim' | 'run' | 'jump' | 'crouch';
export type HudIcon = TouchAction | Weapon | 'health' | 'helmet' | 'vest';

export function drawHudIcon(shape: HudIcon): HTMLCanvasElement {
  const icon = document.createElement('canvas');
  const weapon = shape === 'rifle' || shape === 'pistol' || shape === 'knife';
  icon.width = weapon ? 96 : 48;
  icon.height = weapon ? 40 : 48;
  icon.setAttribute('aria-hidden', 'true');
  const ink = icon.getContext('2d');
  if (!ink) return icon;

  ink.fillStyle = ink.strokeStyle = '#f8fbff';
  ink.lineCap = ink.lineJoin = 'round';
  const path = (...points: [number, number][]) => {
    ink.beginPath();
    ink.moveTo(...points[0]);
    for (const point of points.slice(1)) ink.lineTo(...point);
  };
  const line = (...points: [number, number][]) => { path(...points); ink.stroke(); };
  const fill = (...points: [number, number][]) => { path(...points); ink.closePath(); ink.fill(); };
  const circle = (x: number, y: number, radius: number) => {
    ink.beginPath();
    ink.arc(x, y, radius, 0, 2 * Math.PI);
  };
  const head = (x: number, y: number) => { circle(x, y, 4.4); ink.fill(); };

  switch (shape) {
    case 'attack':
      ink.translate(24, 24);
      ink.rotate(-Math.PI / 4);
      ink.beginPath();
      ink.moveTo(-6.5, -5);
      ink.quadraticCurveTo(-6, -15, 0, -20);
      ink.quadraticCurveTo(6, -15, 6.5, -5);
      ink.closePath();
      ink.fill();
      ink.fillRect(-6.5, -2, 13, 17);
      ink.fillRect(-7.5, 17, 15, 3);
      break;
    case 'aim':
      ink.lineWidth = 3;
      circle(24, 24, 14);
      ink.stroke();
      line([24, 5], [24, 15]);
      line([24, 33], [24, 43]);
      line([5, 24], [15, 24]);
      line([33, 24], [43, 24]);
      circle(24, 24, 2);
      ink.fill();
      break;
    case 'run':
      head(34, 9);
      ink.lineWidth = 5;
      line([28, 15], [21, 27], [31, 31], [26, 42]);
      line([21, 27], [13, 35], [5, 35]);
      line([28, 15], [33, 23], [42, 23]);
      line([28, 15], [19, 14], [13, 21]);
      break;
    case 'jump':
      head(26, 8);
      ink.lineWidth = 4.5;
      line([22, 15], [23, 26], [32, 28], [30, 38]);
      line([23, 26], [16, 32], [12, 40]);
      line([22, 15], [15, 22], [9, 22]);
      line([22, 15], [31, 19], [35, 14]);
      ink.lineWidth = 2.6;
      line([4, 12], [9, 7], [14, 12]);
      line([9, 7], [9, 16]);
      break;
    case 'crouch':
      head(20, 10);
      ink.lineWidth = 5;
      line([23, 17], [30, 28], [19, 33], [23, 41]);
      line([30, 28], [36, 34], [31, 41]);
      line([23, 17], [19, 25], [10, 25]);
      break;
    case 'health':
      ink.fillRect(19, 7, 10, 34);
      ink.fillRect(7, 19, 34, 10);
      break;
    case 'helmet':
      ink.beginPath();
      ink.moveTo(5, 30);
      ink.lineTo(5, 24);
      ink.bezierCurveTo(5, 5, 42, 2, 43, 25);
      ink.lineTo(43, 29);
      ink.lineTo(31, 29);
      ink.lineTo(30, 39);
      ink.lineTo(16, 39);
      ink.lineTo(13, 30);
      ink.closePath();
      ink.fill();
      break;
    case 'vest':
      fill([13, 6], [20, 6], [20, 13], [28, 13], [28, 6], [35, 6], [37, 18], [42, 24], [39, 41], [9, 41], [6, 24], [11, 18]);
      ink.clearRect(16, 22, 16, 3);
      ink.clearRect(16, 29, 16, 3);
      break;
    case 'rifle':
      fill([4, 15], [21, 16], [25, 11], [59, 11], [63, 14], [76, 14], [76, 10], [79, 10], [79, 15], [92, 15], [92, 19], [67, 19], [64, 23], [53, 23], [58, 34], [49, 36], [44, 25], [37, 24], [33, 33], [26, 33], [29, 23], [21, 21], [5, 27]);
      ink.clearRect(36, 21, 6, 3);
      break;
    case 'pistol':
      fill([25, 9], [33, 9], [34, 11], [72, 11], [73, 7], [77, 7], [77, 11], [80, 11], [80, 19], [57, 19], [53, 24], [44, 24], [40, 34], [26, 34], [30, 20], [25, 17]);
      ink.clearRect(45, 19, 7, 3);
      break;
    case 'knife':
      fill([16, 25], [35, 17], [39, 23], [57, 11], [83, 8], [75, 18], [43, 28], [44, 32], [40, 34], [36, 28], [19, 34]);
      break;
  }
  return icon;
}
