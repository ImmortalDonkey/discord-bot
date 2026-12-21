"use strict";

const path = require("path");
const { createCanvas, loadImage } = require("canvas");

const TEXTURE_PATH = path.join(__dirname, "event-tinsel-tile.png");
let texturePromise = null;
let ringCache = null;

async function getTexture() {
  if (!texturePromise) texturePromise = loadImage(TEXTURE_PATH);
  return texturePromise;
}

function buildRing(texture, width, height, radius, borderWidth) {
  const half = borderWidth / 2;
  const r = Math.max(0, radius - half);
  const left = half;
  const top = half;
  const right = width - half;
  const bottom = height - half;
  const cxl = left + r;
  const cxr = right - r;
  const cyt = top + r;
  const cyb = bottom - r;

  const horizontalLength = cxr - cxl;
  const verticalLength = cyb - cyt;
  const quarterArcLength = Math.PI * r / 2;
  const S1 = horizontalLength;
  const S2 = S1 + quarterArcLength;
  const S3 = S2 + verticalLength;
  const S4 = S3 + quarterArcLength;
  const S5 = S4 + horizontalLength;
  const S6 = S5 + quarterArcLength;
  const S7 = S6 + verticalLength;
  const perimeter = S7 + quarterArcLength;

  const textureWidth = texture.width;
  const textureHeight = texture.height;
  const scaleY = borderWidth / textureHeight;
  const periodCount = Math.max(1, Math.round(perimeter / (textureWidth * scaleY)));
  const scaleX = perimeter / (periodCount * textureWidth);

  const textureCanvas = createCanvas(textureWidth, textureHeight);
  const textureCtx = textureCanvas.getContext("2d");
  textureCtx.drawImage(texture, 0, 0);
  const texturePixels = textureCtx.getImageData(0, 0, textureWidth, textureHeight).data;

  const borderCanvas = createCanvas(width, height);
  const borderCtx = borderCanvas.getContext("2d");
  const imageData = borderCtx.createImageData(width, height);
  const outputPixels = imageData.data;
  const innerRadius = Math.max(0, r - half);
  const twoPi = Math.PI * 2;

  for (let py = 0; py < height; py++) {
    const cy = py + 0.5;
    const spansFullWidth = py < borderWidth + innerRadius ||
      py >= height - borderWidth - innerRadius;

    for (let px = 0; px < width; px++) {
      if (!spansFullWidth && px >= borderWidth && px < width - borderWidth) {
        px = width - borderWidth - 1;
        continue;
      }

      const cx = px + 0.5;
      let distance;
      let offset;

      if (cy < cyt) {
        if (cx < cxl) {
          let angle = Math.atan2(cy - cyt, cx - cxl);
          if (angle < 0) angle += twoPi;
          distance = S7 + (angle - Math.PI) * r;
          offset = r - Math.hypot(cx - cxl, cy - cyt);
        } else if (cx > cxr) {
          const angle = Math.atan2(cy - cyt, cx - cxr);
          distance = S1 + (angle + Math.PI / 2) * r;
          offset = r - Math.hypot(cx - cxr, cy - cyt);
        } else {
          distance = cx - cxl;
          offset = cy - top;
        }
      } else if (cy > cyb) {
        if (cx < cxl) {
          const angle = Math.atan2(cy - cyb, cx - cxl);
          distance = S5 + (angle - Math.PI / 2) * r;
          offset = r - Math.hypot(cx - cxl, cy - cyb);
        } else if (cx > cxr) {
          const angle = Math.atan2(cy - cyb, cx - cxr);
          distance = S3 + angle * r;
          offset = r - Math.hypot(cx - cxr, cy - cyb);
        } else {
          distance = S4 + (cxr - cx);
          offset = bottom - cy;
        }
      } else if (cx < width / 2) {
        distance = S6 + (cyb - cy);
        offset = cx - left;
      } else {
        distance = S2 + (cy - cyt);
        offset = right - cx;
      }

      if (offset > half || offset < -half) continue;

      const sourceX = Math.floor(distance / scaleX) % textureWidth;
      const sourceY = Math.max(0, Math.min(
        textureHeight - 1,
        Math.floor(textureHeight / 2 + offset / scaleY)
      ));
      const sourceIndex = (sourceY * textureWidth + sourceX) * 4;
      const targetIndex = (py * width + px) * 4;

      outputPixels[targetIndex] = texturePixels[sourceIndex];
      outputPixels[targetIndex + 1] = texturePixels[sourceIndex + 1];
      outputPixels[targetIndex + 2] = texturePixels[sourceIndex + 2];
      outputPixels[targetIndex + 3] = texturePixels[sourceIndex + 3];
    }
  }

  borderCtx.putImageData(imageData, 0, 0);
  return {
    canvas: borderCanvas,
    geometry: { left, top, right, bottom, cxl, cxr, cyt, cyb, r },
    periodCount,
    scaleX,
    scaleY,
  };
}

async function drawEventTinselBorder(ctx, x, y, width, height, radius, borderWidth) {
  const texture = await getTexture();
  const cacheKey = [
    texture.width, texture.height, width, height, radius, borderWidth,
  ].join(":");

  if (!ringCache || ringCache.key !== cacheKey) {
    ringCache = {
      key: cacheKey,
      ...buildRing(texture, width, height, radius, borderWidth),
    };
  }

  const g = ringCache.geometry;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(g.cxl, g.top);
  ctx.lineTo(g.cxr, g.top);
  ctx.arc(g.cxr, g.cyt, g.r, -Math.PI / 2, 0);
  ctx.lineTo(g.right, g.cyb);
  ctx.arc(g.cxr, g.cyb, g.r, 0, Math.PI / 2);
  ctx.lineTo(g.cxl, g.bottom);
  ctx.arc(g.cxl, g.cyb, g.r, Math.PI / 2, Math.PI);
  ctx.lineTo(g.left, g.cyt);
  ctx.arc(g.cxl, g.cyt, g.r, Math.PI, Math.PI * 1.5);
  ctx.closePath();
  ctx.lineWidth = 50;
  ctx.strokeStyle = "#2b0b0d";
  ctx.lineJoin = "round";
  ctx.stroke();
  ctx.restore();

  ctx.drawImage(ringCache.canvas, x, y);
}

module.exports = { drawEventTinselBorder };
