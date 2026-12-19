/**
 * Procedural canvas textures for the drone. Drawn once in the browser, so
 * there are no image downloads and everything works offline.
 */
import * as THREE from 'three';

function canvasTexture(size, draw, { repeat, srgb = true } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = Array.isArray(size) ? size[0] : size;
  canvas.height = Array.isArray(size) ? size[1] : size;
  draw(canvas.getContext('2d'), canvas.width, canvas.height);
  const texture = new THREE.CanvasTexture(canvas);
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  if (repeat) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(...repeat);
  }
  return texture;
}

/** 2x2 twill carbon-fibre weave. */
export function carbonFiberTexture(repeat = [2, 10]) {
  return canvasTexture(128, (ctx, w) => {
    const cell = w / 8;
    for (let i = 0; i < 8; i++) {
      for (let j = 0; j < 8; j++) {
        const horizontal = (i + j) % 4 < 2; // twill: tows step one cell each row
        const x = i * cell;
        const y = j * cell;
        const g = horizontal
          ? ctx.createLinearGradient(x, y, x, y + cell)
          : ctx.createLinearGradient(x, y, x + cell, y);
        g.addColorStop(0, '#121317');
        g.addColorStop(0.5, horizontal ? '#2f333a' : '#22252b');
        g.addColorStop(1, '#121317');
        ctx.fillStyle = g;
        ctx.fillRect(x, y, cell, cell);
        // fine tow fibres
        ctx.strokeStyle = 'rgba(255,255,255,0.035)';
        ctx.lineWidth = 1;
        for (let f = 2; f < cell; f += 3) {
          ctx.beginPath();
          if (horizontal) { ctx.moveTo(x, y + f); ctx.lineTo(x + cell, y + f); }
          else { ctx.moveTo(x + f, y); ctx.lineTo(x + f, y + cell); }
          ctx.stroke();
        }
      }
    }
  }, { repeat });
}

/**
 * Brushless motor bell, laid out for the bell's lathe UVs: canvas top (v=1)
 * is the centre of the bell cap, the lower ~2/3 is the cylindrical side.
 */
export function motorBellTexture(accent = '#22d3ee') {
  return canvasTexture([512, 256], (ctx, w, h) => {
    // Side: brushed aluminium
    const side = ctx.createLinearGradient(0, h * 0.3, 0, h);
    side.addColorStop(0, '#c9ced6');
    side.addColorStop(0.5, '#9aa1ab');
    side.addColorStop(1, '#7d848e');
    ctx.fillStyle = side;
    ctx.fillRect(0, 0, w, h);
    // Cap: darker machined face with radial spokes
    ctx.fillStyle = '#3b4048';
    ctx.fillRect(0, 0, w, h * 0.3);
    ctx.fillStyle = '#16181c';
    for (let i = 0; i < 6; i++) {
      ctx.fillRect((i + 0.25) * (w / 6), h * 0.06, w / 12, h * 0.16);
    }
    // Anodised accent ring where the cap meets the side
    ctx.fillStyle = accent;
    ctx.fillRect(0, h * 0.34, w, h * 0.05);
    // Cooling slots (read as openings onto the dark stator)
    const slots = 9;
    ctx.fillStyle = '#07080a';
    for (let i = 0; i < slots; i++) {
      ctx.beginPath();
      ctx.roundRect((i + 0.5) * (w / slots) - 13, h * 0.46, 26, h * 0.32, 10);
      ctx.fill();
    }
  });
}

/** Soft round glow used as an additive sprite around LEDs. */
export function glowTexture() {
  return canvasTexture(128, (ctx, w) => {
    const g = ctx.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.15, 'rgba(255,255,255,0.75)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.18)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, w);
  });
}

/** Motion-blurred rotor disc: smoky, darker toward the tips, with the
 *  painted tip stripe smeared into a bright ring. */
export function rotorDiscTexture(stripe = '#e5e7eb') {
  return canvasTexture(256, (ctx, w) => {
    const c = w / 2;
    const disc = ctx.createRadialGradient(c, c, w * 0.06, c, c, c);
    disc.addColorStop(0, 'rgba(30,34,40,0)');
    disc.addColorStop(0.12, 'rgba(30,34,40,0.22)');
    disc.addColorStop(0.7, 'rgba(36,40,48,0.32)');
    disc.addColorStop(0.97, 'rgba(36,40,48,0.18)');
    disc.addColorStop(1, 'rgba(36,40,48,0)');
    ctx.fillStyle = disc;
    ctx.fillRect(0, 0, w, w);
    // Tip-stripe ring
    ctx.strokeStyle = stripe;
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = w * 0.025;
    ctx.beginPath();
    ctx.arc(c, c, c * 0.895, 0, Math.PI * 2);
    ctx.stroke();
    // Faint blade streaks
    ctx.globalAlpha = 0.08;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 18; i++) {
      const r = c * (0.25 + 0.7 * (i / 18));
      const a = i * 0.9;
      ctx.beginPath();
      ctx.arc(c, c, r, a, a + 1.2);
      ctx.stroke();
    }
  });
}

/** Soft contact shadow / ambient occlusion blob for under the drone. */
export function contactShadowTexture() {
  return canvasTexture(128, (ctx, w) => {
    const g = ctx.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    g.addColorStop(0, 'rgba(0,0,0,0.85)');
    g.addColorStop(0.4, 'rgba(0,0,0,0.45)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, w);
  });
}

/** Thin ring for the rotor-downwash ripple on the ground. */
export function downwashTexture() {
  return canvasTexture(256, (ctx, w) => {
    const c = w / 2;
    const g = ctx.createRadialGradient(c, c, c * 0.55, c, c, c);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.55)');
    g.addColorStop(0.85, 'rgba(255,255,255,0.15)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, w);
  });
}

/** Subtle printed branding for the battery lid. */
export function brandingTexture() {
  return canvasTexture([512, 128], (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(226,232,240,0.85)';
    ctx.font = '600 64px "Inter", "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if ('letterSpacing' in ctx) ctx.letterSpacing = '14px';
    ctx.fillText('NEOPILOT', w / 2, h / 2 + 2);
    ctx.fillStyle = 'rgba(34,211,238,0.9)';
    ctx.fillRect(w * 0.2, h - 14, w * 0.6, 4);
  });
}
