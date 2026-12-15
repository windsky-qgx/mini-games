import type { Board } from '../core/board';
import { SQRT3, axialToPixel } from '../core/geometry';
import { catFaceSvg, type CatMood } from './catArt';

const SVG_NS = 'http://www.w3.org/2000/svg';
const TILE_R = 0.93;
const CAT_SCALE = 0.054;

export interface BoardGeometry {
  viewBox: string;
  centers: { x: number; y: number }[];
  /** 每个格子的六边形顶点（绝对坐标，世界单位） */
  polygons: string[];
}

function hexPointsAt(cx: number, cy: number, r: number): string {
  let out = '';
  for (let i = 0; i < 6; i++) {
    const ang = (Math.PI / 180) * (60 * i - 90);
    out += `${(cx + Math.cos(ang) * r).toFixed(3)},${(cy + Math.sin(ang) * r).toFixed(3)} `;
  }
  return out.trim();
}

export function makeGeometry(board: Board): BoardGeometry {
  const centers = board.cells.map((c) => axialToPixel(c, 1));
  const polygons = centers.map((p) => hexPointsAt(p.x, p.y, TILE_R));
  const pad = 0.32;
  const halfW = (SQRT3 / 2) * TILE_R + pad;
  const halfH = TILE_R + pad;
  const xs = centers.map((p) => p.x);
  const ys = centers.map((p) => p.y);
  const minX = Math.min(...xs) - halfW;
  const maxX = Math.max(...xs) + halfW;
  const minY = Math.min(...ys) - halfH;
  const maxY = Math.max(...ys) + halfH;
  return {
    viewBox: `${minX.toFixed(3)} ${minY.toFixed(3)} ${(maxX - minX).toFixed(3)} ${(maxY - minY).toFixed(3)}`,
    centers,
    polygons,
  };
}

/** 地图卡片上的缩略图 */
export function thumbSvg(board: Board): string {
  const geo = makeGeometry(board);
  const cells = board.cells
    .map(
      (_, i) =>
        `<polygon class="thumb-tile${board.isEdge[i] ? ' thumb-tile--edge' : ''}" points="${geo.polygons[i]}"/>`,
    )
    .join('');
  const c = geo.centers[board.catStart];
  return `<svg class="map-thumb" viewBox="${geo.viewBox}" aria-hidden="true" focusable="false">${cells}<circle class="thumb-cat" cx="${c.x}" cy="${c.y}" r="1.02"/></svg>`;
}

function bushMarkup(still: boolean): string {
  const leaf = '#3F9B5B';
  const leafLight = '#4CAF68';
  const line = '#1F4F2C';
  const hi = '#9BE2AA';
  return `<g class="bush${still ? ' bush--still' : ''}">
    <circle cx="-0.27" cy="0.1" r="0.34" fill="${leaf}" stroke="${line}" stroke-width="0.075"/>
    <circle cx="0.27" cy="0.12" r="0.33" fill="${leaf}" stroke="${line}" stroke-width="0.075"/>
    <circle cx="0" cy="-0.16" r="0.42" fill="${leafLight}" stroke="${line}" stroke-width="0.075"/>
    <circle cx="-0.13" cy="-0.24" r="0.085" fill="${hi}"/>
    <circle cx="0.2" cy="-0.02" r="0.065" fill="${hi}"/>
    <circle cx="-0.3" cy="0.02" r="0.055" fill="${hi}"/>
  </g>`;
}

/** 对局棋盘视图：SVG 渲染 + 增量更新 */
export class BoardView {
  readonly svg: SVGSVGElement;
  readonly geo: BoardGeometry;
  private blockLayer: SVGGElement;
  private catEl: SVGGElement;
  private cursorEl: SVGGElement;
  private tileEls: SVGGElement[];

  constructor(board: Board, onCell: (idx: number) => void) {
    this.geo = makeGeometry(board);
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', this.geo.viewBox);
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    svg.setAttribute('class', 'board');
    svg.setAttribute('role', 'application');
    svg.setAttribute('aria-label', '棋盘：点击空格放置障碍，方向键移动光标，空格落子');
    svg.innerHTML = `
      <g class="board-tiles">
        ${board.cells
          .map(
            (_, i) =>
              `<g class="tile${board.isEdge[i] ? ' tile--edge' : ''}" data-idx="${i}"><polygon points="${this.geo.polygons[i]}"></polygon></g>`,
          )
          .join('')}
      </g>
      <g class="board-blocks" aria-hidden="true"></g>
      <g class="board-cursor" aria-hidden="true"><polygon points="${hexPointsAt(0, 0, 0.8)}"></polygon></g>
      <g class="board-cat" aria-hidden="true">${catFaceSvg('idle')}</g>
    `;
    this.svg = svg;
    this.blockLayer = svg.querySelector('.board-blocks') as SVGGElement;
    this.catEl = svg.querySelector('.board-cat') as SVGGElement;
    this.cursorEl = svg.querySelector('.board-cursor') as SVGGElement;
    this.tileEls = Array.from(svg.querySelectorAll<SVGGElement>('.tile'));

    const start = this.geo.centers[board.catStart];
    this.catEl.style.transform = `translate(${start.x}px, ${start.y}px) scale(${CAT_SCALE})`;
    svg.dataset.cat = String(board.catStart);

    svg.addEventListener('pointerdown', (e) => {
      const target = e.target as Element | null;
      const tile = target?.closest?.('[data-idx]');
      if (!tile || !svg.contains(tile)) return;
      e.preventDefault();
      onCell(Number(tile.getAttribute('data-idx')));
    });
  }

  setCat(idx: number, animate = true): void {
    this.svg.dataset.cat = String(idx);
    const p = this.geo.centers[idx];
    if (!animate) this.catEl.classList.add('no-anim');
    this.catEl.style.transform = `translate(${p.x}px, ${p.y}px) scale(${CAT_SCALE})`;
    if (!animate) {
      // 强制回流后恢复过渡，避免下一次移动不生效
      void this.catEl.getBoundingClientRect();
      this.catEl.classList.remove('no-anim');
    }
  }

  setCatMood(mood: CatMood): void {
    this.catEl.innerHTML = catFaceSvg(mood);
  }

  addBlock(idx: number, animate = true): void {
    if (this.blockLayer.querySelector(`[data-block-idx="${idx}"]`)) return;
    const p = this.geo.centers[idx];
    const g = document.createElementNS(SVG_NS, 'g');
    g.setAttribute('class', 'block');
    g.setAttribute('data-block-idx', String(idx));
    g.style.transform = `translate(${p.x}px, ${p.y}px)`;
    g.innerHTML = bushMarkup(!animate);
    this.blockLayer.appendChild(g);
  }

  removeBlock(idx: number): void {
    this.blockLayer.querySelector(`[data-block-idx="${idx}"]`)?.remove();
  }

  clearBlocks(): void {
    this.blockLayer.innerHTML = '';
  }

  shake(idx: number): void {
    const el = this.tileEls[idx];
    if (!el) return;
    el.classList.remove('tile--shake');
    void el.getBoundingClientRect(); // 重启动画
    el.classList.add('tile--shake');
    const done = (): void => {
      el.classList.remove('tile--shake');
      el.removeEventListener('animationend', done);
    };
    el.addEventListener('animationend', done);
  }

  setCursor(idx: number | null): void {
    if (idx === null || idx < 0 || idx >= this.geo.centers.length) {
      this.cursorEl.style.opacity = '0';
      return;
    }
    const p = this.geo.centers[idx];
    this.cursorEl.style.transform = `translate(${p.x}px, ${p.y}px)`;
    this.cursorEl.style.opacity = '1';
  }
}
