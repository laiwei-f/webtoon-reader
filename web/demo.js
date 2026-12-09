/**
 * 内置示例条漫生成器：生成多段跨图无缝衔接的竖屏条漫，方便直接预览测试零缝隙与宽度调节
 */
(function (global) {
  'use strict';

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawSpeechBubble(ctx, x, y, w, h, lines, tailX, tailY) {
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#1e1b4b';
    ctx.lineWidth = 4;
    roundRect(ctx, x, y, w, h, 26);
    ctx.fill();
    ctx.stroke();

    if (typeof tailX === 'number' && typeof tailY === 'number') {
      ctx.beginPath();
      ctx.moveTo(x + w * 0.42, y + h - 2);
      ctx.lineTo(tailX, tailY);
      ctx.lineTo(x + w * 0.58, y + h - 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 盖住内接缝线
      ctx.beginPath();
      ctx.moveTo(x + w * 0.43, y + h - 2);
      ctx.lineTo(x + w * 0.57, y + h - 2);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 6;
      ctx.stroke();
    }

    ctx.fillStyle = '#111827';
    ctx.font = 'bold 26px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const startY = y + h / 2 - ((lines.length - 1) * 34) / 2;
    lines.forEach((line, i) => {
      ctx.fillText(line, x + w / 2, startY + i * 34);
    });
    ctx.restore();
  }

  function renderFullStripCanvas() {
    const W = 800;
    const sliceH = 900;
    const sliceCount = 5;
    const totalH = sliceH * sliceCount;

    const full = document.createElement('canvas');
    full.width = W;
    full.height = totalH;
    const ctx = full.getContext('2d');

    // 连续竖向夜景渐变背景，跨越 5 张切片无缝延伸
    const bg = ctx.createLinearGradient(0, 0, 0, totalH);
    bg.addColorStop(0.0, '#090d1f');
    bg.addColorStop(0.22, '#17143b');
    bg.addColorStop(0.48, '#2b1b54');
    bg.addColorStop(0.75, '#0f2847');
    bg.addColorStop(1.0, '#090b16');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, totalH);

    // 星空点缀
    for (let i = 0; i < 180; i++) {
      const sx = (i * 197 + 43) % W;
      const sy = (i * 313 + 71) % totalH;
      const sr = (i % 3) + 0.8;
      ctx.fillStyle = i % 5 === 0 ? 'rgba(56,189,248,0.85)' : 'rgba(255,255,255,0.65)';
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }

    // 贯穿第 1~4 张图的发光能源光带（如果图片之间有哪怕 1px 缝隙就会立刻看出来）
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(400, 320);
    ctx.bezierCurveTo(640, 880, 140, 1520, 400, 2100);
    ctx.bezierCurveTo(660, 2680, 180, 3250, 400, 3980);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 42;
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 10;
    ctx.stroke();
    ctx.restore();

    // === 第一幕：标题封面（跨 y=0..900） ===
    ctx.save();
    ctx.fillStyle = 'rgba(139, 92, 246, 0.2)';
    ctx.beginPath();
    ctx.arc(400, 360, 190, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(167, 139, 250, 0.7)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(400, 360, 220, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 54px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('星 穹 回 廊', W / 2, 345);
    ctx.fillStyle = '#38bdf8';
    ctx.font = '600 20px "Segoe UI", sans-serif';
    ctx.fillText('SCROLLTOON SEAMLESS DEMO · EPISODE 01', W / 2, 398);

    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '18px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('本示例由 5 张独立切片垂直拼接而成 · 请观察跨图光带是否严丝合缝', W / 2, 465);
    ctx.restore();

    // === 跨第1图(0..900) 与 第2图(900..1800) 的分镜框 ===
    ctx.save();
    ctx.fillStyle = '#141936';
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 6;
    roundRect(ctx, 70, 720, 660, 420, 18);
    ctx.fill();
    ctx.stroke();

    // 框内行星与轨道（横跨 y=900 切线！）
    const planetGrad = ctx.createRadialGradient(380, 895, 16, 400, 915, 110);
    planetGrad.addColorStop(0, '#fde047');
    planetGrad.addColorStop(0.45, '#f97316');
    planetGrad.addColorStop(1, '#7c2d12');
    ctx.fillStyle = planetGrad;
    ctx.beginPath();
    ctx.arc(400, 905, 96, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(400, 905, 175, 42, -0.22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    drawSpeechBubble(ctx, 110, 1185, 390, 110, ['看！光轨跨越了第 1 与第 2 张图的边界', '中间没有任何白线或错位！'], 300, 1340);

    // === 第2~3图衔接（横跨 y=1800 切线） ===
    ctx.save();
    ctx.fillStyle = '#1b133a';
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 6;
    roundRect(ctx, 90, 1580, 620, 460, 20);
    ctx.fill();
    ctx.stroke();

    // 阶梯剪影跨越 y=1800
    for (let s = 0; s < 8; s++) {
      const sy = 1650 + s * 44;
      const sw = 200 + s * 36;
      ctx.fillStyle = `rgba(139, 92, 246, ${0.28 + s * 0.08})`;
      ctx.fillRect((W - sw) / 2, sy, sw, 26);
    }

    // 人物剪影正好站在 y=1800 附近
    ctx.fillStyle = '#090d1f';
    ctx.beginPath();
    ctx.arc(400, 1755, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(382, 1782, 36, 68);
    ctx.restore();

    drawSpeechBubble(ctx, 290, 2110, 410, 110, ['试着拖动底部「宽度」滑块，或点击「铺满」', '感受不同阅读宽度下的顺滑排版'], 480, 2265);

    // === 第3~4图衔接（横跨 y=2700 切线） ===
    ctx.save();
    const portalGrad = ctx.createRadialGradient(400, 2700, 20, 400, 2700, 240);
    portalGrad.addColorStop(0, '#ffffff');
    portalGrad.addColorStop(0.25, '#38bdf8');
    portalGrad.addColorStop(0.6, 'rgba(139, 92, 246, 0.55)');
    portalGrad.addColorStop(1, 'rgba(139, 92, 246, 0)');
    ctx.fillStyle = portalGrad;
    ctx.beginPath();
    ctx.arc(400, 2700, 240, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 5;
    roundRect(ctx, 110, 2460, 580, 480, 24);
    ctx.stroke();
    ctx.restore();

    // === 第4~5图衔接（横跨 y=3600 切线） ===
    ctx.save();
    ctx.fillStyle = '#0d1b34';
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 5;
    roundRect(ctx, 80, 3360, 640, 480, 18);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 34px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('—— 第 01 话 完 ——', W / 2, 3600);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '20px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('现在你可以直接拖入本地漫画文件夹或 .zip / .cbz 压缩包开始阅读', W / 2, 3660);
    ctx.restore();

    // 底部收尾卡片
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    roundRect(ctx, 140, 4040, 520, 220, 18);
    ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 22px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('提示：按 H 键或轻点画面可隐藏悬浮工具栏', W / 2, 4125);
    ctx.fillText('按 A 键可开启自动匀速滚动', W / 2, 4175);
    ctx.restore();

    return { full, sliceH, sliceCount, W };
  }

  async function canvasToBlob(canvas) {
    return new Promise((resolve) => {
      canvas.toBlob((blob) => resolve(blob), 'image/png');
    });
  }

  async function createDemoChapters() {
    const { full, sliceH, sliceCount, W } = renderFullStripCanvas();
    const pages = [];

    for (let i = 0; i < sliceCount; i++) {
      const sliceCanvas = document.createElement('canvas');
      sliceCanvas.width = W;
      sliceCanvas.height = sliceH;
      const sctx = sliceCanvas.getContext('2d');
      sctx.drawImage(full, 0, i * sliceH, W, sliceH, 0, 0, W, sliceH);

      const idx = i;
      pages.push({
        name: `0${idx + 1}_星穹回廊_切片${idx + 1}.png`,
        loadBlob: () => canvasToBlob(sliceCanvas)
      });
    }

    return [
      {
        id: 'demo-ep-01',
        title: '示例条漫 · 第01话 星穹回廊',
        pages
      }
    ];
  }

  global.ScrollToonDemo = {
    createDemoChapters
  };
})(window);
