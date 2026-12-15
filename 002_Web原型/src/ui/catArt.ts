/**
 * 程序绘制的橘猫（全部内联 SVG，无外部图片）。
 *  - catFaceSvg：棋盘上的猫头棋子（局部坐标约 ±16 × ±20）
 *  - heroCatSvg：首页/结算页的大猫插画（viewBox 0 0 220 220）
 * 情绪：idle 待机 / pout 委屈（被围住）/ happy 开心（逃脱）
 */

export type CatMood = 'idle' | 'pout' | 'happy';

const C = {
  fur: '#F5A04F',
  furDeep: '#DE7F2E',
  belly: '#FBD9AE',
  line: '#6E3E1E',
  ear: '#F9BFA6',
  blush: '#F28B6B',
  eye: '#3B2717',
  nose: '#E8776A',
  mouth: '#B8452F',
  sweat: '#8FD3F4',
};

function faceEyes(mood: CatMood): string {
  if (mood === 'idle') {
    return `
      <ellipse class="cat-eye" cx="-5.2" cy="0.2" rx="2" ry="2.6" fill="${C.eye}"/>
      <circle cx="-4.4" cy="-0.7" r="0.75" fill="#fff"/>
      <ellipse class="cat-eye" cx="5.2" cy="0.2" rx="2" ry="2.6" fill="${C.eye}"/>
      <circle cx="6" cy="-0.7" r="0.75" fill="#fff"/>`;
  }
  if (mood === 'happy') {
    return `
      <path d="M-8.1 -0.3 q 2.9 -3.5 5.8 0" fill="none" stroke="${C.eye}" stroke-width="1.9" stroke-linecap="round"/>
      <path d="M2.3 -0.3 q 2.9 -3.5 5.8 0" fill="none" stroke="${C.eye}" stroke-width="1.9" stroke-linecap="round"/>`;
  }
  // pout：委屈的小眼睛 + 八字眉 + 汗珠
  return `
    <path d="M-8.6 -3.2 l 4.2 1.6 M8.6 -3.2 l -4.2 1.6" fill="none" stroke="${C.line}" stroke-width="1.1" stroke-linecap="round" stroke-opacity=".7"/>
    <ellipse cx="-5.2" cy="0.9" rx="1.9" ry="1.9" fill="${C.eye}"/>
    <circle cx="-4.5" cy="0.2" r="0.6" fill="#fff"/>
    <ellipse cx="5.2" cy="0.9" rx="1.9" ry="1.9" fill="${C.eye}"/>
    <circle cx="5.9" cy="0.2" r="0.6" fill="#fff"/>
    <path d="M11.6 -8.6 q 2.3 2.8 0 4.2 q -2.3 -1.4 0 -4.2 z" fill="${C.sweat}"/>`;
}

function faceMouth(mood: CatMood): string {
  if (mood === 'happy') {
    return `
      <path d="M-2.9 5.1 Q0 9.8 2.9 5.1 Z" fill="${C.mouth}" stroke="${C.line}" stroke-width="1.1" stroke-linejoin="round"/>`;
  }
  if (mood === 'pout') {
    return `<ellipse cx="0" cy="6.3" rx="1.5" ry="1.35" fill="${C.line}"/>`;
  }
  return `<path d="M0 4.7 Q-2 6.9 -4.2 5.3 M0 4.7 Q2 6.9 4.2 5.3" fill="none" stroke="${C.line}" stroke-width="1.3" stroke-linecap="round"/>`;
}

/** 棋盘上的猫头棋子（局部坐标，头部中心在 0,0） */
export function catFaceSvg(mood: CatMood = 'idle'): string {
  return `<g class="cat-token cat-token--${mood}">
    <path d="M-13.2 -3.5 L-12.6 -18.2 L-3.4 -10.6 Z" fill="${C.fur}" stroke="${C.line}" stroke-width="1.7" stroke-linejoin="round"/>
    <path d="M13.2 -3.5 L12.6 -18.2 L3.4 -10.6 Z" fill="${C.fur}" stroke="${C.line}" stroke-width="1.7" stroke-linejoin="round"/>
    <path d="M-10.9 -6.4 L-10.7 -14 L-6.2 -10.2 Z" fill="${C.ear}"/>
    <path d="M10.9 -6.4 L10.7 -14 L6.2 -10.2 Z" fill="${C.ear}"/>
    <ellipse cx="0" cy="1" rx="13" ry="11.4" fill="${C.fur}" stroke="${C.line}" stroke-width="1.7"/>
    <path d="M-3.2 -9.2 v 2.8 M0 -10 v 3.2 M3.2 -9.2 v 2.8" fill="none" stroke="${C.furDeep}" stroke-width="1.5" stroke-linecap="round"/>
    <ellipse cx="-8.6" cy="4.3" rx="2.2" ry="1.3" fill="${C.blush}" opacity=".45"/>
    <ellipse cx="8.6" cy="4.3" rx="2.2" ry="1.3" fill="${C.blush}" opacity=".45"/>
    ${faceEyes(mood)}
    <path d="M-1.4 3.1 Q0 2.3 1.4 3.1 Q0 5.2 -1.4 3.1 Z" fill="${C.nose}"/>
    ${faceMouth(mood)}
    <path d="M-9.4 3.4 L-15.6 2.4 M-9.4 5.4 L-15.6 6.6 M9.4 3.4 L15.6 2.4 M9.4 5.4 L15.6 6.6" fill="none" stroke="${C.line}" stroke-width="0.9" stroke-linecap="round" opacity=".5"/>
  </g>`;
}

/** 首页 / 结算页的大猫插画 */
export function heroCatSvg(mood: CatMood = 'idle'): string {
  const eyes =
    mood === 'happy'
      ? `<path d="M-24.5 0 q 7.5 -9.5 15 0" fill="none" stroke="${C.eye}" stroke-width="4.2" stroke-linecap="round"/>
         <path d="M9.5 0 q 7.5 -9.5 15 0" fill="none" stroke="${C.eye}" stroke-width="4.2" stroke-linecap="round"/>`
      : mood === 'pout'
        ? `<path d="M-25 -9 l 11 3.6 M25 -9 l -11 3.6" fill="none" stroke="${C.line}" stroke-width="3" stroke-linecap="round" stroke-opacity=".7"/>
           <ellipse cx="-17" cy="1.5" rx="4.8" ry="4.8" fill="${C.eye}"/><circle cx="-15.4" cy="-0.4" r="1.6" fill="#fff"/>
           <ellipse cx="17" cy="1.5" rx="4.8" ry="4.8" fill="${C.eye}"/><circle cx="18.6" cy="-0.4" r="1.6" fill="#fff"/>
           <path d="M41 -24 q 6 7.4 0 11 q -6 -3.6 0 -11 z" fill="${C.sweat}"/>`
        : `<ellipse class="cat-eye" cx="-17" cy="-1" rx="5.1" ry="6.8" fill="${C.eye}"/>
           <circle cx="-15" cy="-4" r="2" fill="#fff"/>
           <ellipse class="cat-eye" cx="17" cy="-1" rx="5.1" ry="6.8" fill="${C.eye}"/>
           <circle cx="19" cy="-4" r="2" fill="#fff"/>`;

  const mouth =
    mood === 'happy'
      ? `<path d="M-9 18 Q0 32 9 18 Z" fill="${C.mouth}" stroke="${C.line}" stroke-width="2.4" stroke-linejoin="round"/>`
      : mood === 'pout'
        ? `<ellipse cx="0" cy="21.5" rx="4.4" ry="3.8" fill="${C.line}"/>`
        : `<path d="M0 17 Q-6 25 -13 20.5 M0 17 Q6 25 13 20.5" fill="none" stroke="${C.line}" stroke-width="2.8" stroke-linecap="round"/>`;

  return `<svg class="hero-cat hero-cat--${mood}" viewBox="0 0 220 220" role="img" aria-label="一只橘猫">
    <ellipse cx="110" cy="205" rx="66" ry="10" fill="#2B3A22" opacity=".13"/>
    <!-- 尾巴 -->
    <path d="M148 188 C196 190 208 152 184 132" fill="none" stroke="${C.line}" stroke-width="20" stroke-linecap="round"/>
    <path d="M148 188 C196 190 208 152 184 132" fill="none" stroke="${C.fur}" stroke-width="13.5" stroke-linecap="round"/>
    <path d="M184 146 l 9 4 M193 166 l 9 1" fill="none" stroke="${C.furDeep}" stroke-width="3.2" stroke-linecap="round"/>
    <!-- 身体 -->
    <path d="M70 200 C58 164 68 122 110 118 C152 122 162 164 150 200 Z" fill="${C.fur}" stroke="${C.line}" stroke-width="3.5" stroke-linejoin="round"/>
    <path d="M86 200 C82 174 92 152 110 152 C128 152 138 174 134 200 Z" fill="${C.belly}"/>
    <!-- 前爪 -->
    <rect x="88" y="190" width="20" height="14" rx="7" fill="${C.belly}" stroke="${C.line}" stroke-width="3"/>
    <rect x="112" y="190" width="20" height="14" rx="7" fill="${C.belly}" stroke="${C.line}" stroke-width="3"/>
    <!-- 头 -->
    <g transform="translate(110 92)">
      <path d="M-42 -22 L-44 -64 L-12 -40 Z" fill="${C.fur}" stroke="${C.line}" stroke-width="3.5" stroke-linejoin="round"/>
      <path d="M42 -22 L44 -64 L12 -40 Z" fill="${C.fur}" stroke="${C.line}" stroke-width="3.5" stroke-linejoin="round"/>
      <path d="M-35 -31 L-36 -53 L-18 -40 Z" fill="${C.ear}"/>
      <path d="M35 -31 L36 -53 L18 -40 Z" fill="${C.ear}"/>
      <ellipse cx="0" cy="0" rx="46" ry="40" fill="${C.fur}" stroke="${C.line}" stroke-width="3.5"/>
      <path d="M-13 -33 v 11 M0 -37 v 13 M13 -33 v 11" fill="none" stroke="${C.furDeep}" stroke-width="4" stroke-linecap="round"/>
      <ellipse cx="-30" cy="12" rx="7.5" ry="4.6" fill="${C.blush}" opacity=".45"/>
      <ellipse cx="30" cy="12" rx="7.5" ry="4.6" fill="${C.blush}" opacity=".45"/>
      ${eyes}
      <path d="M-5 12 Q0 8.5 5 12 Q0 19 -5 12 Z" fill="${C.nose}"/>
      ${mouth}
      <path d="M-30 13 L-60 9 M-30 19 L-60 23 M30 13 L60 9 M30 19 L60 23" fill="none" stroke="${C.line}" stroke-width="2" stroke-linecap="round" opacity=".5"/>
    </g>
  </svg>`;
}
