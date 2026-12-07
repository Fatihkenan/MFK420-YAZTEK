import { useEffect, useRef } from 'react';

const CONFETTI_COLORS = [
    '#3B36D9', '#16A34A', '#F59E0B', '#EC4899', '#06B6D4', '#8B5CF6', '#F97316',
];

function playSuccessChime(tier) {
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const notes = tier === 'gold'
            ? [523.25, 659.25, 783.99, 1046.5] // Do - Mi - Sol - İnce Do
            : [523.25, 659.25, 783.99];        // Do - Mi - Sol

        notes.forEach((freq, idx) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            const start = ctx.currentTime + idx * 0.1;
            const duration = idx === notes.length - 1 ? 0.42 : 0.18;

            osc.type = 'triangle';
            osc.frequency.setValueAtTime(freq, start);

            gain.gain.setValueAtTime(0.001, start);
            gain.gain.exponentialRampToValueAtTime(0.11, start + 0.025);
            gain.gain.exponentialRampToValueAtTime(0.001, start + duration);

            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(start);
            osc.stop(start + duration + 0.02);
        });

        window.setTimeout(() => {
            ctx.close().catch(() => { });
        }, 1200);
    } catch {
        // Tarayıcı ses izni yoksa sessiz devam et
    }
}

function drawStar(ctx, radius) {
    ctx.beginPath();
    for (let i = 0; i < 5; i += 1) {
        const outerAngle = (i * 2 * Math.PI) / 5 - Math.PI / 2;
        const innerAngle = outerAngle + Math.PI / 5;
        const ox = Math.cos(outerAngle) * radius;
        const oy = Math.sin(outerAngle) * radius;
        const ix = Math.cos(innerAngle) * (radius * 0.45);
        const iy = Math.sin(innerAngle) * (radius * 0.45);
        if (i === 0) ctx.moveTo(ox, oy);
        else ctx.lineTo(ox, oy);
        ctx.lineTo(ix, iy);
    }
    ctx.closePath();
    ctx.fill();
}

export default function CelebrationOverlay({ celebration, onClose }) {
    const canvasRef = useRef(null);
    const onCloseRef = useRef(onClose);

    useEffect(() => {
        onCloseRef.current = onClose;
    }, [onClose]);

    useEffect(() => {
        if (!celebration) return undefined;

        const handleKeyDown = (event) => {
            if (event.key === 'Escape') onCloseRef.current?.();
        };
        window.addEventListener('keydown', handleKeyDown);

        const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        playSuccessChime(celebration.tier || 'silver');

        const closeTimer = window.setTimeout(() => {
            onCloseRef.current?.();
        }, 4800);

        if (prefersReducedMotion) {
            return () => {
                window.removeEventListener('keydown', handleKeyDown);
                window.clearTimeout(closeTimer);
            };
        }

        const canvas = canvasRef.current;
        if (!canvas) {
            return () => {
                window.removeEventListener('keydown', handleKeyDown);
                window.clearTimeout(closeTimer);
            };
        }

        const ctx = canvas.getContext('2d');
        if (!ctx) {
            return () => {
                window.removeEventListener('keydown', handleKeyDown);
                window.clearTimeout(closeTimer);
            };
        }

        const resize = () => {
            canvas.width = window.innerWidth;
            canvas.height = window.innerHeight;
        };
        resize();
        window.addEventListener('resize', resize);

        const count = celebration.tier === 'gold' ? 135 : 80;
        const shapes = ['rect', 'circle', 'star'];
        const particles = Array.from({ length: count }, () => ({
            x: Math.random() * canvas.width,
            y: -24 - Math.random() * canvas.height * 0.45,
            size: 6 + Math.random() * 7,
            vx: (Math.random() - 0.5) * 3.2,
            vy: 2.2 + Math.random() * 3.8,
            rot: Math.random() * Math.PI * 2,
            vRot: (Math.random() - 0.5) * 0.16,
            color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
            shape: shapes[Math.floor(Math.random() * shapes.length)],
            alpha: 1,
        }));

        let frameId = 0;
        const startTime = performance.now();

        const tick = (now) => {
            const elapsed = now - startTime;
            ctx.clearRect(0, 0, canvas.width, canvas.height);

            for (const p of particles) {
                p.x += p.vx + Math.sin(elapsed * 0.003 + p.rot) * 0.65;
                p.y += p.vy;
                p.rot += p.vRot;
                if (elapsed > 3200) {
                    p.alpha = Math.max(0, 1 - (elapsed - 3200) / 1400);
                }

                ctx.save();
                ctx.globalAlpha = p.alpha;
                ctx.translate(p.x, p.y);
                ctx.rotate(p.rot);
                ctx.fillStyle = p.color;

                if (p.shape === 'rect') {
                    ctx.fillRect(-p.size / 2, -p.size * 0.3, p.size, p.size * 0.6);
                } else if (p.shape === 'star') {
                    drawStar(ctx, p.size * 0.55);
                } else {
                    ctx.beginPath();
                    ctx.arc(0, 0, p.size * 0.42, 0, Math.PI * 2);
                    ctx.fill();
                }
                ctx.restore();
            }

            if (elapsed < 4700) {
                frameId = window.requestAnimationFrame(tick);
            }
        };

        frameId = window.requestAnimationFrame(tick);

        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            window.removeEventListener('resize', resize);
            window.clearTimeout(closeTimer);
            window.cancelAnimationFrame(frameId);
        };
    }, [celebration]);

    if (!celebration) return null;

    const isGold = celebration.tier === 'gold';

    return (
        <div
            className="kutlama-kaplama"
            role="status"
            aria-live="polite"
            onClick={() => onClose?.()}
        >
            <canvas ref={canvasRef} className="kutlama-tuval" aria-hidden="true" />
            <div
                className={`kutlama-karti ${isGold ? 'altin' : 'yildiz'}`}
                onClick={(event) => event.stopPropagation()}
            >
                <div className="kutlama-ikon" aria-hidden="true">
                    {celebration.emoji || (isGold ? '🏆' : '🌟')}
                </div>
                <div className="kutlama-yildizlar" aria-hidden="true">
                    <span>✨</span>
                    <span>⭐</span>
                    <span>✨</span>
                </div>
                <h3>{celebration.title}</h3>
                <p>{celebration.subtitle}</p>
                {celebration.badge && (
                    <div className="kutlama-rozet">{celebration.badge}</div>
                )}
                <button className="buton birincil" type="button" onClick={() => onClose?.()}>
                    Harika! Devam et
                </button>
            </div>
        </div>
    );
}